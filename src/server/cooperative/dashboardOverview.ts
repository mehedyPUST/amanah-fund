import {
  type ActiveBorrowerSummary,
  type DashboardOverview,
  LeaderboardEntry,
  MonthClearanceEntry,
  MonthlyCashflowPoint,
  PublicUser,
} from '../../types/cooperative.ts';




import {
  isNotificationForUser,
} from '../../utils/notificationAlerts.ts';
import {
  isAdminOnlyUser,
  resolveAvailableSessionRoles,
  resolveEffectiveActiveSessionRole,
} from '../../utils/roles.ts';
import {
  resolveMonthlyContributionTarget,
  shiftYearMonth,
} from '../../utils/contributionSchedule.ts';
import {
  getDhakaCurrentYearMonth,
  getDhakaYearMonthFromIso,
  round2,
} from '../../utils/format.ts';

import {
  computeEffectiveMemberStartMonth,
  isContributionOnOrAfterProjectStart,
  isIsoRecordOnOrAfterProjectStart,
  isLoanOnOrAfterProjectStart,
  resolveProjectStartDate,
} from '../../utils/projectDates.ts';
import {
  canUserViewMeeting,
} from '../../utils/meetings.ts';
import {
  countPendingP2pInstallmentAcks,
} from '../../utils/p2pAckItems.ts';
import {
  getStorageEngine,
  type DatabaseState,
} from '../database.ts';
import {
  computeSeparatedFundPools,
  evaluateMonthlyCollectionPriorityPlan,
  getEffectiveMemberCommitteeAccess,
  getMemberCommitteeAccess,
} from '../loanWorkflowService.ts';

import {
  evaluateLoanEligibility,
  getMonthDueDate,
  listBillingMonthsBetween,
} from './overdueAndEligibility.ts';
import {
  canUserViewPoll,
} from './viewHydrators.ts';

