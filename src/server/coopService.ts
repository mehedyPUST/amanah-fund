import {
  COMMITTEE_SEAT_LIMITS,
  type ActiveBorrowerSummary,
  type AuditLogEntry,
  type CommitteeEligibleMember,
  type CommitteeKey,
  type CommitteeMemberSeat,
  type CommitteesOverviewPayload,
  type CommitteeTerm,
  type CommunityPost,
  type Contribution,
  type ContributionSensitiveDetails,
  type DashboardOverview,
  DecisionPoll,
  EligibilityCheck,
  EmailNotification,
  HalalProject,
  LeaderboardEntry,
  LoanRequest,
  LoanSensitiveDetails,
  ManagerCycleSchedule,
  ManagerCycleSlot,
  MemberActivationAdminView,
  MemberPublicProfile,
  MemberSummary,
  MonthClearanceEntry,
  MonthlyCashflowPoint,
  MonthlySheetData,
  MonthlySheetMemberRow,
  NomineeGender,
  NomineeInfo,
  NotificationType,
  ProfileChangePayload,
  ProfileChangeRequest,
  PublicAgreementVerification,
  PublicUser,
  RepaymentReceiptDetails,
  StructuredBdAddress,
  UserRegistrationDetails,
  UserRole,
} from '../types/coop.ts';
import { computeAgreementFallbackId } from '../utils/agreementQr.ts';
import { formatBdAddress } from '../utils/bdLocations.ts';
import {
  containsBanglaScript,
  isValidBanglaName,
  normalizeRelationToEnglish,
} from '../utils/inputLanguage.ts';
import { computeSha256Hash, decryptSensitiveObject, encryptSensitiveObject } from './crypto.ts';
import { isNotificationForUser } from '../utils/notificationAlerts.ts';
import { isAdminOnlyUser, normalizeUserRoles, userHasRole } from '../utils/roles.ts';
import { resolveMonthlyContributionTarget } from '../utils/contributionSchedule.ts';
import {
  computeEffectiveMemberStartMonth,
  isContributionOnOrAfterProjectStart,
  isIsoRecordOnOrAfterProjectStart,
  isLoanOnOrAfterProjectStart,
  resolveProjectStartDate,
} from '../utils/projectDates.ts';
import { getStorageEngine, type StoredUser, type VaultState } from './db.ts';
import {
  buildSignedLoanApplicationJson,
  canUserViewLoanDossier,
  getMemberCommitteeAccess,
} from './loanWorkflowService.ts';

export function queueEmailNotification(
  state: VaultState,
  params: {
    type: NotificationType;
    recipientEmail: string;
    recipientName: string;
    recipientUserId?: string;
    subject: string;
    body: string;
    relatedId?: string;
  }
): EmailNotification {
  const notif: EmailNotification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: params.type,
    recipientEmail: params.recipientEmail,
    recipientName: params.recipientName,
    recipientUserId: params.recipientUserId,
    subject: params.subject,
    body: params.body,
    deliveryChannel: 'in_app_outbox',
    deliveryStatus: 'queued',
    relatedId: params.relatedId,
    createdAt: new Date().toISOString(),
    readByRecipient: false,
  };
  state.emailNotifications.unshift(notif);
  return notif;
}

export function appendAuditLog(
  state: VaultState,
  params: {
    actor: PublicUser;
    action: string;
    resourceType: AuditLogEntry['resourceType'];
    resourceId: string;
    summary: string;
    payload: Record<string, unknown>;
  }
): void {
  const prevHash =
    state.auditLogs.length > 0
      ? state.auditLogs[0].entryHash
      : '0000000000000000000000000000000000000000000000000000000000000000';

  const timestamp = new Date().toISOString();
  const id = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const encryptedPayload = encryptSensitiveObject(params.payload);
  const entryHash = computeSha256Hash({
    id,
    timestamp,
    actorId: params.actor.id,
    action: params.action,
    resourceId: params.resourceId,
    prevHash,
    payload: params.payload,
  });

  state.auditLogs.unshift({
    id,
    timestamp,
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    summary: params.summary,
    encryptedPayload,
    prevHash,
    entryHash,
  });
}

export function applyOverdueChecksToState(
  state: VaultState,
  referenceDate = new Date()
): { changed: boolean; newlyOverdue: Array<{ loanId: string; borrowerId: string; installmentNumber: number }> } {
  const todayUtc = referenceDate.toISOString().slice(0, 10);
  let changed = false;
  const newlyOverdue: Array<{ loanId: string; borrowerId: string; installmentNumber: number }> = [];

  for (const loan of state.loans) {
    if (loan.status !== 'active') continue;
    for (const inst of loan.installments) {
      if (inst.status === 'scheduled' && inst.dueDate < todayUtc) {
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
              subject: `Overdue Installment Reminder: ${loan.id} Installment #${inst.installmentNumber}`,
              body: `Assalamu Alaikum ${borrower.name}, installment #${inst.installmentNumber} (${inst.amount} ${state.fundConfig.currency}) for Qard Hasan loan ${loan.id} passed its due date (${inst.dueDate}). Please submit your Bank/MFS repayment reference in the Qard Hasan tab.`,
              relatedId: `${loan.id}#${inst.installmentNumber}`,
            });
          }
        }
      }
    }
  }

  return { changed, newlyOverdue };
}

export function extractMentionedUsers(
  text: string,
  users: VaultState['users'],
  excludeUserId?: string
): Array<{ id: string; name: string; email: string; memberCode: string }> {
  const lower = text.toLowerCase();
  const matched: Array<{ id: string; name: string; email: string; memberCode: string }> = [];
  for (const u of users) {
    if (u.status !== 'active' || u.id === excludeUserId) continue;
    const byCode = `@${u.memberCode.toLowerCase()}`;
    const byName = `@${u.name.toLowerCase()}`;
    if (lower.includes(byCode) || lower.includes(byName)) {
      matched.push({ id: u.id, name: u.name, email: u.email, memberCode: u.memberCode });
    }
  }
  return matched;
}

