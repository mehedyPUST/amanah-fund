import type {
  LoanRequest,
  P2pPaymentAssignment,
  P2pTargetLoanOption,
} from '../types/coop.ts';
import { round2 } from './format.ts';

export interface P2pBorrowerGroupSummary {
  recipientUserId: string;
  recipientName: string;
  recipientCode: string;
  primaryLoanId: string;
  loanIds: string[];
  applicationIds: string[];
  payoutChannel: 'bank' | 'mfs';
  payoutProvider: string;
  payoutAccount: string;
  loanTargetAmount: number;
  settledAmount: number;
  submittedAmount: number;
  assignedOpenAmount: number;
  cancelledAmount: number;
  totalCommittedAmount: number;
  remainingUnassignedAmount: number;
  remainingToSettleAmount: number;
  contributionRoutedAmount: number;
  installmentRoutedAmount: number;
  activePayersCount: number;
  totalAssignmentsCount: number;
  settledCount: number;
  submittedCount: number;
  assignedCount: number;
  cancelledCount: number;
  settledPercent: number;
  submittedPercent: number;
  assignedPercent: number;
  canAssignMore: boolean;
  assignments: P2pPaymentAssignment[];
}

const STATUS_PRIORITY: Record<P2pPaymentAssignment['status'], number> = {
  submitted: 0,
  assigned: 1,
  completed: 2,
  cancelled: 3,
};

