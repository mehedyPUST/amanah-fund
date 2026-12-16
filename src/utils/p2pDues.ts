import type {
  Contribution,
  FundConfig,
  InstallmentItem,
  LoanRequest,
  P2pAssignmentPaymentType,
  P2pContributionMonthDueItem,
  P2pInstallmentDueItem,
  P2pMemberDuesSummary,
  P2pOpenCommitmentItem,
  P2pPaymentAssignment,
  PublicUser,
} from '../types/coop.ts';
import { getDhakaCurrentYearMonth, getDhakaTodayYmd, round2 } from './format.ts';
import { isAdminOnlyUser } from './roles.ts';
import { resolveMonthlyContributionTarget } from './contributionSchedule.ts';
import {
  computeEffectiveMemberStartMonth,
  isContributionOnOrAfterProjectStart,
  isLoanOnOrAfterProjectStart,
  resolveProjectStartDate,
} from './projectDates.ts';

export interface P2pDuesCalculationSource {
  fundConfig: FundConfig;
  users: Array<
    Pick<PublicUser, 'id' | 'name' | 'memberCode' | 'role' | 'roles' | 'status' | 'joinedAt'>
  >;
  contributions: Contribution[];
  loans: LoanRequest[];
  p2pAssignments?: P2pPaymentAssignment[];
}

export interface P2pAllocationRequestItem {
  paymentType: P2pAssignmentPaymentType;
  assignedAmount: number;
  billingMonth?: string;
  installmentNumber?: number;
  dueDate?: string;
}

export interface ValidatedP2pAllocationItem extends P2pAllocationRequestItem {
  isPartial: boolean;
  resolvedInstallmentNumber?: number;
  resolvedDueDate?: string;
}