export function evaluateLoanEligibility(
  state: VaultState,
  userId: string,
  referenceDate = new Date(),
  activeSessionRole?: UserRole
): EligibilityCheck {
  const currentYear = referenceDate.getUTCFullYear();
  const maxLoansPerYear = state.fundConfig.maxLoansPerYear;
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const targetUser = state.users.find((u) => u.id === userId);

  if (isAdminOnlyUser(targetUser) || activeSessionRole === 'admin') {
    return {
      noActiveLoan: true,
      noOverdueInstallments: true,
      overdueCount: 0,
      loansUsedThisYear: 0,
      maxLoansPerYear,
      quotaAvailable: false,
      beforeMaturityDate: true,
      eligible: false,
      reasons: [
        activeSessionRole === 'admin' && !isAdminOnlyUser(targetUser)
          ? 'Switch to your Member or Manager session role to check eligibility or borrow Qard Hasan — Administrator session views govern settings and audits only.'
          : 'Administrator accounts govern site settings, member roles, and audits only — Admins do not contribute or borrow Qard Hasan.',
      ],
    };
  }

  const allUserLoans = state.loans.filter((l) => l.borrowerId === userId);
  const projectUserLoans = allUserLoans.filter((l) =>
    isLoanOnOrAfterProjectStart(l, projectStartDate)
  );
  const activeOrPendingLoan = allUserLoans.find((l) =>
    [
      'pending_guarantor',
      'pending_manager_review',
      'pending_shura_review',
      'pending_vote',
      'approved_pending_disbursement',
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

  // Count non-rejected loans requested on or after projectStartDate in the current calendar year
  const loansUsedThisYear = projectUserLoans.filter((l) => {
    const reqYear = new Date(l.requestedAt).getUTCFullYear();
    return (
      reqYear === currentYear &&
      l.status !== 'rejected' &&
      l.status !== 'shura_declined'
    );
  }).length;

  const quotaAvailable = loansUsedThisYear < maxLoansPerYear;

  const now = referenceDate;
  const maturity = new Date(`${state.fundConfig.maturityDate}T23:59:59.999Z`);
  const beforeMaturityDate = now <= maturity;

  const memberTotalSavings = state.contributions
    .filter(
      (c) =>
        c.userId === userId &&
        c.status === 'approved' &&
        isContributionOnOrAfterProjectStart(c, projectStartDate)
    )
    .reduce((sum, c) => sum + c.amount, 0);

  const savingsCapPct =
    typeof state.fundConfig.loanSavingsCapPct === 'number' && state.fundConfig.loanSavingsCapPct > 0
      ? state.fundConfig.loanSavingsCapPct
      : 75;
  const configuredMax = state.fundConfig.maxLoanAmount > 0 ? state.fundConfig.maxLoanAmount : 50000;
  const hardCap = Math.min(configuredMax, 50000);
  const savingsBasedCap = Math.floor((memberTotalSavings * savingsCapPct) / 100);
  const effectiveMaxLoanAmount = Math.max(0, Math.min(hardCap, savingsBasedCap));

  const monthsRemainingUntilMaturity =
    (maturity.getUTCFullYear() - now.getUTCFullYear()) * 12 +
    (maturity.getUTCMonth() - now.getUTCMonth());
  const effectiveMaxInstallmentMonths =
    monthsRemainingUntilMaturity > 0 &&
    monthsRemainingUntilMaturity < state.fundConfig.maxInstallmentMonths
      ? monthsRemainingUntilMaturity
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

  if (!quotaAvailable) {
    blockingReasons.push(
      `Annual limit reached: ${loansUsedThisYear} of ${maxLoansPerYear} permitted loans used in ${currentYear}.`
    );
  } else {
    passingReasons.push(
      `Annual quota available: ${loansUsedThisYear} of ${maxLoansPerYear} loans used in ${currentYear}.`
    );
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
    returnedLoanId: returnedLoan?.id,
    loansUsedThisYear,
    maxLoansPerYear,
    quotaAvailable,
    beforeMaturityDate,
    memberTotalSavings,
    effectiveMaxLoanAmount,
    effectiveMaxInstallmentMonths,
    eligible:
      noActiveLoan &&
      noOverdueInstallments &&
      quotaAvailable &&
      beforeMaturityDate &&
      savingsCapOk,
    reasons,
  };
}

export function computeRequiredApprovals(state: VaultState): {
  activeVoters: number;
  requiredApprovals: number;
} {
  const activeVoters = state.users.filter((u) => u.status === 'active').length;
  const requiredApprovals = Math.max(
    1,
    Math.ceil(
      (activeVoters * state.fundConfig.voteThresholdNumerator) /
        state.fundConfig.voteThresholdDenominator
    )
  );
  return { activeVoters, requiredApprovals };
}

function getMonthEndDate(year: number, monthIndexZero: number): string {
  const end = new Date(Date.UTC(year, monthIndexZero + 1, 0));
  return end.toISOString().slice(0, 10);
}

function listBillingMonthsBetween(startYm: string, endYm: string): string[] {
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

export function buildDashboardOverview(
  state: VaultState,
  currentUser: PublicUser,
  referenceDate = new Date()
): DashboardOverview {
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const projectStartYm = projectStartDate.slice(0, 7);

  const approvedContributions = state.contributions.filter(
    (c) => c.status === 'approved' && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const pendingContributions = state.contributions.filter(
    (c) => c.status === 'pending' && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );

  const totalContributionsPool = approvedContributions.reduce((sum, c) => sum + c.amount, 0);
  const pendingContributionsAmount = pendingContributions.reduce((sum, c) => sum + c.amount, 0);

  const projectLoans = state.loans.filter((l) =>
    isLoanOnOrAfterProjectStart(l, projectStartDate)
  );

  // Only confirmed / disbursed loans ('active' or 'repaid') deduct from central fund balance
  const disbursedLoans = projectLoans.filter((l) => l.status === 'active' || l.status === 'repaid');
  const approvedLoansDeducted = disbursedLoans.reduce((sum, l) => sum + l.amount, 0);
  const totalLoansDisbursed = approvedLoansDeducted;
  const totalRepaid = disbursedLoans.reduce((sum, l) => sum + l.totalRepaid, 0);
  const activeLoansList = projectLoans.filter((l) => l.status === 'active');
  const activeLoansOutstanding = activeLoansList.reduce((sum, l) => sum + l.remainingBalance, 0);

  // Central balance: + Approved Contributions - Disbursed Loans + Verified Loan Repayments
  const centralBalance = totalContributionsPool - approvedLoansDeducted + totalRepaid;
  const availableLiquidity = Math.max(0, centralBalance);
  const amanahHeight = totalContributionsPool;
  const quardHasanTotalCurrent = activeLoansOutstanding;

  const pendingLoansReviewCount = projectLoans.filter(
    (l) => l.status === 'pending_manager_review'
  ).length;
  const pendingShuraReviewCount = projectLoans.filter(
    (l) => l.status === 'pending_shura_review'
  ).length;
  const pendingVotesCount = projectLoans.filter((l) => l.status === 'pending_vote').length;
  const pendingDisbursementsCount = projectLoans.filter(
    (l) => l.status === 'approved_pending_disbursement'
  ).length;
  const pendingRepaymentsCount = projectLoans.reduce(
    (sum, l) => sum + l.installments.filter((i) => i.status === 'pending_verification').length,
    0
  );
  const overdueInstallmentsCount = projectLoans.reduce(
    (sum, l) =>
      sum + (l.status === 'active' ? l.installments.filter((i) => i.status === 'overdue').length : 0),
    0
  );

  const totalProfitDistributedPool =
    Math.round(
      state.halalProjects.reduce(
        (sum, proj) =>
          sum +
          (proj.distributions || [])
            .filter((dist) => isIsoRecordOnOrAfterProjectStart(dist.distributedAt, projectStartDate))
            .reduce((dSum, dist) => dSum + dist.distributablePool, 0),
        0
      ) * 100
    ) / 100;

  const now = referenceDate;
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const isProjectMonthActive = currentMonthKey >= projectStartYm;
  const monthlyTarget = resolveMonthlyContributionTarget(
    state.fundConfig,
    currentMonthKey,
    referenceDate
  );

  // Contributing members exclude Admin-only accounts (dual-role admins with member/manager remain contributing)
  const contributingActiveMembers = state.users.filter(
    (u) => u.status === 'active' && !isAdminOnlyUser(u)
  );

  const thisMonthMemberClearance: MonthClearanceEntry[] = contributingActiveMembers.map((m) => {
    const memberMonthContribs = state.contributions.filter(
      (c) =>
        c.userId === m.id &&
        c.billingMonth === currentMonthKey &&
        isContributionOnOrAfterProjectStart(c, projectStartDate)
    );
    const approvedAmt = memberMonthContribs
      .filter((c) => c.status === 'approved')
      .reduce((s, c) => s + c.amount, 0);
    const pendingAmt = memberMonthContribs
      .filter((c) => c.status === 'pending')
      .reduce((s, c) => s + c.amount, 0);
    const targetForMonth = isProjectMonthActive ? monthlyTarget : 0;
    const cleared = isProjectMonthActive ? approvedAmt >= monthlyTarget : true;
    return {
      userId: m.id,
      memberName: m.name,
      memberCode: m.memberCode,
      role: m.role,
      cleared,
      contributedAmount: approvedAmt,
      targetAmount: targetForMonth,
      status: cleared ? 'cleared' : pendingAmt > 0 ? 'pending' : 'due',
    };
  });

  const thisMonthClearanceTotalMembers = contributingActiveMembers.length;
  const thisMonthClearanceClearedMembers = thisMonthMemberClearance.filter((e) => e.cleared).length;
  const thisMonthContributionTarget = isProjectMonthActive
    ? thisMonthClearanceTotalMembers * monthlyTarget
    : 0;
  const thisMonthContributionCollected = approvedContributions
    .filter((c) => c.billingMonth === currentMonthKey)
    .reduce((s, c) => s + c.amount, 0);

  let cumulativeExpectedTarget = 0;
  let cumulativeUnpaidDue = 0;
  contributingActiveMembers.forEach((m) => {
    const effectiveStartYm = computeEffectiveMemberStartMonth(
      m.joinedAt,
      projectStartYm,
      currentMonthKey
    );
    const months =
      effectiveStartYm <= currentMonthKey
        ? listBillingMonthsBetween(effectiveStartYm, currentMonthKey)
        : [];
    const expected = months.reduce(
      (sum, ym) => sum + resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate),
      0
    );
    cumulativeExpectedTarget += expected;
    const paidForWindow = approvedContributions
      .filter((c) => c.userId === m.id && months.includes(c.billingMonth))
      .reduce((s, c) => s + c.amount, 0);
    cumulativeUnpaidDue += Math.max(0, expected - paidForWindow);
  });

  const thisMonthDueTarget = Math.max(thisMonthContributionTarget, cumulativeExpectedTarget);
  const thisMonthDueRemaining = cumulativeUnpaidDue;

  let thisMonthHasanInstallmentNeed = 0;
  let thisMonthHasanInstallmentCollected = 0;
  state.loans
    .filter(
      (l) =>
        (l.status === 'active' || l.status === 'repaid') &&
        isLoanOnOrAfterProjectStart(l, projectStartDate)
    )
    .forEach((l) => {
      l.installments.forEach((inst) => {
        const dueInCurrentMonth = inst.dueDate.slice(0, 7) === currentMonthKey;
        const paidInCurrentMonth = Boolean(inst.paidAt && inst.paidAt.slice(0, 7) === currentMonthKey);
        if (dueInCurrentMonth || inst.status === 'overdue') {
          thisMonthHasanInstallmentNeed += inst.amount;
        }
        if (inst.status === 'paid' && (dueInCurrentMonth || paidInCurrentMonth)) {
          thisMonthHasanInstallmentCollected += inst.paidAmount;
        }
      });
    });

  const activeBorrowers: ActiveBorrowerSummary[] = activeLoansList.map((l) => {
    const upcomingInsts = l.installments
      .filter((inst) => inst.status === 'scheduled' || inst.status === 'overdue' || inst.status === 'pending_verification')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const missedInstallmentsCount = l.installments.filter((i) => i.status === 'overdue').length;
    return {
      loanId: l.id,
      borrowerId: l.borrowerId,
      borrowerName: l.borrowerName,
      borrowerCode: l.borrowerCode,
      mainAmount: l.amount,
      dueAmount: l.remainingBalance,
      totalRepaid: l.totalRepaid,
      nextDueDate: upcomingInsts[0]?.dueDate,
      missedInstallmentsCount,
    };
  });

  const personalContribs = state.contributions.filter(
    (c) => c.userId === currentUser.id && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const personalApproved = personalContribs.filter((c) => c.status === 'approved');
  const personalPending = personalContribs.filter((c) => c.status === 'pending');

  const sortedPersonalContribs = [...personalContribs].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt)
  );
  const sortedPersonalApproved = [...personalApproved].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt)
  );
  const latestContrib = sortedPersonalApproved[0] || sortedPersonalContribs[0] || null;
  const lastContribution = latestContrib
    ? {
        id: latestContrib.id,
        billingMonth: latestContrib.billingMonth,
        amount: latestContrib.amount,
        submittedAt: latestContrib.submittedAt,
        status: latestContrib.status,
      }
    : null;

  const hasCurrentMonthApprovedOrPending = personalContribs.some(
    (c) => c.billingMonth === currentMonthKey && (c.status === 'approved' || c.status === 'pending')
  );
  const nextContributionDeadline = hasCurrentMonthApprovedOrPending
    ? getMonthEndDate(now.getUTCFullYear(), now.getUTCMonth() + 1)
    : getMonthEndDate(now.getUTCFullYear(), now.getUTCMonth());

  let dueContributionMonths = 0;
  let dueContributionAmount = 0;
  if (currentUser.role !== 'admin') {
    const effectiveStartYm = computeEffectiveMemberStartMonth(
      currentUser.joinedAt,
      projectStartYm,
      currentMonthKey
    );
    const months =
      effectiveStartYm <= currentMonthKey
        ? listBillingMonthsBetween(effectiveStartYm, currentMonthKey)
        : [];
    months.forEach((ym) => {
      const monthTarget = resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate);
      const paidForMonth = personalApproved
        .filter((c) => c.billingMonth === ym)
        .reduce((s, c) => s + c.amount, 0);
      if (paidForMonth < monthTarget) {
        dueContributionMonths += 1;
        dueContributionAmount += monthTarget - paidForMonth;
      }
    });
  }

  const personalLoans = projectLoans.filter((l) => l.borrowerId === currentUser.id);
  const personalActiveLoans = personalLoans.filter((l) => l.status === 'active');
  const activeLoanBalance = personalActiveLoans.reduce((sum, l) => sum + l.remainingBalance, 0);
  const activeLoanMainAmount = personalActiveLoans.reduce((sum, l) => sum + l.amount, 0);
  const activeLoanDueAmount = activeLoanBalance;
  const totalRepaidPersonal = personalLoans.reduce((sum, l) => sum + l.totalRepaid, 0);

  const allPersonalPaidInsts = personalLoans
    .flatMap((l) =>
      l.installments
        .filter((inst) => inst.status === 'paid' && inst.paidAt)
        .map((inst) => ({
          loanId: l.id,
          installmentNumber: inst.installmentNumber,
          amount: inst.paidAmount,
          paidAt: inst.paidAt!,
        }))
    )
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  const lastHasanInstallment = allPersonalPaidInsts[0] || null;

  const overduePersonalInsts = personalActiveLoans.flatMap((l) =>
    l.installments.filter((i) => i.status === 'overdue')
  );
  const missedInstallmentsCount = overduePersonalInsts.length;
  const missedInstallmentsAmount = overduePersonalInsts.reduce((s, i) => s + i.amount, 0);

  const nextLoanInsts = personalActiveLoans
    .flatMap((l) =>
      l.installments.filter(
        (i) => i.status === 'scheduled' || i.status === 'overdue' || i.status === 'pending_verification'
      )
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const nextLoanDeadline = nextLoanInsts[0]?.dueDate || null;
  const nextOverallDeadline =
    nextLoanDeadline && nextLoanDeadline < nextContributionDeadline
      ? nextLoanDeadline
      : nextContributionDeadline;

  const personalTotalContributed = personalApproved.reduce((s, c) => s + c.amount, 0);
  const totalProfitDistributed =
    Math.round(
      state.halalProjects.reduce(
        (sum, proj) =>
          sum +
          (proj.distributions || [])
            .filter((dist) => isIsoRecordOnOrAfterProjectStart(dist.distributedAt, projectStartDate))
            .reduce(
              (dSum, dist) =>
                dSum +
                dist.allocations
                  .filter((a) => a.userId === currentUser.id)
                  .reduce((aSum, a) => aSum + a.payoutAmount, 0),
              0
            ),
        0
      ) * 100
    ) / 100;

  const maturity = new Date(`${state.fundConfig.maturityDate}T23:59:59.999Z`);
  const diffMs = maturity.getTime() - now.getTime();
  const daysUntilMaturity = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const phase = now <= maturity ? 'qard_hasan' : 'halal_investment';

  // Build monthly cashflow series from contributions + loans + repayments
  const monthMap = new Map<string, MonthlyCashflowPoint>();
  const ensureMonth = (m: string) => {
    if (!monthMap.has(m)) {
      monthMap.set(m, { month: m, contributions: 0, disbursed: 0, repaid: 0 });
    }
    return monthMap.get(m)!;
  };

  approvedContributions.forEach((c) => {
    ensureMonth(c.billingMonth).contributions += c.amount;
  });
  disbursedLoans.forEach((l) => {
    if (l.disbursedAt) {
      ensureMonth(l.disbursedAt.slice(0, 7)).disbursed += l.amount;
    }
    l.installments.forEach((inst) => {
      if (inst.status === 'paid' && inst.paidAt) {
        ensureMonth(inst.paidAt.slice(0, 7)).repaid += inst.paidAmount;
      }
    });
  });

  const monthlySeries = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  const pendingMembersCount = state.users.filter(
    (u) => u.status === 'pending_approval' || u.status === 'pending_activation'
  ).length;
  const pendingProfileRequestsCount =
    currentUser.role === 'admin'
      ? (state.profileChangeRequests || []).filter((r) => r.status === 'pending').length
      : 0;
  const openDecisionPollsCount = (state.decisionPolls || []).filter(
    (p) => p.status === 'open'
  ).length;
  const upcomingMeetingsCount = (state.meetings || []).filter(
    (m) => m.status === 'scheduled' && m.scheduledFor >= now.toISOString()
  ).length;

  const unreadNotificationsCount = state.emailNotifications.filter(
    (n) => !n.readByRecipient && isNotificationForUser(n, currentUser)
  ).length;

  const emailQueueAttentionCount =
    currentUser.role === 'admin'
      ? (state.emailQueue || []).filter(
          (q) => q.status === 'pending' || q.status === 'retrying' || q.status === 'failed'
        ).length
      : 0;

  const prevMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const prevMonthKey = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;

  const shiftMonthBack = (ym: string): string => {
    const [yStr, mStr] = ym.split('-');
    const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 2, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  const leaderboard: LeaderboardEntry[] = contributingActiveMembers
    .map((member) => {
      const memberApproved = approvedContributions.filter((c) => c.userId === member.id);
      const totalContributed = memberApproved.reduce((sum, c) => sum + c.amount, 0);
      const paidMonths = new Set(memberApproved.map((c) => c.billingMonth));
      const approvedMonthsCount = paidMonths.size;
      const currentMonthPaid = paidMonths.has(currentMonthKey);

      let streak = 0;
      let cursor = currentMonthPaid
        ? currentMonthKey
        : paidMonths.has(prevMonthKey)
          ? prevMonthKey
          : '';
      while (cursor && cursor >= projectStartYm && paidMonths.has(cursor) && streak < 120) {
        streak += 1;
        cursor = shiftMonthBack(cursor);
      }

      const effectiveStartYm = computeEffectiveMemberStartMonth(
        member.joinedAt,
        projectStartYm,
        currentMonthKey
      );
      let monthsSinceJoined = 0;
      if (effectiveStartYm <= currentMonthKey) {
        const [sy, sm] = effectiveStartYm.split('-').map(Number);
        monthsSinceJoined = Math.max(
          1,
          (now.getUTCFullYear() - sy) * 12 + (now.getUTCMonth() + 1 - sm) + 1
        );
      }
      const denominator = Math.max(monthsSinceJoined, approvedMonthsCount, 1);
      const consistencyScore = Math.min(
        100,
        Math.round((approvedMonthsCount / denominator) * 100)
      );

      return {
        userId: member.id,
        memberName: member.name,
        memberCode: member.memberCode,
        photoUrl: member.photoUrl,
        totalContributed,
        approvedContributionsCount: memberApproved.length,
        approvedMonthsCount,
        currentStreakMonths: streak,
        consistencyScore,
        currentMonthPaid,
        isSelf: member.id === currentUser.id,
      };
    })
    .sort((a, b) => {
      if (b.totalContributed !== a.totalContributed) {
        return b.totalContributed - a.totalContributed;
      }
      if (b.currentStreakMonths !== a.currentStreakMonths) {
        return b.currentStreakMonths - a.currentStreakMonths;
      }
      return b.approvedMonthsCount - a.approvedMonthsCount;
    });

  const committeeAccess = getMemberCommitteeAccess(state, currentUser.id);
  const pendingMyShuraSignatureCount = committeeAccess.isShuraMember
    ? projectLoans.filter(
        (l) =>
          l.status === 'pending_shura_review' &&
          l.borrowerId !== currentUser.id &&
          !(l.shuraReviews || []).some((r) => r.memberId === currentUser.id && r.decision === 'approve')
      ).length
    : 0;
  const pendingAccountsDisbursementCount = committeeAccess.isAccountsMember
    ? projectLoans.filter(
        (l) => l.status === 'approved_pending_disbursement' && l.borrowerId !== currentUser.id
      ).length
    : 0;

  return {
    config: {
      ...state.fundConfig,
      monthlyContributionAmount: monthlyTarget,
    },
    phase,
    daysUntilMaturity,
    treasury: {
      totalContributionsPool,
      amanahHeight,
      currentBalance: centralBalance,
      quardHasanTotalCurrent,
      totalLoansDisbursed,
      approvedLoansDeducted,
      totalRepaid,
      activeLoansOutstanding,
      centralBalance,
      availableLiquidity,
      pendingContributionsAmount,
      pendingContributionsCount: pendingContributions.length,
      pendingLoansReviewCount,
      pendingShuraReviewCount,
      pendingVotesCount,
      pendingDisbursementsCount,
      pendingRepaymentsCount,
      overdueInstallmentsCount,
      totalProfitDistributedPool,
      activeMembersCount: state.users.filter((u) => u.status === 'active').length,
      contributingMembersCount: contributingActiveMembers.length,
      pendingMembersCount,
      pendingProfileRequestsCount,
      openDecisionPollsCount,
      upcomingMeetingsCount,
      unreadNotificationsCount,
      emailQueueAttentionCount,
      thisMonthKey: currentMonthKey,
      thisMonthContributionTarget,
      thisMonthContributionCollected,
      thisMonthDueTarget,
      thisMonthDueRemaining,
      thisMonthHasanInstallmentNeed,
      thisMonthHasanInstallmentCollected,
      thisMonthClearanceTotalMembers,
      thisMonthClearanceClearedMembers,
      activeBorrowers,
      thisMonthMemberClearance,
    },
    personal: {
      totalContributed: personalTotalContributed,
      approvedContributionsCount: personalApproved.length,
      pendingContributionsCount: personalPending.length,
      lastContribution,
      nextContributionDeadline,
      dueContributionMonths,
      dueContributionAmount,
      activeLoanBalance,
      activeLoanMainAmount,
      activeLoanDueAmount,
      totalRepaidPersonal,
      lastHasanInstallment,
      missedInstallmentsCount,
      missedInstallmentsAmount,
      nextLoanDeadline,
      nextOverallDeadline,
      totalProfitDistributed,
      eligibility: evaluateLoanEligibility(state, currentUser.id, now, currentUser.role),
      isShuraMember: committeeAccess.isShuraMember,
      isAccountsMember: committeeAccess.isAccountsMember,
      isBankHolderMember: committeeAccess.isBankHolderMember,
      pendingMyShuraSignatureCount,
      pendingAccountsDisbursementCount,
    },
    monthlySeries,
    leaderboard,
    storageEngine: getStorageEngine(),
  };
}

export function hydrateContributionForViewer(
  contribution: Contribution,
  viewer: PublicUser
): Contribution {
  const canDecrypt =
    viewer.role === 'admin' || viewer.role === 'manager' || viewer.id === contribution.userId;

  if (!canDecrypt) {
    return { ...contribution, decryptedDetails: undefined };
  }
  try {
    const decryptedDetails = decryptSensitiveObject<ContributionSensitiveDetails>(
      contribution.encryptedDetails
    );
    return { ...contribution, decryptedDetails };
  } catch {
    return contribution;
  }
}

export function hydrateLoanForViewer(
  loan: LoanRequest,
  viewer: PublicUser,
  state?: VaultState
): LoanRequest {
  const canDecryptSensitive = state
    ? canUserViewLoanDossier(state, viewer, loan)
    : viewer.role === 'admin' || viewer.role === 'manager' || viewer.id === loan.borrowerId;

  let decryptedSensitiveNotes: LoanSensitiveDetails | undefined;
  if (canDecryptSensitive) {
    try {
      decryptedSensitiveNotes = decryptSensitiveObject<LoanSensitiveDetails>(
        loan.encryptedSensitiveNotes
      );
    } catch {
      decryptedSensitiveNotes = undefined;
    }
  }

  const hydratedInstallments = loan.installments.map((inst) => {
    if (!inst.encryptedReceipt || !canDecryptSensitive) {
      return { ...inst, decryptedReceipt: undefined };
    }
    try {
      const decryptedReceipt = decryptSensitiveObject<RepaymentReceiptDetails>(
        inst.encryptedReceipt
      );
      return { ...inst, decryptedReceipt };
    } catch {
      return inst;
    }
  });

  const anonymizedVotes = loan.votes.map((v, idx) => {
    const isSelf = v.voterId === viewer.id;
    return {
      ...v,
      isSelf,
      voterId: isSelf ? viewer.id : `anon-${v.signatureHash.slice(0, 8)}-${idx + 1}`,
      voterName: isSelf ? 'You (Verified Member)' : `Anonymous Member #${idx + 1}`,
      voterRole: (isSelf ? v.voterRole : 'member') as UserRole,
    };
  });

  const isAdmin = viewer.role === 'admin';
  const approveCountRaw = loan.votes.filter((v) => v.decision === 'approve').length;
  const rejectCountRaw = loan.votes.filter((v) => v.decision === 'reject').length;
  // Historical/pre-existing decided loans without voteResultRevealed explicitly false are considered revealed
  const isRevealed =
    Boolean(loan.voteResultRevealed) ||
    (loan.voteResultRevealed !== false &&
      loan.status !== 'pending_vote' &&
      loan.status !== 'pending_manager_review' &&
      loan.status !== 'pending_shura_review' &&
      loan.status !== 'pending_guarantor');

  // Before reveal: everyone sees only the number of ballots cast — not the tally.
  // After reveal (or admin audit): show approve/reject counts.
  const showTally = isAdmin || isRevealed;

  const signedApplicationJson = canDecryptSensitive
    ? loan.signedApplicationJson ||
      (state
        ? buildSignedLoanApplicationJson({
            state,
            loan,
            sensitiveNotes: decryptedSensitiveNotes,
          })
        : undefined)
    : undefined;

  return {
    ...loan,
    votes: isAdmin ? anonymizedVotes : anonymizedVotes.filter((v) => v.isSelf),
    voteResultRevealed: isRevealed,
    totalVotesCast: loan.votes.length,
    approveCount: showTally ? approveCountRaw : undefined,
    rejectCount: showTally ? rejectCountRaw : undefined,
    adminVoteLedger: isAdmin
      ? loan.votes.map((v) => ({
          ...v,
          isSelf: v.voterId === viewer.id,
        }))
      : undefined,
    decryptedSensitiveNotes,
    signedApplicationJson,
    installments: hydratedInstallments,
  };
}

export function hydrateHalalProjectForViewer(
  project: HalalProject,
  viewer: PublicUser
): HalalProject {
  const anonymizedVotes = project.votes.map((v, idx) => {
    const isSelf = v.voterId === viewer.id;
    return {
      ...v,
      isSelf,
      voterId: isSelf ? viewer.id : `anon-${v.signatureHash.slice(0, 8)}-${idx + 1}`,
      voterName: isSelf ? 'You (Verified Member)' : `Anonymous Member #${idx + 1}`,
      voterRole: (isSelf ? v.voterRole : 'member') as UserRole,
    };
  });

  const isAdmin = viewer.role === 'admin';
  const yesCountRaw = project.votes.filter((v) => v.decision === 'yes').length;
  const noCountRaw = project.votes.filter((v) => v.decision === 'no').length;
  const isRevealed =
    Boolean(project.voteResultRevealed) ||
    (project.voteResultRevealed !== false && project.votingStatus !== 'open');

  return {
    ...project,
    votes: isAdmin ? anonymizedVotes : anonymizedVotes.filter((v) => v.isSelf),
    voteResultRevealed: isRevealed,
    totalVotesCast: project.votes.length,
    yesCount: isAdmin || isRevealed ? yesCountRaw : undefined,
    noCount: isAdmin || isRevealed ? noCountRaw : undefined,
    adminVoteLedger: isAdmin
      ? project.votes.map((v) => ({
          ...v,
          isSelf: v.voterId === viewer.id,
        }))
      : undefined,
  };
}

export function hydrateDecisionPollForViewer(
  poll: DecisionPoll,
  viewer: PublicUser
): DecisionPoll {
  const isAdmin = viewer.role === 'admin';
  const isRevealed = Boolean(poll.voteResultRevealed);
  const anonymizedVotes = poll.votes.map((v, idx) => {
    const isSelf = v.voterId === viewer.id;
    return {
      ...v,
      isSelf,
      voterId: isSelf ? viewer.id : `anon-${v.signatureHash.slice(0, 8)}-${idx + 1}`,
      voterName: isSelf ? 'You (Verified Member)' : `Anonymous Member #${idx + 1}`,
      voterRole: (isSelf ? v.voterRole : 'member') as UserRole,
    };
  });

  const options = poll.options.map((opt) => ({
    ...opt,
    voteCount:
      isAdmin || isRevealed
        ? poll.votes.filter((v) => v.optionId === opt.id).length
        : undefined,
  }));

  return {
    ...poll,
    options,
    votes: isAdmin ? anonymizedVotes : anonymizedVotes.filter((v) => v.isSelf),
    totalVotesCast: poll.votes.length,
    adminVoteLedger: isAdmin
      ? poll.votes.map((v) => ({
          ...v,
          isSelf: v.voterId === viewer.id,
        }))
      : undefined,
  };
}

export function buildMemberSummaries(
  state: VaultState,
  includeRegistrationDetails = false
): MemberSummary[] {
  const currentYear = new Date().getUTCFullYear();
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  return state.users.map((u) => {
    const approvedContribs = state.contributions.filter(
      (c) =>
        c.userId === u.id &&
        c.status === 'approved' &&
        isContributionOnOrAfterProjectStart(c, projectStartDate)
    );
    const totalContributed = approvedContribs.reduce((s, c) => s + c.amount, 0);
    const userLoans = state.loans.filter(
      (l) => l.borrowerId === u.id && isLoanOnOrAfterProjectStart(l, projectStartDate)
    );
    const loansThisYear = userLoans.filter(
      (l) =>
        new Date(l.requestedAt).getUTCFullYear() === currentYear &&
        l.status !== 'rejected' &&
        l.status !== 'shura_declined'
    ).length;
    const activeLoanBalance = userLoans
      .filter((l) => l.status === 'active')
      .reduce((s, l) => s + l.remainingBalance, 0);
    const hasActiveLoan = userLoans.some((l) =>
      [
        'pending_guarantor',
        'pending_manager_review',
        'pending_shura_review',
        'pending_vote',
        'approved_pending_disbursement',
        'active',
      ].includes(l.status)
    );

    let registrationDetails: UserRegistrationDetails | undefined;
    if (includeRegistrationDetails && u.encryptedRegistrationDetails) {
      try {
        registrationDetails = decryptSensitiveObject<UserRegistrationDetails>(
          u.encryptedRegistrationDetails
        );
      } catch {
        registrationDetails = undefined;
      }
    }

    let activationCredentials: MemberActivationAdminView | undefined;
    if (includeRegistrationDetails && u.activationMeta) {
      activationCredentials = {
        memberCode: u.activationMeta.memberCode || u.memberCode,
        hasActiveOtp: Boolean(u.encryptedActivationOtp),
        issuedAt: u.activationMeta.issuedAt,
        issuedByName: u.activationMeta.issuedByName,
        emailSent: Boolean(u.activationMeta.emailSent),
        emailSentAt: u.activationMeta.emailSentAt,
        emailError: u.activationMeta.emailError,
        activatedAt: u.activationMeta.activatedAt,
        agreementAcceptedAt: u.activationMeta.agreementAcceptedAt,
        failedAttempts: u.activationMeta.failedAttempts || 0,
      };
    }

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      roles: normalizeUserRoles(u.role, u.roles),
      memberCode: u.memberCode,
      status: u.status,
      joinedAt: u.joinedAt,
      phoneMasked: u.phoneMasked,
      photoUrl: u.photoUrl,
      registrationDetails,
      activationCredentials,
      totalContributed,
      approvedContributionsCount: approvedContribs.length,
      loansThisYear,
      activeLoanBalance,
      hasActiveLoan,
    };
  });
}

