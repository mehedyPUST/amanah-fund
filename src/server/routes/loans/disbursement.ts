import type { Router } from 'express';
import {
  SHURA_REQUIRED_SIGNATURES,
  appendAuditLog,
  assertStepUpTotp,
  broadcastRealtimeEvent,
  buildDashboardOverview,
  buildSignedLoanApplicationJson,
  computeInstallmentDueDate,
  computeSeparatedFundPools,
  computeSha256Hash,
  countShuraApprovalsInRound,
  decryptSensitiveObject,
  dispatchTransactionEmails,
  getDhakaCurrentYearMonth,
  hasAccountsCommitteeAccess,
  hydrateLoanForViewer,
  isSafeUploadedUrl,
  normalizeFundingBreakdown,
  queueEmailNotification,
  requireAuth,
  shiftYearMonth,
  updateDatabaseState,
  type AccountsCommitteeDecision,
  type AccountsDisbursementRecord,
  type AuthenticatedRequest,
  type FundSourceAllocationBreakdown,
  type FundSourceKey,
  type LoanRequest,
  type Response,
  type SettlementChannel,
} from '../shared.ts';

export function registerLoanDisbursementRoutes(apiRouter: Router): void {
apiRouter.post(
  '/loans/:id/accounts-decision',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const rawAction = String(req.body?.action || '').trim();
      const action =
        rawAction === 'approve_allocate' ||
        rawAction === 'defer_next_month' ||
        rawAction === 'reactivate_deferred'
          ? rawAction
          : null;
      if (!action) {
        res.status(400).json({
          error:
            'Action must be "approve_allocate", "defer_next_month", or "reactivate_deferred".',
        });
        return;
      }

      const settlementChannel: SettlementChannel =
        req.body?.settlementChannel === 'p2p' ? 'p2p' : 'central_account';
      const note = String(req.body?.note || '').trim();
      const requestedDeferMonth = String(req.body?.deferToMonth || '').trim();

      let updatedLoan: LoanRequest | null = null;

      const latestState = await updateDatabaseState((draft) => {
        if (!hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
        }

        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const { monthKey: currentMonthKey } = getDhakaCurrentYearMonth(now);
        const nextMonthKey =
          requestedDeferMonth && /^\d{4}-\d{2}$/.test(requestedDeferMonth)
            ? requestedDeferMonth
            : shiftYearMonth(currentMonthKey, 1);

        if (action === 'reactivate_deferred') {
          if (loan.status !== 'deferred_next_month') {
            throw new Error('NOT_DEFERRED');
          }
          loan.status = 'approved_pending_disbursement';
          loan.deferralReason = undefined;
          loan.deferredAt = undefined;
          loan.deferredBy = undefined;
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso,
          });
          updatedLoan = loan;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_REACTIVATED_FROM_DEFERRAL',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Accounts) reactivated deferred loan ${loan.applicationId || loan.id} for current cycle`,
            payload: { loanId: loan.id, note: note || undefined },
          });
          return draft;
        }

        if (
          loan.status !== 'approved_pending_disbursement' &&
          loan.status !== 'pending_accounts_decision' &&
          loan.status !== 'deferred_next_month'
        ) {
          throw new Error('NOT_READY_FOR_ACCOUNTS_DECISION');
        }
        if (loan.shuraDeclineSummary) {
          throw new Error('NOT_READY_FOR_ACCOUNTS_DECISION');
        }
        if (Array.isArray(loan.shuraReviews) && loan.shuraReviews.length > 0) {
          const { approveCount, hasDecline } = countShuraApprovalsInRound(loan);
          if (hasDecline || approveCount < SHURA_REQUIRED_SIGNATURES) {
            throw new Error('NOT_READY_FOR_ACCOUNTS_DECISION');
          }
        }

        const breakdownRes = normalizeFundingBreakdown({
          loanAmount: loan.amount,
          requestedSource: req.body?.fundingSource,
          requestedBreakdown: req.body?.fundingBreakdown,
        });
        if (!breakdownRes.ok && 'error' in breakdownRes) {
          throw new Error(`INVALID_BREAKDOWN:${breakdownRes.error}`);
        }
        const { fundingSource, fundingBreakdown } = breakdownRes;

        if (action === 'defer_next_month') {
          loan.status = 'deferred_next_month';
          loan.deferredFromMonth = currentMonthKey;
          loan.deferredToMonth = nextMonthKey;
          loan.deferralReason =
            note || `Deferred to ${nextMonthKey} by Accounts Committee priority review.`;
          loan.deferredAt = nowIso;
          loan.deferredBy = viewer.name;
          loan.accountsDecision = {
            decidedById: viewer.id,
            decidedByName: viewer.name,
            decidedByCode: viewer.memberCode,
            decidedAt: nowIso,
            action: 'defer_next_month',
            settlementChannel,
            fundingSource,
            fundingBreakdown,
            scheduledForMonth: nextMonthKey,
            note: loan.deferralReason,
            signatureHash: computeSha256Hash({
              kind: 'accounts_decision',
              loanId: loan.id,
              action: 'defer_next_month',
              decidedBy: viewer.id,
              decidedAt: nowIso,
            }),
          };
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso,
          });
          updatedLoan = loan;

          const borrower = draft.users.find((u) => u.id === loan.borrowerId);
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_deferred_next_month',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Qard Hasan Deferred to ${nextMonthKey} (${loan.applicationId || loan.id})`,
              body: `As-Salamu Alaikum ${borrower.name}, Accounts scheduled ${loan.applicationId || loan.id} (${loan.amount} ${draft.fundConfig.currency}) for disbursement in ${nextMonthKey}. Note: ${loan.deferralReason}`,
              relatedId: loan.id,
            });
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_DEFERRED_NEXT_MONTH',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Accounts) deferred ${loan.applicationId || loan.id} to ${nextMonthKey}`,
            payload: {
              loanId: loan.id,
              deferredFromMonth: currentMonthKey,
              deferredToMonth: nextMonthKey,
              reason: loan.deferralReason,
            },
          });
          return draft;
        }

        // approve_allocate
        if (settlementChannel === 'central_account') {
          const pools = computeSeparatedFundPools(draft);
          if (
            fundingBreakdown.fromMonthlyContributions > 0 &&
            fundingBreakdown.fromMonthlyContributions > pools.monthlyContributionsAvailable + 0.05
          ) {
            throw new Error(
              `POOL_SHORTFALL:Monthly Savings (${pools.monthlyContributionsAvailable})`
            );
          }
          if (
            fundingBreakdown.fromInstallmentRefunds > 0 &&
            fundingBreakdown.fromInstallmentRefunds > pools.installmentRefundsAvailable + 0.05
          ) {
            throw new Error(
              `POOL_SHORTFALL:Installment Refunds (${pools.installmentRefundsAvailable})`
            );
          }
          if (loan.amount > pools.centralAccountCashBalance + 0.05) {
            throw new Error('INSUFFICIENT_CENTRAL_CASH');
          }
        }

        const decisionRecord: AccountsCommitteeDecision = {
          decidedById: viewer.id,
          decidedByName: viewer.name,
          decidedByCode: viewer.memberCode,
          decidedAt: nowIso,
          action: 'approve_allocate',
          settlementChannel,
          fundingSource,
          fundingBreakdown,
          scheduledForMonth: currentMonthKey,
          ...(note ? { note } : {}),
          signatureHash: computeSha256Hash({
            kind: 'accounts_decision',
            loanId: loan.id,
            action: 'approve_allocate',
            settlementChannel,
            fundingSource,
            fundingBreakdown,
            decidedBy: viewer.id,
            decidedAt: nowIso,
          }),
        };

        loan.status = 'approved_pending_disbursement';
        loan.accountsDecision = decisionRecord;
        loan.deferralReason = undefined;
        loan.deferredAt = undefined;
        loan.deferredBy = undefined;
        loan.signedApplicationJson = buildSignedLoanApplicationJson({
          state: draft,
          loan,
          nowIso,
        });
        updatedLoan = loan;

        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (borrower) {
          queueEmailNotification(draft, {
            type: 'loan_accounts_handover',
            recipientEmail: borrower.email,
            recipientName: borrower.name,
            recipientUserId: borrower.id,
            subject: `Funding Plan Decided (${settlementChannel === 'p2p' ? 'P2P Direct' : 'Central Account'}): ${loan.applicationId || loan.id}`,
            body: `As-Salamu Alaikum ${borrower.name}, Accounts assigned ${loan.applicationId || loan.id} (${loan.amount} ${draft.fundConfig.currency}) to ${settlementChannel === 'p2p' ? 'P2P Direct transfers (acknowledge receipt as funds arrive)' : 'Central Bank/MFS disbursement'} (${fundingSource.replace(/_/g, ' ')}).`,
            relatedId: loan.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: 'ACCOUNTS_FUNDING_DECIDED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} (Accounts) allocated ${loan.applicationId || loan.id} via ${settlementChannel} from ${fundingSource}`,
          payload: {
            loanId: loan.id,
            settlementChannel,
            fundingSource,
            fundingBreakdown,
          },
        });

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', {
        loanId: id,
        decision: action,
        status: (updatedLoan as LoanRequest).status,
      });
      broadcastRealtimeEvent('notification:created', {
        type:
          action === 'defer_next_month'
            ? 'loan_deferred_next_month'
            : 'loan_accounts_handover',
      });
      broadcastRealtimeEvent('audit:updated', {
        action:
          action === 'defer_next_month' ? 'LOAN_DEFERRED_NEXT_MONTH' : 'ACCOUNTS_FUNDING_DECIDED',
        resourceType: 'loan',
        resourceId: id,
      });

      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can decide Qard Hasan funding or deferrals.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Committee members cannot decide funding for their own loan.',
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('INVALID_BREAKDOWN:')) {
        res.status(400).json({ error: err.message.slice('INVALID_BREAKDOWN:'.length) });
        return;
      }
      if (err instanceof Error && err.message.startsWith('POOL_SHORTFALL:')) {
        res.status(400).json({
          error: `Selected fund pool lacks sufficient available liquidity: ${err.message.slice('POOL_SHORTFALL:'.length)}.`,
        });
        return;
      }
      if (err instanceof Error && err.message === 'INSUFFICIENT_CENTRAL_CASH') {
        res.status(400).json({
          error: 'Insufficient Central Account cash liquidity. Switch to P2P Direct or defer to next month.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_DEFERRED') {
        res.status(409).json({ error: 'Only deferred loans can be reactivated.' });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_READY_FOR_ACCOUNTS_DECISION') {
        res.status(409).json({
          error: 'Application must complete Shura verification before Accounts Committee decision.',
        });
        return;
      }
      console.error('Accounts decision error:', err);
      res.status(500).json({ error: 'Failed to save Accounts Committee decision.' });
    }
  }
);