export function listBillingMonthsBetweenInclusive(startYm: string, endYm: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(startYm) || !/^\d{4}-\d{2}$/.test(endYm) || startYm > endYm) {
    return [];
  }
  const [sy, sm] = startYm.split('-').map(Number);
  const [ey, em] = endYm.split('-').map(Number);
  const out: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 240) {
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

export function getInstallmentPendingAmount(inst: InstallmentItem): number {
  if (Array.isArray(inst.partialSubmissions) && inst.partialSubmissions.length > 0) {
    return round2(
      inst.partialSubmissions
        .filter((s) => s.status === 'pending_verification' || s.status === 'awaiting_recipient_ack')
        .reduce((sum, s) => sum + (Number(s.amount) || 0), 0)
    );
  }
  if (
    typeof inst.pendingAmount === 'number' &&
    Number.isFinite(inst.pendingAmount) &&
    inst.pendingAmount > 0
  ) {
    return round2(inst.pendingAmount);
  }
  if (inst.status === 'pending_verification' || inst.status === 'awaiting_recipient_ack') {
    return round2(Math.max(0, inst.amount - (inst.paidAmount || 0)));
  }
  return 0;
}

export function getInstallmentRemainingDueBeforeP2p(inst: InstallmentItem): number {
  if (inst.status === 'paid') return 0;
  const paid = round2(Math.max(0, inst.paidAmount || 0));
  const pending = getInstallmentPendingAmount(inst);
  return round2(Math.max(0, inst.amount - paid - pending));
}

export function resolveRelevantBillingMonth(
  requestedMonth?: string,
  referenceDate: Date = new Date()
): string {
  const currentMonthKey = getDhakaCurrentYearMonth(referenceDate).monthKey;
  if (
    typeof requestedMonth === 'string' &&
    /^\d{4}-\d{2}$/.test(requestedMonth.trim()) &&
    requestedMonth.trim() <= currentMonthKey
  ) {
    return requestedMonth.trim();
  }
  return currentMonthKey;
}

export function computeMemberP2pDuesSummary(
  source: P2pDuesCalculationSource,
  memberId: string,
  options?: {
    relevantMonth?: string;
    referenceDate?: Date;
  }
): P2pMemberDuesSummary | null {
  const member = source.users.find((u) => u.id === memberId && u.status === 'active');
  if (!member || isAdminOnlyUser(member)) {
    return null;
  }

  const referenceDate = options?.referenceDate ?? new Date();
  const relevantMonth = resolveRelevantBillingMonth(options?.relevantMonth, referenceDate);
  const todayYmd = getDhakaTodayYmd(referenceDate);
  const projectStartDate = resolveProjectStartDate(source.fundConfig);
  const projectStartYm = projectStartDate.slice(0, 7);

  const memberAssignments = (source.p2pAssignments || []).filter(
    (a) => a.payerUserId === member.id && (a.status === 'assigned' || a.status === 'submitted')
  );
  const openAssignedAssignments = memberAssignments.filter((a) => a.status === 'assigned');
  const submittedP2pAssignments = memberAssignments.filter((a) => a.status === 'submitted');

  const openContribAssignedList = openAssignedAssignments.filter(
    (a) => a.paymentType === 'contribution'
  );
  const openAssignedByMonth = new Map<string, number>();
  let openAssignedContributionAmount = 0;
  for (const a of openContribAssignedList) {
    const amt = round2(Math.max(0, Number(a.assignedAmount) || 0));
    openAssignedContributionAmount = round2(openAssignedContributionAmount + amt);
    if (a.billingMonth && /^\d{4}-\d{2}$/.test(a.billingMonth)) {
      openAssignedByMonth.set(
        a.billingMonth,
        round2((openAssignedByMonth.get(a.billingMonth) || 0) + amt)
      );
    }
  }

  const effectiveStartYm = computeEffectiveMemberStartMonth(
    member.joinedAt,
    projectStartYm,
    relevantMonth
  );
  const billingMonths =
    effectiveStartYm <= relevantMonth
      ? listBillingMonthsBetweenInclusive(effectiveStartYm, relevantMonth)
      : [];

  const memberContribs = source.contributions.filter(
    (c) =>
      c.userId === member.id &&
      c.status !== 'rejected' &&
      isContributionOnOrAfterProjectStart(c, projectStartDate)
  );

  const rawUnpaidMonths: Array<{
    billingMonth: string;
    targetAmount: number;
    approvedAmount: number;
    pendingAmount: number;
    openAssignedForMonth: number;
    remainingDueBeforeP2p: number;
  }> = [];

  let currentMonthContributionTarget = 0;
  let currentMonthContributionPaidOrPending = 0;
  let currentMonthContributionOpenAssigned = 0;
  let currentMonthContributionRemainingDue = 0;
  let totalContributionDueBeforeP2p = 0;

  for (const ym of billingMonths) {
    const targetAmount = round2(
      resolveMonthlyContributionTarget(source.fundConfig, ym, referenceDate)
    );
    const monthEntries = memberContribs.filter((c) => c.billingMonth === ym);
    const approvedAmount = round2(
      monthEntries.filter((c) => c.status === 'approved').reduce((s, c) => s + c.amount, 0)
    );
    const pendingAmount = round2(
      monthEntries
        .filter((c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack')
        .reduce((s, c) => s + c.amount, 0)
    );
    const remainingDueBeforeP2p = round2(
      Math.max(0, targetAmount - approvedAmount - pendingAmount)
    );
    const openAssignedForMonth = openAssignedByMonth.get(ym) || 0;

    if (ym === relevantMonth) {
      currentMonthContributionTarget = targetAmount;
      currentMonthContributionPaidOrPending = round2(approvedAmount + pendingAmount);
      currentMonthContributionOpenAssigned = openAssignedForMonth;
      currentMonthContributionRemainingDue = remainingDueBeforeP2p;
    }

    if (remainingDueBeforeP2p > 0) {
      totalContributionDueBeforeP2p = round2(
        totalContributionDueBeforeP2p + remainingDueBeforeP2p
      );
      rawUnpaidMonths.push({
        billingMonth: ym,
        targetAmount,
        approvedAmount,
        pendingAmount,
        openAssignedForMonth,
        remainingDueBeforeP2p,
      });
    }
  }

  const availableContributionAssignableDue = round2(
    Math.max(0, totalContributionDueBeforeP2p - openAssignedContributionAmount)
  );

  const unpaidContributionMonths: P2pContributionMonthDueItem[] = rawUnpaidMonths.map((item) => ({
    billingMonth: item.billingMonth,
    targetAmount: item.targetAmount,
    approvedAmount: item.approvedAmount,
    pendingAmount: item.pendingAmount,
    openAssignedAmount: item.openAssignedForMonth,
    remainingDueBeforeP2p: item.remainingDueBeforeP2p,
    remainingAssignableAmount: round2(
      Math.max(
        0,
        Math.min(
          item.remainingDueBeforeP2p - item.openAssignedForMonth,
          availableContributionAssignableDue
        )
      )
    ),
  }));

  // Active Loan & Kisti Installments
  const activeLoans = source.loans
    .filter(
      (l) =>
        l.borrowerId === member.id &&
        l.status === 'active' &&
        isLoanOnOrAfterProjectStart(l, projectStartDate)
    )
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
  const primaryActiveLoan = activeLoans[0] || null;

  const activeLoanTotalRemainingBalance = round2(
    activeLoans.reduce((s, l) => s + (l.remainingBalance || 0), 0)
  );

  const openKistiAssignedList = openAssignedAssignments.filter(
    (a) => a.paymentType === 'installment'
  );
  const openAssignedByInst = new Map<number, number>();
  let openAssignedKistiAmount = 0;
  for (const a of openKistiAssignedList) {
    const amt = round2(Math.max(0, Number(a.assignedAmount) || 0));
    openAssignedKistiAmount = round2(openAssignedKistiAmount + amt);
    if (typeof a.installmentNumber === 'number' && Number.isInteger(a.installmentNumber)) {
      openAssignedByInst.set(
        a.installmentNumber,
        round2((openAssignedByInst.get(a.installmentNumber) || 0) + amt)
      );
    }
  }

  const rawDueInstallments: Array<{
    loanId: string;
    applicationId: string;
    installmentNumber: number;
    dueDate: string;
    dueMonth: string;
    isOverdue: boolean;
    isDueInRelevantMonth: boolean;
    amount: number;
    paidAmount: number;
    pendingAmount: number;
    openAssignedForInst: number;
    remainingDueBeforeP2p: number;
  }> = [];

  let nextUpcomingInstallment:
    | { installmentNumber: number; dueDate: string; amount: number }
    | undefined;
  let currentRelevantKistiDueBeforeP2p = 0;
  let currentRelevantKistiOpenAssigned = 0;
  let totalKistiDueBeforeP2p = 0;

  if (primaryActiveLoan) {
    const sortedInsts = [...(primaryActiveLoan.installments || [])].sort(
      (a, b) => a.installmentNumber - b.installmentNumber
    );
    for (const inst of sortedInsts) {
      const dueMonth = (inst.dueDate || '').slice(0, 7);
      const remainingBeforeP2p = getInstallmentRemainingDueBeforeP2p(inst);
      const pendingAmount = getInstallmentPendingAmount(inst);
      const openForInst = openAssignedByInst.get(inst.installmentNumber) || 0;
      const isDueUpToRelevantMonth =
        Boolean(dueMonth && dueMonth <= relevantMonth) || inst.status === 'overdue';

      if (isDueUpToRelevantMonth && remainingBeforeP2p > 0) {
        const isOverdue = inst.status === 'overdue' || inst.dueDate < todayYmd;
        const isDueInRelevantMonth = dueMonth === relevantMonth;
        totalKistiDueBeforeP2p = round2(totalKistiDueBeforeP2p + remainingBeforeP2p);
        if (isDueInRelevantMonth || isOverdue) {
          currentRelevantKistiDueBeforeP2p = round2(
            currentRelevantKistiDueBeforeP2p + remainingBeforeP2p
          );
          currentRelevantKistiOpenAssigned = round2(currentRelevantKistiOpenAssigned + openForInst);
        }
        rawDueInstallments.push({
          loanId: primaryActiveLoan.id,
          applicationId: primaryActiveLoan.applicationId || primaryActiveLoan.id,
          installmentNumber: inst.installmentNumber,
          dueDate: inst.dueDate,
          dueMonth,
          isOverdue,
          isDueInRelevantMonth,
          amount: inst.amount,
          paidAmount: round2(inst.paidAmount || 0),
          pendingAmount,
          openAssignedForInst: openForInst,
          remainingDueBeforeP2p: remainingBeforeP2p,
        });
      } else if (!isDueUpToRelevantMonth && remainingBeforeP2p > 0 && !nextUpcomingInstallment) {
        nextUpcomingInstallment = {
          installmentNumber: inst.installmentNumber,
          dueDate: inst.dueDate,
          amount: remainingBeforeP2p,
        };
      }
    }
  }

  const availableKistiAssignableDue = round2(
    Math.max(0, totalKistiDueBeforeP2p - openAssignedKistiAmount)
  );
  const availableCurrentRelevantKistiAssignableDue = round2(
    Math.max(
      0,
      Math.min(
        availableKistiAssignableDue,
        currentRelevantKistiDueBeforeP2p - currentRelevantKistiOpenAssigned
      )
    )
  );

  const dueInstallments: P2pInstallmentDueItem[] = rawDueInstallments.map((item) => ({
    loanId: item.loanId,
    applicationId: item.applicationId,
    installmentNumber: item.installmentNumber,
    dueDate: item.dueDate,
    dueMonth: item.dueMonth,
    isOverdue: item.isOverdue,
    isDueInRelevantMonth: item.isDueInRelevantMonth,
    amount: item.amount,
    paidAmount: item.paidAmount,
    pendingAmount: item.pendingAmount,
    openAssignedAmount: item.openAssignedForInst,
    remainingDueBeforeP2p: item.remainingDueBeforeP2p,
    remainingAssignableAmount: round2(
      Math.max(
        0,
        Math.min(
          item.remainingDueBeforeP2p - item.openAssignedForInst,
          availableKistiAssignableDue
        )
      )
    ),
  }));

  const relevantMonthTotalDueBeforeP2p = round2(
    currentMonthContributionRemainingDue + currentRelevantKistiDueBeforeP2p
  );
  const totalDueBeforeP2p = round2(totalContributionDueBeforeP2p + totalKistiDueBeforeP2p);
  const totalOpenP2pAssignedAmount = round2(
    openAssignedContributionAmount + openAssignedKistiAmount
  );
  const totalInFlightP2pSubmittedAmount = round2(
    submittedP2pAssignments.reduce((s, a) => s + (Number(a.assignedAmount) || 0), 0)
  );
  const remainingAssignableTotalDue = round2(
    availableContributionAssignableDue + availableKistiAssignableDue
  );

  const openCommitments: P2pOpenCommitmentItem[] = memberAssignments.map((a) => ({
    assignmentId: a.id,
    paymentType: a.paymentType,
    targetLoanId: a.targetLoanId,
    targetApplicationId: a.targetApplicationId,
    recipientUserId: a.recipientUserId,
    recipientName: a.recipientName,
    recipientCode: a.recipientCode,
    assignedAmount: round2(a.assignedAmount),
    billingMonth: a.billingMonth,
    installmentNumber: a.installmentNumber,
    status: a.status,
    isPartial: a.isPartial,
    batchGroupId: a.batchGroupId,
    createdAt: a.createdAt,
  }));

  return {
    memberId: member.id,
    memberName: member.name,
    memberCode: member.memberCode,
    relevantMonth,
    currentMonthContributionTarget,
    currentMonthContributionPaidOrPending,
    currentMonthContributionOpenAssigned,
    currentMonthContributionRemainingDue,
    unpaidContributionMonths,
    totalContributionDueBeforeP2p,
    openAssignedContributionAmount,
    availableContributionAssignableDue,
    hasActiveLoan: Boolean(primaryActiveLoan),
    activeLoanId: primaryActiveLoan?.id,
    activeLoanApplicationId: primaryActiveLoan
      ? primaryActiveLoan.applicationId || primaryActiveLoan.id
      : undefined,
    activeLoanTotalRemainingBalance,
    currentRelevantKistiDueBeforeP2p,
    currentRelevantKistiOpenAssigned,
    availableCurrentRelevantKistiAssignableDue,
    totalKistiDueBeforeP2p,
    openAssignedKistiAmount,
    availableKistiAssignableDue,
    dueInstallments,
    nextUpcomingInstallment,
    relevantMonthTotalDueBeforeP2p,
    totalDueBeforeP2p,
    totalOpenP2pAssignedAmount,
    totalInFlightP2pSubmittedAmount,
    remainingAssignableTotalDue,
    openCommitments,
  };
}

export function validateP2pAssignmentAllocations(
  source: P2pDuesCalculationSource,
  payerUserId: string,
  allocations: P2pAllocationRequestItem[],
  options?: { relevantMonth?: string; referenceDate?: Date }
):
  | {
      ok: true;
      dues: P2pMemberDuesSummary;
      resolvedItems: ValidatedP2pAllocationItem[];
    }
  | {
      ok: false;
      code:
        | 'PAYER_NOT_FOUND'
        | 'EMPTY_ALLOCATIONS'
        | 'INVALID_AMOUNT'
        | 'PAYER_HAS_NO_ACTIVE_LOAN'
        | 'INSTALLMENT_NOT_FOUND'
        | 'INSTALLMENT_ALREADY_SETTLED'
        | 'BILLING_MONTH_IN_FUTURE'
        | 'BILLING_MONTH_ALREADY_SETTLED'
        | 'P2P_EXCEEDS_MEMBER_DUE';
      message: string;
    } {
  const dues = computeMemberP2pDuesSummary(source, payerUserId, options);
  if (!dues) {
    return {
      ok: false,
      code: 'PAYER_NOT_FOUND',
      message: 'Selected paying member was not found or is inactive.',
    };
  }
  if (!Array.isArray(allocations) || allocations.length === 0) {
    return {
      ok: false,
      code: 'EMPTY_ALLOCATIONS',
      message: 'Specify at least one P2P payment allocation.',
    };
  }

  let remainingContribPool = dues.availableContributionAssignableDue;
  let remainingKistiPool = dues.availableKistiAssignableDue;
  const monthPool = new Map<string, number>(
    dues.unpaidContributionMonths.map((m) => [m.billingMonth, m.remainingAssignableAmount])
  );
  const instPool = new Map<number, P2pInstallmentDueItem>(
    dues.dueInstallments.map((inst) => [inst.installmentNumber, { ...inst }])
  );

  const activeBorrowerLoan = dues.hasActiveLoan
    ? source.loans.find((l) => l.id === dues.activeLoanId)
    : undefined;

  const resolvedItems: ValidatedP2pAllocationItem[] = [];
  let requestedGrandTotal = 0;

  for (const item of allocations) {
    const amount = round2(Number(item.assignedAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return {
        ok: false,
        code: 'INVALID_AMOUNT',
        message: 'Assigned transfer amount must be greater than zero.',
      };
    }
    requestedGrandTotal = round2(requestedGrandTotal + amount);

    if (item.paymentType === 'contribution') {
      if (remainingContribPool <= 0) {
        return {
          ok: false,
          code: 'P2P_EXCEEDS_MEMBER_DUE',
          message: `${dues.memberName} (${dues.memberCode}) has 0 remaining Monthly Contribution due available to assign.`,
        };
      }
      if (amount > remainingContribPool) {
        return {
          ok: false,
          code: 'P2P_EXCEEDS_MEMBER_DUE',
          message: `Contribution assignment (${amount}) exceeds ${dues.memberName}'s remaining assignable contribution due (${remainingContribPool}).`,
        };
      }

      let isPartial = amount < remainingContribPool;
      if (item.billingMonth) {
        const bm = item.billingMonth.trim();
        if (bm > dues.relevantMonth) {
          return {
            ok: false,
            code: 'BILLING_MONTH_IN_FUTURE',
            message: `Billing month ${bm} is ahead of the active collection period (${dues.relevantMonth}) and cannot be assigned before it is due.`,
          };
        }
        const monthRemaining = round2(monthPool.get(bm) ?? 0);
        if (monthRemaining <= 0) {
          return {
            ok: false,
            code: 'BILLING_MONTH_ALREADY_SETTLED',
            message: `${dues.memberName} has no remaining unpaid contribution due for ${bm}.`,
          };
        }
        if (amount > monthRemaining) {
          return {
            ok: false,
            code: 'P2P_EXCEEDS_MEMBER_DUE',
            message: `Amount (${amount}) for ${bm} exceeds ${dues.memberName}'s remaining due for that month (${monthRemaining}).`,
          };
        }
        const monthItem = dues.unpaidContributionMonths.find((m) => m.billingMonth === bm);
        isPartial = monthItem ? amount < monthItem.remainingDueBeforeP2p : amount < monthRemaining;
        monthPool.set(bm, round2(monthRemaining - amount));
      }

      remainingContribPool = round2(remainingContribPool - amount);
      resolvedItems.push({
        ...item,
        assignedAmount: amount,
        isPartial,
      });
    } else {
      if (!activeBorrowerLoan) {
        return {
          ok: false,
          code: 'PAYER_HAS_NO_ACTIVE_LOAN',
          message:
            'Selected member does not have an active Qard Hasan loan to pay an installment for.',
        };
      }

      if (item.installmentNumber !== undefined) {
        const instOnLoan = activeBorrowerLoan.installments.find(
          (i) => i.installmentNumber === item.installmentNumber
        );
        if (!instOnLoan) {
          return {
            ok: false,
            code: 'INSTALLMENT_NOT_FOUND',
            message: 'Selected installment number was not found on the member loan.',
          };
        }
        const dueEntry = instPool.get(item.installmentNumber);
        if (!dueEntry) {
          if (
            instOnLoan.status === 'paid' ||
            getInstallmentRemainingDueBeforeP2p(instOnLoan) <= 0
          ) {
            return {
              ok: false,
              code: 'INSTALLMENT_ALREADY_SETTLED',
              message: 'That installment is already paid or awaiting confirmation.',
            };
          }
          return {
            ok: false,
            code: 'P2P_EXCEEDS_MEMBER_DUE',
            message: `Installment #${item.installmentNumber} (due ${instOnLoan.dueDate}) is not due yet for ${dues.relevantMonth}.`,
          };
        }
        if (dueEntry.remainingAssignableAmount <= 0) {
          return {
            ok: false,
            code: 'INSTALLMENT_ALREADY_SETTLED',
            message: `Installment #${item.installmentNumber} is already fully assigned or awaiting confirmation.`,
          };
        }
        if (amount > dueEntry.remainingAssignableAmount || amount > remainingKistiPool) {
          const cap = Math.min(dueEntry.remainingAssignableAmount, remainingKistiPool);
          return {
            ok: false,
            code: 'P2P_EXCEEDS_MEMBER_DUE',
            message: `Kisti #${item.installmentNumber} assignment (${amount}) exceeds ${dues.memberName}'s remaining assignable kisti due (${cap}).`,
          };
        }

        const isPartial = amount < dueEntry.remainingDueBeforeP2p;
        dueEntry.remainingAssignableAmount = round2(dueEntry.remainingAssignableAmount - amount);
        remainingKistiPool = round2(remainingKistiPool - amount);
        resolvedItems.push({
          ...item,
          assignedAmount: amount,
          isPartial,
          resolvedInstallmentNumber: dueEntry.installmentNumber,
          resolvedDueDate: item.dueDate || dueEntry.dueDate,
        });
      } else {
        const firstOpenDue = Array.from(instPool.values()).find(
          (d) => d.remainingAssignableAmount > 0
        );
        if (!firstOpenDue || remainingKistiPool <= 0) {
          return {
            ok: false,
            code: 'P2P_EXCEEDS_MEMBER_DUE',
            message: `${dues.memberName} (${dues.memberCode}) has 0 remaining due loan kisti available to assign.`,
          };
        }
        if (amount > firstOpenDue.remainingAssignableAmount || amount > remainingKistiPool) {
          const cap = Math.min(firstOpenDue.remainingAssignableAmount, remainingKistiPool);
          return {
            ok: false,
            code: 'P2P_EXCEEDS_MEMBER_DUE',
            message: `Kisti #${firstOpenDue.installmentNumber} assignment (${amount}) exceeds ${dues.memberName}'s remaining assignable kisti due (${cap}).`,
          };
        }
        const isPartial = amount < firstOpenDue.remainingDueBeforeP2p;
        firstOpenDue.remainingAssignableAmount = round2(
          firstOpenDue.remainingAssignableAmount - amount
        );
        remainingKistiPool = round2(remainingKistiPool - amount);
        resolvedItems.push({
          ...item,
          assignedAmount: amount,
          isPartial,
          resolvedInstallmentNumber: firstOpenDue.installmentNumber,
          resolvedDueDate: item.dueDate || firstOpenDue.dueDate,
        });
      }
    }
  }

  if (requestedGrandTotal > dues.remainingAssignableTotalDue) {
    return {
      ok: false,
      code: 'P2P_EXCEEDS_MEMBER_DUE',
      message: `Combined assignment (${requestedGrandTotal}) exceeds ${dues.memberName}'s total remaining due (${dues.remainingAssignableTotalDue}).`,
    };
  }

  return {
    ok: true,
    dues,
    resolvedItems,
  };
}