export function buildMemberPublicProfile(
  state: VaultState,
  targetUserId: string,
  viewer: PublicUser,
  referenceDate = new Date()
): MemberPublicProfile | null {
  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) return null;
  if (target.status !== 'active' && viewer.role !== 'admin') return null;

  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const projectStartYm = projectStartDate.slice(0, 7);

  let reg: UserRegistrationDetails | undefined;
  if (target.encryptedRegistrationDetails) {
    try {
      reg = decryptSensitiveObject<UserRegistrationDetails>(target.encryptedRegistrationDetails);
    } catch {
      reg = undefined;
    }
  }

  const allApprovedContribs = state.contributions.filter(
    (c) => c.status === 'approved' && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const totalPool = allApprovedContribs.reduce((sum, c) => sum + c.amount, 0);

  const memberContribs = state.contributions.filter(
    (c) => c.userId === target.id && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const memberApproved = memberContribs.filter((c) => c.status === 'approved');
  const memberPending = memberContribs.filter((c) => c.status === 'pending');

  const totalContributed = memberApproved.reduce((sum, c) => sum + c.amount, 0);
  const paidMonths = new Set(memberApproved.map((c) => c.billingMonth));
  const approvedMonthsCount = paidMonths.size;

  const now = referenceDate;
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const prevMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const prevMonthKey = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;

  const shiftMonthBack = (ym: string): string => {
    const [yStr, mStr] = ym.split('-');
    const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 2, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  const currentMonthPaid = paidMonths.has(currentMonthKey);
  let streak = 0;
  let cursor = currentMonthPaid
    ? currentMonthKey
    : paidMonths.has(prevMonthKey)
      ? prevMonthKey
      : '';
  while (cursor && cursor >= projectStartYm && paidMonths.has(cursor) && streak < 120) {
    streak += 1;
    cursor = shiftMonthBack(cursor);
  }

  const effectiveStartYm = computeEffectiveMemberStartMonth(
    target.joinedAt,
    projectStartYm,
    currentMonthKey
  );
  let monthsSinceJoined = 0;
  if (effectiveStartYm <= currentMonthKey) {
    const [sy, sm] = effectiveStartYm.split('-').map(Number);
    monthsSinceJoined = Math.max(
      1,
      (now.getUTCFullYear() - sy) * 12 + (now.getUTCMonth() + 1 - sm) + 1
    );
  }
  const denominator = Math.max(monthsSinceJoined, approvedMonthsCount, 1);
  const consistencyScore = Math.min(100, Math.round((approvedMonthsCount / denominator) * 100));

  const fundSharePct =
    totalPool > 0 ? Math.round((totalContributed / totalPool) * 10000) / 100 : 0;

  const totalProfitDistributed =
    Math.round(
      state.halalProjects.reduce(
        (sum, proj) =>
          sum +
          (proj.distributions || [])
            .filter((dist) => isIsoRecordOnOrAfterProjectStart(dist.distributedAt, projectStartDate))
            .reduce(
              (dSum, dist) =>
                dSum +
                dist.allocations
                  .filter((a) => a.userId === target.id)
                  .reduce((aSum, a) => aSum + a.payoutAmount, 0),
              0
            ),
        0
      ) * 100
    ) / 100;

  const memberLoans = state.loans.filter(
    (l) => l.borrowerId === target.id && isLoanOnOrAfterProjectStart(l, projectStartDate)
  );
  const takenLoans = memberLoans.filter((l) =>
    ['approved_pending_disbursement', 'active', 'repaid'].includes(l.status)
  );
  const activeLoanBalance = memberLoans
    .filter((l) => l.status === 'active')
    .reduce((sum, l) => sum + l.remainingBalance, 0);
  const totalRepaid = takenLoans.reduce((sum, l) => sum + l.totalRepaid, 0);
  const loansRepaidCount = memberLoans.filter((l) => l.status === 'repaid').length;

  const guarantorCount = state.loans.filter(
    (l) =>
      isLoanOnOrAfterProjectStart(l, projectStartDate) &&
      (l.guarantors || []).some((g) => g.memberId === target.id && g.status === 'accepted')
  ).length;

  const recentContributions = [...memberApproved]
    .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth) || b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, 12)
    .map((c) => ({
      id: c.id,
      billingMonth: c.billingMonth,
      amount: c.amount,
      channel: c.channel,
      submittedAt: c.submittedAt,
      status: 'approved' as const,
    }));

  const isAdmin = viewer.role === 'admin';
  const allActiveCommunityPosts = (state.communityPosts || []).filter(
    (post) => post.status === 'active'
  );

  const rawAuthorPosts = (state.communityPosts || []).filter(
    (post) => post.authorId === target.id && (isAdmin || post.status === 'active')
  );

  const communityPosts: CommunityPost[] = rawAuthorPosts
    .map((post) => ({
      ...post,
      authorPhotoUrl: target.photoUrl || post.authorPhotoUrl,
      authorMuted: Boolean(target.communityMuted),
      reactions: Array.isArray(post.reactions) ? post.reactions : [],
      comments: Array.isArray(post.comments)
        ? post.comments.map((c) => {
            const commentAuthor = state.users.find((u) => u.id === c.authorId);
            return {
              ...c,
              authorPhotoUrl: commentAuthor?.photoUrl || c.authorPhotoUrl,
            };
          })
        : [],
    }))
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  const activeAuthorPosts = allActiveCommunityPosts.filter((p) => p.authorId === target.id);
  const commentsCount = allActiveCommunityPosts.reduce(
    (sum, p) =>
      sum + (Array.isArray(p.comments) ? p.comments.filter((c) => c.authorId === target.id).length : 0),
    0
  );
  const reactionsReceivedCount = activeAuthorPosts.reduce(
    (sum, p) => sum + (Array.isArray(p.reactions) ? p.reactions.length : 0),
    0
  );

  return {
    id: target.id,
    name: target.name,
    memberCode: target.memberCode,
    role: target.role,
    status: target.status,
    joinedAt: target.joinedAt,
    photoUrl: reg?.photoUrl || target.photoUrl,
    isSelf: target.id === viewer.id,
    about: {
      email: target.email,
      mobile: reg?.mobile || target.phoneMasked || undefined,
      occupation: reg?.occupation || undefined,
      companyOrganization: reg?.companyOrganization || undefined,
      presentAddress: reg?.presentAddress || undefined,
      referenceMemberName: reg?.referenceMemberName || undefined,
      joinedAt: target.joinedAt,
      postsCount: activeAuthorPosts.length,
      commentsCount,
      reactionsReceivedCount,
    },
    fundSummary: {
      currency: state.fundConfig.currency,
      monthlyTarget: resolveMonthlyContributionTarget(state.fundConfig),
      totalContributed,
      approvedContributionsCount: memberApproved.length,
      pendingContributionsCount: memberPending.length,
      approvedMonthsCount,
      currentStreakMonths: streak,
      consistencyScore,
      currentMonthPaid,
      fundSharePct,
      totalProfitDistributed,
      activeLoanBalance,
      totalRepaid,
      totalLoansTakenCount: takenLoans.length,
      loansRepaidCount,
      guarantorCount,
      recentContributions,
    },
    communityPosts,
  };
}

