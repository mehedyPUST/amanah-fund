import type { Router } from 'express';
import { maskReference } from '../crypto.ts';
import type { DatabaseState } from '../database.ts';
import type {
  Contribution,
  CoopRegisterInstallmentSummary,
  CoopRegisterLoanSummary,
  CoopRegisterLoansResponse,
  CoopRegisterSavingsResponse,
  CoopRegisterSavingsSummary,
  InstallmentItem,
  LoanRequest,
} from '../../types/cooperative.ts';
import { isValidYearMonth } from '../../utils/contributionSchedule.ts';
import { getDhakaYearMonthFromIso, round2 } from '../../utils/format.ts';
import { getInstallmentPendingAmount } from '../../utils/p2pDues.ts';
import {
  type AuthenticatedRequest,
  loadAndSyncOverdueState,
  loadDatabaseState,
  requireAuth,
} from './shared.ts';

const VALID_LOAN_STATUS_FILTERS = new Set<string>([
  'all',
  'active',
  'repaid',
  'in_review',
  'deferred',
  'rejected',
  'pending_manager_review',
  'pending_shura_review',
  'shura_declined',
  'pending_vote',
  'pending_accounts_decision',
  'approved_pending_disbursement',
  'deferred_next_month',
]);

const VALID_SAVINGS_STATUS_FILTERS = new Set<string>([
  'all',
  'approved',
  'pending',
  'awaiting_recipient_ack',
  'rejected',
]);

const LOAN_IN_REVIEW_STATUSES = new Set<LoanRequest['status']>([
  'pending_manager_review',
  'pending_shura_review',
  'pending_vote',
  'pending_accounts_decision',
  'approved_pending_disbursement',
]);

const LOAN_REJECTED_STATUSES = new Set<LoanRequest['status']>([
  'rejected',
  'shura_declined',
]);