async function handleLoanDisbursementRequest(req: AuthenticatedRequest, res: Response, requireTransactionNumber: boolean) {
  try {
    if (!(await assertStepUpTotp(req, res))) return;
    const { id } = req.params;
    const viewer = req.authUser!;
    const transactionNumber = String(req.body?.transactionNumber || '').trim();
    const channelRaw = req.body?.channel;
    const overrideChannel = channelRaw === 'bank' || channelRaw === 'mfs' ? channelRaw : undefined;
    const overrideProvider = String(req.body?.provider || '').trim();
    const receiptPhotoUrl = String(req.body?.receiptPhotoUrl || '').trim();
    const notes = String(req.body?.notes || '').trim();
    const requestedSettlementChannel: SettlementChannel | undefined =
      req.body?.settlementChannel === 'p2p'
        ? 'p2p'
        : req.body?.settlementChannel === 'central_account'
          ? 'central_account'
          : undefined;
    const requestedFundingSource = req.body?.fundingSource as FundSourceKey | undefined;
    const requestedFundingBreakdown = req.body?.fundingBreakdown as
      | Partial<FundSourceAllocationBreakdown>
      | undefined;

    if (
      requireTransactionNumber &&
      requestedSettlementChannel !== 'p2p' &&
      transactionNumber.length < 3
    ) {
      res.status(400).json({
        error: 'A valid Bank/MFS Transaction Number or Reference is required to confirm disbursement.',
      });
      return;
    }

    if (receiptPhotoUrl && !isSafeUploadedUrl(receiptPhotoUrl)) {
      res.status(400).json({ error: 'Invalid receipt attachment URL.' });
      return;
    }

    let updatedLoan: LoanRequest | null = null;

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) return draft;

      if (!hasAccountsCommitteeAccess(draft, viewer)) {
        throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
      }

      if (loan.borrowerId === viewer.id) {
        throw new Error('CANNOT_SELF_REVIEW');
      }
      if (
        loan.status !== 'approved_pending_disbursement' &&
        loan.status !== 'pending_accounts_decision'
      ) {
        throw new Error('NOT_READY_FOR_DISBURSEMENT');
      }
      if (loan.shuraDeclineSummary) {
        throw new Error('NOT_READY_FOR_DISBURSEMENT');
      }
      if (Array.isArray(loan.shuraReviews) && loan.shuraReviews.length > 0) {
        const { approveCount, hasDecline } = countShuraApprovalsInRound(loan);
        if (hasDecline || approveCount < SHURA_REQUIRED_SIGNATURES) {
          throw new Error('NOT_READY_FOR_DISBURSEMENT');
        }
      }

      const finalSettlementChannel: SettlementChannel =
        requestedSettlementChannel || loan.accountsDecision?.settlementChannel || 'central_account';

      if (
        finalSettlementChannel === 'p2p' &&
        (loan.p2pFundedAmount || 0) <= 0 &&
        transactionNumber.length < 3
      ) {
        // Still require either acknowledged P2P transfers or an explicit settlement reference when activating directly
        throw new Error('P2P_FUNDING_OR_REF_REQUIRED');
      }

      const breakdownRes = normalizeFundingBreakdown({
        loanAmount: loan.amount,
        requestedSource: requestedFundingSource || loan.accountsDecision?.fundingSource,
        requestedBreakdown: requestedFundingBreakdown || loan.accountsDecision?.fundingBreakdown,
      });
      if (!breakdownRes.ok && 'error' in breakdownRes) {
        throw new Error(`INVALID_BREAKDOWN:${breakdownRes.error}`);
      }
      const { fundingSource, fundingBreakdown } = breakdownRes;

      const overview = buildDashboardOverview(draft, viewer);
      if (loan.amount > overview.treasury.availableLiquidity) {
        throw new Error('INSUFFICIENT_LIQUIDITY');
      }

      let existingSensitive: {
        emergencyContext?: string;
        disbursementAccount?: string;
        channel?: 'bank' | 'mfs';
        provider?: string;
      } = {};
      try {
        existingSensitive = decryptSensitiveObject(loan.encryptedSensitiveNotes);
      } catch {
        existingSensitive = {};
      }

      const finalChannel = overrideChannel || existingSensitive.channel || 'bank';
      const finalProvider = overrideProvider || existingSensitive.provider || 'Bank / MFS Transfer';
      const signedAt = new Date().toISOString();
      const signatureHash = computeSha256Hash({
        disburse: loan.id,
        applicationId: loan.applicationId || loan.id,
        amount: loan.amount,
        signedBy: viewer.id,
        signedAt,
        settlementChannel: finalSettlementChannel,
        fundingSource,
        fundingBreakdown,
        channel: finalChannel,
        provider: finalProvider,
        transactionNumber: transactionNumber || undefined,
      });

      loan.status = 'active';
      loan.disbursedAt = signedAt;
      loan.disbursementSignature = {
        signedById: viewer.id,
        signedByName: viewer.name,
        signedByRole: viewer.role,
        signedAt,
        signatureHash,
        ...(transactionNumber ? { transactionNumber } : {}),
      };

      const accountsDisbursement: AccountsDisbursementRecord = {
        disbursedById: viewer.id,
        disbursedByName: viewer.name,
        disbursedByCode: viewer.memberCode,
        disbursedByRole: viewer.role,
        disbursedAt: signedAt,
        channel: finalChannel,
        provider: finalProvider,
        transactionNumber: transactionNumber || (finalSettlementChannel === 'p2p' ? 'P2P-ACK-SETTLED' : loan.id),
        ...(receiptPhotoUrl ? { receiptPhotoUrl } : {}),
        ...(notes ? { notes } : {}),
        signatureHash,
        settlementChannel: finalSettlementChannel,
        fundingSource,
        fundingBreakdown,
      };
      loan.accountsDisbursement = accountsDisbursement;

      const dueDay = draft.fundConfig.monthlyDueDay ?? 10;
      loan.installments = loan.installments.map((inst, idx) => ({
        ...inst,
        dueDate: computeInstallmentDueDate(signedAt, idx + 1, dueDay),
      }));

      loan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan,
        sensitiveNotes: {
          emergencyContext: existingSensitive.emergencyContext || loan.purpose,
          disbursementAccount: existingSensitive.disbursementAccount || '',
          channel: finalChannel,
          provider: finalProvider,
        },
        nowIso: signedAt,
      });

      const appId = loan.applicationId || loan.id;
      const firstDueDate =
        loan.installments[0]?.dueDate || computeInstallmentDueDate(signedAt, 1, dueDay);
      const borrower = draft.users.find((u) => u.id === loan.borrowerId);
      if (borrower) {
        queueEmailNotification(draft, {
          type: 'loan_disbursed_active',
          recipientEmail: borrower.email,
          recipientName: borrower.name,
          recipientUserId: borrower.id,
          subject: `Qard Hasan Disbursed & Active: ${appId}`,
          body: `As-Salamu Alaikum ${borrower.name}, ${viewer.name} disbursed ${loan.amount} ${draft.fundConfig.currency} for ${appId} via ${finalSettlementChannel === 'p2p' ? 'P2P Direct' : finalChannel.toUpperCase()} (${finalProvider}).${transactionNumber ? ` TrxID: ${transactionNumber}.` : ''} Qard Hasan active; 1st due date: ${firstDueDate}.`,
          relatedId: loan.id,
        });
      }

      updatedLoan = loan;

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_DISBURSED',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} disbursed ${loan.amount} via ${finalSettlementChannel} / ${finalChannel.toUpperCase()} (${finalProvider}) from ${fundingSource} to ${loan.borrowerName} (${appId})${transactionNumber ? ` [Trx #${transactionNumber}]` : ''} — 1st installment ${firstDueDate}`,
        payload: {
          loanId: loan.id,
          applicationId: appId,
          borrowerId: loan.borrowerId,
          amount: loan.amount,
          settlementChannel: finalSettlementChannel,
          fundingSource,
          fundingBreakdown,
          channel: finalChannel,
          provider: finalProvider,
          transactionNumber: transactionNumber || undefined,
          firstInstallmentDueDate: firstDueDate,
          signatureHash,
        },
      });

      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan request not found.' });
      return;
    }

    const finalLoan = updatedLoan as LoanRequest;
    {
      const borrower = latestState.users.find((u) => u.id === finalLoan.borrowerId);
      if (borrower?.email) {
        const firstDue = finalLoan.installments[0]?.dueDate || '';
        dispatchTransactionEmails([
          {
            to: borrower.email,
            recipientName: borrower.name,
            fundName: latestState.fundConfig.fundName,
            currency: latestState.fundConfig.currency,
            eventTitle: 'Qard Hasan Disbursed & Active',
            transactionType: 'Loan Disbursement (0% Qard Hasan)',
            referenceId: finalLoan.applicationId || finalLoan.id,
            amount: finalLoan.amount,
            statusLabel: 'Active — Disbursed',
            summaryText: `${viewer.name} (Accounts Committee) completed treasury disbursement for your Qard Hasan loan (${finalLoan.applicationId || finalLoan.id}). Your ${finalLoan.installmentMonths}-month repayment schedule is now active.`,
            details: [
              ...(transactionNumber
                ? [{ label: 'Transaction Number', value: transactionNumber }]
                : []),
              {
                label: 'Fund Source',
                value: (finalLoan.accountsDisbursement?.fundingSource || 'monthly_contributions').replace(/_/g, ' '),
              },
              { label: 'First Installment Date', value: firstDue || '10th of next month' },
              {
                label: 'Monthly Installment',
                value: `${finalLoan.monthlyInstallment} ${latestState.fundConfig.currency}`,
              },
              { label: 'Disbursed By', value: viewer.name },
            ],
            timestampIso: finalLoan.disbursedAt,
          },
        ]);
      }
    }

    broadcastRealtimeEvent('loan:reviewed', {
      loanId: id,
      applicationId: finalLoan.applicationId,
      borrowerId: finalLoan.borrowerId,
      decision: 'disbursed',
    });
    broadcastRealtimeEvent('notification:created', {
      type: 'loan_disbursed_active',
      recipientUserId: finalLoan.borrowerId,
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_DISBURSED',
      resourceType: 'loan',
      resourceId: id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
      res.status(403).json({
        error: 'Only active Accounts Committee members can execute Bank/MFS disbursement.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
      res.status(403).json({
        error: 'Governance rule: Committee members cannot execute disbursement on their own loan.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'NOT_READY_FOR_DISBURSEMENT') {
      res.status(409).json({
        error: 'Application must receive all required Shura Committee signatures before disbursement.',
      });
      return;
    }
    if (err instanceof Error && err.message.startsWith('INVALID_BREAKDOWN:')) {
      res.status(400).json({ error: err.message.slice('INVALID_BREAKDOWN:'.length) });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_FUNDING_OR_REF_REQUIRED') {
      res.status(400).json({
        error: 'Confirm either borrower P2P transfer acknowledgement(s) or a valid Transaction Number before activating.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'INSUFFICIENT_LIQUIDITY') {
      res.status(400).json({
        error: 'Insufficient available cooperative liquidity for disbursement.',
      });
      return;
    }
    console.error('Disbursement error:', err);
    res.status(500).json({ error: 'Failed to disburse loan.' });
  }
}

apiRouter.post(
  '/loans/:id/accounts-disburse',
  requireAuth,
  async (req: AuthenticatedRequest, res) => handleLoanDisbursementRequest(req, res, true)
);

apiRouter.post(
  '/loans/:id/disburse',
  requireAuth,
  async (req: AuthenticatedRequest, res) => handleLoanDisbursementRequest(req, res, false)
);

}