export function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const raw = String(value);
  const safeFormula = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safeFormula)) {
    return `"${safeFormula.replace(/"/g, '""')}"`;
  }
  return safeFormula;
}

export interface SheetTabBlueprint {
  sheetName: string;
  rows: (string | number)[][];
}

export function extractGoogleSpreadsheetId(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  return /^[a-zA-Z0-9-_]{12,}$/.test(candidate) ? candidate : '';
}

export function buildGoogleSheetsBlueprint(
  state: VaultState,
  targetMonth?: string
): SheetTabBlueprint[] {
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const balanceSheet = buildMonthlySheetData(state, targetMonth);
  const approvedContribs = state.contributions.filter(
    (c) => c.status === 'approved' && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const totalContrib = approvedContribs.reduce((s, c) => s + c.amount, 0);
  const approvedLoans = state.loans.filter(
    (l) =>
      isLoanOnOrAfterProjectStart(l, projectStartDate) &&
      (l.status === 'approved_pending_disbursement' ||
        l.status === 'active' ||
        l.status === 'repaid')
  );
  const totalLoansDeducted = approvedLoans.reduce((s, l) => s + l.amount, 0);
  const totalRepaid = approvedLoans.reduce((s, l) => s + l.totalRepaid, 0);
  const centralBalance = totalContrib - totalLoansDeducted + totalRepaid;

  const balanceSheetRows: (string | number)[][] = [
    [
      'SL',
      'Member Name',
      'Member ID',
      'Phone',
      `Prev Cumul Contrib (< ${balanceSheet.month})`,
      `Prev Cumul Qard (< ${balanceSheet.month})`,
      'Prev Qard Due',
      `Curr Month Contrib (${balanceSheet.month})`,
      `Curr Month Qard (${balanceSheet.month})`,
      `Curr Month Refund Qard (${balanceSheet.month})`,
      'Closing Cumul Contrib',
      'Closing Cumul Qard',
      'Closing Qard Due',
      'Status',
    ],
    ...balanceSheet.rows.map((r) => [
      r.serialNo,
      r.name,
      r.memberCode,
      r.mobile,
      r.previousSummary.contributionAmount,
      r.previousSummary.qardHasanAmount,
      r.previousSummary.dueHasanaAmount,
      r.thisMonth.contributionAmount,
      r.thisMonth.qardHasanAmount,
      r.thisMonth.repaidAmount,
      r.thisMonthSummary.contributionAmount,
      r.thisMonthSummary.qardHasanAmount,
      r.thisMonthSummary.dueHasanaAmount,
      r.contributionStatus.toUpperCase(),
    ]),
    [
      'TOTAL',
      `${balanceSheet.rows.length} Active Members`,
      balanceSheet.month,
      balanceSheet.currency,
      balanceSheet.previousMonthSummary.contributionAmount,
      balanceSheet.previousMonthSummary.qardHasanAmount,
      balanceSheet.previousMonthSummary.dueHasanaAmount,
      balanceSheet.thisMonthOnly.contributionAmount,
      balanceSheet.thisMonthOnly.qardHasanAmount,
      balanceSheet.thisMonthRepaidAmount,
      balanceSheet.thisMonthSummary.contributionAmount,
      balanceSheet.thisMonthSummary.qardHasanAmount,
      balanceSheet.thisMonthSummary.dueHasanaAmount,
      'BALANCED',
    ],
  ];

  const summaryRows: (string | number)[][] = [
    ['Metric', 'Value', 'Notes'],
    ['Fund Name', state.fundConfig.fundName, 'Cooperative entity'],
    ['Currency', state.fundConfig.currency, 'Active ledger currency'],
    ['Project Start Date', projectStartDate, 'Anchor date from which all calculations begin'],
    ['Balance Sheet Period', balanceSheet.month, 'Active monthly sheet period synced'],
    ['Maturity Date', state.fundConfig.maturityDate, 'Pre-specified Halal investment transition date'],
    ['Max Loans Per Member / Year', state.fundConfig.maxLoansPerYear, 'Admin configurable annual quota'],
    ['Approved Contributions (+)', totalContrib, `${approvedContribs.length} approved deposits`],
    ['Approved Loans Deducted (-)', totalLoansDeducted, `${approvedLoans.length} approved/active/repaid loans`],
    ['Verified Repayments (+)', totalRepaid, 'Installments returned to fund'],
    ['Central Fund Balance (=)', centralBalance, 'Live available cooperative treasury'],
    ['Active Members', state.users.filter((u) => u.status === 'active').length, 'Eligible voters'],
    ['Last Blueprint Generated', new Date().toISOString(), 'Amanah'],
  ];

  const memberSummaries = buildMemberSummaries(state);
  const memberRows: (string | number)[][] = [
    [
      'Member Code',
      'Name',
      'Email',
      'Role',
      'Status',
      'Total Contributed',
      'Loans Used This Year',
      'Active Loan Balance',
      'Joined At',
    ],
    ...memberSummaries.map((m) => [
      m.memberCode,
      m.name,
      m.email,
      normalizeUserRoles(m.role, m.roles).join(' + '),
      m.status,
      m.totalContributed,
      m.loansThisYear,
      m.activeLoanBalance,
      m.joinedAt,
    ]),
  ];

  const contribRows: (string | number)[][] = [
    [
      'Contribution ID',
      'Member Code',
      'Member Name',
      'Billing Month',
      'Amount',
      'Channel',
      'Provider',
      'Masked Ref',
      'Status',
      'Submitted At',
      'Reviewed By',
    ],
    ...state.contributions
      .filter((c) => isContributionOnOrAfterProjectStart(c, projectStartDate))
      .map((c) => [
        c.id,
        c.memberCode,
        c.memberName,
        c.billingMonth,
        c.amount,
        c.channel.toUpperCase(),
        c.providerName,
        c.maskedReference,
        c.status,
        c.submittedAt,
        c.reviewerName || '',
      ]),
  ];

  const scopedLoans = state.loans.filter((l) => isLoanOnOrAfterProjectStart(l, projectStartDate));
  const loanRows: (string | number)[][] = [
    [
      'Loan ID',
      'Borrower Code',
      'Borrower Name',
      'Principal',
      'Installments',
      'Monthly Installment',
      'Total Repaid',
      'Remaining Balance',
      'Approvals',
      'Required Quorum',
      'Status',
      'Requested At',
    ],
    ...scopedLoans.map((l) => [
      l.id,
      l.borrowerCode,
      l.borrowerName,
      l.amount,
      l.installmentMonths,
      l.monthlyInstallment,
      l.totalRepaid,
      l.remainingBalance,
      l.votes.filter((v) => v.decision === 'approve').length,
      l.requiredApprovals,
      l.status,
      l.requestedAt,
    ]),
  ];

  const installmentRows: (string | number)[][] = [
    [
      'Loan ID',
      'Borrower',
      'Installment #',
      'Due Date',
      'Amount',
      'Paid Amount',
      'Status',
      'Provider',
      'Paid At',
    ],
    ...scopedLoans.flatMap((l) =>
      l.installments.map((inst) => [
        l.id,
        l.borrowerName,
        inst.installmentNumber,
        inst.dueDate,
        inst.amount,
        inst.paidAmount,
        inst.status,
        inst.repaymentProvider || '',
        inst.paidAt || '',
      ])
    ),
  ];

  const placementRows: (string | number)[][] = [
    [
      'Project ID',
      'Title',
      'Sector',
      'Shariah Structure',
      'Target Allocation',
      'Yes Votes',
      'No Votes',
      'Required Quorum',
      'Voting Status',
      'Project Status',
    ],
    ...state.halalProjects.map((p) => [
      p.id,
      p.title,
      p.sector,
      p.shariahStructure,
      p.targetAllocation,
      p.votes.filter((v) => v.decision === 'yes').length,
      p.votes.filter((v) => v.decision === 'no').length,
      p.requiredApprovals,
      p.votingStatus,
      p.status,
    ]),
  ];

  const notificationRows: (string | number)[][] = [
    ['Notification ID', 'Type', 'Recipient Email', 'Subject', 'Status', 'Channel', 'Created At'],
    ...state.emailNotifications.map((n) => [
      n.id,
      n.type,
      n.recipientEmail,
      n.subject,
      n.deliveryStatus,
      n.deliveryChannel,
      n.createdAt,
    ]),
  ];

  return [
    { sheetName: 'Balance_Sheet', rows: balanceSheetRows },
    { sheetName: 'Fund_Summary', rows: summaryRows },
    { sheetName: 'Members', rows: memberRows },
    { sheetName: 'Contributions', rows: contribRows },
    { sheetName: 'Loans', rows: loanRows },
    { sheetName: 'Installments', rows: installmentRows },
    { sheetName: 'Investment_Placements', rows: placementRows },
    { sheetName: 'Email_Notifications', rows: notificationRows },
  ];
}

function addUtcMonthsKeepingDay(dateStr: string, monthsToAdd: number): Date {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr) || 2026;
  const m = (Number(mStr) || 1) - 1;
  const d = Number(dStr) || 1;
  const targetMonthTotal = m + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(d, daysInTargetMonth)));
}