function safeMaskRef(value: string | undefined | null): string | undefined {
  if (!value || typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return maskReference(trimmed);
}

function projectInstallmentSummary(item: InstallmentItem): CoopRegisterInstallmentSummary {
  const pendingAmount = round2(getInstallmentPendingAmount(item));
  const lastSubmissionRef =
    !item.maskedReference && Array.isArray(item.partialSubmissions)
      ? item.partialSubmissions
          .map((entry) => entry.maskedReference)
          .find((ref): ref is string => Boolean(ref && ref.trim()))
      : undefined;

  return {
    installmentNumber: item.installmentNumber,
    dueDate: item.dueDate,
    amount: round2(item.amount),
    paidAmount: round2(item.paidAmount),
    pendingAmount,
    status: item.status,
    ...(item.settlementChannel ? { settlementChannel: item.settlementChannel } : {}),
    ...(item.repaymentChannel ? { repaymentChannel: item.repaymentChannel } : {}),
    ...(item.repaymentProvider ? { repaymentProvider: item.repaymentProvider } : {}),
    ...(safeMaskRef(item.maskedReference ?? lastSubmissionRef)
      ? { maskedReference: safeMaskRef(item.maskedReference ?? lastSubmissionRef) }
      : {}),
    ...(item.submittedAt ? { submittedAt: item.submittedAt } : {}),
    ...(item.paidAt ? { paidAt: item.paidAt } : {}),
  };
}

export function projectCoopRegisterLoan(loan: LoanRequest): CoopRegisterLoanSummary {
  const installments = Array.isArray(loan.installments)
    ? loan.installments
        .slice()
        .sort((a, b) => a.installmentNumber - b.installmentNumber)
        .map(projectInstallmentSummary)
    : [];

  const paidInstallmentsCount = installments.filter((inst) => inst.status === 'paid').length;
  const shuraReviews = Array.isArray(loan.shuraReviews) ? loan.shuraReviews : [];
  const shuraApprovedCount = shuraReviews.filter((r) => r.decision === 'approve').length;
  const hasDisbursement = Boolean(
    loan.disbursedAt ||
      loan.accountsDisbursement?.disbursedAt ||
      loan.centralChequeDisbursement?.status === 'disbursed'
  );
  const disbursementRefRaw =
    loan.accountsDisbursement?.transactionNumber ||
    loan.disbursementSignature?.transactionNumber;
  const disbursementRefMasked = safeMaskRef(disbursementRefRaw);
  const settlementChannel =
    loan.accountsDisbursement?.settlementChannel ??
    loan.accountsDecision?.settlementChannel;
  const disbursementChannel = loan.accountsDisbursement?.channel;
  const disbursementProvider =
    loan.accountsDisbursement?.provider ??
    loan.centralChequeDisbursement?.bankName;

  return {
    id: loan.id,
    applicationId: loan.applicationId || loan.id,
    borrowerId: loan.borrowerId,
    borrowerName: loan.borrowerName,
    borrowerCode: loan.borrowerCode,
    amount: round2(loan.amount),
    installmentMonths: loan.installmentMonths,
    monthlyInstallment: round2(loan.monthlyInstallment),
    paidInstallmentsCount,
    totalRepaid: round2(loan.totalRepaid),
    remainingBalance: round2(loan.remainingBalance),
    purpose: loan.purpose,
    ...(loan.urgencyLevel ? { urgencyLevel: loan.urgencyLevel } : {}),
    status: loan.status,
    monthKey: getDhakaYearMonthFromIso(loan.disbursedAt || loan.requestedAt),
    requestedAt: loan.requestedAt,
    ...(loan.approvedAt ? { approvedAt: loan.approvedAt } : {}),
    ...(loan.disbursedAt ? { disbursedAt: loan.disbursedAt } : {}),
    ...(loan.completedAt ? { completedAt: loan.completedAt } : {}),
    ...(loan.deferredToMonth ? { deferredToMonth: loan.deferredToMonth } : {}),
    shuraVotesCount:
      typeof loan.shuraVotesCount === 'number' ? loan.shuraVotesCount : shuraApprovedCount,
    shuraRequiredSignatures:
      typeof loan.shuraRequiredSignatures === 'number' ? loan.shuraRequiredSignatures : 0,
    shuraReviewRound:
      typeof loan.shuraReviewRound === 'number' ? loan.shuraReviewRound : 1,
    hasDisbursement,
    ...(disbursementChannel ? { disbursementChannel } : {}),
    ...(disbursementProvider ? { disbursementProvider } : {}),
    ...(disbursementRefMasked ? { disbursementRefMasked } : {}),
    ...(settlementChannel ? { settlementChannel } : {}),
    installments,
  };
}

export function projectCoopRegisterSavings(
  contribution: Contribution
): CoopRegisterSavingsSummary {
  const masked = safeMaskRef(contribution.maskedReference) ?? '••••';
  return {
    id: contribution.id,
    userId: contribution.userId,
    memberName: contribution.memberName,
    memberCode: contribution.memberCode,
    billingMonth: contribution.billingMonth,
    amount: round2(contribution.amount),
    channel: contribution.channel,
    providerName: contribution.providerName,
    ...(contribution.settlementChannel
      ? { settlementChannel: contribution.settlementChannel }
      : {}),
    maskedReference: masked,
    status: contribution.status,
    submittedAt: contribution.submittedAt,
    ...(contribution.reviewedAt ? { reviewedAt: contribution.reviewedAt } : {}),
    ...(contribution.batchGroupId ? { batchGroupId: contribution.batchGroupId } : {}),
  };
}

export function buildCoopRegisterLoansResponse(
  state: DatabaseState,
  optionsOrStatus?: string | { statusFilter?: string; monthFilter?: string }
): CoopRegisterLoansResponse {
  const statusFilter =
    typeof optionsOrStatus === 'string'
      ? optionsOrStatus
      : optionsOrStatus?.statusFilter;
  const monthFilter =
    typeof optionsOrStatus === 'object' ? optionsOrStatus?.monthFilter : undefined;

  const allProjected = state.loans
    .map(projectCoopRegisterLoan)
    .sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));

  const monthsSet = new Set<string>();
  for (const row of allProjected) {
    if (row.monthKey) monthsSet.add(row.monthKey);
  }
  const availableMonths = Array.from(monthsSet).sort((a, b) => b.localeCompare(a));

  const counts = {
    total: allProjected.length,
    active: allProjected.filter((l) => l.status === 'active').length,
    repaid: allProjected.filter((l) => l.status === 'repaid').length,
    inReview: allProjected.filter((l) => LOAN_IN_REVIEW_STATUSES.has(l.status)).length,
    deferred: allProjected.filter((l) => l.status === 'deferred_next_month').length,
    rejected: allProjected.filter((l) => LOAN_REJECTED_STATUSES.has(l.status)).length,
  };

  let items = allProjected;
  if (monthFilter && monthFilter !== 'all') {
    items = items.filter((l) => l.monthKey === monthFilter);
  }
  if (statusFilter && statusFilter !== 'all') {
    if (statusFilter === 'in_review') {
      items = items.filter((l) => LOAN_IN_REVIEW_STATUSES.has(l.status));
    } else if (statusFilter === 'deferred') {
      items = items.filter((l) => l.status === 'deferred_next_month');
    } else if (statusFilter === 'rejected') {
      items = items.filter((l) => LOAN_REJECTED_STATUSES.has(l.status));
    } else {
      items = items.filter((l) => l.status === statusFilter);
    }
  }

  return {
    currency: state.fundConfig.currency,
    ...(state.fundConfig.projectStartDate
      ? { projectStartDate: state.fundConfig.projectStartDate }
      : {}),
    availableMonths,
    items,
    counts,
  };
}