export function buildDashboardOverview(
  state: DatabaseState,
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

  const totalContributionsPool = round2(
    approvedContributions.reduce((sum, c) => sum + c.amount, 0)
  );
  const pendingContributionsAmount = round2(
    pendingContributions.reduce((sum, c) => sum + c.amount, 0)
  );

  const projectLoans = state.loans.filter((l) =>
    isLoanOnOrAfterProjectStart(l, projectStartDate)
  );

  // Only confirmed / disbursed loans ('active' or 'repaid') deduct from central fund balance
  const disbursedLoans = projectLoans.filter((l) => l.status === 'active' || l.status === 'repaid');
  const approvedLoansDeducted = round2(disbursedLoans.reduce((sum, l) => sum + l.amount, 0));
  const totalLoansDisbursed = approvedLoansDeducted;
  const totalRepaid = round2(disbursedLoans.reduce((sum, l) => sum + l.totalRepaid, 0));
  const activeLoansList = projectLoans.filter((l) => l.status === 'active');
  const activeLoansOutstanding = round2(
    activeLoansList.reduce((sum, l) => sum + l.remainingBalance, 0)
  );

  // Central balance: + Approved Contributions - Disbursed Loans + Verified Loan Repayments
  // Exclude confirmed P2P pre-funded amounts on not-yet-disbursed loans, since those approved
  // P2P inflows already bypassed central custody while being counted in totalContributionsPool / repayments.
  const preFundedNotDisbursedP2p = round2(
    projectLoans
      .filter((l) => l.status !== 'active' && l.status !== 'repaid')
      .reduce((sum, l) => sum + (l.p2pFundedAmount || 0), 0)
  );
  const centralBalance = round2(
    totalContributionsPool - approvedLoansDeducted + totalRepaid - preFundedNotDisbursedP2p
  );
  const availableLiquidity = round2(Math.max(0, centralBalance));
  const amanahHeight = totalContributionsPool;
  const qardHasanTotalCurrent = activeLoansOutstanding;

  const pendingLoansReviewCount = projectLoans.filter(
    (l) => l.status === 'pending_manager_review'
  ).length;
  const pendingShuraReviewCount = projectLoans.filter(
    (l) => l.status === 'pending_shura_review'
  ).length;
  const pendingVotesCount = projectLoans.filter((l) => l.status === 'pending_vote').length;
  const pendingDisbursementsCount = projectLoans.filter(
    (l) => l.status === 'approved_pending_disbursement' || l.status === 'pending_accounts_decision'
  ).length;
  const deferredLoansCount = projectLoans.filter(
    (l) => l.status === 'deferred_next_month'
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
  const {
    year: dhakaYear,
    month: dhakaMonth,
    monthKey: currentMonthKey,
  } = getDhakaCurrentYearMonth(now);
  const isProjectMonthActive = currentMonthKey >= projectStartYm;
  const monthlyTarget = resolveMonthlyContributionTarget(
    state.fundConfig,
    currentMonthKey,
    referenceDate
  );

  // Contributing members exclude Admin-only accounts (dual-role admins with member remain contributing)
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
    const approvedAmt = round2(
      memberMonthContribs
        .filter((c) => c.status === 'approved')
        .reduce((s, c) => s + c.amount, 0)
    );
    const pendingAmt = round2(
      memberMonthContribs
        .filter((c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack')
        .reduce((s, c) => s + c.amount, 0)
    );
    const targetForMonth = isProjectMonthActive ? round2(monthlyTarget) : 0;
    const cleared = isProjectMonthActive ? approvedAmt >= targetForMonth : true;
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
    ? round2(thisMonthClearanceTotalMembers * monthlyTarget)
    : 0;
  const thisMonthContributionCollected = round2(
    approvedContributions
      .filter((c) => c.billingMonth === currentMonthKey)
      .reduce((s, c) => s + c.amount, 0)
  );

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
    months.forEach((ym) => {
      const ymTarget = round2(
        resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate)
      );
      cumulativeExpectedTarget = round2(cumulativeExpectedTarget + ymTarget);
      const ymPaid = round2(
        approvedContributions
          .filter((c) => c.userId === m.id && c.billingMonth === ym)
          .reduce((s, c) => s + c.amount, 0)
      );
      if (ymPaid < ymTarget) {
        cumulativeUnpaidDue = round2(cumulativeUnpaidDue + round2(ymTarget - ymPaid));
      }
    });
  });

  const thisMonthDueTarget = round2(Math.max(thisMonthContributionTarget, cumulativeExpectedTarget));
  const thisMonthDueRemaining = round2(cumulativeUnpaidDue);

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
        const paidYm = inst.paidAt
          ? getDhakaYearMonthFromIso(inst.paidAt)
          : inst.dueDate.slice(0, 7);
        const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];

        if (inst.status === 'paid') {
          if (subs.length > 0) {
            let subPaidTotal = 0;
            let paidThisMonth = 0;
            for (const sub of subs) {
              if (sub.status !== 'paid') continue;
              const subAmt = Math.max(0, sub.amount || 0);
              subPaidTotal += subAmt;
              const subYm = sub.paidAt ? getDhakaYearMonthFromIso(sub.paidAt) : paidYm;
              if (subYm === currentMonthKey) {
                paidThisMonth += subAmt;
              }
            }
            const totalPaid = inst.paidAmount || inst.amount || 0;
            const residual = Math.max(0, round2(totalPaid - subPaidTotal));
            if (residual > 0 && paidYm === currentMonthKey) {
              paidThisMonth += residual;
            }
            if (paidThisMonth > 0) {
              thisMonthHasanInstallmentNeed += paidThisMonth;
              thisMonthHasanInstallmentCollected += paidThisMonth;
            }
          } else if (paidYm === currentMonthKey) {
            const paidAmt = inst.paidAmount || inst.amount || 0;
            thisMonthHasanInstallmentNeed += Math.max(inst.amount || 0, paidAmt);
            thisMonthHasanInstallmentCollected += paidAmt;
          }
          return;
        }

        let paidThisMonth = 0;
        if (subs.length > 0) {
          let subPaidTotal = 0;
          for (const sub of subs) {
            if (sub.status !== 'paid') continue;
            const subAmt = Math.max(0, sub.amount || 0);
            subPaidTotal += subAmt;
            const subYm = sub.paidAt ? getDhakaYearMonthFromIso(sub.paidAt) : paidYm;
            if (subYm === currentMonthKey) {
              paidThisMonth += subAmt;
            }
          }
          const residual = Math.max(0, round2((inst.paidAmount || 0) - subPaidTotal));
          if (residual > 0 && paidYm === currentMonthKey) {
            paidThisMonth += residual;
          }
        } else if ((inst.paidAmount || 0) > 0 && paidYm === currentMonthKey) {
          paidThisMonth = inst.paidAmount || 0;
        }

        const remainingDue = Math.max(0, round2((inst.amount || 0) - (inst.paidAmount || 0)));
        thisMonthHasanInstallmentCollected += paidThisMonth;
        if (dueInCurrentMonth || inst.status === 'overdue') {
          thisMonthHasanInstallmentNeed += remainingDue + paidThisMonth;
        } else if (paidThisMonth > 0) {
          thisMonthHasanInstallmentNeed += paidThisMonth;
        }
      });
    });
  thisMonthHasanInstallmentNeed = round2(thisMonthHasanInstallmentNeed);
  thisMonthHasanInstallmentCollected = round2(thisMonthHasanInstallmentCollected);

  const activeBorrowers: ActiveBorrowerSummary[] = activeLoansList.map((l) => {
    const upcomingInsts = l.installments
      .filter(
        (inst) =>
          inst.status === 'scheduled' ||
          inst.status === 'overdue' ||
          inst.status === 'pending_verification' ||
          inst.status === 'awaiting_recipient_ack'
      )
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
  const personalPending = personalContribs.filter(
    (c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack'
  );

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

  const currentMonthTarget = isProjectMonthActive ? round2(monthlyTarget) : 0;
  const currentMonthSubmittedTotal = round2(
    personalContribs
      .filter(
        (c) =>
          c.billingMonth === currentMonthKey &&
          (c.status === 'approved' ||
            c.status === 'pending' ||
            c.status === 'awaiting_recipient_ack')
      )
      .reduce((sum, c) => sum + c.amount, 0)
  );
  const hasCurrentMonthApprovedOrPending =
    isProjectMonthActive &&
    currentMonthTarget > 0 &&
    currentMonthSubmittedTotal >= currentMonthTarget;
  const configuredMonthlyDueDay = state.fundConfig.monthlyDueDay ?? 10;

  let dueContributionMonths = 0;
  let dueContributionAmount = 0;
  let earliestUnpaidSubmittedMonth: string | null = null;
  if (!isAdminOnlyUser(currentUser)) {
    const effectiveStartYm = computeEffectiveMemberStartMonth(
      currentUser.joinedAt,
      projectStartYm,
      currentMonthKey
    );
    const months =
      effectiveStartYm <= currentMonthKey
        ? listBillingMonthsBetween(effectiveStartYm, currentMonthKey)
        : [];
    for (const ym of months) {
      const monthTarget = round2(
        resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate)
      );
      const paidForMonth = round2(
        personalApproved
          .filter((c) => c.billingMonth === ym)
          .reduce((s, c) => s + c.amount, 0)
      );
      if (paidForMonth < monthTarget) {
        dueContributionMonths += 1;
        dueContributionAmount = round2(dueContributionAmount + round2(monthTarget - paidForMonth));
      }
      if (!earliestUnpaidSubmittedMonth && monthTarget > 0) {
        const submittedForMonth = round2(
          personalContribs
            .filter(
              (c) =>
                c.billingMonth === ym &&
                (c.status === 'approved' ||
                  c.status === 'pending' ||
                  c.status === 'awaiting_recipient_ack')
            )
            .reduce((s, c) => s + c.amount, 0)
        );
        if (submittedForMonth < monthTarget) {
          earliestUnpaidSubmittedMonth = ym;
        }
      }
    }
  }

  // Each billing month's last payment date is the dueDay of THAT same month
  // (e.g. Nov -> Nov 10, Dec -> Dec 10). Never map Nov's due date to Dec 10.
  let nextContributionDeadline: string;
  if (earliestUnpaidSubmittedMonth) {
    const [uy, um] = earliestUnpaidSubmittedMonth.split('-').map(Number);
    nextContributionDeadline = getMonthDueDate(uy, um - 1, configuredMonthlyDueDay);
  } else if (!isProjectMonthActive && /^\d{4}-\d{2}$/.test(projectStartYm)) {
    const [py, pm] = projectStartYm.split('-').map(Number);
    nextContributionDeadline = getMonthDueDate(py, pm - 1, configuredMonthlyDueDay);
  } else {
    nextContributionDeadline = hasCurrentMonthApprovedOrPending
      ? getMonthDueDate(dhakaYear, dhakaMonth, configuredMonthlyDueDay)
      : getMonthDueDate(dhakaYear, dhakaMonth - 1, configuredMonthlyDueDay);
  }

  const personalLoans = projectLoans.filter((l) => l.borrowerId === currentUser.id);
  const personalActiveLoans = personalLoans.filter((l) => l.status === 'active');
  const activeLoanBalance = round2(
    personalActiveLoans.reduce((sum, l) => sum + l.remainingBalance, 0)
  );
  const activeLoanMainAmount = round2(
    personalActiveLoans.reduce((sum, l) => sum + l.amount, 0)
  );
  const activeLoanDueAmount = activeLoanBalance;
  const totalRepaidPersonal = round2(personalLoans.reduce((sum, l) => sum + l.totalRepaid, 0));

  const allPersonalPaidInsts = personalLoans
    .flatMap((l) =>
      l.installments
        .filter((inst) => inst.status === 'paid' && inst.paidAt)
        .map((inst) => ({
          loanId: l.id,
          applicationId: l.applicationId || l.id,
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
  const missedInstallmentsAmount = round2(
    overduePersonalInsts.reduce((s, i) => s + Math.max(0, round2((i.amount || 0) - (i.paidAmount || 0))), 0)
  );

  const nextLoanInsts = personalActiveLoans
    .flatMap((l) =>
      l.installments.filter(
        (i) =>
          i.status === 'scheduled' ||
          i.status === 'overdue' ||
          i.status === 'pending_verification' ||
          i.status === 'awaiting_recipient_ack'
      )
    )
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const nextLoanDeadline = nextLoanInsts[0]?.dueDate || null;
  const nextOverallDeadline =
    nextLoanDeadline && nextLoanDeadline < nextContributionDeadline
      ? nextLoanDeadline
      : nextContributionDeadline;

  const personalTotalContributed = round2(personalApproved.reduce((s, c) => s + c.amount, 0));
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
    const pt = ensureMonth(c.billingMonth);
    pt.contributions = round2(pt.contributions + c.amount);
  });
  disbursedLoans.forEach((l) => {
    const disbYm = getDhakaYearMonthFromIso(l.disbursedAt || l.approvedAt || l.requestedAt);
    if (disbYm) {
      const pt = ensureMonth(disbYm);
      pt.disbursed = round2(pt.disbursed + l.amount);
    }
    l.installments.forEach((inst) => {
      const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
      const fallbackPaidYm = getDhakaYearMonthFromIso(inst.paidAt || inst.dueDate);
      if (subs.length > 0) {
        let subPaidTotal = 0;
        for (const sub of subs) {
          if (sub.status !== 'paid') continue;
          const subAmt = round2(Math.max(0, sub.amount || 0));
          subPaidTotal = round2(subPaidTotal + subAmt);
          const subYm = getDhakaYearMonthFromIso(sub.paidAt) || fallbackPaidYm;
          if (subYm && subAmt > 0) {
            const pt = ensureMonth(subYm);
            pt.repaid = round2(pt.repaid + subAmt);
          }
        }
        const paidTarget = round2(
          inst.status === 'paid' ? inst.paidAmount || inst.amount || 0 : inst.paidAmount || 0
        );
        const residual = round2(Math.max(0, paidTarget - subPaidTotal));
        if (residual > 0 && fallbackPaidYm) {
          const pt = ensureMonth(fallbackPaidYm);
          pt.repaid = round2(pt.repaid + residual);
        }
      } else if (inst.status === 'paid' && inst.paidAt) {
        const pt = ensureMonth(getDhakaYearMonthFromIso(inst.paidAt));
        pt.repaid = round2(pt.repaid + (inst.paidAmount || inst.amount || 0));
      } else if ((inst.paidAmount || 0) > 0 && fallbackPaidYm) {
        const pt = ensureMonth(fallbackPaidYm);
        pt.repaid = round2(pt.repaid + (inst.paidAmount || 0));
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
    (p) => p.status === 'open' && canUserViewPoll(p, state, currentUser)
  ).length;
  const nowMs = now.getTime();

  const unreadNotificationsCount = state.emailNotifications.filter(
    (n) => !n.readByRecipient && isNotificationForUser(n, currentUser)
  ).length;

  const emailQueueAttentionCount =
    currentUser.role === 'admin'
      ? (state.emailQueue || []).filter(
          (q) => q.status === 'pending' || q.status === 'retrying' || q.status === 'failed'
        ).length
      : 0;

  const prevMonthKey = shiftYearMonth(currentMonthKey, -1);

  const shiftMonthBack = (ym: string): string => {
    const [yStr, mStr] = ym.split('-');
    const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 2, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  const leaderboard: LeaderboardEntry[] = contributingActiveMembers
    .map((member) => {
      const memberApproved = approvedContributions.filter((c) => c.userId === member.id);
      const totalContributed = round2(memberApproved.reduce((sum, c) => sum + c.amount, 0));
      const approvedByMonth = new Map<string, number>();
      for (const c of memberApproved) {
        approvedByMonth.set(
          c.billingMonth,
          round2((approvedByMonth.get(c.billingMonth) || 0) + c.amount)
        );
      }
      const paidMonths = new Set(
        Array.from(approvedByMonth.entries())
          .filter(([ym, amt]) => {
            const target = round2(
              resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate)
            );
            return target <= 0 ? amt > 0 : amt >= target;
          })
          .map(([ym]) => ym)
      );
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
          (dhakaYear - sy) * 12 + (dhakaMonth - sm) + 1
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

  const rawCommitteeAccess = getMemberCommitteeAccess(state, currentUser.id);
  const upcomingMeetingsCount = (state.meetings || []).filter((m) => {
    if (m.status !== 'scheduled') return false;
    const ms = Date.parse(String(m.scheduledFor || ''));
    if (Number.isFinite(ms) && ms < nowMs) return false;
    return canUserViewMeeting(m, currentUser.id, {
      isAdmin: currentUser.role === 'admin',
      isShuraMember: rawCommitteeAccess.isShuraMember,
      isAccountsMember: rawCommitteeAccess.isAccountsMember,
    });
  }).length;
  const availableSessionRoles = resolveAvailableSessionRoles(currentUser, rawCommitteeAccess);
  const activeSessionRole = resolveEffectiveActiveSessionRole(
    availableSessionRoles,
    currentUser.activeSessionRole,
    currentUser.role
  );
  const committeeAccess = getEffectiveMemberCommitteeAccess(state, currentUser);
  const pendingMyShuraSignatureCount = committeeAccess.isShuraMember
    ? projectLoans.filter((l) => {
        if (l.status !== 'pending_shura_review' || l.borrowerId === currentUser.id) return false;
        const activeRound = l.shuraReviewRound || 1;
        return !(l.shuraReviews || []).some(
          (r) =>
            r.memberId === currentUser.id &&
            (r.round || 1) === activeRound
        );
      }).length
    : 0;
  const pendingAccountsDisbursementCount = committeeAccess.isAccountsMember
    ? projectLoans.filter(
        (l) =>
          (l.status === 'approved_pending_disbursement' ||
            l.status === 'pending_accounts_decision') &&
          l.borrowerId !== currentUser.id
      ).length
    : 0;

  const pendingP2pContribAckCount = state.contributions.filter(
    (c) =>
      c.status === 'awaiting_recipient_ack' &&
      c.p2pRecipientUserId === currentUser.id &&
      isContributionOnOrAfterProjectStart(c, projectStartDate)
  ).length;
  const pendingP2pInstAckCount = countPendingP2pInstallmentAcks(
    projectLoans,
    currentUser.id
  );
  const pendingP2pAckCount = pendingP2pContribAckCount + pendingP2pInstAckCount;

  const fundSources = computeSeparatedFundPools(state, projectStartDate);
  const monthlyLiquidityPlan = evaluateMonthlyCollectionPriorityPlan(state, now);

  return {
    config: {
      ...state.fundConfig,
      monthlyContributionAmount: monthlyTarget,
    },
    phase,
    daysUntilMaturity,
    treasury: {
      totalContributionsPool,
      approvedContributionsCount: approvedContributions.length,
      amanahHeight,
      currentBalance: centralBalance,
      qardHasanTotalCurrent,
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
      deferredLoansCount,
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
      fundSources,
      monthlyLiquidityPlan,
    },
    personal: {
      totalContributed: personalTotalContributed,
      approvedContributionsCount: personalApproved.length,
      pendingContributionsCount: personalPending.length,
      pendingP2pAckCount,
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
      hasSeatedAccountsCommittee: committeeAccess.accountsMembers.length > 0,
      isBankHolderMember: committeeAccess.isBankHolderMember,
      isSmsReceiver: committeeAccess.isSmsReceiver,
      hasDesignatedSmsReceiver: committeeAccess.hasDesignatedSmsReceiver,
      ...(committeeAccess.smsReceiverSeat
        ? {
            smsReceiverMemberName: committeeAccess.smsReceiverSeat.memberName,
            smsReceiverMemberCode: committeeAccess.smsReceiverSeat.memberCode,
          }
        : {}),
      activeSessionRole,
      availableSessionRoles,
      pendingMyShuraSignatureCount,
      pendingAccountsDisbursementCount,
    },
    monthlySeries,
    leaderboard,
    storageEngine: getStorageEngine(),
  };
}