export function buildManagerCycleSchedule(
  state: VaultState,
  referenceDate = new Date()
): ManagerCycleSchedule {
  const cycleMonths = Math.max(
    1,
    Math.min(36, Math.round(Number(state.fundConfig.managerCycleMonths) || 3))
  );
  const rawStart = state.fundConfig.managerCycleStartDate || resolveProjectStartDate(state.fundConfig);
  const cycleStartDate = /^\d{4}-\d{2}-\d{2}$/.test(rawStart)
    ? rawStart
    : resolveProjectStartDate(state.fundConfig);

  const eligibleMembers = state.users
    .filter((u) => u.status === 'active' && !isAdminOnlyUser(u))
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt) || a.memberCode.localeCompare(b.memberCode));

  const activeDesignatedManagers = eligibleMembers
    .filter((u) => userHasRole(u, 'manager'))
    .map((u) => ({
      id: u.id,
      name: u.name,
      memberCode: u.memberCode,
      photoUrl: u.photoUrl,
    }));

  if (eligibleMembers.length === 0) {
    return {
      cycleMonths,
      cycleStartDate,
      eligibleMembersCount: 0,
      currentCycleNumber: null,
      currentSlot: null,
      nextSlot: null,
      activeDesignatedManagers,
      slots: [],
    };
  }

  const refDateOnly = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate()
    )
  );
  const startDateObj = addUtcMonthsKeepingDay(cycleStartDate, 0);

  let currentIdx = -1;
  if (refDateOnly >= startDateObj) {
    const roughMonths =
      (refDateOnly.getUTCFullYear() - startDateObj.getUTCFullYear()) * 12 +
      (refDateOnly.getUTCMonth() - startDateObj.getUTCMonth());
    let candidate = Math.max(0, Math.floor(roughMonths / cycleMonths));
    while (addUtcMonthsKeepingDay(cycleStartDate, (candidate + 1) * cycleMonths) <= refDateOnly) {
      candidate += 1;
    }
    while (candidate > 0 && addUtcMonthsKeepingDay(cycleStartDate, candidate * cycleMonths) > refDateOnly) {
      candidate -= 1;
    }
    currentIdx = candidate;
  }

  const historicalLookback = Math.min(12, Math.max(4, eligibleMembers.length));
  const upcomingTargetCount = Math.max(
    eligibleMembers.length * 2,
    (currentIdx >= 0 ? currentIdx : 0) + Math.max(eligibleMembers.length + 2, 6)
  );
  const totalSlots = Math.min(60, Math.max(eligibleMembers.length, upcomingTargetCount));
  const windowStart = Math.max(0, currentIdx - historicalLookback);

  const slots: ManagerCycleSlot[] = [];
  for (let i = windowStart; i < totalSlots; i += 1) {
    const member = eligibleMembers[i % eligibleMembers.length];
    const slotStart = addUtcMonthsKeepingDay(cycleStartDate, i * cycleMonths);
    const nextSlotStart = addUtcMonthsKeepingDay(cycleStartDate, (i + 1) * cycleMonths);
    const slotEnd = new Date(nextSlotStart.getTime() - 24 * 60 * 60 * 1000);

    const status: ManagerCycleSlot['status'] =
      currentIdx < 0
        ? i === 0
          ? 'upcoming'
          : 'upcoming'
        : i < currentIdx
          ? 'completed'
          : i === currentIdx
            ? 'current'
            : 'upcoming';

    slots.push({
      cycleNumber: i + 1,
      memberId: member.id,
      memberName: member.name,
      memberCode: member.memberCode,
      currentRole: member.role,
      joinedAt: member.joinedAt,
      photoUrl: member.photoUrl,
      startDate: slotStart.toISOString().slice(0, 10),
      endDate: slotEnd.toISOString().slice(0, 10),
      status,
    });
  }

  const currentSlot = slots.find((s) => s.status === 'current') || null;
  const nextSlot =
    currentSlot
      ? slots.find((s) => s.cycleNumber === currentSlot.cycleNumber + 1) || null
      : slots[0] || null;

  return {
    cycleMonths,
    cycleStartDate,
    eligibleMembersCount: eligibleMembers.length,
    currentCycleNumber: currentSlot ? currentSlot.cycleNumber : null,
    currentSlot,
    nextSlot,
    activeDesignatedManagers,
    slots,
  };
}