export function buildCoopRegisterSavingsResponse(
  state: DatabaseState,
  options?: { statusFilter?: string; monthFilter?: string }
): CoopRegisterSavingsResponse {
  const allProjected = state.contributions
    .map(projectCoopRegisterSavings)
    .sort((a, b) => {
      const monthDiff = b.billingMonth.localeCompare(a.billingMonth);
      if (monthDiff !== 0) return monthDiff;
      return Date.parse(b.submittedAt) - Date.parse(a.submittedAt);
    });

  const monthsSet = new Set<string>();
  for (const row of allProjected) {
    if (row.billingMonth) monthsSet.add(row.billingMonth);
  }
  const availableMonths = Array.from(monthsSet).sort((a, b) => b.localeCompare(a));

  const counts = {
    total: allProjected.length,
    approved: allProjected.filter((c) => c.status === 'approved').length,
    pending: allProjected.filter(
      (c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack'
    ).length,
    rejected: allProjected.filter((c) => c.status === 'rejected').length,
    totalApprovedAmount: round2(
      allProjected
        .filter((c) => c.status === 'approved')
        .reduce((sum, c) => sum + c.amount, 0)
    ),
  };

  let items = allProjected;
  if (options?.monthFilter && options.monthFilter !== 'all') {
    items = items.filter((c) => c.billingMonth === options.monthFilter);
  }
  if (options?.statusFilter && options.statusFilter !== 'all') {
    if (options.statusFilter === 'pending') {
      items = items.filter(
        (c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack'
      );
    } else {
      items = items.filter((c) => c.status === options.statusFilter);
    }
  }

  return {
    currency: state.fundConfig.currency,
    ...(state.fundConfig.projectStartDate
      ? { projectStartDate: state.fundConfig.projectStartDate }
      : {}),
    availableMonths,
    items,
    counts,
  };
}

export function registerCoopRegisterRoutes(apiRouter: Router): void {
  apiRouter.get('/coop-register/loans', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
      if (rawStatus && !VALID_LOAN_STATUS_FILTERS.has(rawStatus)) {
        res.status(400).json({ error: 'Invalid loan status filter.' });
        return;
      }
      const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : 'all';
      if (rawMonth && rawMonth !== 'all' && !isValidYearMonth(rawMonth)) {
        res.status(400).json({ error: 'Invalid month format. Use YYYY-MM.' });
        return;
      }
      const state = await loadAndSyncOverdueState();
      const payload = buildCoopRegisterLoansResponse(state, {
        statusFilter: rawStatus || 'all',
        monthFilter: rawMonth || 'all',
      });
      res.json(payload);
    } catch (error) {
      console.error('GET /api/coop-register/loans error:', error);
      res.status(500).json({ error: 'Unable to load cooperative Qard Hasan register.' });
    }
  });

  apiRouter.get('/coop-register/savings', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
      if (rawStatus && !VALID_SAVINGS_STATUS_FILTERS.has(rawStatus)) {
        res.status(400).json({ error: 'Invalid savings status filter.' });
        return;
      }
      const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : 'all';
      if (rawMonth && rawMonth !== 'all' && !isValidYearMonth(rawMonth)) {
        res.status(400).json({ error: 'Invalid billing month format. Use YYYY-MM.' });
        return;
      }
      const state = await loadDatabaseState();
      const payload = buildCoopRegisterSavingsResponse(state, {
        statusFilter: rawStatus || 'all',
        monthFilter: rawMonth || 'all',
      });
      res.json(payload);
    } catch (error) {
      console.error('GET /api/coop-register/savings error:', error);
      res.status(500).json({ error: 'Unable to load cooperative savings register.' });
    }
  });
}
