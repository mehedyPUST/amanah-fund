import {
  EligibilityCheck,
  UserRole,
} from '../../types/cooperative.ts';





import {
  isAdminOnlyUser,
} from '../../utils/roles.ts';

import {
  getDhakaCurrentYearMonth,
  getDhakaTodayYmd,
  round2,
} from '../../utils/format.ts';

import {
  isContributionOnOrAfterProjectStart,
  resolveProjectStartDate,
} from '../../utils/projectDates.ts';


import {
  type DatabaseState,
} from '../database.ts';
import {
  getActiveCommitteeTerm,
} from '../loanWorkflowService.ts';

import {
  queueEmailNotification,
} from './notificationsAndAudit.ts';

export function applyOverdueChecksToState(
  state: DatabaseState,
  referenceDate = new Date()
): { changed: boolean; newlyOverdue: Array<{ loanId: string; borrowerId: string; installmentNumber: number }> } {
  const todayYmd = getDhakaTodayYmd(referenceDate);
  let changed = false;
  const newlyOverdue: Array<{ loanId: string; borrowerId: string; installmentNumber: number }> = [];

  for (const loan of state.loans) {
    if (loan.status !== 'active') continue;
    for (const inst of loan.installments) {
      if (inst.status === 'scheduled' && inst.dueDate < todayYmd) {
        inst.status = 'overdue';
        changed = true;
        if (!inst.overdueNotifiedAt) {
          inst.overdueNotifiedAt = referenceDate.toISOString();
          newlyOverdue.push({
            loanId: loan.id,
            borrowerId: loan.borrowerId,
            installmentNumber: inst.installmentNumber,
          });
          const borrower = state.users.find((u) => u.id === loan.borrowerId);
          if (borrower) {
            queueEmailNotification(state, {
              type: 'loan_repayment_notice',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Overdue Installment #${inst.installmentNumber} (${loan.applicationId || loan.id})`,
              body: `Installment #${inst.installmentNumber} (${inst.amount} ${state.fundConfig.currency}) was due ${inst.dueDate}. Submit repayment in Qard Hasan.`,
              relatedId: `${loan.id}#${inst.installmentNumber}`,
            });
          }
        }
      }
    }
  }

  return { changed, newlyOverdue };
}