export function isSafeUploadedUrl(raw: unknown): boolean {
  const val = String(raw || '').trim();
  if (!val) return false;
  if (/^\/api\/uploads\/[a-zA-Z0-9._-]+$/.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateAndNormalizeNominees(
  rawNominees: unknown,
  options?: { requireIdentityDocs?: boolean; maxCount?: number }
): { ok: true; nominees: NomineeInfo[] } | { ok: false; error: string } {
  const maxCount =
    typeof options?.maxCount === 'number' && options.maxCount >= 1
      ? Math.trunc(options.maxCount)
      : 10;
  if (!Array.isArray(rawNominees) || rawNominees.length === 0) {
    return { ok: false, error: 'At least one nominee is required for membership registration.' };
  }
  if (rawNominees.length > maxCount) {
    return {
      ok: false,
      error:
        maxCount === 1
          ? 'Only 1 nominee is permitted during membership registration.'
          : `A maximum of ${maxCount} nominees may be registered per member.`,
    };
  }

  const normalized: NomineeInfo[] = [];
  const multiple = rawNominees.length > 1;
  let shareSum = 0;

  for (let idx = 0; idx < rawNominees.length; idx += 1) {
    const raw = (rawNominees[idx] || {}) as Record<string, unknown>;
    const label = multiple ? `Nominee #${idx + 1}` : 'Nominee';

    const name = String(raw.name || '').trim();
    const nameBn = String(raw.nameBn || '').trim() || undefined;
    const dateOfBirth = String(raw.dateOfBirth || '').trim();
    const genderRaw = String(raw.gender || '').trim().toLowerCase();
    const occupation = String(raw.occupation || '').trim();
    const relation = normalizeRelationToEnglish(String(raw.relation || '').trim());
    const nidOrBirthReg = String(raw.nidOrBirthReg || '').trim();
    const rawDocType = String(raw.identityDocType || '').trim().toLowerCase();
    const identityDocType = rawDocType === 'birth_reg' ? 'birth_reg' : 'nid';
    const identityFrontUrl = String(raw.identityFrontUrl || '').trim();
    const identityBackUrl = String(raw.identityBackUrl || '').trim();
    const mobile = String(raw.mobile || '').trim();
    const rawAddrDetails =
      raw.addressDetails && typeof raw.addressDetails === 'object'
        ? (raw.addressDetails as Record<string, unknown>)
        : null;
    const normalizedAddressDetails: StructuredBdAddress | undefined = rawAddrDetails
      ? (() => {
          const cleaned: StructuredBdAddress = {
            careOf: String(rawAddrDetails.careOf || '').trim(),
            villageRoadHouse: String(rawAddrDetails.villageRoadHouse || '').trim(),
            division: String(rawAddrDetails.division || '').trim(),
            district: String(rawAddrDetails.district || '').trim(),
            upazila: String(rawAddrDetails.upazila || '').trim(),
            postOffice: String(rawAddrDetails.postOffice || '').trim(),
            postCode: String(rawAddrDetails.postCode || '').trim(),
          };
          return Object.values(cleaned).some(Boolean) ? cleaned : undefined;
        })()
      : undefined;
    const address =
      String(raw.address || '').trim() ||
      (normalizedAddressDetails ? formatBdAddress(normalizedAddressDetails) : '');
    const photoUrl = String(raw.photoUrl || '').trim();

    if (!name) {
      return { ok: false, error: `${label}: Nominee name is required.` };
    }
    if (containsBanglaScript(name)) {
      return { ok: false, error: `${label}: Nominee Name (English) must be entered in English only.` };
    }
    if (nameBn && !isValidBanglaName(nameBn)) {
      return { ok: false, error: `${label}: Nominee Name (Bangla) must be entered in Bangla script.` };
    }
    if (!dateOfBirth) {
      return { ok: false, error: `${label}: Date of birth is required.` };
    }
    if (genderRaw !== 'male' && genderRaw !== 'female' && genderRaw !== 'other') {
      return { ok: false, error: `${label}: Gender must be Male, Female, or Other.` };
    }
    const gender = genderRaw as NomineeGender;

    if (!occupation) {
      return { ok: false, error: `${label}: Occupation is required.` };
    }
    if (containsBanglaScript(occupation)) {
      return { ok: false, error: `${label}: Occupation must be entered in English only.` };
    }
    if (!relation) {
      return { ok: false, error: `${label}: Relation to applicant is required.` };
    }
    if (containsBanglaScript(relation)) {
      return { ok: false, error: `${label}: Relation must be entered in English only.` };
    }
    if (!nidOrBirthReg) {
      return { ok: false, error: `${label}: NID or Birth Registration number is required.` };
    }
    if (containsBanglaScript(nidOrBirthReg)) {
      return { ok: false, error: `${label}: NID or Birth Registration number must be entered in English only.` };
    }
    if (mobile && containsBanglaScript(mobile)) {
      return { ok: false, error: `${label}: Mobile number must be entered in English only.` };
    }
    if (!address) {
      return { ok: false, error: `${label}: Address is required.` };
    }
    if (
      containsBanglaScript(address) ||
      (normalizedAddressDetails &&
        Object.values(normalizedAddressDetails).some((v) => v && containsBanglaScript(v)))
    ) {
      return { ok: false, error: `${label}: Address must be entered in English only.` };
    }
    if (photoUrl && !isSafeUploadedUrl(photoUrl)) {
      return { ok: false, error: `${label}: Invalid nominee photo URL.` };
    }
    if (gender !== 'female' && !photoUrl) {
      return {
        ok: false,
        error: `${label}: Nominee photo is required unless the nominee is female.`,
      };
    }

    if (identityFrontUrl && !isSafeUploadedUrl(identityFrontUrl)) {
      return { ok: false, error: `${label}: Invalid identity document front side URL.` };
    }
    if (identityBackUrl && !isSafeUploadedUrl(identityBackUrl)) {
      return { ok: false, error: `${label}: Invalid identity document back side URL.` };
    }

    const shouldValidateIdentityDocs =
      Boolean(options?.requireIdentityDocs) ||
      raw.identityDocType !== undefined ||
      Boolean(identityFrontUrl) ||
      Boolean(identityBackUrl);

    if (shouldValidateIdentityDocs) {
      if (!identityFrontUrl) {
        return {
          ok: false,
          error:
            identityDocType === 'birth_reg'
              ? `${label}: Front copy of Birth Registration certificate (max 2 MB) is required.`
              : `${label}: Front side of National ID (NID) (max 2 MB) is required.`,
        };
      }
      if (identityDocType === 'nid' && !identityBackUrl) {
        return {
          ok: false,
          error: `${label}: Back side of National ID (NID) (max 2 MB) is required.`,
        };
      }
    }

    let sharePercentage = 100;
    if (multiple) {
      const parsedShare = Number(raw.sharePercentage);
      if (!Number.isFinite(parsedShare) || parsedShare <= 0 || parsedShare > 100) {
        return {
          ok: false,
          error: `${label}: Share percentage must be between 0.01% and 100% when registering multiple nominees.`,
        };
      }
      sharePercentage = Math.round(parsedShare * 100) / 100;
      shareSum += sharePercentage;
    } else {
      const hasExplicitShare =
        raw.sharePercentage !== undefined &&
        raw.sharePercentage !== null &&
        String(raw.sharePercentage).trim() !== '';
      if (hasExplicitShare) {
        const parsedShare = Number(raw.sharePercentage);
        if (!Number.isFinite(parsedShare) || Math.abs(parsedShare - 100) > 0.01) {
          return {
            ok: false,
            error: 'A single nominee must receive a 100% share.',
          };
        }
      }
      shareSum = 100;
    }

    normalized.push({
      name,
      nameBn,
      dateOfBirth,
      gender,
      occupation,
      relation,
      sharePercentage,
      nidOrBirthReg,
      ...(shouldValidateIdentityDocs || identityFrontUrl || identityBackUrl
        ? {
            identityDocType,
            identityFrontUrl: identityFrontUrl || undefined,
            identityBackUrl: identityBackUrl || undefined,
          }
        : {}),
      mobile: mobile || undefined,
      address,
      ...(normalizedAddressDetails ? { addressDetails: normalizedAddressDetails } : {}),
      photoUrl: photoUrl || undefined,
    });
  }

  if (multiple && Math.abs(shareSum - 100) > 0.05) {
    return {
      ok: false,
      error: `Total nominee share percentage must equal 100% (currently ${Math.round(shareSum * 100) / 100}%).`,
    };
  }

  return { ok: true, nominees: normalized };
}

export function buildMonthlySheetData(
  state: VaultState,
  requestedMonth?: string,
  referenceDate = new Date()
): MonthlySheetData {
  const round2 = (n: number): number => Math.round(n * 100) / 100;
  const shiftYm = (ym: string, deltaMonths: number): string => {
    const match = ym.match(/^(\d{4})-(\d{2})$/);
    if (!match) return ym;
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const projectStartYm = projectStartDate.slice(0, 7);

  const now = referenceDate;
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const defaultSheetMonth =
    currentMonthKey >= projectStartYm ? currentMonthKey : projectStartYm;
  const month =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth.trim())
      ? requestedMonth.trim()
      : defaultSheetMonth;
  const previousMonth = shiftYm(month, -1);
  const nextMonth = shiftYm(month, 1);

  const monthlyTarget = resolveMonthlyContributionTarget(state.fundConfig, month, referenceDate);
  const scopedContributions = state.contributions.filter((c) =>
    isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const approvedContribs = scopedContributions.filter((c) => c.status === 'approved');
  const pendingContribs = scopedContributions.filter((c) => c.status === 'pending');

  const scopedLoans = state.loans.filter((l) =>
    isLoanOnOrAfterProjectStart(l, projectStartDate)
  );
  const disbursedLoans = scopedLoans.filter(
    (l) => l.status === 'active' || l.status === 'repaid'
  );

  const getLoanMonth = (loan: LoanRequest): string =>
    (loan.disbursedAt || loan.approvedAt || loan.requestedAt || '').slice(0, 7);

  const getInstallmentPaidMonth = (
    inst: NonNullable<LoanRequest['installments']>[number],
    loan: LoanRequest
  ): string => (inst.paidAt || loan.completedAt || getLoanMonth(loan) || '').slice(0, 7);

  const getPaidBeforeMonth = (loan: LoanRequest, targetMonth: string): number => {
    let repaid = 0;
    for (const inst of loan.installments || []) {
      if (inst.status === 'paid') {
        const paidMonth = getInstallmentPaidMonth(inst, loan);
        if (!paidMonth || paidMonth < targetMonth) {
          repaid += inst.paidAmount || inst.amount || 0;
        }
      }
    }
    return round2(repaid);
  };

  const getPaidThroughMonth = (loan: LoanRequest, targetMonth: string): number => {
    let repaid = 0;
    for (const inst of loan.installments || []) {
      if (inst.status === 'paid') {
        const paidMonth = getInstallmentPaidMonth(inst, loan);
        if (!paidMonth || paidMonth <= targetMonth) {
          repaid += inst.paidAmount || inst.amount || 0;
        }
      }
    }
    return round2(repaid);
  };

  // Collect all relevant months from projectStartYm onward so users can browse cleanly
  const monthSet = new Set<string>([
    projectStartYm,
    defaultSheetMonth,
    shiftYm(defaultSheetMonth, 1),
    month,
    nextMonth,
  ]);
  for (const c of scopedContributions) {
    if (/^\d{4}-\d{2}$/.test(c.billingMonth)) {
      monthSet.add(c.billingMonth);
    }
  }
  for (const l of disbursedLoans) {
    const lm = getLoanMonth(l);
    if (/^\d{4}-\d{2}$/.test(lm) && lm >= projectStartYm) {
      monthSet.add(lm);
    }
    for (const inst of l.installments || []) {
      const pm = (inst.paidAt || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(pm) && pm >= projectStartYm) {
        monthSet.add(pm);
      }
    }
  }
  const availableMonths = Array.from(monthSet)
    .filter((m) => m >= projectStartYm || m === month)
    .sort((a, b) => b.localeCompare(a));

  // Contributing active members (non-admin-only), sorted by memberCode ascending
  const activeMembers = state.users
    .filter((u) => u.status === 'active' && !isAdminOnlyUser(u))
    .sort((a, b) => a.memberCode.localeCompare(b.memberCode));

  const rows: MonthlySheetMemberRow[] = activeMembers.map((member, index) => {
    let reg: UserRegistrationDetails | undefined;
    if (member.encryptedRegistrationDetails) {
      try {
        reg = decryptSensitiveObject<UserRegistrationDetails>(member.encryptedRegistrationDetails);
      } catch {
        reg = undefined;
      }
    }
    const mobile = reg?.mobile || member.phoneMasked || '—';

    const memberApprovedContribs = approvedContribs.filter((c) => c.userId === member.id);
    const prevApprovedAmt = memberApprovedContribs
      .filter((c) => c.billingMonth < month)
      .reduce((sum, c) => sum + c.amount, 0);

    const memberMonthContribs = scopedContributions.filter(
      (c) => c.userId === member.id && c.billingMonth === month
    );
    const approvedAmt = memberMonthContribs
      .filter((c) => c.status === 'approved')
      .reduce((sum, c) => sum + c.amount, 0);
    const pendingAmt = memberMonthContribs
      .filter((c) => c.status === 'pending')
      .reduce((sum, c) => sum + c.amount, 0);

    let contributionStatus: MonthlySheetMemberRow['contributionStatus'] = 'due';
    if (month < projectStartYm) {
      contributionStatus = approvedAmt > 0 ? 'paid' : 'due';
    } else if (approvedAmt >= monthlyTarget) {
      contributionStatus = 'paid';
    } else if (approvedAmt > 0) {
      contributionStatus = 'partial';
    } else if (pendingAmt > 0) {
      contributionStatus = 'pending';
    }

    let overallContributionDueMonths = 0;
    let overallContributionDueAmount = 0;
    const effectiveStartYm = computeEffectiveMemberStartMonth(
      member.joinedAt,
      projectStartYm,
      month
    );
    if (effectiveStartYm <= month) {
      const billingMonths = listBillingMonthsBetween(effectiveStartYm, month);
      for (const ym of billingMonths) {
        const ymTarget = resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate);
        const ymPaid = memberApprovedContribs
          .filter((c) => c.billingMonth === ym)
          .reduce((sum, c) => sum + c.amount, 0);
        if (ymPaid < ymTarget) {
          overallContributionDueMonths += 1;
          overallContributionDueAmount += round2(ymTarget - ymPaid);
        }
      }
    }

    // Loans for this member disbursed on or before `month`
    const memberLoansUpToMonth = disbursedLoans.filter((l) => {
      if (l.borrowerId !== member.id) return false;
      const lm = getLoanMonth(l);
      return lm ? lm <= month : true;
    });

    let activeLoanForMonth: LoanRequest | undefined;
    let prevQardHasan = 0;
    let prevDueHasana = 0;
    let thisMonthQardHasan = 0;
    let thisMonthRepaid = 0;
    let totalDueAsOfMonth = 0;
    let installmentDueThisMonth = 0;
    let thisMonthInstTarget = 0;
    let thisMonthInstPaid = 0;
    let thisMonthInstUnpaid = 0;
    let thisMonthInstPending = false;
    let overallQardDueMonths = 0;

    for (const loan of memberLoansUpToMonth) {
      const lm = getLoanMonth(loan);
      const isPriorLoan = !lm || lm < month;
      const paidBefore = isPriorLoan ? getPaidBeforeMonth(loan, month) : 0;
      const paidThrough = getPaidThroughMonth(loan, month);

      const openingRemaining = isPriorLoan ? Math.max(0, round2(loan.amount - paidBefore)) : 0;
      const closingRemaining = Math.max(0, round2(loan.amount - paidThrough));

      if (isPriorLoan) {
        prevQardHasan += loan.amount;
        prevDueHasana += openingRemaining;
        thisMonthRepaid += Math.max(0, round2(openingRemaining - closingRemaining));
      } else {
        thisMonthQardHasan += loan.amount;
        thisMonthRepaid += Math.max(0, round2(loan.amount - closingRemaining));
      }

      if (closingRemaining > 0) {
        totalDueAsOfMonth += closingRemaining;
        if (!activeLoanForMonth) {
          activeLoanForMonth = loan;
        }
      } else {
        const completedMonth = (loan.completedAt || '').slice(0, 7);
        if (completedMonth === month && !activeLoanForMonth) {
          activeLoanForMonth = loan;
        }
      }

      for (const inst of loan.installments || []) {
        const dueYm = (inst.dueDate || '').slice(0, 7);
        const paidMonth = getInstallmentPaidMonth(inst, loan);
        const isPaidByMonth = inst.status === 'paid' && (!paidMonth || paidMonth <= month);
        const partialPaid =
          !isPaidByMonth && (inst.paidAmount || 0) > 0 && (!paidMonth || paidMonth <= month)
            ? inst.paidAmount || 0
            : 0;
        const remainingForInst = isPaidByMonth
          ? 0
          : Math.max(0, round2((inst.amount || 0) - partialPaid));

        if (dueYm && dueYm <= month && !isPaidByMonth) {
          installmentDueThisMonth += remainingForInst;
          overallQardDueMonths += 1;
        }

        if (dueYm === month) {
          thisMonthInstTarget += inst.amount || 0;
          if (isPaidByMonth) {
            thisMonthInstPaid += inst.paidAmount || inst.amount || 0;
          } else {
            thisMonthInstUnpaid += remainingForInst;
            thisMonthInstPaid += partialPaid;
            if (inst.status === 'pending_verification') {
              thisMonthInstPending = true;
            }
          }
        }
      }
    }

    const hasQardHasan = Boolean(activeLoanForMonth);
    const qardHasanAmount = activeLoanForMonth ? activeLoanForMonth.amount : 0;

    const prevContribRounded = round2(prevApprovedAmt);
    const thisContribRounded = round2(approvedAmt);
    const closingContribRounded = round2(prevContribRounded + thisContribRounded);

    const prevQardRounded = round2(prevQardHasan);
    const thisQardRounded = round2(thisMonthQardHasan);
    const closingQardRounded = round2(prevQardRounded + thisQardRounded);

    const prevDueRounded = round2(prevDueHasana);
    const closingDueRounded = round2(totalDueAsOfMonth);
    const dueChangeRounded = round2(closingDueRounded - prevDueRounded);
    const repaidRounded = round2(thisMonthRepaid);

    let thisMonthInstallmentStatus: NonNullable<
      MonthlySheetMemberRow['thisMonthInstallmentStatus']
    > = 'none';
    let finalInstTarget = round2(thisMonthInstTarget);
    let finalInstPaid = round2(thisMonthInstPaid);
    let finalInstDue = round2(thisMonthInstUnpaid);

    if (thisMonthInstTarget > 0) {
      if (thisMonthInstUnpaid <= 0.005) {
        thisMonthInstallmentStatus = 'paid';
      } else if (thisMonthInstPending) {
        thisMonthInstallmentStatus = 'pending';
      } else if (thisMonthInstPaid > 0) {
        thisMonthInstallmentStatus = 'partial';
      } else {
        thisMonthInstallmentStatus = 'due';
      }
    } else if (installmentDueThisMonth > 0) {
      thisMonthInstallmentStatus = 'due';
      finalInstTarget = round2(installmentDueThisMonth);
      finalInstDue = round2(installmentDueThisMonth);
      finalInstPaid = repaidRounded;
    } else if (repaidRounded > 0) {
      thisMonthInstallmentStatus = 'paid';
      finalInstTarget = repaidRounded;
      finalInstPaid = repaidRounded;
      finalInstDue = 0;
    }

    const netAmanahBalance = round2(closingContribRounded - closingDueRounded);

    return {
      serialNo: index + 1,
      userId: member.id,
      name: member.name,
      memberCode: member.memberCode,
      photoUrl: reg?.photoUrl || member.photoUrl || undefined,
      role: member.role,
      mobile,
      email: member.email,
      contributionStatus,
      contributionAmount: thisContribRounded,
      contributionPendingAmount: round2(pendingAmt),
      contributionTarget: monthlyTarget,
      hasQardHasan,
      qardHasanAmount: round2(qardHasanAmount),
      activeLoanId: activeLoanForMonth?.id,
      dueHasanaAmount: closingDueRounded,
      installmentDueThisMonth: round2(installmentDueThisMonth),
      thisMonthInstallmentStatus,
      thisMonthInstallmentTarget: finalInstTarget,
      thisMonthInstallmentPaid: finalInstPaid,
      thisMonthInstallmentDue: finalInstDue,
      overallQardDueMonths,
      overallContributionDueMonths,
      overallContributionDueAmount: round2(overallContributionDueAmount),
      netAmanahBalance,
      previousSummary: {
        contributionAmount: prevContribRounded,
        qardHasanAmount: prevQardRounded,
        dueHasanaAmount: prevDueRounded,
      },
      thisMonth: {
        contributionAmount: thisContribRounded,
        qardHasanAmount: thisQardRounded,
        dueHasanaAmount: dueChangeRounded,
        repaidAmount: repaidRounded,
        dueChangeAmount: dueChangeRounded,
      },
      thisMonthSummary: {
        contributionAmount: closingContribRounded,
        qardHasanAmount: closingQardRounded,
        dueHasanaAmount: closingDueRounded,
      },
    };
  });

  // Previous month cumulative summary (strictly < month)
  const prevContributionAmount = approvedContribs
    .filter((c) => c.billingMonth < month)
    .reduce((sum, c) => sum + c.amount, 0);

  const thisMonthContributionAmount = approvedContribs
    .filter((c) => c.billingMonth === month)
    .reduce((sum, c) => sum + c.amount, 0);

  let prevQardHasanAmount = 0;
  let thisMonthQardHasanAmount = 0;
  let prevDueHasanaAmount = 0;
  let endOfMonthDueHasanaAmount = 0;
  let totalRepaidInMonth = 0;

  for (const loan of disbursedLoans) {
    const lm = getLoanMonth(loan);
    const isPriorLoan = !lm || lm < month;
    const isThisMonthLoan = lm === month;

    if (isPriorLoan) {
      prevQardHasanAmount += loan.amount;
    } else if (isThisMonthLoan) {
      thisMonthQardHasanAmount += loan.amount;
    }

    if (isPriorLoan) {
      const paidBeforeMonth = getPaidBeforeMonth(loan, month);
      const openingRemaining = Math.max(0, round2(loan.amount - paidBeforeMonth));
      prevDueHasanaAmount += openingRemaining;

      const paidThrough = getPaidThroughMonth(loan, month);
      const closingRemaining = Math.max(0, round2(loan.amount - paidThrough));
      endOfMonthDueHasanaAmount += closingRemaining;
      totalRepaidInMonth += Math.max(0, round2(openingRemaining - closingRemaining));
    } else if (isThisMonthLoan) {
      const paidThrough = getPaidThroughMonth(loan, month);
      const closingRemaining = Math.max(0, round2(loan.amount - paidThrough));
      endOfMonthDueHasanaAmount += closingRemaining;
      totalRepaidInMonth += Math.max(0, round2(loan.amount - closingRemaining));
    }
  }

  // All-time fund totals from project start date matching DashboardOverview
  const fundHeight = approvedContribs.reduce((sum, c) => sum + c.amount, 0);
  const totalQardHasan = disbursedLoans.reduce((sum, l) => sum + l.amount, 0);
  const totalDueHasana = scopedLoans
    .filter((l) => l.status === 'active')
    .reduce((sum, l) => sum + l.remainingBalance, 0);

  // Include pending contributions in nothing misleading — keep all figures strictly verified
  void pendingContribs;

  return {
    month,
    previousMonth,
    nextMonth,
    currency: state.fundConfig.currency,
    monthlyTarget,
    availableMonths,
    previousMonthSummary: {
      contributionAmount: round2(prevContributionAmount),
      qardHasanAmount: round2(prevQardHasanAmount),
      dueHasanaAmount: round2(prevDueHasanaAmount),
    },
    thisMonthOnly: {
      contributionAmount: round2(thisMonthContributionAmount),
      qardHasanAmount: round2(thisMonthQardHasanAmount),
      dueHasanaAmount: round2(endOfMonthDueHasanaAmount - prevDueHasanaAmount),
    },
    thisMonthRepaidAmount: round2(totalRepaidInMonth),
    thisMonthSummary: {
      contributionAmount: round2(prevContributionAmount + thisMonthContributionAmount),
      qardHasanAmount: round2(prevQardHasanAmount + thisMonthQardHasanAmount),
      dueHasanaAmount: round2(endOfMonthDueHasanaAmount),
    },
    fundSummary: {
      fundHeight: round2(fundHeight),
      totalQardHasan: round2(totalQardHasan),
      totalDueHasana: round2(totalDueHasana),
    },
    rows,
  };
}

export function extractPreviousProfileValues(
  requestedChanges: ProfileChangePayload,
  member: Pick<StoredUser, 'name' | 'email' | 'photoUrl'>,
  regDetails?: UserRegistrationDetails
): ProfileChangePayload {
  const prev: ProfileChangePayload = {};

  if (requestedChanges.name !== undefined) prev.name = member.name || '';
  if (requestedChanges.nameBn !== undefined) prev.nameBn = regDetails?.nameBn || '';
  if (requestedChanges.email !== undefined) prev.email = member.email || '';
  if (requestedChanges.secondaryEmail !== undefined) {
    prev.secondaryEmail = regDetails?.secondaryEmail || '';
  }
  if (requestedChanges.fatherName !== undefined) prev.fatherName = regDetails?.fatherName || '';
  if (requestedChanges.fatherNameBn !== undefined) prev.fatherNameBn = regDetails?.fatherNameBn || '';
  if (requestedChanges.motherName !== undefined) prev.motherName = regDetails?.motherName || '';
  if (requestedChanges.motherNameBn !== undefined) prev.motherNameBn = regDetails?.motherNameBn || '';
  if (requestedChanges.gender !== undefined && regDetails?.gender) prev.gender = regDetails.gender;
  if (requestedChanges.maritalStatus !== undefined && regDetails?.maritalStatus) {
    prev.maritalStatus = regDetails.maritalStatus;
  }
  if (requestedChanges.spouseName !== undefined) prev.spouseName = regDetails?.spouseName || '';
  if (requestedChanges.spouseNameBn !== undefined) prev.spouseNameBn = regDetails?.spouseNameBn || '';
  if (requestedChanges.dateOfBirth !== undefined) prev.dateOfBirth = regDetails?.dateOfBirth || '';
  if (requestedChanges.referenceMemberName !== undefined) {
    prev.referenceMemberName = regDetails?.referenceMemberName || '';
  }
  if (requestedChanges.mobile !== undefined) prev.mobile = regDetails?.mobile || '';
  if (requestedChanges.occupation !== undefined) prev.occupation = regDetails?.occupation || '';
  if (requestedChanges.companyOrganization !== undefined) {
    prev.companyOrganization = regDetails?.companyOrganization || '';
  }
  if (requestedChanges.nid !== undefined) prev.nid = regDetails?.nid || '';
  if (requestedChanges.presentAddress !== undefined) {
    prev.presentAddress = regDetails?.presentAddress || '';
  }
  if (requestedChanges.permanentAddress !== undefined) {
    prev.permanentAddress = regDetails?.permanentAddress || '';
  }
  if (requestedChanges.presentAddressDetails !== undefined && regDetails?.presentAddressDetails) {
    prev.presentAddressDetails = regDetails.presentAddressDetails;
  }
  if (requestedChanges.permanentAddressDetails !== undefined && regDetails?.permanentAddressDetails) {
    prev.permanentAddressDetails = regDetails.permanentAddressDetails;
  }
  if (requestedChanges.socialMedia !== undefined) {
    prev.socialMedia = regDetails?.socialMedia || {};
  }
  if (requestedChanges.primaryBankInfo !== undefined) {
    prev.primaryBankInfo = regDetails?.primaryBankInfo;
  }
  if (requestedChanges.photoUrl !== undefined) {
    prev.photoUrl = regDetails?.photoUrl || member.photoUrl || '';
  }
  if (requestedChanges.nidFrontUrl !== undefined) {
    prev.nidFrontUrl = regDetails?.nidFrontUrl || '';
  }
  if (requestedChanges.nidBackUrl !== undefined) {
    prev.nidBackUrl = regDetails?.nidBackUrl || '';
  }
  if (requestedChanges.signatureUrl !== undefined) {
    prev.signatureUrl = regDetails?.signatureUrl || '';
  }
  if (requestedChanges.nominees !== undefined) {
    prev.nominees = regDetails?.nominees || [];
  }

  return prev;
}

export function hydrateProfileChangeRequestsForViewer(
  state: VaultState,
  viewer: { id: string; role: UserRole }
): ProfileChangeRequest[] {
  const isAdmin = viewer.role === 'admin';
  return (state.profileChangeRequests || [])
    .filter((r) => (isAdmin ? true : r.userId === viewer.id))
    .map((req) => {
      if (req.previousValues || req.status !== 'pending') {
        return req;
      }
      const member = state.users.find((u) => u.id === req.userId);
      if (!member) return req;
      let regDetails: UserRegistrationDetails | undefined;
      if (member.encryptedRegistrationDetails) {
        try {
          regDetails = decryptSensitiveObject<UserRegistrationDetails>(
            member.encryptedRegistrationDetails
          );
        } catch {
          regDetails = undefined;
        }
      }
      return {
        ...req,
        previousValues: extractPreviousProfileValues(req.requestedChanges, member, regDetails),
      };
    });
}

function safeDecodeToken(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function resolveMemberApprovalDate(
  state: VaultState,
  user: StoredUser,
  reg?: UserRegistrationDetails
): string | null {
  if (user.status === 'pending_approval') {
    return null;
  }

  if (user.activationMeta?.issuedAt) {
    return user.activationMeta.issuedAt;
  }

  const matchingAudit = (state.auditLogs || []).find(
    (entry) =>
      entry.resourceId === user.id &&
      (entry.action === 'MEMBER_ACTIVATION_CODES_ISSUED' ||
        entry.action === 'MEMBER_SIGNUP_APPROVED' ||
        entry.action === 'BOOTSTRAP_ADMIN_CREATED')
  );
  if (matchingAudit?.timestamp) {
    return matchingAudit.timestamp;
  }

  if (reg?.digitalAgreement?.activatedAt) {
    return reg.digitalAgreement.activatedAt;
  }

  return user.joinedAt || null;
}

/**
 * Resolves a public QR verification token (Digital Agreement ID, Member ID, or deterministic fallback seal ID)
 * to non-sensitive membership verification metadata suitable for public display.
 */
export function verifyDigitalAgreementByToken(
  state: VaultState,
  rawToken: string
): PublicAgreementVerification | null {
  const cleaned = safeDecodeToken(String(rawToken || '')).trim();
  if (!cleaned || cleaned.length > 128) {
    return null;
  }

  const needle = cleaned.toUpperCase();
  const projectHeading = state.fundConfig?.fundName?.trim() || 'Amanah Cooperative';

  for (const user of state.users || []) {
    let reg: UserRegistrationDetails | undefined;
    if (user.encryptedRegistrationDetails) {
      try {
        reg = decryptSensitiveObject<UserRegistrationDetails>(user.encryptedRegistrationDetails);
      } catch {
        reg = undefined;
      }
    }

    const effectiveMemberCode = (user.activationMeta?.memberCode || user.memberCode || '').trim();
    const hasAssignedMemberCode =
      Boolean(effectiveMemberCode) && effectiveMemberCode.toUpperCase() !== 'PENDING';

    const candidates = new Set<string>();
    if (hasAssignedMemberCode) {
      candidates.add(effectiveMemberCode.toUpperCase());
    }
    if (user.memberCode && user.memberCode.trim().toUpperCase() !== 'PENDING') {
      candidates.add(user.memberCode.trim().toUpperCase());
    }
    if (reg?.digitalAgreement?.agreementId) {
      candidates.add(reg.digitalAgreement.agreementId.trim().toUpperCase());
    }

    if (reg) {
      candidates.add(
        computeAgreementFallbackId({
          applicantName: user.name,
          memberCode: user.memberCode,
          submittedAt: user.joinedAt,
          fundName: projectHeading,
          signedAt: reg.digitalAgreement?.signedAt,
        }).toUpperCase()
      );
      candidates.add(
        computeAgreementFallbackId({
          applicantName: user.name,
          memberCode: user.memberCode,
          submittedAt: user.joinedAt,
          fundName: 'Amanah Cooperative',
          signedAt: reg.digitalAgreement?.signedAt,
        }).toUpperCase()
      );
    }

    if (!candidates.has(needle)) {
      continue;
    }

    const approvalDate = resolveMemberApprovalDate(state, user, reg);
    const activationDate =
      user.status === 'active' || user.status === 'suspended'
        ? user.activationMeta?.activatedAt ||
          reg?.digitalAgreement?.activatedAt ||
          (user.status === 'active' ? approvalDate || user.joinedAt : null)
        : null;
    const verified =
      user.status === 'active' ||
      (user.status === 'suspended' &&
        Boolean(user.activationMeta?.activatedAt || reg?.digitalAgreement?.activatedAt));
    const active = user.status === 'active';

    return {
      found: true,
      projectHeading,
      name: user.name,
      ...(reg?.nameBn ? { nameBn: reg.nameBn } : {}),
      memberCode: hasAssignedMemberCode ? effectiveMemberCode : 'Pending',
      ...(reg?.digitalAgreement?.agreementId
        ? { agreementId: reg.digitalAgreement.agreementId }
        : {}),
      joiningDate: user.joinedAt,
      approvalDate,
      activationDate,
      verified,
      active,
      status: user.status,
    };
  }

  return null;
}

export function calculateCommitteeEndDate(startDateYmd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateYmd)) {
    throw new Error('Start date must use YYYY-MM-DD format.');
  }
  const anniversary = addUtcMonthsKeepingDay(startDateYmd, 12);
  const endObj = new Date(anniversary.getTime() - 24 * 60 * 60 * 1000);
  return endObj.toISOString().slice(0, 10);
}

function addUtcDaysYmd(ymd: string, days: number): string {
  const base = Date.parse(`${ymd}T00:00:00Z`);
  if (!Number.isFinite(base)) {
    return new Date().toISOString().slice(0, 10);
  }
  return new Date(base + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function toCommitteeEligibleMember(u: StoredUser): CommitteeEligibleMember {
  const roles = normalizeUserRoles(u.role, u.roles);
  return {
    id: u.id,
    name: u.name,
    memberCode: u.memberCode,
    role: roles[0] || u.role,
    roles,
    ...(u.photoUrl ? { photoUrl: u.photoUrl } : {}),
    joinedAt: u.joinedAt,
  };
}

function resolveCommitteeSeats(
  state: VaultState,
  memberIdsRaw: unknown,
  key: CommitteeKey,
  nowIso: string,
  previousSeats: CommitteeMemberSeat[] = []
): CommitteeMemberSeat[] {
  if (memberIdsRaw === undefined || memberIdsRaw === null) {
    return [];
  }
  if (!Array.isArray(memberIdsRaw)) {
    throw new Error(`Invalid member list provided for ${key}.`);
  }

  const limit = COMMITTEE_SEAT_LIMITS[key];
  const cleanedIds = memberIdsRaw
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter(Boolean);

  if (cleanedIds.length > limit) {
    throw new Error(
      `Seat limit exceeded for ${key}: maximum ${limit} general members allowed.`
    );
  }

  const seen = new Set<string>();
  for (const id of cleanedIds) {
    if (seen.has(id)) {
      throw new Error(`Duplicate member selected in ${key} committee.`);
    }
    seen.add(id);
  }

  const prevAssignedAtById = new Map(previousSeats.map((s) => [s.memberId, s.assignedAt]));
  const userById = new Map((state.users || []).map((u) => [u.id, u]));

  const seats: CommitteeMemberSeat[] = [];
  for (const memberId of cleanedIds) {
    const user = userById.get(memberId);
    if (!user || user.status !== 'active') {
      throw new Error(`Selected member (${memberId}) is not an active account.`);
    }
    if (!userHasRole(user, 'member')) {
      throw new Error(
        `${user.name} must hold the General Member role to serve on a cooperative committee.`
      );
    }
    const roles = normalizeUserRoles(user.role, user.roles);
    seats.push({
      memberId: user.id,
      memberName: user.name,
      memberCode: user.memberCode,
      ...(user.photoUrl ? { photoUrl: user.photoUrl } : {}),
      role: user.role,
      roles,
      assignedAt: prevAssignedAtById.get(user.id) || nowIso,
    });
  }
  return seats;
}

function hydrateActiveTermSnapshots(state: VaultState, term: CommitteeTerm): CommitteeTerm {
  const userById = new Map((state.users || []).map((u) => [u.id, u]));
  const refreshSeat = (seat: CommitteeMemberSeat): CommitteeMemberSeat => {
    const liveUser = userById.get(seat.memberId);
    if (!liveUser) return seat;
    return {
      ...seat,
      memberName: liveUser.name,
      memberCode: liveUser.memberCode,
      photoUrl: liveUser.photoUrl,
      role: liveUser.role,
      roles: normalizeUserRoles(liveUser.role, liveUser.roles),
    };
  };

  return {
    ...term,
    shuraMembers: (term.shuraMembers || []).map(refreshSeat),
    accountsMembers: (term.accountsMembers || []).map(refreshSeat),
    bankHolderMembers: (term.bankHolderMembers || []).map(refreshSeat),
  };
}

export function buildCommitteesOverview(
  state: VaultState,
  referenceDate = new Date()
): CommitteesOverviewPayload {
  const activeUsers = (state.users || [])
    .filter((u) => u.status === 'active')
    .sort((a, b) => a.memberCode.localeCompare(b.memberCode) || a.name.localeCompare(b.name));

  const eligibleMembers = activeUsers
    .filter((u) => userHasRole(u, 'member'))
    .map(toCommitteeEligibleMember);

  const siteAdmins = activeUsers
    .filter((u) => userHasRole(u, 'admin'))
    .map(toCommitteeEligibleMember);

  const activeManagers = activeUsers
    .filter((u) => userHasRole(u, 'manager'))
    .map(toCommitteeEligibleMember);

  const terms = [...(state.committeeTerms || [])].sort(
    (a, b) =>
      (b.termNumber || 0) - (a.termNumber || 0) ||
      (b.startDate || '').localeCompare(a.startDate || '') ||
      (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  const rawActive = terms.find((t) => t.status === 'active') || null;
  const activeTerm = rawActive ? hydrateActiveTermSnapshots(state, rawActive) : null;
  const historyTerms = terms.filter((t) => t.status === 'archived');

  const todayYmd = referenceDate.toISOString().slice(0, 10);
  let isActiveTermExpired = false;
  let daysRemaining: number | null = null;
  if (activeTerm && /^\d{4}-\d{2}-\d{2}$/.test(activeTerm.endDate)) {
    isActiveTermExpired = todayYmd > activeTerm.endDate;
    const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
    const endMs = Date.parse(`${activeTerm.endDate}T00:00:00Z`);
    if (Number.isFinite(todayMs) && Number.isFinite(endMs)) {
      daysRemaining = Math.ceil((endMs - todayMs) / (24 * 60 * 60 * 1000));
    }
  }

  return {
    activeTerm,
    historyTerms,
    eligibleMembers,
    orgSummary: {
      siteAdmins,
      activeManagers,
      generalMembersCount: eligibleMembers.length,
    },
    seatLimits: { ...COMMITTEE_SEAT_LIMITS },
    termLengthYears: 1,
    isActiveTermExpired,
    daysRemaining,
  };
}

export interface CommitteeTermMutationInput {
  title?: string;
  startDate?: string;
  endDate?: string;
  notes?: string;
  shuraMemberIds?: string[];
  accountsMemberIds?: string[];
  bankHolderMemberIds?: string[];
  archivePrevious?: boolean;
}

export function createCommitteeTermInState(
  state: VaultState,
  actor: PublicUser,
  input: CommitteeTermMutationInput,
  now = new Date()
): CommitteeTerm {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const nowIso = now.toISOString();
  const activeTerms = state.committeeTerms.filter((t) => t.status === 'active');

  if (activeTerms.length > 0 && !input.archivePrevious) {
    throw new Error('An active committee term already exists. Archive and renew it instead.');
  }

  const startDate =
    typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
      ? input.startDate.trim()
      : nowIso.slice(0, 10);
  const endDate =
    typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
      ? input.endDate.trim()
      : calculateCommitteeEndDate(startDate);

  if (endDate < startDate) {
    throw new Error('End date cannot be earlier than start date.');
  }

  const maxTermNumber = state.committeeTerms.reduce(
    (max, term) => Math.max(max, Number(term.termNumber) || 0),
    0
  );
  const nextTermNumber = maxTermNumber + 1;
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 120)
      : `Committee Term #${nextTermNumber} (${startDate.slice(0, 4)}–${endDate.slice(0, 4)})`;

  const shuraMembers = resolveCommitteeSeats(state, input.shuraMemberIds, 'shura', nowIso);
  const accountsMembers = resolveCommitteeSeats(state, input.accountsMemberIds, 'accounts', nowIso);
  const bankHolderMembers = resolveCommitteeSeats(
    state,
    input.bankHolderMemberIds,
    'bank_holders',
    nowIso
  );

  if (activeTerms.length > 0 && input.archivePrevious) {
    for (const prev of activeTerms) {
      prev.status = 'archived';
      prev.archivedAt = nowIso;
      prev.archivedBy = actor.name;
      prev.updatedAt = nowIso;
      prev.updatedBy = actor.name;
    }
  }

  const created: CommitteeTerm = {
    id: `cmterm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    termNumber: nextTermNumber,
    title,
    startDate,
    endDate,
    status: 'active',
    shuraMembers,
    accountsMembers,
    bankHolderMembers,
    ...(typeof input.notes === 'string' && input.notes.trim()
      ? { notes: input.notes.trim().slice(0, 600) }
      : {}),
    createdAt: nowIso,
    createdBy: actor.name,
    updatedAt: nowIso,
    updatedBy: actor.name,
  };

  state.committeeTerms.unshift(created);
  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_TERM_CREATED',
    resourceType: 'committee',
    resourceId: created.id,
    summary: `${actor.name} formed ${created.title} (${created.startDate} to ${created.endDate}): Shura ${shuraMembers.length}/5, Accounts ${accountsMembers.length}/4, Bank Holders ${bankHolderMembers.length}/3`,
    payload: {
      termNumber: created.termNumber,
      title: created.title,
      startDate: created.startDate,
      endDate: created.endDate,
      shuraMemberIds: shuraMembers.map((m) => m.memberId),
      accountsMemberIds: accountsMembers.map((m) => m.memberId),
      bankHolderMemberIds: bankHolderMembers.map((m) => m.memberId),
    },
  });

  return created;
}

export function updateCommitteeTermInState(
  state: VaultState,
  actor: PublicUser,
  termId: string,
  input: CommitteeTermMutationInput,
  now = new Date()
): CommitteeTerm {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const target = state.committeeTerms.find((t) => t.id === termId);
  if (!target) {
    throw new Error('Committee term not found.');
  }
  if (target.status !== 'active') {
    throw new Error('Archived committee history records cannot be modified.');
  }

  const nowIso = now.toISOString();
  const nextStartDate =
    input.startDate !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
        ? input.startDate.trim()
        : (() => {
            throw new Error('Start date must use YYYY-MM-DD format.');
          })()
      : target.startDate;
  const nextEndDate =
    input.endDate !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
        ? input.endDate.trim()
        : (() => {
            throw new Error('End date must use YYYY-MM-DD format.');
          })()
      : target.endDate;

  if (nextEndDate < nextStartDate) {
    throw new Error('End date cannot be earlier than start date.');
  }

  if (input.shuraMemberIds !== undefined) {
    target.shuraMembers = resolveCommitteeSeats(
      state,
      input.shuraMemberIds,
      'shura',
      nowIso,
      target.shuraMembers
    );
  }
  if (input.accountsMemberIds !== undefined) {
    target.accountsMembers = resolveCommitteeSeats(
      state,
      input.accountsMemberIds,
      'accounts',
      nowIso,
      target.accountsMembers
    );
  }
  if (input.bankHolderMemberIds !== undefined) {
    target.bankHolderMembers = resolveCommitteeSeats(
      state,
      input.bankHolderMemberIds,
      'bank_holders',
      nowIso,
      target.bankHolderMembers
    );
  }
  if (typeof input.title === 'string' && input.title.trim()) {
    target.title = input.title.trim().slice(0, 120);
  }
  if (input.notes !== undefined) {
    const trimmedNotes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 600) : '';
    if (trimmedNotes) {
      target.notes = trimmedNotes;
    } else {
      delete target.notes;
    }
  }
  target.startDate = nextStartDate;
  target.endDate = nextEndDate;
  target.updatedAt = nowIso;
  target.updatedBy = actor.name;

  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_TERM_UPDATED',
    resourceType: 'committee',
    resourceId: target.id,
    summary: `${actor.name} updated ${target.title} (${target.startDate} to ${target.endDate}): Shura ${target.shuraMembers.length}/5, Accounts ${target.accountsMembers.length}/4, Bank Holders ${target.bankHolderMembers.length}/3`,
    payload: {
      termNumber: target.termNumber,
      title: target.title,
      startDate: target.startDate,
      endDate: target.endDate,
      shuraMemberIds: target.shuraMembers.map((m) => m.memberId),
      accountsMemberIds: target.accountsMembers.map((m) => m.memberId),
      bankHolderMemberIds: target.bankHolderMembers.map((m) => m.memberId),
    },
  });

  return target;
}

export function archiveAndRenewCommitteeTermInState(
  state: VaultState,
  actor: PublicUser,
  termId: string,
  input: CommitteeTermMutationInput = {},
  now = new Date()
): { archivedTerm: CommitteeTerm; newTerm: CommitteeTerm } {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const target = state.committeeTerms.find((t) => t.id === termId);
  if (!target) {
    throw new Error('Committee term not found.');
  }
  if (target.status !== 'active') {
    throw new Error('Only the active committee term can be archived and renewed.');
  }

  const nowIso = now.toISOString();
  const defaultNextStart = /^\d{4}-\d{2}-\d{2}$/.test(target.endDate)
    ? addUtcDaysYmd(target.endDate, 1)
    : nowIso.slice(0, 10);

  const nextStartDate =
    typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
      ? input.startDate.trim()
      : defaultNextStart;
  const nextEndDate =
    typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
      ? input.endDate.trim()
      : calculateCommitteeEndDate(nextStartDate);

  if (nextEndDate < nextStartDate) {
    throw new Error('New term end date cannot be earlier than start date.');
  }

  const maxTermNumber = state.committeeTerms.reduce(
    (max, term) => Math.max(max, Number(term.termNumber) || 0),
    0
  );
  const nextTermNumber = maxTermNumber + 1;
  const nextTitle =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 120)
      : `Committee Term #${nextTermNumber} (${nextStartDate.slice(0, 4)}–${nextEndDate.slice(0, 4)})`;

  const shuraMembers = resolveCommitteeSeats(state, input.shuraMemberIds, 'shura', nowIso);
  const accountsMembers = resolveCommitteeSeats(state, input.accountsMemberIds, 'accounts', nowIso);
  const bankHolderMembers = resolveCommitteeSeats(
    state,
    input.bankHolderMemberIds,
    'bank_holders',
    nowIso
  );

  // Archive target and any stray active terms cleanly into history
  for (const active of state.committeeTerms) {
    if (active.status === 'active') {
      active.status = 'archived';
      active.archivedAt = nowIso;
      active.archivedBy = actor.name;
      active.updatedAt = nowIso;
      active.updatedBy = actor.name;
    }
  }

  const newTerm: CommitteeTerm = {
    id: `cmterm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    termNumber: nextTermNumber,
    title: nextTitle,
    startDate: nextStartDate,
    endDate: nextEndDate,
    status: 'active',
    shuraMembers,
    accountsMembers,
    bankHolderMembers,
    ...(typeof input.notes === 'string' && input.notes.trim()
      ? { notes: input.notes.trim().slice(0, 600) }
      : {}),
    createdAt: nowIso,
    createdBy: actor.name,
    updatedAt: nowIso,
    updatedBy: actor.name,
  };

  state.committeeTerms.unshift(newTerm);
  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_TERM_RENEWED',
    resourceType: 'committee',
    resourceId: newTerm.id,
    summary: `${actor.name} archived ${target.title} to history and formed ${newTerm.title} (${newTerm.startDate} to ${newTerm.endDate})`,
    payload: {
      archivedTermId: target.id,
      archivedTermNumber: target.termNumber,
      newTermId: newTerm.id,
      newTermNumber: newTerm.termNumber,
      startDate: newTerm.startDate,
      endDate: newTerm.endDate,
      shuraMemberIds: shuraMembers.map((m) => m.memberId),
      accountsMemberIds: accountsMembers.map((m) => m.memberId),
      bankHolderMemberIds: bankHolderMembers.map((m) => m.memberId),
    },
  });

  return { archivedTerm: target, newTerm };
}