export function buildP2pBorrowerGroups(params: {
  allAssignments: readonly P2pPaymentAssignment[];
  filteredAssignments: readonly P2pPaymentAssignment[];
  loans?: readonly LoanRequest[];
  targets?: readonly P2pTargetLoanOption[];
}): P2pBorrowerGroupSummary[] {
  const { allAssignments, filteredAssignments, loans = [], targets = [] } = params;

  const loansById = new Map(loans.map((l) => [l.id, l]));
  const targetsByLoanId = new Map(targets.map((t) => [t.loanId, t]));

  const allByBorrower = new Map<string, P2pPaymentAssignment[]>();
  for (const item of allAssignments) {
    const key = item.recipientUserId || item.targetLoanId;
    const list = allByBorrower.get(key) || [];
    list.push(item);
    allByBorrower.set(key, list);
  }

  const filteredByBorrower = new Map<string, P2pPaymentAssignment[]>();
  for (const item of filteredAssignments) {
    const key = item.recipientUserId || item.targetLoanId;
    const list = filteredByBorrower.get(key) || [];
    list.push(item);
    filteredByBorrower.set(key, list);
  }

  const groups: P2pBorrowerGroupSummary[] = [];

  for (const [borrowerKey, visibleList] of filteredByBorrower.entries()) {
    const completeList = allByBorrower.get(borrowerKey) || visibleList;
    const sample =
      completeList.find((a) => a.status !== 'cancelled') || completeList[0] || visibleList[0];

    const distinctLoanIds: string[] = [];
    const distinctAppIds: string[] = [];
    for (const item of completeList) {
      if (item.targetLoanId && !distinctLoanIds.includes(item.targetLoanId)) {
        distinctLoanIds.push(item.targetLoanId);
      }
      const loanMatch = loansById.get(item.targetLoanId);
      const targetMatch = targetsByLoanId.get(item.targetLoanId);
      const appId =
        item.targetApplicationId ||
        loanMatch?.applicationId ||
        targetMatch?.applicationId ||
        item.targetLoanId;
      if (appId && !distinctAppIds.includes(appId)) {
        distinctAppIds.push(appId);
      }
    }

    // Focus calculations on active non-cancelled loan targets if present, otherwise include all referenced loans
    const activeLoanIds = Array.from(
      new Set(
        completeList
          .filter((a) => a.status !== 'cancelled' && a.targetLoanId)
          .map((a) => a.targetLoanId)
      )
    );
    const calculationLoanIds = activeLoanIds.length > 0 ? activeLoanIds : distinctLoanIds;

    let loanTargetAmount = 0;
    let maxFundedFromLoanRecords = 0;
    for (const loanId of calculationLoanIds) {
      const targetMatch = targetsByLoanId.get(loanId);
      const loanMatch = loansById.get(loanId);
      if (targetMatch) {
        loanTargetAmount = round2(loanTargetAmount + targetMatch.amount);
        maxFundedFromLoanRecords = round2(
          maxFundedFromLoanRecords + (targetMatch.p2pFundedAmount || 0)
        );
      } else if (loanMatch) {
        loanTargetAmount = round2(loanTargetAmount + loanMatch.amount);
        maxFundedFromLoanRecords = round2(
          maxFundedFromLoanRecords + (loanMatch.p2pFundedAmount || 0)
        );
      }
    }

    let settledFromAssignments = 0;
    let submittedAmount = 0;
    let assignedOpenAmount = 0;
    let cancelledAmount = 0;
    let contributionRoutedAmount = 0;
    let installmentRoutedAmount = 0;
    let settledCount = 0;
    let submittedCount = 0;
    let assignedCount = 0;
    let cancelledCount = 0;
    const activePayers = new Set<string>();

    for (const item of completeList) {
      const amt = Number(item.assignedAmount || 0);
      if (item.status === 'completed') {
        settledFromAssignments = round2(settledFromAssignments + amt);
        settledCount += 1;
      } else if (item.status === 'submitted') {
        submittedAmount = round2(submittedAmount + amt);
        submittedCount += 1;
      } else if (item.status === 'assigned') {
        assignedOpenAmount = round2(assignedOpenAmount + amt);
        assignedCount += 1;
      } else if (item.status === 'cancelled') {
        cancelledAmount = round2(cancelledAmount + amt);
        cancelledCount += 1;
      }

      if (item.status !== 'cancelled') {
        activePayers.add(item.payerUserId);
        if (item.paymentType === 'contribution') {
          contributionRoutedAmount = round2(contributionRoutedAmount + amt);
        } else {
          installmentRoutedAmount = round2(installmentRoutedAmount + amt);
        }
      }
    }

    const settledAmount = Math.max(settledFromAssignments, maxFundedFromLoanRecords);
    const totalCommittedAmount = round2(settledAmount + submittedAmount + assignedOpenAmount);

    if (loanTargetAmount <= 0) {
      loanTargetAmount = totalCommittedAmount > 0 ? totalCommittedAmount : cancelledAmount;
    }

    const remainingUnassignedAmount = Math.max(0, round2(loanTargetAmount - totalCommittedAmount));
    const remainingToSettleAmount = Math.max(0, round2(loanTargetAmount - settledAmount));

    const primaryLoanId =
      activeLoanIds.find((loanId) => {
        const tItem = targetsByLoanId.get(loanId);
        return tItem && tItem.remainingToFund > 0;
      }) ||
      activeLoanIds[0] ||
      distinctLoanIds[0] ||
      sample.targetLoanId;

    const primaryTarget = targetsByLoanId.get(primaryLoanId);
    const primaryLoan = loansById.get(primaryLoanId);

    const payoutChannel =
      sample.recipientChannel ||
      primaryTarget?.payoutChannel ||
      primaryLoan?.decryptedSensitiveNotes?.channel ||
      'bank';
    const payoutProvider =
      sample.recipientProvider ||
      primaryTarget?.provider ||
      primaryLoan?.decryptedSensitiveNotes?.provider ||
      '—';
    const payoutAccount =
      sample.recipientAccountFull ||
      sample.recipientAccountMasked ||
      primaryTarget?.disbursementAccount ||
      primaryTarget?.accountMasked ||
      primaryLoan?.decryptedSensitiveNotes?.disbursementAccount ||
      '—';

    const settledPercent =
      loanTargetAmount > 0 ? Math.min(100, round2((settledAmount / loanTargetAmount) * 100)) : 0;
    const submittedPercent =
      loanTargetAmount > 0
        ? Math.min(round2(100 - settledPercent), round2((submittedAmount / loanTargetAmount) * 100))
        : 0;
    const assignedPercent =
      loanTargetAmount > 0
        ? Math.min(
            round2(100 - settledPercent - submittedPercent),
            round2((assignedOpenAmount / loanTargetAmount) * 100)
          )
        : 0;

    const sortedVisible = [...visibleList].sort(
      (a, b) =>
        STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status] ||
        (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    groups.push({
      recipientUserId: sample.recipientUserId,
      recipientName: sample.recipientName,
      recipientCode: sample.recipientCode,
      primaryLoanId,
      loanIds: distinctLoanIds,
      applicationIds: distinctAppIds,
      payoutChannel,
      payoutProvider,
      payoutAccount,
      loanTargetAmount,
      settledAmount,
      submittedAmount,
      assignedOpenAmount,
      cancelledAmount,
      totalCommittedAmount,
      remainingUnassignedAmount,
      remainingToSettleAmount,
      contributionRoutedAmount,
      installmentRoutedAmount,
      activePayersCount: activePayers.size,
      totalAssignmentsCount: completeList.length,
      settledCount,
      submittedCount,
      assignedCount,
      cancelledCount,
      settledPercent,
      submittedPercent,
      assignedPercent,
      canAssignMore: Boolean(primaryTarget && remainingUnassignedAmount > 0),
      assignments: sortedVisible,
    });
  }

  return groups.sort(
    (a, b) =>
      Number(b.submittedAmount + b.assignedOpenAmount > 0) -
        Number(a.submittedAmount + a.assignedOpenAmount > 0) ||
      b.remainingUnassignedAmount - a.remainingUnassignedAmount ||
      a.recipientCode.localeCompare(b.recipientCode)
  );
}