export function evaluateLoanEligibility(
  state: DatabaseState,
  userId: string,
  referenceDate = new Date(),
  activeSessionRole?: UserRole
): EligibilityCheck {
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const targetUser = state.users.find((u) => u.id === userId);

  if (isAdminOnlyUser(targetUser)) {
    return {
      noActiveLoan: true,
      noOverdueInstallments: true,
      overdueCount: 0,
      beforeMaturityDate: true,
      eligible: false,
      reasons: [
        'Administrator accounts govern site settings, member roles, and audits only — Admins do not contribute or borrow Qard Hasan.',
      ],
    };
  }

  const allUserLoans = state.loans.filter((l) => l.borrowerId === userId);
  const activeOrPendingLoan = allUserLoans.find((l) =>
    [
      'pending_manager_review',
      'pending_shura_review',
      'pending_vote',
      'pending_accounts_decision',
      'approved_pending_disbursement',
      'deferred_next_month',
      'active',
    ].includes(l.status)
  );
  const returnedLoan = allUserLoans.find((l) => l.status === 'shura_declined');
  const noActiveLoan = !activeOrPendingLoan;

  const overdueCount = allUserLoans.reduce(
    (sum, l) =>
      sum +
      l.installments.filter(
        (inst) => inst.status === 'overdue'
      ).length,
    0
  );
  const noOverdueInstallments = overdueCount === 0;

  const now = referenceDate;
  const maturity = new Date(`${state.fundConfig.maturityDate}T23:59:59.999Z`);
  const beforeMaturityDate = now <= maturity;

  const memberTotalSavings = round2(
    state.contributions
      .filter(
        (c) =>
          c.userId === userId &&
          c.status === 'approved' &&
          isContributionOnOrAfterProjectStart(c, projectStartDate)
      )
      .reduce((sum, c) => sum + c.amount, 0)
  );

  const savingsCapPct =
    typeof state.fundConfig.loanSavingsCapPct === 'number' && state.fundConfig.loanSavingsCapPct > 0
      ? state.fundConfig.loanSavingsCapPct
      : 75;
  const configuredMax = state.fundConfig.maxLoanAmount > 0 ? state.fundConfig.maxLoanAmount : 50000;
  const hardCap = Math.min(configuredMax, 50000);
  const savingsBasedCap = Math.floor((memberTotalSavings * savingsCapPct) / 100);
  const effectiveMaxLoanAmount = Math.max(0, Math.min(hardCap, savingsBasedCap));

  const { year: dhakaYear, month: dhakaMonth } = getDhakaCurrentYearMonth(now);
  const monthsRemainingUntilMaturity =
    (maturity.getUTCFullYear() - dhakaYear) * 12 +
    (maturity.getUTCMonth() + 1 - dhakaMonth);
  const effectiveMonthsRemaining = beforeMaturityDate
    ? Math.max(1, monthsRemainingUntilMaturity)
    : 0;
  const effectiveMaxInstallmentMonths =
    beforeMaturityDate &&
    effectiveMonthsRemaining < state.fundConfig.maxInstallmentMonths
      ? effectiveMonthsRemaining
      : state.fundConfig.maxInstallmentMonths;

  const blockingReasons: string[] = [];
  const passingReasons: string[] = [];
  if (!noActiveLoan && activeOrPendingLoan) {
    blockingReasons.push(
      `Existing loan (${activeOrPendingLoan.applicationId || activeOrPendingLoan.id}) is currently "${activeOrPendingLoan.status.replace(/_/g, ' ')}". Only one active or pending Qard Hasan loan is permitted at a time.`
    );
  } else {
    passingReasons.push('No active or pending Qard Hasan loan.');
  }

  if (!noOverdueInstallments) {
    blockingReasons.push(
      `${overdueCount} overdue installment(s) detected. Settle overdue repayments before requesting new financing.`
    );
  } else {
    passingReasons.push('Zero overdue loan installments.');
  }

  if (!beforeMaturityDate) {
    blockingReasons.push(
      `Fund reached maturity (${state.fundConfig.maturityDate}) and has transitioned to Halal project investment phase.`
    );
  } else {
    passingReasons.push(`Qard Hasan lending window active until ${state.fundConfig.maturityDate}.`);
  }

  if (effectiveMaxLoanAmount < 100) {
    blockingReasons.push(
      `Approved savings (${memberTotalSavings}) yields ${savingsCapPct}% limit (${effectiveMaxLoanAmount}) below the minimum 100 loan threshold.`
    );
  } else {
    passingReasons.push(
      `Borrowing limit: up to ${effectiveMaxLoanAmount} (${savingsCapPct}% of own savings or ${hardCap.toLocaleString('en-US')} cap, whichever is lower).`
    );
  }

  const reasons = [...blockingReasons, ...passingReasons];
  const savingsCapOk = effectiveMaxLoanAmount >= 100;

  return {
    noActiveLoan,
    noOverdueInstallments,
    overdueCount,
    activeLoanId: activeOrPendingLoan?.id,
    activeApplicationId: activeOrPendingLoan?.applicationId || activeOrPendingLoan?.id,
    returnedLoanId: returnedLoan?.id,
    returnedApplicationId: returnedLoan?.applicationId || returnedLoan?.id,
    beforeMaturityDate,
    memberTotalSavings,
    effectiveMaxLoanAmount,
    effectiveMaxInstallmentMonths,
    eligible:
      noActiveLoan &&
      noOverdueInstallments &&
      beforeMaturityDate &&
      savingsCapOk,
    reasons,
  };
}

export function computeRequiredApprovals(state: DatabaseState): {
  activeVoters: number;
  requiredApprovals: number;
} {
  // Opinion ballots on Qard Hasan loans are cast only by seated Shura members when a Shura committee is active.
  const activeTerm = getActiveCommitteeTerm(state);
  const shuraIds = new Set((activeTerm?.shuraMembers || []).map((seat) => seat.memberId));
  const activeVoters =
    shuraIds.size > 0
      ? state.users.filter((u) => u.status === 'active' && shuraIds.has(u.id)).length
      : state.users.filter((u) => u.status === 'active' && !isAdminOnlyUser(u)).length;
  const requiredApprovals =
    activeVoters <= 0
      ? 0
      : Math.max(
          1,
          Math.ceil(
            (activeVoters * state.fundConfig.voteThresholdNumerator) /
              state.fundConfig.voteThresholdDenominator
          )
        );
  return { activeVoters, requiredApprovals };
}

export function getMonthDueDate(year: number, monthIndexZero: number, dueDay = 10): string {
  const clampedDay = Math.min(28, Math.max(1, Math.floor(Number.isFinite(dueDay) ? dueDay : 10)));
  const date = new Date(Date.UTC(year, monthIndexZero, clampedDay));
  return date.toISOString().slice(0, 10);
}

export function listBillingMonthsBetween(startYm: string, endYm: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(startYm) || !/^\d{4}-\d{2}$/.test(endYm) || startYm > endYm) {
    return [endYm];
  }
  const [sy, sm] = startYm.split('-').map(Number);
  const [ey, em] = endYm.split('-').map(Number);
  const out: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 120) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return out;
}

