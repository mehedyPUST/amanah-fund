import type {
  Contribution,
  LoanRequest,
  P2pPaymentAssignment,
} from '../types/coop.ts';
import {
  isContributionOnOrAfterProjectStart,
  isLoanOnOrAfterProjectStart,
} from './projectDates.ts';

export interface IncomingP2pAckItem {
  key: string;
  kind: 'contribution' | 'installment';
  contributionId?: string;
  loanId?: string;
  installmentNumber?: number;
  submissionId?: string;
  payerName: string;
  payerCode: string;
  amount: number;
  channel: 'bank' | 'mfs';
  providerName: string;
  txNo: string;
  senderAccount?: string;
  receiptPhotoUrl?: string;
  submittedAt: string;
  billingMonth?: string;
  dueDate?: string;
  targetApplicationId?: string;
  notes?: string;
  isPartial?: boolean;
}

export function countPendingP2pInstallmentAcks(
  loans: ReadonlyArray<LoanRequest>,
  recipientUserId: string
): number {
  if (!recipientUserId) return 0;
  let count = 0;
  for (const loan of loans) {
    for (const inst of loan.installments || []) {
      const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
      if (subs.length > 0) {
        count += subs.filter(
          (s) => s.status === 'awaiting_recipient_ack' && s.p2pRecipientUserId === recipientUserId
        ).length;
      } else if (
        inst.status === 'awaiting_recipient_ack' &&
        inst.p2pRecipientUserId === recipientUserId
      ) {
        count += 1;
      }
    }
  }
  return count;
}

export function collectIncomingP2pAckItems(params: {
  contributions: ReadonlyArray<Contribution>;
  loans: ReadonlyArray<LoanRequest>;
  recipientUserId: string;
  projectStartDate?: string;
  p2pAssignments?: ReadonlyArray<P2pPaymentAssignment>;
}): IncomingP2pAckItem[] {
  const { contributions, loans, recipientUserId, projectStartDate, p2pAssignments } = params;
  if (!recipientUserId) return [];

  const assignmentById = new Map<string, P2pPaymentAssignment>();
  if (p2pAssignments) {
    for (const assignment of p2pAssignments) {
      assignmentById.set(assignment.id, assignment);
    }
  }

  const items: IncomingP2pAckItem[] = [];

  for (const c of contributions) {
    if (c.status !== 'awaiting_recipient_ack' || c.p2pRecipientUserId !== recipientUserId) {
      continue;
    }
    if (projectStartDate && !isContributionOnOrAfterProjectStart(c, projectStartDate)) {
      continue;
    }
    const txNo = c.decryptedDetails?.referenceId || c.maskedReference || '—';
    const senderAccount = c.decryptedDetails?.senderAccount;
    const notes = c.decryptedDetails?.notes;
    const matchedAssignment = c.p2pAssignmentId
      ? assignmentById.get(c.p2pAssignmentId)
      : undefined;
    items.push({
      key: `contrib:${c.id}`,
      kind: 'contribution',
      contributionId: c.id,
      payerName: c.memberName,
      payerCode: c.memberCode,
      amount: c.amount,
      channel: c.channel || 'mfs',
      providerName: c.providerName || '—',
      txNo,
      senderAccount,
      receiptPhotoUrl: c.receiptPhotoUrl,
      submittedAt: c.submittedAt,
      billingMonth: c.billingMonth,
      targetApplicationId: c.p2pTargetApplicationId,
      notes,
      isPartial: Boolean(matchedAssignment?.isPartial),
    });
  }

  for (const loan of loans) {
    if (projectStartDate && !isLoanOnOrAfterProjectStart(loan, projectStartDate)) {
      continue;
    }
    for (const inst of loan.installments || []) {
      const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
      if (subs.length > 0) {
        for (const sub of subs) {
          if (
            sub.status !== 'awaiting_recipient_ack' ||
            sub.p2pRecipientUserId !== recipientUserId
          ) {
            continue;
          }
          items.push({
            key: `inst:${loan.id}#${inst.installmentNumber}#${sub.id}`,
            kind: 'installment',
            loanId: loan.id,
            installmentNumber: inst.installmentNumber,
            submissionId: sub.id,
            payerName: loan.borrowerName,
            payerCode: loan.borrowerCode,
            amount: sub.amount,
            channel: sub.repaymentChannel || inst.repaymentChannel || 'mfs',
            providerName: sub.repaymentProvider || inst.repaymentProvider || '—',
            txNo: sub.decryptedReceipt?.referenceId || sub.maskedReference || '—',
            senderAccount: sub.decryptedReceipt?.senderAccount,
            receiptPhotoUrl: sub.receiptPhotoUrl,
            submittedAt: sub.submittedAt,
            dueDate: inst.dueDate,
            targetApplicationId:
              sub.p2pTargetApplicationId || inst.p2pTargetApplicationId,
            notes: sub.decryptedReceipt?.notes,
            isPartial: true,
          });
        }
      } else if (
        inst.status === 'awaiting_recipient_ack' &&
        inst.p2pRecipientUserId === recipientUserId
      ) {
        items.push({
          key: `inst:${loan.id}#${inst.installmentNumber}#main`,
          kind: 'installment',
          loanId: loan.id,
          installmentNumber: inst.installmentNumber,
          payerName: loan.borrowerName,
          payerCode: loan.borrowerCode,
          amount: inst.amount,
          channel: inst.repaymentChannel || 'mfs',
          providerName: inst.repaymentProvider || '—',
          txNo: inst.decryptedReceipt?.referenceId || inst.maskedReference || '—',
          senderAccount: inst.decryptedReceipt?.senderAccount,
          receiptPhotoUrl: inst.receiptPhotoUrl,
          submittedAt: inst.submittedAt || inst.dueDate,
          dueDate: inst.dueDate,
          targetApplicationId: inst.p2pTargetApplicationId,
          notes: inst.decryptedReceipt?.notes,
          isPartial: false,
        });
      }
    }
  }

  items.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''));
  return items;
}
