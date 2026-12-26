import type { Router } from 'express';
import {
  allocateInstallmentAmountFifo,
  appendAuditLog,
  broadcastRealtimeEvent,
  computeInstallmentDueDate,
  computeTargetLoanP2pFundingSummary,
  decryptSensitiveObject,
  dispatchTransactionEmails,
  encryptSensitiveObject,
  getDhakaCurrentYearMonth,
  getDhakaTodayYmd,
  getEffectiveMemberCommitteeAccess,
  getInstallmentPendingAmount,
  getInstallmentRemainingDueBeforeP2p,
  getMemberCommitteeAccess,
  getMemberOpenP2pAssignedByInstallment,
  hasAccountsCommitteeAccess,
  hasCentralDepositVerifierAccess,
  hydrateLoanForViewer,
  isSafeUploadedUrl,
  maskReference,
  queueEmailNotification,
  requireAuth,
  requireGovernanceAccess,
  resolveCentralDepositReviewers,
  round2,
  updateDatabaseState,
  userHasRole,
  type AuthenticatedRequest,
  type InstallmentItem,
  type InstallmentSubmissionEntry,
  type LoanRequest,
  type P2pPaymentAssignment,
  type SettlementChannel,
  type StoredUser,
} from '../shared.ts';

export function registerLoanRepaymentAndRescheduleRoutes(apiRouter: Router): void {
apiRouter.post(
  '/loans/:id/installments/submit-consolidated',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const requestedNumbersRaw = Array.isArray(req.body?.installmentNumbers)
        ? (req.body.installmentNumbers as unknown[])
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1)
        : [];
      const requestedNumbers = Array.from(new Set(requestedNumbersRaw)).sort((a, b) => a - b);
      const requestedAmountRaw =
        req.body?.amount !== undefined && req.body?.amount !== ''
          ? Number(req.body.amount)
          : undefined;
      const channel = req.body?.channel === 'mfs' ? 'mfs' : 'bank';
      const providerName = String(req.body?.providerName || '').trim();
      const referenceId = String(req.body?.referenceId || '').trim();
      const senderAccount = String(req.body?.senderAccount || '').trim();
      const notes = String(req.body?.notes || '').trim();
      const receiptPhotoUrl = String(req.body?.receiptPhotoUrl || '').trim();
      const p2pAssignmentId = String(req.body?.p2pAssignmentId || '').trim();
      const settlementChannel: SettlementChannel =
        p2pAssignmentId || req.body?.settlementChannel === 'p2p' ? 'p2p' : 'central_account';
      let p2pTargetLoanId = String(req.body?.p2pTargetLoanId || '').trim();

      if (
        requestedAmountRaw !== undefined &&
        (!Number.isFinite(requestedAmountRaw) || requestedAmountRaw <= 0)
      ) {
        res.status(400).json({ error: 'Installment repayment amount must be greater than zero.' });
        return;
      }
      if (!providerName || !referenceId || !senderAccount) {
        res
          .status(400)
          .json({ error: 'Payment provider, sender account/number, and reference TrxID are required.' });
        return;
      }
      if (settlementChannel === 'p2p' && !p2pTargetLoanId && !p2pAssignmentId) {
        res.status(400).json({
          error: 'Select the approved Qard Hasan borrower to receive this P2P installment transfer.',
        });
        return;
      }
      if (receiptPhotoUrl && !isSafeUploadedUrl(receiptPhotoUrl)) {
        res.status(400).json({ error: 'Invalid repayment receipt attachment URL.' });
        return;
      }

      const viewer = req.authUser!;
      let updatedLoan: LoanRequest | null = null;
      let submittedTotalAmount = 0;
      let batchGroupId = '';
      let coveredAllocations: Array<{ installmentNumber: number; amount: number; dueDate?: string }> =
        [];

      const latestState = await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        if (loan.borrowerId !== viewer.id && !hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('FORBIDDEN');
        }
        if (loan.status !== 'active') {
          throw new Error('LOAN_NOT_ACTIVE');
        }

        let linkedAssignment: P2pPaymentAssignment | undefined;
        if (p2pAssignmentId) {
          linkedAssignment = (draft.p2pAssignments || []).find((a) => a.id === p2pAssignmentId);
          if (!linkedAssignment) {
            throw new Error('P2P_ASSIGNMENT_NOT_FOUND');
          }
          if (linkedAssignment.payerUserId !== loan.borrowerId) {
            throw new Error('P2P_ASSIGNMENT_NOT_YOURS');
          }
          if (linkedAssignment.paymentType !== 'installment') {
            throw new Error('P2P_ASSIGNMENT_TYPE_MISMATCH');
          }
          if (linkedAssignment.status !== 'assigned') {
            throw new Error('P2P_ASSIGNMENT_NOT_OPEN');
          }
          if (!p2pTargetLoanId) {
            p2pTargetLoanId = linkedAssignment.targetLoanId;
          }
        }

        const currentMonthKey = getDhakaCurrentYearMonth().monthKey;
        const openP2pByInst = getMemberOpenP2pAssignedByInstallment(
          draft.p2pAssignments,
          loan.borrowerId
        );

        const sortedSchedule = [...(loan.installments || [])].sort(
          (a, b) => a.installmentNumber - b.installmentNumber
        );

        if (
          linkedAssignment?.installmentAllocations &&
          linkedAssignment.installmentAllocations.length > 0 &&
          (requestedAmountRaw === undefined ||
            Math.abs(requestedAmountRaw - linkedAssignment.assignedAmount) < 0.01)
        ) {
          for (const alloc of linkedAssignment.installmentAllocations) {
            const inst = sortedSchedule.find((i) => i.installmentNumber === alloc.installmentNumber);
            if (!inst) throw new Error('INSTALLMENT_NOT_FOUND');
            const rem = getInstallmentRemainingDueBeforeP2p(inst);
            if (inst.status === 'paid' || rem < alloc.amount) {
              throw new Error('INSTALLMENT_ALREADY_SUBMITTED');
            }
          }
          coveredAllocations = linkedAssignment.installmentAllocations.map((a) => ({ ...a }));
          submittedTotalAmount = round2(
            coveredAllocations.reduce((sum, a) => sum + a.amount, 0)
          );
        } else {
          const targetInsts =
            requestedNumbers.length > 0
              ? requestedNumbers.map((num) => {
                  const found = sortedSchedule.find((i) => i.installmentNumber === num);
                  if (!found) throw new Error('INSTALLMENT_NOT_FOUND');
                  return found;
                })
              : sortedSchedule.filter((inst) => {
                  const dueMonth = (inst.dueDate || '').slice(0, 7);
                  const isDueNow = Boolean(dueMonth && dueMonth <= currentMonthKey) || inst.status === 'overdue';
                  return isDueNow && getInstallmentRemainingDueBeforeP2p(inst) > 0;
                });

          if (targetInsts.length === 0) {
            throw new Error('INSTALLMENT_ALREADY_SUBMITTED');
          }

          let openP2pTotalOnTargets = 0;
          const payableCandidates = targetInsts.map((inst) => {
            const remUnsettled = getInstallmentRemainingDueBeforeP2p(inst);
            const openP2pForInst = openP2pByInst.get(inst.installmentNumber) || 0;
            openP2pTotalOnTargets = round2(openP2pTotalOnTargets + openP2pForInst);
            const maxPayable =
              settlementChannel === 'central_account'
                ? round2(Math.max(0, remUnsettled - openP2pForInst))
                : remUnsettled;
            return {
              installmentNumber: inst.installmentNumber,
              remainingAmount: maxPayable,
              dueDate: inst.dueDate,
            };
          });

          const totalMaxPayable = round2(
            payableCandidates.reduce((sum, item) => sum + item.remainingAmount, 0)
          );
          if (totalMaxPayable <= 0) {
            if (settlementChannel === 'central_account' && openP2pTotalOnTargets > 0) {
              throw new Error(
                `P2P_RESERVED_FOR_INSTALLMENT:${targetInsts.map((i) => i.installmentNumber).join(',')}:${openP2pTotalOnTargets}`
              );
            }
            throw new Error('INSTALLMENT_ALREADY_SUBMITTED');
          }

          const resolvedTotal =
            requestedAmountRaw !== undefined
              ? round2(requestedAmountRaw)
              : linkedAssignment
                ? round2(Math.min(totalMaxPayable, linkedAssignment.assignedAmount))
                : totalMaxPayable;

          if (resolvedTotal <= 0 || resolvedTotal > totalMaxPayable) {
            if (settlementChannel === 'central_account' && openP2pTotalOnTargets > 0) {
              throw new Error(`CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE:${totalMaxPayable}`);
            }
            throw new Error(`INSTALLMENT_AMOUNT_EXCEEDS_DUE:${totalMaxPayable}`);
          }

          coveredAllocations = allocateInstallmentAmountFifo(resolvedTotal, payableCandidates);
          submittedTotalAmount = round2(
            coveredAllocations.reduce((sum, a) => sum + a.amount, 0)
          );
        }

        if (coveredAllocations.length === 0 || submittedTotalAmount <= 0) {
          throw new Error('INSTALLMENT_ALREADY_SUBMITTED');
        }

        let targetLoan: LoanRequest | undefined;
        let targetAccountMasked: string | undefined;
        if (settlementChannel === 'p2p') {
          targetLoan = draft.loans.find((l) => l.id === p2pTargetLoanId);
          if (!targetLoan) {
            throw new Error('P2P_TARGET_LOAN_NOT_FOUND');
          }
          if (
            targetLoan.borrowerId === viewer.id ||
            targetLoan.borrowerId === loan.borrowerId ||
            targetLoan.id === loan.id
          ) {
            throw new Error('P2P_SELF_TRANSFER_FORBIDDEN');
          }
          if (
            targetLoan.status !== 'approved_pending_disbursement' &&
            targetLoan.status !== 'pending_accounts_decision' &&
            targetLoan.status !== 'active'
          ) {
            throw new Error('P2P_TARGET_LOAN_NOT_ELIGIBLE');
          }
          if (targetLoan.accountsDecision?.settlementChannel === 'central_account') {
            throw new Error('P2P_TARGET_IS_CENTRAL_ONLY');
          }
          if (!linkedAssignment) {
            const targetFunding = computeTargetLoanP2pFundingSummary(draft, targetLoan.id);
            if (
              targetFunding.remainingAssignableAmount <= 0 ||
              submittedTotalAmount > targetFunding.remainingAssignableAmount
            ) {
              throw new Error(
                `P2P_EXCEEDS_TARGET_LOAN_DEMAND:${targetFunding.remainingAssignableAmount}`
              );
            }
          }
          try {
            const dec = decryptSensitiveObject<{ disbursementAccount?: string }>(
              targetLoan.encryptedSensitiveNotes
            );
            if (dec.disbursementAccount) {
              targetAccountMasked = maskReference(dec.disbursementAccount);
            }
          } catch {
            targetAccountMasked = undefined;
          }
        }

        const nowIso = new Date().toISOString();
        const maskedRef = maskReference(referenceId);
        batchGroupId = `kisti-batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const coveredNumsLabel = coveredAllocations
          .map((a) => `#${a.installmentNumber}`)
          .join(', ');

        for (let idx = 0; idx < coveredAllocations.length; idx += 1) {
          const alloc = coveredAllocations[idx];
          const inst = loan.installments.find((i) => i.installmentNumber === alloc.installmentNumber);
          if (!inst) throw new Error('INSTALLMENT_NOT_FOUND');

          const encryptedReceipt = encryptSensitiveObject({
            referenceId,
            senderAccount,
            notes:
              notes ||
              `Consolidated installment payment (${coveredNumsLabel}, #${alloc.installmentNumber})`,
          });

          const subEntry: InstallmentSubmissionEntry = {
            id: `inst-sub-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            amount: round2(alloc.amount),
            status: settlementChannel === 'p2p' ? 'awaiting_recipient_ack' : 'pending_verification',
            settlementChannel,
            batchGroupId,
            ...(settlementChannel === 'p2p' && targetLoan
              ? {
                  ...(linkedAssignment ? { p2pAssignmentId: linkedAssignment.id } : {}),
                  p2pTargetLoanId: targetLoan.id,
                  p2pTargetApplicationId: targetLoan.applicationId || targetLoan.id,
                  p2pRecipientUserId: targetLoan.borrowerId,
                  p2pRecipientName: targetLoan.borrowerName,
                  p2pRecipientCode: targetLoan.borrowerCode,
                  p2pRecipientAccountMasked: targetAccountMasked,
                  p2pPayerConfirmedAt: nowIso,
                }
              : {}),
            submittedAt: nowIso,
            repaymentChannel: channel,
            repaymentProvider: providerName,
            maskedReference: maskedRef,
            receiptPhotoUrl: receiptPhotoUrl || undefined,
            encryptedReceipt,
          };

          inst.partialSubmissions = Array.isArray(inst.partialSubmissions)
            ? [...inst.partialSubmissions, subEntry]
            : [subEntry];
          inst.pendingAmount = getInstallmentPendingAmount(inst);
          inst.status =
            settlementChannel === 'p2p' ? 'awaiting_recipient_ack' : 'pending_verification';
          inst.settlementChannel = settlementChannel;
          if (settlementChannel === 'p2p' && targetLoan) {
            inst.p2pAssignmentId = linkedAssignment?.id;
            inst.p2pTargetLoanId = targetLoan.id;
            inst.p2pTargetApplicationId = targetLoan.applicationId || targetLoan.id;
            inst.p2pRecipientUserId = targetLoan.borrowerId;
            inst.p2pRecipientName = targetLoan.borrowerName;
            inst.p2pRecipientCode = targetLoan.borrowerCode;
            inst.p2pRecipientAccountMasked = targetAccountMasked;
            inst.p2pPayerConfirmedAt = nowIso;
          } else {
            inst.p2pAssignmentId = undefined;
            inst.p2pTargetLoanId = undefined;
            inst.p2pTargetApplicationId = undefined;
            inst.p2pRecipientUserId = undefined;
            inst.p2pRecipientName = undefined;
            inst.p2pRecipientCode = undefined;
            inst.p2pRecipientAccountMasked = undefined;
            inst.p2pPayerConfirmedAt = undefined;
          }
          inst.submittedAt = nowIso;
          inst.repaymentChannel = channel;
          inst.repaymentProvider = providerName;
          inst.maskedReference = maskedRef;
          inst.receiptPhotoUrl = receiptPhotoUrl || undefined;
          inst.encryptedReceipt = encryptedReceipt;
        }

        if (settlementChannel === 'p2p' && linkedAssignment) {
          linkedAssignment.status = 'submitted';
          linkedAssignment.linkedTransactionId = `${loan.id}#batch#${batchGroupId}`;
          linkedAssignment.installmentNumbers = coveredAllocations.map((a) => a.installmentNumber);
          linkedAssignment.submittedAt = nowIso;
          linkedAssignment.updatedAt = nowIso;
        }

        updatedLoan = loan;

        if (settlementChannel === 'p2p' && targetLoan) {
          const recipientUser = draft.users.find((u) => u.id === targetLoan!.borrowerId);
          if (recipientUser) {
            queueEmailNotification(draft, {
              type: 'p2p_transfer_ack_requested',
              recipientEmail: recipientUser.email,
              recipientName: recipientUser.name,
              recipientUserId: recipientUser.id,
              subject: `Confirm P2P Installment (${coveredNumsLabel}) · ${submittedTotalAmount} ${draft.fundConfig.currency}`,
              body: `${viewer.name} sent ${submittedTotalAmount} ${draft.fundConfig.currency} via ${providerName} (Ref ${maskedRef}) for ${targetLoan.applicationId || targetLoan.id}. Tap to confirm receipt.`,
              relatedId: `${loan.id}#${coveredAllocations[0].installmentNumber}`,
            });
          }
        } else {
          const reviewers = resolveCentralDepositReviewers(draft);
          reviewers.forEach((acct) => {
            queueEmailNotification(draft, {
              type: 'loan_repayment_notice',
              recipientEmail: acct.email,
              recipientName: acct.name,
              recipientUserId: acct.id,
              subject: `Central Installment Verification: ${loan.applicationId || loan.id} (${coveredNumsLabel})`,
              body: `${viewer.name} sent ${submittedTotalAmount} ${draft.fundConfig.currency} via ${providerName} (${maskedRef}). Verify bank SMS to credit.`,
              relatedId: `${loan.id}#${coveredAllocations[0].installmentNumber}`,
            });
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action:
            settlementChannel === 'p2p' ? 'REPAYMENT_P2P_SUBMITTED' : 'REPAYMENT_SUBMITTED',
          resourceType: 'repayment',
          resourceId: `${loan.id}#${coveredAllocations[0].installmentNumber}`,
          summary:
            settlementChannel === 'p2p' && targetLoan
              ? `${viewer.name} confirmed consolidated P2P installment ${coveredNumsLabel} (${submittedTotalAmount}) directly to ${targetLoan.borrowerName}`
              : `${viewer.name} submitted consolidated Central installment ${coveredNumsLabel} (${submittedTotalAmount}) via ${providerName}`,
          payload: {
            loanId: loan.id,
            batchGroupId,
            installmentNumbers: coveredAllocations.map((a) => a.installmentNumber),
            installmentAllocations: coveredAllocations,
            amount: submittedTotalAmount,
            channel,
            settlementChannel,
            p2pTargetLoanId: targetLoan?.id,
            providerName,
            maskedReference: maskedRef,
          },
        });

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }

      const finalLoan = updatedLoan as LoanRequest;
      const borrower = latestState.users.find((u) => u.id === finalLoan.borrowerId);
      const coveredNumsLabel = coveredAllocations.map((a) => `#${a.installmentNumber}`).join(', ');
      if (borrower?.email) {
        dispatchTransactionEmails([
          {
            to: borrower.email,
            recipientName: borrower.name,
            fundName: latestState.fundConfig.fundName,
            currency: latestState.fundConfig.currency,
            eventTitle: `Qard Hasan Installment ${coveredNumsLabel} Submitted`,
            transactionType:
              settlementChannel === 'p2p'
                ? 'P2P Consolidated Loan Installment Repayment'
                : 'Consolidated Loan Installment Repayment',
            referenceId: `${finalLoan.id}#${coveredAllocations[0].installmentNumber}`,
            amount: submittedTotalAmount,
            statusLabel:
              settlementChannel === 'p2p'
                ? 'Awaiting Recipient Borrower Acknowledgement'
                : 'Pending Accounts Committee Verification',
            summaryText:
              settlementChannel === 'p2p'
                ? `Consolidated P2P installment transfer (${coveredNumsLabel}, ${submittedTotalAmount}) via ${providerName} was sent and awaits recipient acknowledgement.`
                : `Consolidated installment repayment (${coveredNumsLabel}, ${submittedTotalAmount}) via ${providerName} has been submitted for Accounts Committee verification.`,
            details: [
              { label: 'Loan ID', value: finalLoan.applicationId || finalLoan.id },
              { label: 'Covered Installments', value: coveredNumsLabel },
              {
                label: 'Settlement Mode',
                value: settlementChannel === 'p2p' ? 'P2P Direct' : 'Central Account',
              },
              { label: 'Provider / Channel', value: `${channel.toUpperCase()} · ${providerName}` },
              { label: 'Transaction Ref', value: maskReference(referenceId) },
            ],
            timestampIso: new Date().toISOString(),
          },
        ]);
      }

      broadcastRealtimeEvent('repayment:submitted', {
        loanId: id,
        installmentNumber: coveredAllocations[0]?.installmentNumber,
        settlementChannel,
      });
      broadcastRealtimeEvent('notification:created', {
        type:
          settlementChannel === 'p2p' ? 'p2p_transfer_ack_requested' : 'loan_repayment_notice',
      });
      broadcastRealtimeEvent('audit:updated', {
        action: settlementChannel === 'p2p' ? 'REPAYMENT_P2P_SUBMITTED' : 'REPAYMENT_SUBMITTED',
        resourceType: 'repayment',
        resourceId: `${id}#${coveredAllocations[0]?.installmentNumber}`,
      });
      if (p2pAssignmentId) {
        broadcastRealtimeEvent('p2p:assignment-updated', {
          assignmentId: p2pAssignmentId,
          action: 'submitted',
          payerUserId: finalLoan.borrowerId,
        });
      }

      res.json({
        loan: hydrateLoanForViewer(updatedLoan, viewer, latestState),
        batchGroupId,
        coveredAllocations,
      });
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('P2P_RESERVED_FOR_INSTALLMENT:')) {
        const [, instLabel, openAmt] = err.message.split(':');
        res.status(409).json({
          code: 'P2P_RESERVED_FOR_INSTALLMENT',
          error: `Installment #${instLabel} (${openAmt}) is already assigned for P2P transfer. Complete the P2P transfer or ask Accounts Committee to cancel the assignment before paying Central Account.`,
        });
        return;
      }
      if (
        err instanceof Error &&
        err.message.startsWith('CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE:')
      ) {
        const rem = err.message.slice('CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE:'.length);
        res.status(409).json({
          code: 'CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE',
          error: `Central Account installment payment cannot exceed your remaining unassigned balance (${rem}) after active P2P assignments.`,
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('P2P_EXCEEDS_TARGET_LOAN_DEMAND:')) {
        const cap = err.message.slice('P2P_EXCEEDS_TARGET_LOAN_DEMAND:'.length);
        res.status(400).json({
          code: 'P2P_EXCEEDS_TARGET_LOAN_DEMAND',
          error: `P2P transfer amount exceeds the recipient borrower's remaining demanded loan balance (${cap}).`,
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('INSTALLMENT_AMOUNT_EXCEEDS_DUE:')) {
        const rem = err.message.slice('INSTALLMENT_AMOUNT_EXCEEDS_DUE:'.length);
        res.status(400).json({
          error: `Repayment amount cannot exceed remaining unpaid installment balance (${rem}).`,
        });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Selected P2P payment assignment was not found.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_YOURS') {
        res.status(403).json({ error: 'This P2P payment assignment belongs to another member.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_TYPE_MISMATCH') {
        res.status(400).json({ error: 'This P2P assignment is for monthly savings, not installments.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_OPEN') {
        res.status(409).json({ error: 'This P2P payment assignment has already been submitted or closed.' });
        return;
      }
      if (err instanceof Error && err.message === 'FORBIDDEN') {
        res.status(403).json({ error: 'Only the borrower or treasury staff can submit installments.' });
        return;
      }
      if (err instanceof Error && err.message === 'LOAN_NOT_ACTIVE') {
        res.status(409).json({ error: 'Repayments can only be submitted on active disbursed loans.' });
        return;
      }
      if (err instanceof Error && err.message === 'INSTALLMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Installment number not found on this loan schedule.' });
        return;
      }
      if (err instanceof Error && err.message === 'INSTALLMENT_ALREADY_SUBMITTED') {
        res.status(409).json({ error: 'Installments are already paid or awaiting confirmation.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_TARGET_LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Selected P2P recipient loan was not found.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_SELF_TRANSFER_FORBIDDEN') {
        res.status(403).json({ error: 'You cannot route a P2P repayment to your own loan.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_TARGET_LOAN_NOT_ELIGIBLE') {
        res.status(409).json({ error: 'Selected loan is not eligible to receive P2P funds.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_TARGET_IS_CENTRAL_ONLY') {
        res.status(409).json({
          error: 'Accounts Committee designated that loan for Central Account payout, not P2P.',
        });
        return;
      }
      console.error('Submit consolidated installments error:', err);
      res.status(500).json({ error: 'Failed to submit consolidated installment repayment.' });
    }
  }
);

apiRouter.post(
  '/loans/:id/installments/:installmentNumber/submit',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id, installmentNumber } = req.params;
      const num = Number(installmentNumber);
      const requestedAmountRaw =
        req.body?.amount !== undefined && req.body?.amount !== ''
          ? Number(req.body.amount)
          : undefined;
      const channel = req.body?.channel === 'mfs' ? 'mfs' : 'bank';
      const providerName = String(req.body?.providerName || '').trim();
      const referenceId = String(req.body?.referenceId || '').trim();
      const senderAccount = String(req.body?.senderAccount || '').trim();
      const notes = String(req.body?.notes || '').trim();
      const receiptPhotoUrl = String(req.body?.receiptPhotoUrl || '').trim();
      const p2pAssignmentId = String(req.body?.p2pAssignmentId || '').trim();
      const settlementChannel: SettlementChannel =
        p2pAssignmentId || req.body?.settlementChannel === 'p2p' ? 'p2p' : 'central_account';
      let p2pTargetLoanId = String(req.body?.p2pTargetLoanId || '').trim();

      if (!Number.isInteger(num) || num < 1) {
        res.status(400).json({ error: 'Installment number must be a positive integer.' });
        return;
      }
      if (
        requestedAmountRaw !== undefined &&
        (!Number.isFinite(requestedAmountRaw) || requestedAmountRaw <= 0)
      ) {
        res.status(400).json({ error: 'Installment repayment amount must be greater than zero.' });
        return;
      }
      if (!providerName || !referenceId || !senderAccount) {
        res
          .status(400)
          .json({ error: 'Payment provider, sender account/number, and reference TrxID are required.' });
        return;
      }
      if (settlementChannel === 'p2p' && !p2pTargetLoanId && !p2pAssignmentId) {
        res.status(400).json({
          error: 'Select the approved Qard Hasan borrower to receive this P2P installment transfer.',
        });
        return;
      }
      if (receiptPhotoUrl && !isSafeUploadedUrl(receiptPhotoUrl)) {
        res.status(400).json({ error: 'Invalid repayment receipt attachment URL.' });
        return;
      }

      const viewer = req.authUser!;
      let updatedLoan: LoanRequest | null = null;
      let submittedEntryAmount = 0;

      const latestState = await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        if (loan.borrowerId !== viewer.id && !hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('FORBIDDEN');
        }
        if (loan.status !== 'active') {
          throw new Error('LOAN_NOT_ACTIVE');
        }

        const inst = loan.installments.find((i) => i.installmentNumber === num);
        if (!inst) {
          throw new Error('INSTALLMENT_NOT_FOUND');
        }
        const remainingUnsettled = getInstallmentRemainingDueBeforeP2p(inst);
        if (inst.status === 'paid' || remainingUnsettled <= 0) {
          throw new Error('INSTALLMENT_ALREADY_SUBMITTED');
        }

        const openP2pByInst = getMemberOpenP2pAssignedByInstallment(
          draft.p2pAssignments,
          loan.borrowerId
        );
        const openP2pForInst = openP2pByInst.get(num) || 0;
        const maxCentralPayable = round2(Math.max(0, remainingUnsettled - openP2pForInst));
        if (settlementChannel === 'central_account' && openP2pForInst > 0 && maxCentralPayable <= 0) {
          throw new Error(`P2P_RESERVED_FOR_INSTALLMENT:${num}:${openP2pForInst}`);
        }

        let linkedAssignment: P2pPaymentAssignment | undefined;
        if (p2pAssignmentId) {
          linkedAssignment = (draft.p2pAssignments || []).find((a) => a.id === p2pAssignmentId);
          if (!linkedAssignment) {
            throw new Error('P2P_ASSIGNMENT_NOT_FOUND');
          }
          if (linkedAssignment.payerUserId !== loan.borrowerId) {
            throw new Error('P2P_ASSIGNMENT_NOT_YOURS');
          }
          if (linkedAssignment.paymentType !== 'installment') {
            throw new Error('P2P_ASSIGNMENT_TYPE_MISMATCH');
          }
          if (linkedAssignment.status !== 'assigned') {
            throw new Error('P2P_ASSIGNMENT_NOT_OPEN');
          }
          if (!p2pTargetLoanId) {
            p2pTargetLoanId = linkedAssignment.targetLoanId;
          }
        }

        const defaultUnassignedAmount =
          settlementChannel === 'central_account' && openP2pForInst > 0
            ? maxCentralPayable
            : remainingUnsettled;
        const resolvedAmount =
          requestedAmountRaw !== undefined
            ? round2(requestedAmountRaw)
            : linkedAssignment
              ? round2(Math.min(remainingUnsettled, linkedAssignment.assignedAmount))
              : defaultUnassignedAmount;

        if (
          settlementChannel === 'central_account' &&
          openP2pForInst > 0 &&
          resolvedAmount > maxCentralPayable
        ) {
          throw new Error(`CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE:${maxCentralPayable}`);
        }
        if (resolvedAmount <= 0 || resolvedAmount > remainingUnsettled) {
          throw new Error(`INSTALLMENT_AMOUNT_EXCEEDS_DUE:${remainingUnsettled}`);
        }
        submittedEntryAmount = resolvedAmount;

        let targetLoan: LoanRequest | undefined;
        let targetAccountMasked: string | undefined;
        if (settlementChannel === 'p2p') {
          targetLoan = draft.loans.find((l) => l.id === p2pTargetLoanId);
          if (!targetLoan) {
            throw new Error('P2P_TARGET_LOAN_NOT_FOUND');
          }
          if (
            targetLoan.borrowerId === viewer.id ||
            targetLoan.borrowerId === loan.borrowerId ||
            targetLoan.id === loan.id
          ) {
            throw new Error('P2P_SELF_TRANSFER_FORBIDDEN');
          }
          if (
            targetLoan.status !== 'approved_pending_disbursement' &&
            targetLoan.status !== 'pending_accounts_decision' &&
            targetLoan.status !== 'active'
          ) {
            throw new Error('P2P_TARGET_LOAN_NOT_ELIGIBLE');
          }
          if (targetLoan.accountsDecision?.settlementChannel === 'central_account') {
            throw new Error('P2P_TARGET_IS_CENTRAL_ONLY');
          }
          if (!linkedAssignment) {
            const targetFunding = computeTargetLoanP2pFundingSummary(draft, targetLoan.id);
            if (
              targetFunding.remainingAssignableAmount <= 0 ||
              resolvedAmount > targetFunding.remainingAssignableAmount
            ) {
              throw new Error(
                `P2P_EXCEEDS_TARGET_LOAN_DEMAND:${targetFunding.remainingAssignableAmount}`
              );
            }
          }
          try {
            const dec = decryptSensitiveObject<{ disbursementAccount?: string }>(
              targetLoan.encryptedSensitiveNotes
            );
            if (dec.disbursementAccount) {
              targetAccountMasked = maskReference(dec.disbursementAccount);
            }
          } catch {
            targetAccountMasked = undefined;
          }
        }

        const nowIso = new Date().toISOString();
        const encryptedReceipt = encryptSensitiveObject({
          referenceId,
          senderAccount,
          notes: notes || `Installment #${num} repayment`,
        });
        const maskedRef = maskReference(referenceId);
        const subEntry: InstallmentSubmissionEntry = {
          id: `inst-sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          amount: resolvedAmount,
          status: settlementChannel === 'p2p' ? 'awaiting_recipient_ack' : 'pending_verification',
          settlementChannel,
          ...(settlementChannel === 'p2p' && targetLoan
            ? {
                ...(linkedAssignment ? { p2pAssignmentId: linkedAssignment.id } : {}),
                p2pTargetLoanId: targetLoan.id,
                p2pTargetApplicationId: targetLoan.applicationId || targetLoan.id,
                p2pRecipientUserId: targetLoan.borrowerId,
                p2pRecipientName: targetLoan.borrowerName,
                p2pRecipientCode: targetLoan.borrowerCode,
                p2pRecipientAccountMasked: targetAccountMasked,
                p2pPayerConfirmedAt: nowIso,
              }
            : {}),
          submittedAt: nowIso,
          repaymentChannel: channel,
          repaymentProvider: providerName,
          maskedReference: maskedRef,
          receiptPhotoUrl: receiptPhotoUrl || undefined,
          encryptedReceipt,
        };

        inst.partialSubmissions = Array.isArray(inst.partialSubmissions)
          ? [...inst.partialSubmissions, subEntry]
          : [subEntry];
        inst.pendingAmount = getInstallmentPendingAmount(inst);
        inst.status = settlementChannel === 'p2p' ? 'awaiting_recipient_ack' : 'pending_verification';
        inst.settlementChannel = settlementChannel;
        if (settlementChannel === 'p2p' && targetLoan) {
          inst.p2pAssignmentId = linkedAssignment?.id;
          inst.p2pTargetLoanId = targetLoan.id;
          inst.p2pTargetApplicationId = targetLoan.applicationId || targetLoan.id;
          inst.p2pRecipientUserId = targetLoan.borrowerId;
          inst.p2pRecipientName = targetLoan.borrowerName;
          inst.p2pRecipientCode = targetLoan.borrowerCode;
          inst.p2pRecipientAccountMasked = targetAccountMasked;
          inst.p2pPayerConfirmedAt = nowIso;
          if (linkedAssignment) {
            linkedAssignment.status = 'submitted';
            linkedAssignment.linkedTransactionId = `${loan.id}#${num}#${subEntry.id}`;
            linkedAssignment.installmentNumber = num;
            linkedAssignment.submittedAt = nowIso;
            linkedAssignment.updatedAt = nowIso;
          }
        } else {
          inst.p2pAssignmentId = undefined;
          inst.p2pTargetLoanId = undefined;
          inst.p2pTargetApplicationId = undefined;
          inst.p2pRecipientUserId = undefined;
          inst.p2pRecipientName = undefined;
          inst.p2pRecipientCode = undefined;
          inst.p2pRecipientAccountMasked = undefined;
          inst.p2pPayerConfirmedAt = undefined;
        }
        inst.submittedAt = nowIso;
        inst.repaymentChannel = channel;
        inst.repaymentProvider = providerName;
        inst.maskedReference = maskedRef;
        inst.receiptPhotoUrl = receiptPhotoUrl || undefined;
        inst.encryptedReceipt = encryptedReceipt;

        updatedLoan = loan;

        if (settlementChannel === 'p2p' && targetLoan) {
          const recipientUser = draft.users.find((u) => u.id === targetLoan!.borrowerId);
          if (recipientUser) {
            queueEmailNotification(draft, {
              type: 'p2p_transfer_ack_requested',
              recipientEmail: recipientUser.email,
              recipientName: recipientUser.name,
              recipientUserId: recipientUser.id,
              subject: `Confirm P2P Installment #${num} · ${resolvedAmount} ${draft.fundConfig.currency}`,
              body: `${viewer.name} sent ${resolvedAmount} ${draft.fundConfig.currency} via ${providerName} (Ref ${maskedRef}) for ${targetLoan.applicationId || targetLoan.id}. Tap to confirm receipt.`,
              relatedId: `${loan.id}#${num}`,
            });
          }
        } else {
          const reviewers = resolveCentralDepositReviewers(draft);
          reviewers.forEach((acct) => {
            queueEmailNotification(draft, {
              type: 'loan_repayment_notice',
              recipientEmail: acct.email,
              recipientName: acct.name,
              recipientUserId: acct.id,
              subject: `Installment #${num} Verification: ${loan.applicationId || loan.id}`,
              body: `${viewer.name} sent ${resolvedAmount} ${draft.fundConfig.currency} via ${providerName} (${maskedRef}). Verify bank SMS to credit.`,
              relatedId: `${loan.id}#${num}`,
            });
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action:
            settlementChannel === 'p2p' ? 'REPAYMENT_P2P_SUBMITTED' : 'REPAYMENT_SUBMITTED',
          resourceType: 'repayment',
          resourceId: `${loan.id}#${num}`,
          summary:
            settlementChannel === 'p2p' && targetLoan
              ? `${viewer.name} confirmed P2P installment #${num} (${resolvedAmount}) directly to ${targetLoan.borrowerName} awaiting recipient acknowledgement`
              : `${viewer.name} submitted Central installment #${num} repayment (${resolvedAmount}) via ${providerName}`,
          payload: {
            loanId: loan.id,
            installmentNumber: num,
            submissionId: subEntry.id,
            amount: resolvedAmount,
            channel,
            settlementChannel,
            p2pTargetLoanId: targetLoan?.id,
            providerName,
            maskedReference: maskedRef,
          },
        });

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }

      {
        const finalLoan = updatedLoan as LoanRequest;
        const borrower = latestState.users.find((u) => u.id === finalLoan.borrowerId);
        const instItem = finalLoan.installments.find((i) => i.installmentNumber === num);
        if (borrower?.email && instItem) {
          dispatchTransactionEmails([
            {
              to: borrower.email,
              recipientName: borrower.name,
              fundName: latestState.fundConfig.fundName,
              currency: latestState.fundConfig.currency,
              eventTitle: `Qard Hasan Installment #${num} Submitted`,
              transactionType:
                settlementChannel === 'p2p'
                  ? 'P2P Loan Installment Repayment'
                  : 'Loan Installment Repayment',
              referenceId: `${finalLoan.id}#${num}`,
              amount: submittedEntryAmount || instItem.amount,
              statusLabel:
                settlementChannel === 'p2p'
                  ? 'Awaiting Recipient Borrower Acknowledgement'
                  : 'Pending Accounts Committee Verification',
              summaryText:
                settlementChannel === 'p2p'
                  ? `Installment #${num} P2P transfer (${submittedEntryAmount || instItem.amount}) via ${providerName} was sent to ${instItem.p2pRecipientName || 'designated recipient'} and awaits their receipt acknowledgement.`
                  : `Installment #${num} repayment (${submittedEntryAmount || instItem.amount}) via ${providerName} has been submitted for Accounts Committee verification.`,
              details: [
                { label: 'Loan ID', value: finalLoan.applicationId || finalLoan.id },
                {
                  label: 'Settlement Mode',
                  value: settlementChannel === 'p2p' ? 'P2P Direct' : 'Central Account',
                },
                { label: 'Provider / Channel', value: `${channel.toUpperCase()} · ${providerName}` },
                { label: 'Transaction Ref', value: maskReference(referenceId) },
              ],
              timestampIso: instItem.submittedAt,
            },
          ]);
        }
      }

      broadcastRealtimeEvent('repayment:submitted', {
        loanId: id,
        installmentNumber: num,
        settlementChannel,
      });
      broadcastRealtimeEvent('notification:created', {
        type:
          settlementChannel === 'p2p' ? 'p2p_transfer_ack_requested' : 'loan_repayment_notice',
      });
      broadcastRealtimeEvent('audit:updated', {
        action: settlementChannel === 'p2p' ? 'REPAYMENT_P2P_SUBMITTED' : 'REPAYMENT_SUBMITTED',
        resourceType: 'repayment',
        resourceId: `${id}#${num}`,
      });
      if (p2pAssignmentId) {
        broadcastRealtimeEvent('p2p:assignment-updated', {
          assignmentId: p2pAssignmentId,
          action: 'submitted',
          payerUserId: (updatedLoan as LoanRequest).borrowerId,
        });
      }
      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('P2P_RESERVED_FOR_INSTALLMENT:')) {
        const [, instLabel, openAmt] = err.message.split(':');
        res.status(409).json({
          code: 'P2P_RESERVED_FOR_INSTALLMENT',
          error: `Installment #${instLabel} (${openAmt}) is already covered by an open P2P payment assignment. Complete the P2P transfer or ask Accounts Committee to cancel the assignment before paying Central Account.`,
        });
        return;
      }
      if (
        err instanceof Error &&
        err.message.startsWith('CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE:')
      ) {
        const rem = err.message.slice('CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE:'.length);
        res.status(409).json({
          code: 'CENTRAL_INSTALLMENT_EXCEEDS_UNASSIGNED_DUE',
          error: `Central Account installment payment cannot exceed your remaining unassigned balance (${rem}) after active P2P assignments.`,
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('P2P_EXCEEDS_TARGET_LOAN_DEMAND:')) {
        const cap = err.message.slice('P2P_EXCEEDS_TARGET_LOAN_DEMAND:'.length);
        res.status(400).json({
          code: 'P2P_EXCEEDS_TARGET_LOAN_DEMAND',
          error: `P2P transfer amount exceeds the recipient borrower's remaining demanded loan balance (${cap}).`,
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('INSTALLMENT_AMOUNT_EXCEEDS_DUE:')) {
        const rem = err.message.slice('INSTALLMENT_AMOUNT_EXCEEDS_DUE:'.length);
        res.status(400).json({
          error: `Repayment amount cannot exceed remaining unpaid installment balance (${rem}).`,
        });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Selected P2P payment assignment was not found.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_YOURS') {
        res.status(403).json({ error: 'This P2P payment assignment belongs to another member.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_TYPE_MISMATCH') {
        res.status(400).json({ error: 'This P2P assignment is for monthly savings, not installments.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_OPEN') {
        res.status(409).json({ error: 'This P2P payment assignment has already been submitted or closed.' });
        return;
      }
      if (err instanceof Error && err.message === 'FORBIDDEN') {
        res.status(403).json({ error: 'Only the borrower or treasury staff can submit installments.' });
        return;
      }
      if (err instanceof Error && err.message === 'LOAN_NOT_ACTIVE') {
        res.status(409).json({ error: 'Repayments can only be submitted on active disbursed loans.' });
        return;
      }
      if (err instanceof Error && err.message === 'INSTALLMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Installment number not found on this loan schedule.' });
        return;
      }
      if (err instanceof Error && err.message === 'INSTALLMENT_ALREADY_SUBMITTED') {
        res.status(409).json({ error: 'Installment is already paid or awaiting confirmation.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_TARGET_LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Selected P2P recipient loan was not found.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_SELF_TRANSFER_FORBIDDEN') {
        res.status(403).json({ error: 'You cannot route a P2P repayment to your own loan.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_TARGET_LOAN_NOT_ELIGIBLE') {
        res.status(409).json({ error: 'Selected loan is not eligible to receive P2P funds.' });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_TARGET_IS_CENTRAL_ONLY') {
        res.status(409).json({
          error: 'Accounts Committee designated that loan for Central Account payout, not P2P.',
        });
        return;
      }
      console.error('Submit installment error:', err);
      res.status(500).json({ error: 'Failed to submit installment repayment.' });
    }
  }
);

apiRouter.post(
  '/loans/:id/installments/:installmentNumber/p2p-acknowledge',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id, installmentNumber } = req.params;
      const num = Number(installmentNumber);
      const decision =
        req.body?.decision === 'acknowledge'
          ? 'acknowledge'
          : req.body?.decision === 'dispute'
            ? 'dispute'
            : null;
      const note = String(req.body?.note || '').trim();
      const submissionId = req.body?.submissionId ? String(req.body.submissionId).trim() : '';

      if (!Number.isInteger(num) || num < 1) {
        res.status(400).json({ error: 'Installment number must be a positive integer.' });
        return;
      }
      if (!decision) {
        res.status(400).json({ error: 'Decision must be "acknowledge" or "dispute".' });
        return;
      }
      if (decision === 'dispute' && note.length < 3) {
        res.status(400).json({
          error: 'Please enter a brief explanation when disputing a P2P installment transfer receipt.',
        });
        return;
      }

      const viewer = req.authUser!;
      let updatedLoan: LoanRequest | null = null;
      let syncedAssignmentId: string | undefined;
      let ackAmount = 0;
      let coveredInstNums: number[] = [num];

      const latestState = await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        const inst = loan.installments.find((i) => i.installmentNumber === num);
        if (!inst) throw new Error('INSTALLMENT_NOT_FOUND');

        const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
        const hasSubs = subs.length > 0;
        const nowIso = new Date().toISOString();
        const todayYmd = getDhakaTodayYmd();

        if (hasSubs) {
          const targetSub = submissionId
            ? subs.find((s) => s.id === submissionId)
            : subs.find(
                (s) => s.status === 'awaiting_recipient_ack' && s.p2pRecipientUserId === viewer.id
              ) || subs.find((s) => s.status === 'awaiting_recipient_ack');

          if (!targetSub) {
            const anyP2pSub = subs.some((s) => s.settlementChannel === 'p2p');
            if (!anyP2pSub && inst.settlementChannel !== 'p2p') {
              throw new Error('NOT_P2P_INSTALLMENT');
            }
            throw new Error('NO_PENDING_P2P_ACK');
          }
          if (targetSub.settlementChannel !== 'p2p') throw new Error('NOT_P2P_INSTALLMENT');
          if (targetSub.p2pRecipientUserId !== viewer.id) throw new Error('NOT_P2P_RECIPIENT');
          if (targetSub.status !== 'awaiting_recipient_ack') throw new Error('NO_PENDING_P2P_ACK');

          const batchItems: Array<{ inst: InstallmentItem; sub: InstallmentSubmissionEntry }> = [];
          if (targetSub.batchGroupId) {
            for (const candidateInst of loan.installments) {
              for (const candidateSub of candidateInst.partialSubmissions || []) {
                if (
                  candidateSub.batchGroupId === targetSub.batchGroupId &&
                  candidateSub.settlementChannel === 'p2p' &&
                  candidateSub.p2pRecipientUserId === viewer.id &&
                  candidateSub.status === 'awaiting_recipient_ack'
                ) {
                  batchItems.push({ inst: candidateInst, sub: candidateSub });
                }
              }
            }
          }
          if (batchItems.length === 0) {
            batchItems.push({ inst, sub: targetSub });
          }

          coveredInstNums = batchItems
            .map((b) => b.inst.installmentNumber)
            .sort((a, b) => a - b);
          ackAmount = round2(batchItems.reduce((sum, b) => sum + b.sub.amount, 0));

          for (const { inst: itemInst, sub: itemSub } of batchItems) {
            const itemSubs = Array.isArray(itemInst.partialSubmissions)
              ? itemInst.partialSubmissions
              : [];
            if (decision === 'acknowledge') {
              itemSub.status = 'paid';
              itemSub.paidAt = nowIso;
              itemSub.p2pRecipientConfirmedAt = nowIso;
              itemSub.p2pRecipientConfirmedBy = viewer.id;
              itemSub.p2pRecipientNote =
                note || 'P2P installment receipt acknowledged by borrower recipient.';
              itemSub.verifiedBy = viewer.id;
              itemSub.verifierName = `${viewer.name} (P2P Recipient)`;

              itemInst.paidAmount = round2(
                Math.min(itemInst.amount, (itemInst.paidAmount || 0) + itemSub.amount)
              );
              itemInst.pendingAmount = getInstallmentPendingAmount(itemInst);
              if (itemInst.paidAmount >= itemInst.amount) {
                itemInst.status = 'paid';
                itemInst.paidAt = nowIso;
                itemInst.verifiedBy = viewer.id;
                itemInst.verifierName = `${viewer.name} (P2P Recipient)`;
                itemInst.rejectionNote = undefined;
                itemInst.rejectedBy = undefined;
                itemInst.rejectedAt = undefined;
              } else {
                const nextOpen = itemSubs.find(
                  (s) =>
                    s.id !== itemSub.id &&
                    (s.status === 'awaiting_recipient_ack' || s.status === 'pending_verification')
                );
                if (nextOpen) {
                  itemInst.status =
                    nextOpen.status === 'awaiting_recipient_ack'
                      ? 'awaiting_recipient_ack'
                      : 'pending_verification';
                  itemInst.settlementChannel = nextOpen.settlementChannel;
                  itemInst.p2pAssignmentId = nextOpen.p2pAssignmentId;
                  itemInst.p2pTargetLoanId = nextOpen.p2pTargetLoanId;
                  itemInst.p2pTargetApplicationId = nextOpen.p2pTargetApplicationId;
                  itemInst.p2pRecipientUserId = nextOpen.p2pRecipientUserId;
                  itemInst.p2pRecipientName = nextOpen.p2pRecipientName;
                  itemInst.p2pRecipientCode = nextOpen.p2pRecipientCode;
                  itemInst.p2pRecipientAccountMasked = nextOpen.p2pRecipientAccountMasked;
                  itemInst.repaymentProvider = nextOpen.repaymentProvider;
                  itemInst.maskedReference = nextOpen.maskedReference;
                  itemInst.encryptedReceipt = nextOpen.encryptedReceipt;
                } else {
                  itemInst.status = itemInst.dueDate < todayYmd ? 'overdue' : 'scheduled';
                  itemInst.p2pAssignmentId = undefined;
                  itemInst.p2pTargetLoanId = undefined;
                  itemInst.p2pTargetApplicationId = undefined;
                  itemInst.p2pRecipientUserId = undefined;
                  itemInst.p2pRecipientName = undefined;
                  itemInst.p2pRecipientCode = undefined;
                  itemInst.p2pRecipientAccountMasked = undefined;
                }
              }

              if (itemSub.p2pTargetLoanId) {
                const targetLoan = draft.loans.find((l) => l.id === itemSub.p2pTargetLoanId);
                if (targetLoan) {
                  targetLoan.p2pFundedAmount = round2(
                    (targetLoan.p2pFundedAmount || 0) + itemSub.amount
                  );
                }
              }
            } else {
              itemSub.status = 'rejected';
              itemSub.p2pRecipientConfirmedAt = nowIso;
              itemSub.p2pRecipientConfirmedBy = viewer.id;
              itemSub.p2pRecipientNote = note;
              itemSub.rejectionNote = note;
              itemSub.rejectedBy = `${viewer.name} (P2P Recipient)`;
              itemSub.rejectedAt = nowIso;

              itemInst.pendingAmount = getInstallmentPendingAmount(itemInst);
              itemInst.rejectionNote = note;
              itemInst.rejectedBy = `${viewer.name} (P2P Recipient)`;
              itemInst.rejectedAt = nowIso;

              const nextOpen = itemSubs.find(
                (s) =>
                  s.id !== itemSub.id &&
                  (s.status === 'awaiting_recipient_ack' || s.status === 'pending_verification')
              );
              if (nextOpen) {
                itemInst.status =
                  nextOpen.status === 'awaiting_recipient_ack'
                    ? 'awaiting_recipient_ack'
                    : 'pending_verification';
                itemInst.settlementChannel = nextOpen.settlementChannel;
                itemInst.p2pAssignmentId = nextOpen.p2pAssignmentId;
                itemInst.p2pTargetLoanId = nextOpen.p2pTargetLoanId;
                itemInst.p2pTargetApplicationId = nextOpen.p2pTargetApplicationId;
                itemInst.p2pRecipientUserId = nextOpen.p2pRecipientUserId;
                itemInst.p2pRecipientName = nextOpen.p2pRecipientName;
                itemInst.p2pRecipientCode = nextOpen.p2pRecipientCode;
                itemInst.p2pRecipientAccountMasked = nextOpen.p2pRecipientAccountMasked;
                itemInst.repaymentProvider = nextOpen.repaymentProvider;
                itemInst.maskedReference = nextOpen.maskedReference;
                itemInst.encryptedReceipt = nextOpen.encryptedReceipt;
              } else {
                itemInst.status = itemInst.dueDate < todayYmd ? 'overdue' : 'scheduled';
                itemInst.submittedAt = undefined;
                itemInst.repaymentChannel = undefined;
                itemInst.repaymentProvider = undefined;
                itemInst.maskedReference = undefined;
                itemInst.receiptPhotoUrl = undefined;
                itemInst.encryptedReceipt = undefined;
                itemInst.p2pAssignmentId = undefined;
              }
            }
          }

          if (decision === 'acknowledge') {
            loan.totalRepaid =
              Math.round(loan.installments.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
            loan.remainingBalance = Math.max(
              0,
              Math.round((loan.amount - loan.totalRepaid) * 100) / 100
            );
            if (loan.remainingBalance <= 0) {
              loan.status = 'repaid';
              loan.completedAt = nowIso;
            }
          }

          const assignmentIdToSync =
            targetSub.p2pAssignmentId ||
            batchItems.find((b) => Boolean(b.sub.p2pAssignmentId))?.sub.p2pAssignmentId;
          if (assignmentIdToSync) {
            syncedAssignmentId = assignmentIdToSync;
            const assignment = (draft.p2pAssignments || []).find(
              (a) => a.id === assignmentIdToSync
            );
            if (assignment && assignment.status !== 'cancelled') {
              if (decision === 'acknowledge') {
                assignment.status = 'completed';
                assignment.completedAt = nowIso;
                assignment.updatedAt = nowIso;
              } else {
                assignment.status = 'assigned';
                assignment.submittedAt = undefined;
                assignment.linkedTransactionId = undefined;
                assignment.updatedAt = nowIso;
              }
            }
          }
        } else {
          if (inst.settlementChannel !== 'p2p') throw new Error('NOT_P2P_INSTALLMENT');
          if (inst.p2pRecipientUserId !== viewer.id) throw new Error('NOT_P2P_RECIPIENT');
          if (inst.status !== 'awaiting_recipient_ack') throw new Error('NO_PENDING_P2P_ACK');

          ackAmount = round2(Math.max(0, inst.amount - (inst.paidAmount || 0))) || inst.amount;
          if (decision === 'acknowledge') {
            inst.status = 'paid';
            inst.paidAmount = inst.amount;
            inst.pendingAmount = 0;
            inst.paidAt = nowIso;
            inst.p2pRecipientConfirmedAt = nowIso;
            inst.p2pRecipientConfirmedBy = viewer.id;
            inst.p2pRecipientNote = note || 'P2P installment receipt acknowledged by borrower recipient.';
            inst.verifiedBy = viewer.id;
            inst.verifierName = `${viewer.name} (P2P Recipient)`;
            inst.rejectionNote = undefined;
            inst.rejectedBy = undefined;
            inst.rejectedAt = undefined;

            loan.totalRepaid =
              Math.round(loan.installments.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
            loan.remainingBalance = Math.max(
              0,
              Math.round((loan.amount - loan.totalRepaid) * 100) / 100
            );
            if (loan.remainingBalance <= 0) {
              loan.status = 'repaid';
              loan.completedAt = nowIso;
            }

            if (inst.p2pTargetLoanId) {
              const targetLoan = draft.loans.find((l) => l.id === inst.p2pTargetLoanId);
              if (targetLoan) {
                targetLoan.p2pFundedAmount = round2((targetLoan.p2pFundedAmount || 0) + ackAmount);
              }
            }
            if (inst.p2pAssignmentId) {
              syncedAssignmentId = inst.p2pAssignmentId;
              const assignment = (draft.p2pAssignments || []).find(
                (a) => a.id === inst.p2pAssignmentId
              );
              if (assignment && assignment.status !== 'cancelled') {
                assignment.status = 'completed';
                assignment.completedAt = nowIso;
                assignment.updatedAt = nowIso;
              }
            }
          } else {
            inst.status = inst.dueDate < todayYmd ? 'overdue' : 'scheduled';
            inst.pendingAmount = 0;
            inst.submittedAt = undefined;
            inst.repaymentChannel = undefined;
            inst.repaymentProvider = undefined;
            inst.maskedReference = undefined;
            inst.receiptPhotoUrl = undefined;
            inst.encryptedReceipt = undefined;
            inst.p2pRecipientConfirmedAt = nowIso;
            inst.p2pRecipientConfirmedBy = viewer.id;
            inst.p2pRecipientNote = note;
            inst.rejectionNote = note;
            inst.rejectedBy = `${viewer.name} (P2P Recipient)`;
            inst.rejectedAt = nowIso;

            if (inst.p2pAssignmentId) {
              syncedAssignmentId = inst.p2pAssignmentId;
              const assignment = (draft.p2pAssignments || []).find(
                (a) => a.id === inst.p2pAssignmentId
              );
              if (assignment && assignment.status !== 'cancelled') {
                assignment.status = 'assigned';
                assignment.submittedAt = undefined;
                assignment.linkedTransactionId = undefined;
                assignment.updatedAt = nowIso;
              }
            }
            inst.p2pAssignmentId = undefined;
          }
        }

        updatedLoan = loan;
        const kistiNumsLabel = coveredInstNums.map((n) => `#${n}`).join(', ');

        const payerBorrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (payerBorrower) {
          queueEmailNotification(draft, {
            type:
              decision === 'acknowledge'
                ? 'p2p_transfer_acknowledged'
                : 'p2p_transfer_disputed',
            recipientEmail: payerBorrower.email,
            recipientName: payerBorrower.name,
            recipientUserId: payerBorrower.id,
            subject:
              decision === 'acknowledge'
                ? `P2P Installment ${kistiNumsLabel} Confirmed (${loan.applicationId || loan.id})`
                : `P2P Installment ${kistiNumsLabel} Disputed (${loan.applicationId || loan.id})`,
            body:
              decision === 'acknowledge'
                ? `As-Salamu Alaikum ${payerBorrower.name}, ${viewer.name} confirmed P2P installment ${kistiNumsLabel} (${ackAmount} ${draft.fundConfig.currency}) for ${loan.applicationId || loan.id}. Remaining balance: ${loan.remainingBalance} ${draft.fundConfig.currency}.`
                : `As-Salamu Alaikum ${payerBorrower.name}, ${viewer.name} disputed P2P installment ${kistiNumsLabel} for ${loan.applicationId || loan.id}. Reason: "${note}".`,
            relatedId: `${loan.id}#${num}`,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action:
            decision === 'acknowledge'
              ? 'REPAYMENT_P2P_ACKNOWLEDGED'
              : 'REPAYMENT_P2P_DISPUTED',
          resourceType: 'repayment',
          resourceId: `${loan.id}#${num}`,
          summary: `${viewer.name} ${decision === 'acknowledge' ? 'acknowledged receipt of' : 'disputed'} P2P installment ${kistiNumsLabel} (${ackAmount}) from ${loan.borrowerName}`,
          payload: {
            loanId: loan.id,
            installmentNumber: num,
            installmentNumbers: coveredInstNums,
            submissionId: submissionId || undefined,
            amount: ackAmount,
            decision,
            note: note || undefined,
            remainingBalance: loan.remainingBalance,
            loanStatus: loan.status,
          },
        });

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }

      broadcastRealtimeEvent('repayment:verified', {
        loanId: id,
        installmentNumber: num,
        approved: decision === 'acknowledge',
        settlementChannel: 'p2p',
      });
      broadcastRealtimeEvent('notification:created', {
        type:
          decision === 'acknowledge' ? 'p2p_transfer_acknowledged' : 'p2p_transfer_disputed',
      });
      broadcastRealtimeEvent('audit:updated', {
        action:
          decision === 'acknowledge'
            ? 'REPAYMENT_P2P_ACKNOWLEDGED'
            : 'REPAYMENT_P2P_DISPUTED',
        resourceType: 'repayment',
        resourceId: `${id}#${num}`,
      });
      if (syncedAssignmentId) {
        broadcastRealtimeEvent('p2p:assignment-updated', {
          assignmentId: syncedAssignmentId,
          action: decision === 'acknowledge' ? 'completed' : 'assigned',
          payerUserId: (updatedLoan as LoanRequest).borrowerId,
          recipientUserId: viewer.id,
        });
      }

      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'INSTALLMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Installment number not found on this loan schedule.' });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_P2P_INSTALLMENT') {
        res.status(409).json({
          error: 'Only P2P installment transfers require recipient acknowledgement.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_P2P_RECIPIENT') {
        res.status(403).json({
          error: 'Only the designated P2P recipient borrower can acknowledge or dispute this transfer.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NO_PENDING_P2P_ACK') {
        res.status(409).json({ error: 'This P2P installment transfer is not awaiting acknowledgement.' });
        return;
      }
      console.error('P2P installment acknowledge error:', err);
      res.status(500).json({ error: 'Failed to process P2P installment receipt confirmation.' });
    }
  }
);

apiRouter.patch(
  '/loans/:id/installments/:installmentNumber/verify',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id, installmentNumber } = req.params;
      const num = Number(installmentNumber);
      const rawDecision = req.body?.decision;
      const reviewNote = String(req.body?.reviewNote || '').trim();
      const submissionId = req.body?.submissionId ? String(req.body.submissionId).trim() : '';
      if (!Number.isInteger(num) || num < 1) {
        res.status(400).json({ error: 'Installment number must be a positive integer.' });
        return;
      }
      if (rawDecision !== 'approve' && rawDecision !== 'reject') {
        res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
        return;
      }
      const approve = rawDecision === 'approve';
      if (!approve && !reviewNote) {
        res.status(400).json({
          error:
            'A correction note is required when denying an installment payment so the borrower can fix and resubmit.',
        });
        return;
      }
      const viewer = req.authUser!;
      let updatedLoan: LoanRequest | null = null;
      let verifiedAmount = 0;
      let coveredInstNums: number[] = [num];

      const latestState = await updateDatabaseState((draft) => {
        if (!hasCentralDepositVerifierAccess(draft, viewer)) {
          const access = getMemberCommitteeAccess(draft, viewer.id);
          throw new Error(
            access.hasDesignatedSmsReceiver
              ? 'NOT_SMS_RECEIVER_VERIFIER'
              : 'NOT_ACCOUNTS_COMMITTEE_MEMBER'
          );
        }

        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        const effectiveAccess = getEffectiveMemberCommitteeAccess(draft, viewer);
        const isSmsReceiverVerifier =
          effectiveAccess.hasDesignatedSmsReceiver && effectiveAccess.isSmsReceiver;
        const isSelfReview = loan.borrowerId === viewer.id;
        if (isSelfReview && !isSmsReceiverVerifier) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        const inst = loan.installments.find((i) => i.installmentNumber === num);
        if (!inst) {
          throw new Error('INSTALLMENT_NOT_FOUND');
        }

        const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
        const hasSubs = subs.length > 0;
        const verifierRoleLabel = effectiveAccess.hasDesignatedSmsReceiver
          ? 'Bank Account Holder (SMS Receiver)'
          : 'Accounts Committee';
        const nowIso = new Date().toISOString();
        const todayYmd = getDhakaTodayYmd();

        if (hasSubs) {
          const targetSub = submissionId
            ? subs.find((s) => s.id === submissionId)
            : subs.find((s) => s.status === 'pending_verification' && s.settlementChannel !== 'p2p');

          if (!targetSub) {
            if (subs.some((s) => s.status === 'awaiting_recipient_ack' && s.settlementChannel === 'p2p')) {
              throw new Error('P2P_REQUIRES_RECIPIENT_ACK');
            }
            throw new Error('NO_PENDING_INSTALLMENT');
          }
          if (targetSub.settlementChannel === 'p2p' || targetSub.status === 'awaiting_recipient_ack') {
            throw new Error('P2P_REQUIRES_RECIPIENT_ACK');
          }
          if (targetSub.status !== 'pending_verification') {
            throw new Error('NO_PENDING_INSTALLMENT');
          }

          const batchItems: Array<{ inst: InstallmentItem; sub: InstallmentSubmissionEntry }> = [];
          if (targetSub.batchGroupId) {
            for (const candidateInst of loan.installments) {
              for (const candidateSub of candidateInst.partialSubmissions || []) {
                if (
                  candidateSub.batchGroupId === targetSub.batchGroupId &&
                  candidateSub.settlementChannel !== 'p2p' &&
                  candidateSub.status === 'pending_verification'
                ) {
                  batchItems.push({ inst: candidateInst, sub: candidateSub });
                }
              }
            }
          }
          if (batchItems.length === 0) {
            batchItems.push({ inst, sub: targetSub });
          }
          coveredInstNums = batchItems
            .map((b) => b.inst.installmentNumber)
            .sort((a, b) => a - b);
          verifiedAmount = round2(batchItems.reduce((sum, b) => sum + b.sub.amount, 0));

          for (const { inst: itemInst, sub: itemSub } of batchItems) {
            const itemSubs = Array.isArray(itemInst.partialSubmissions)
              ? itemInst.partialSubmissions
              : [];
            if (approve) {
              itemSub.status = 'paid';
              itemSub.paidAt = nowIso;
              itemSub.verifiedBy = viewer.id;
              itemSub.verifierName = viewer.name;

              itemInst.paidAmount = round2(
                Math.min(itemInst.amount, (itemInst.paidAmount || 0) + itemSub.amount)
              );
              itemInst.pendingAmount = getInstallmentPendingAmount(itemInst);
              if (itemInst.paidAmount >= itemInst.amount) {
                itemInst.status = 'paid';
                itemInst.paidAt = nowIso;
                itemInst.verifiedBy = viewer.id;
                itemInst.verifierName = viewer.name;
                itemInst.rejectionNote = undefined;
                itemInst.rejectedBy = undefined;
                itemInst.rejectedAt = undefined;
              } else {
                const nextOpen = itemSubs.find(
                  (s) =>
                    s.id !== itemSub.id &&
                    (s.status === 'awaiting_recipient_ack' || s.status === 'pending_verification')
                );
                itemInst.status = nextOpen
                  ? nextOpen.status === 'awaiting_recipient_ack'
                    ? 'awaiting_recipient_ack'
                    : 'pending_verification'
                  : itemInst.dueDate < todayYmd
                    ? 'overdue'
                    : 'scheduled';
              }
            } else {
              itemSub.status = 'rejected';
              itemSub.rejectionNote = reviewNote;
              itemSub.rejectedBy = viewer.name;
              itemSub.rejectedAt = nowIso;

              itemInst.pendingAmount = getInstallmentPendingAmount(itemInst);
              const nextOpen = itemSubs.find(
                (s) =>
                  s.id !== itemSub.id &&
                  (s.status === 'awaiting_recipient_ack' || s.status === 'pending_verification')
              );
              itemInst.status = nextOpen
                ? nextOpen.status === 'awaiting_recipient_ack'
                  ? 'awaiting_recipient_ack'
                  : 'pending_verification'
                : itemInst.dueDate < todayYmd
                  ? 'overdue'
                  : 'scheduled';
              if (!nextOpen) {
                itemInst.submittedAt = undefined;
                itemInst.repaymentChannel = undefined;
                itemInst.repaymentProvider = undefined;
                itemInst.maskedReference = undefined;
                itemInst.receiptPhotoUrl = undefined;
                itemInst.encryptedReceipt = undefined;
              }
              itemInst.rejectionNote = reviewNote;
              itemInst.rejectedBy = viewer.name;
              itemInst.rejectedAt = nowIso;
            }
          }

          if (approve) {
            loan.totalRepaid =
              Math.round(loan.installments.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
            loan.remainingBalance = Math.max(
              0,
              Math.round((loan.amount - loan.totalRepaid) * 100) / 100
            );
            if (loan.remainingBalance <= 0) {
              loan.status = 'repaid';
              loan.completedAt = nowIso;
            }
          }
        } else {
          if (inst.settlementChannel === 'p2p' || inst.status === 'awaiting_recipient_ack') {
            throw new Error('P2P_REQUIRES_RECIPIENT_ACK');
          }
          if (inst.status !== 'pending_verification') {
            throw new Error('NO_PENDING_INSTALLMENT');
          }

          verifiedAmount = round2(Math.max(0, inst.amount - (inst.paidAmount || 0))) || inst.amount;
          if (approve) {
            inst.status = 'paid';
            inst.paidAmount = inst.amount;
            inst.pendingAmount = 0;
            inst.paidAt = nowIso;
            inst.verifiedBy = viewer.id;
            inst.verifierName = viewer.name;
            inst.rejectionNote = undefined;
            inst.rejectedBy = undefined;
            inst.rejectedAt = undefined;

            loan.totalRepaid =
              Math.round(loan.installments.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
            loan.remainingBalance = Math.max(0, Math.round((loan.amount - loan.totalRepaid) * 100) / 100);

            if (loan.remainingBalance <= 0) {
              loan.status = 'repaid';
              loan.completedAt = nowIso;
            }
          } else {
            inst.status = inst.dueDate < todayYmd ? 'overdue' : 'scheduled';
            inst.pendingAmount = 0;
            inst.submittedAt = undefined;
            inst.repaymentChannel = undefined;
            inst.repaymentProvider = undefined;
            inst.maskedReference = undefined;
            inst.receiptPhotoUrl = undefined;
            inst.encryptedReceipt = undefined;
            inst.rejectionNote = reviewNote;
            inst.rejectedBy = viewer.name;
            inst.rejectedAt = nowIso;
          }
        }

        updatedLoan = loan;
        const kistiNumsLabel = coveredInstNums.map((n) => `#${n}`).join(', ');

        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (borrower) {
          if (approve) {
            queueEmailNotification(draft, {
              type: 'loan_repayment_notice',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Repayment Verified: ${loan.applicationId || loan.id} Installment ${kistiNumsLabel}`,
              body: `As-Salamu Alaikum ${borrower.name}, installment ${kistiNumsLabel} (${verifiedAmount} ${draft.fundConfig.currency}) for ${loan.applicationId || loan.id} was verified by ${viewer.name} (${verifierRoleLabel}). Balance: ${loan.remainingBalance} ${draft.fundConfig.currency}.`,
              relatedId: `${loan.id}#${num}`,
            });
          } else {
            queueEmailNotification(draft, {
              type: 'loan_repayment_rejected',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Installment ${kistiNumsLabel} Repayment Denied — Action Needed (${loan.applicationId || loan.id})`,
              body: `As-Salamu Alaikum ${borrower.name}, installment ${kistiNumsLabel} (${loan.applicationId || loan.id}) was denied by ${viewer.name}. Note: "${reviewNote}". Please fix TrxID and resubmit.`,
              relatedId: `${loan.id}#${num}`,
            });
          }
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: approve ? 'REPAYMENT_VERIFIED' : 'REPAYMENT_REJECTED',
          resourceType: 'repayment',
          resourceId: `${loan.id}#${num}`,
          summary: `${viewer.name} (${verifierRoleLabel}) ${approve ? 'verified' : 'rejected'} installment ${kistiNumsLabel} (${verifiedAmount}) for ${loan.borrowerName}'s loan`,
          payload: {
            loanId: loan.id,
            installmentNumber: num,
            installmentNumbers: coveredInstNums,
            submissionId: submissionId || undefined,
            amount: verifiedAmount,
            approved: approve,
            verifierRole: verifierRoleLabel,
            smsReceiverSelfVerified: isSelfReview && isSmsReceiverVerifier ? true : undefined,
            reviewNote: reviewNote || undefined,
            remainingBalance: loan.remainingBalance,
            loanStatus: loan.status,
          },
        });

        if (approve && loan.status === 'repaid') {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_REPAID_COMPLETED',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `Qard Hasan loan ${loan.applicationId || loan.id} (${loan.borrowerName}) fully repaid and closed`,
            payload: {
              loanId: loan.id,
              previousStatus: 'active',
              resultingStatus: 'repaid',
              totalRepaid: loan.totalRepaid,
            },
          });
        }

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }

      {
        const finalLoan = updatedLoan as LoanRequest;
        const borrower = latestState.users.find((u) => u.id === finalLoan.borrowerId);
        const instItem = finalLoan.installments.find((i) => i.installmentNumber === num);
        if (borrower?.email && instItem) {
          dispatchTransactionEmails([
            {
              to: borrower.email,
              recipientName: borrower.name,
              fundName: latestState.fundConfig.fundName,
              currency: latestState.fundConfig.currency,
              eventTitle: approve
                ? `Qard Hasan Installment #${num} Verified`
                : `Qard Hasan Installment #${num} Denied — Action Needed`,
              transactionType: 'Loan Installment Verification',
              referenceId: `${finalLoan.id}#${num}`,
              amount: instItem.amount,
              statusLabel: approve
                ? finalLoan.status === 'repaid'
                  ? 'Paid — Loan Fully Repaid'
                  : 'Verified & Credited'
                : 'Rejected — Needs Correction',
              summaryText: approve
                ? `Installment #${num} for loan ${finalLoan.applicationId || finalLoan.id} was verified by ${viewer.name}. Remaining balance: ${finalLoan.remainingBalance} ${latestState.fundConfig.currency}.`
                : `Installment #${num} for loan ${finalLoan.applicationId || finalLoan.id} was declined by ${viewer.name}. Correction Note: "${reviewNote}".`,
              details: [
                { label: 'Loan ID', value: finalLoan.applicationId || finalLoan.id },
                { label: 'Remaining Balance', value: `${finalLoan.remainingBalance} ${latestState.fundConfig.currency}` },
                { label: 'Verified By', value: viewer.name },
              ],
              timestampIso: instItem.paidAt || instItem.rejectedAt,
            },
          ]);
        }
      }

      broadcastRealtimeEvent('repayment:verified', {
        loanId: id,
        installmentNumber: num,
        approved: approve,
      });
      broadcastRealtimeEvent('notification:created', {
        type: approve ? 'loan_repayment_notice' : 'loan_repayment_rejected',
      });
      broadcastRealtimeEvent('audit:updated', {
        action: approve ? 'REPAYMENT_VERIFIED' : 'REPAYMENT_REJECTED',
        resourceType: 'repayment',
        resourceId: `${id}#${num}`,
      });
      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_SMS_RECEIVER_VERIFIER') {
        res.status(403).json({
          error:
            'Only the designated Bank Account Holder (SMS Receiver) can approve or deny Central Account repayments.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can verify Central Account repayments.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_REQUIRES_RECIPIENT_ACK') {
        res.status(409).json({
          error: 'P2P installments enter the ledger only after the designated recipient borrower acknowledges receipt.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Committee members cannot verify or reject their own loan repayments.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'INSTALLMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Installment number not found on this loan schedule.' });
        return;
      }
      if (err instanceof Error && err.message === 'NO_PENDING_INSTALLMENT') {
        res.status(409).json({ error: 'Installment is not pending verification.' });
        return;
      }
      console.error('Verify installment error:', err);
      res.status(500).json({ error: 'Failed to verify installment.' });
    }
  }
);

apiRouter.post(
  '/loans/installments/bulk-verify',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const rawItems: unknown[] = Array.isArray(req.body?.items) ? req.body.items : [];
      const rawDecision = req.body?.decision;
      const reviewNote = String(req.body?.reviewNote || '').trim();

      if (rawDecision !== 'approve' && rawDecision !== 'reject') {
        res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
        return;
      }
      const approve = rawDecision === 'approve';
      if (!approve && !reviewNote) {
        res.status(400).json({
          error:
            'A correction note is required when denying installment payments so borrowers can fix and resubmit.',
        });
        return;
      }

      const seenKeys = new Set<string>();
      const items: Array<{ loanId: string; installmentNumber: number; submissionId?: string }> = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const obj = entry as Record<string, unknown>;
        const loanId = String(obj.loanId || '').trim();
        const installmentNumber = Number(obj.installmentNumber);
        const submissionId = obj.submissionId ? String(obj.submissionId).trim() : '';
        if (!loanId || !Number.isInteger(installmentNumber) || installmentNumber < 1) continue;
        const key = `${loanId}#${installmentNumber}#${submissionId || 'main'}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        items.push({
          loanId,
          installmentNumber,
          ...(submissionId ? { submissionId } : {}),
        });
      }

      if (items.length === 0) {
        res.status(400).json({ error: 'Please select at least one installment submission.' });
        return;
      }
      if (items.length > 100) {
        res.status(400).json({ error: 'You can process at most 100 installments at once.' });
        return;
      }

      const viewer = req.authUser!;
      const processedEvents: Array<{
        key: string;
        loan: LoanRequest;
        num: number;
        coveredInstNums: number[];
        verifiedAmount: number;
        timestampIso: string;
      }> = [];
      const skipped: Array<{ key: string; reason: string }> = [];

      const latestState = await updateDatabaseState((draft) => {
        if (!hasCentralDepositVerifierAccess(draft, viewer)) {
          const access = getMemberCommitteeAccess(draft, viewer.id);
          throw new Error(
            access.hasDesignatedSmsReceiver
              ? 'NOT_SMS_RECEIVER_VERIFIER'
              : 'NOT_ACCOUNTS_COMMITTEE_MEMBER'
          );
        }

        const effectiveAccess = getEffectiveMemberCommitteeAccess(draft, viewer);
        const isSmsReceiverVerifier =
          effectiveAccess.hasDesignatedSmsReceiver && effectiveAccess.isSmsReceiver;
        const verifierRoleLabel = effectiveAccess.hasDesignatedSmsReceiver
          ? 'Bank Account Holder (SMS Receiver)'
          : 'Accounts Committee';
        const nowIso = new Date().toISOString();
        const todayYmd = getDhakaTodayYmd();
        const processedBatchGroups = new Set<string>();

        for (const reqItem of items) {
          const key = `${reqItem.loanId}#${reqItem.installmentNumber}#${reqItem.submissionId || 'main'}`;
          const loan = draft.loans.find((l) => l.id === reqItem.loanId);
          if (!loan) {
            skipped.push({ key, reason: 'LOAN_NOT_FOUND' });
            continue;
          }
          const isSelfReview = loan.borrowerId === viewer.id;
          if (isSelfReview && !isSmsReceiverVerifier) {
            skipped.push({ key, reason: 'CANNOT_SELF_REVIEW' });
            continue;
          }
          const inst = loan.installments.find((i) => i.installmentNumber === reqItem.installmentNumber);
          if (!inst) {
            skipped.push({ key, reason: 'INSTALLMENT_NOT_FOUND' });
            continue;
          }

          const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
          const hasSubs = subs.length > 0;
          let verifiedAmount = 0;
          let coveredInstNums: number[] = [reqItem.installmentNumber];

          if (hasSubs) {
            const targetSub = reqItem.submissionId
              ? subs.find((s) => s.id === reqItem.submissionId)
              : subs.find((s) => s.status === 'pending_verification' && s.settlementChannel !== 'p2p');

            if (!targetSub) {
              skipped.push({
                key,
                reason: subs.some((s) => s.status === 'awaiting_recipient_ack' && s.settlementChannel === 'p2p')
                  ? 'P2P_REQUIRES_RECIPIENT_ACK'
                  : 'NO_PENDING_INSTALLMENT',
              });
              continue;
            }
            if (targetSub.batchGroupId && processedBatchGroups.has(`${loan.id}::${targetSub.batchGroupId}`)) {
              // Already processed atomically as part of a sibling item in the same batch payment.
              continue;
            }
            if (targetSub.settlementChannel === 'p2p' || targetSub.status === 'awaiting_recipient_ack') {
              skipped.push({ key, reason: 'P2P_REQUIRES_RECIPIENT_ACK' });
              continue;
            }
            if (targetSub.status !== 'pending_verification') {
              skipped.push({ key, reason: 'NO_PENDING_INSTALLMENT' });
              continue;
            }

            const batchItems: Array<{ inst: InstallmentItem; sub: InstallmentSubmissionEntry }> = [];
            if (targetSub.batchGroupId) {
              processedBatchGroups.add(`${loan.id}::${targetSub.batchGroupId}`);
              for (const candidateInst of loan.installments) {
                for (const candidateSub of candidateInst.partialSubmissions || []) {
                  if (
                    candidateSub.batchGroupId === targetSub.batchGroupId &&
                    candidateSub.settlementChannel !== 'p2p' &&
                    candidateSub.status === 'pending_verification'
                  ) {
                    batchItems.push({ inst: candidateInst, sub: candidateSub });
                  }
                }
              }
            }
            if (batchItems.length === 0) {
              batchItems.push({ inst, sub: targetSub });
            }
            coveredInstNums = batchItems
              .map((b) => b.inst.installmentNumber)
              .sort((a, b) => a - b);
            verifiedAmount = round2(batchItems.reduce((sum, b) => sum + b.sub.amount, 0));

            for (const { inst: itemInst, sub: itemSub } of batchItems) {
              const itemSubs = Array.isArray(itemInst.partialSubmissions)
                ? itemInst.partialSubmissions
                : [];
              if (approve) {
                itemSub.status = 'paid';
                itemSub.paidAt = nowIso;
                itemSub.verifiedBy = viewer.id;
                itemSub.verifierName = viewer.name;

                itemInst.paidAmount = round2(
                  Math.min(itemInst.amount, (itemInst.paidAmount || 0) + itemSub.amount)
                );
                itemInst.pendingAmount = getInstallmentPendingAmount(itemInst);
                if (itemInst.paidAmount >= itemInst.amount) {
                  itemInst.status = 'paid';
                  itemInst.paidAt = nowIso;
                  itemInst.verifiedBy = viewer.id;
                  itemInst.verifierName = viewer.name;
                  itemInst.rejectionNote = undefined;
                  itemInst.rejectedBy = undefined;
                  itemInst.rejectedAt = undefined;
                } else {
                  const nextOpen = itemSubs.find(
                    (s) =>
                      s.id !== itemSub.id &&
                      (s.status === 'awaiting_recipient_ack' || s.status === 'pending_verification')
                  );
                  itemInst.status = nextOpen
                    ? nextOpen.status === 'awaiting_recipient_ack'
                      ? 'awaiting_recipient_ack'
                      : 'pending_verification'
                    : itemInst.dueDate < todayYmd
                      ? 'overdue'
                      : 'scheduled';
                }
              } else {
                itemSub.status = 'rejected';
                itemSub.rejectionNote = reviewNote;
                itemSub.rejectedBy = viewer.name;
                itemSub.rejectedAt = nowIso;

                itemInst.pendingAmount = getInstallmentPendingAmount(itemInst);
                const nextOpen = itemSubs.find(
                  (s) =>
                    s.id !== itemSub.id &&
                    (s.status === 'awaiting_recipient_ack' || s.status === 'pending_verification')
                );
                itemInst.status = nextOpen
                  ? nextOpen.status === 'awaiting_recipient_ack'
                    ? 'awaiting_recipient_ack'
                    : 'pending_verification'
                  : itemInst.dueDate < todayYmd
                    ? 'overdue'
                    : 'scheduled';
                if (!nextOpen) {
                  itemInst.submittedAt = undefined;
                  itemInst.repaymentChannel = undefined;
                  itemInst.repaymentProvider = undefined;
                  itemInst.maskedReference = undefined;
                  itemInst.receiptPhotoUrl = undefined;
                  itemInst.encryptedReceipt = undefined;
                }
                itemInst.rejectionNote = reviewNote;
                itemInst.rejectedBy = viewer.name;
                itemInst.rejectedAt = nowIso;
              }
            }

            if (approve) {
              loan.totalRepaid =
                Math.round(loan.installments.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
              loan.remainingBalance = Math.max(
                0,
                Math.round((loan.amount - loan.totalRepaid) * 100) / 100
              );
              if (loan.remainingBalance <= 0) {
                loan.status = 'repaid';
                loan.completedAt = nowIso;
              }
            }
          } else {
            if (inst.settlementChannel === 'p2p' || inst.status === 'awaiting_recipient_ack') {
              skipped.push({ key, reason: 'P2P_REQUIRES_RECIPIENT_ACK' });
              continue;
            }
            if (inst.status !== 'pending_verification') {
              skipped.push({ key, reason: 'NO_PENDING_INSTALLMENT' });
              continue;
            }

            verifiedAmount = round2(Math.max(0, inst.amount - (inst.paidAmount || 0))) || inst.amount;
            if (approve) {
              inst.status = 'paid';
              inst.paidAmount = inst.amount;
              inst.pendingAmount = 0;
              inst.paidAt = nowIso;
              inst.verifiedBy = viewer.id;
              inst.verifierName = viewer.name;
              inst.rejectionNote = undefined;
              inst.rejectedBy = undefined;
              inst.rejectedAt = undefined;

              loan.totalRepaid =
                Math.round(loan.installments.reduce((s, i) => s + i.paidAmount, 0) * 100) / 100;
              loan.remainingBalance = Math.max(
                0,
                Math.round((loan.amount - loan.totalRepaid) * 100) / 100
              );

              if (loan.remainingBalance <= 0) {
                loan.status = 'repaid';
                loan.completedAt = nowIso;
              }
            } else {
              inst.status = inst.dueDate < todayYmd ? 'overdue' : 'scheduled';
              inst.pendingAmount = 0;
              inst.submittedAt = undefined;
              inst.repaymentChannel = undefined;
              inst.repaymentProvider = undefined;
              inst.maskedReference = undefined;
              inst.receiptPhotoUrl = undefined;
              inst.encryptedReceipt = undefined;
              inst.rejectionNote = reviewNote;
              inst.rejectedBy = viewer.name;
              inst.rejectedAt = nowIso;
            }
          }

          const kistiNumsLabel = coveredInstNums.map((n) => `#${n}`).join(', ');
          const borrower = draft.users.find((u) => u.id === loan.borrowerId);
          if (borrower) {
            if (approve) {
              queueEmailNotification(draft, {
                type: 'loan_repayment_notice',
                recipientEmail: borrower.email,
                recipientName: borrower.name,
                recipientUserId: borrower.id,
                subject: `Repayment Verified: ${loan.applicationId || loan.id} Installment ${kistiNumsLabel}`,
                body: `As-Salamu Alaikum ${borrower.name}, installment ${kistiNumsLabel} (${verifiedAmount} ${draft.fundConfig.currency}) for ${loan.applicationId || loan.id} was verified by ${viewer.name} (${verifierRoleLabel}). Balance: ${loan.remainingBalance} ${draft.fundConfig.currency}.`,
                relatedId: `${loan.id}#${reqItem.installmentNumber}`,
              });
            } else {
              queueEmailNotification(draft, {
                type: 'loan_repayment_rejected',
                recipientEmail: borrower.email,
                recipientName: borrower.name,
                recipientUserId: borrower.id,
                subject: `Installment ${kistiNumsLabel} Repayment Denied — Action Needed (${loan.applicationId || loan.id})`,
                body: `As-Salamu Alaikum ${borrower.name}, installment ${kistiNumsLabel} (${loan.applicationId || loan.id}) was denied by ${viewer.name}. Note: "${reviewNote}". Please fix TrxID and resubmit.`,
                relatedId: `${loan.id}#${reqItem.installmentNumber}`,
              });
            }
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: approve ? 'REPAYMENT_VERIFIED' : 'REPAYMENT_REJECTED',
            resourceType: 'repayment',
            resourceId: `${loan.id}#${reqItem.installmentNumber}`,
            summary: `${viewer.name} (${verifierRoleLabel}) bulk ${approve ? 'verified' : 'rejected'} installment ${kistiNumsLabel} (${verifiedAmount}) for ${loan.borrowerName}'s loan`,
            payload: {
              loanId: loan.id,
              installmentNumber: reqItem.installmentNumber,
              installmentNumbers: coveredInstNums,
              submissionId: reqItem.submissionId || undefined,
              amount: verifiedAmount,
              approved: approve,
              bulkAction: true,
              bulkBatchSize: items.length,
              verifierRole: verifierRoleLabel,
              smsReceiverSelfVerified: isSelfReview && isSmsReceiverVerifier ? true : undefined,
              reviewNote: reviewNote || undefined,
              remainingBalance: loan.remainingBalance,
              loanStatus: loan.status,
            },
          });

          if (approve && loan.status === 'repaid') {
            appendAuditLog(draft, {
              actor: viewer,
              action: 'LOAN_REPAID_COMPLETED',
              resourceType: 'loan',
              resourceId: loan.id,
              summary: `Qard Hasan loan ${loan.applicationId || loan.id} (${loan.borrowerName}) fully repaid and closed`,
              payload: {
                loanId: loan.id,
                previousStatus: 'active',
                resultingStatus: 'repaid',
                totalRepaid: loan.totalRepaid,
              },
            });
          }

          processedEvents.push({
            key,
            loan,
            num: reqItem.installmentNumber,
            coveredInstNums,
            verifiedAmount,
            timestampIso: nowIso,
          });
        }

        return draft;
      });

      if (processedEvents.length > 0) {
        const emailPayloads = processedEvents
          .map((ev) => {
            const borrower = latestState.users.find((u) => u.id === ev.loan.borrowerId);
            if (!borrower?.email) return null;
            const kistiNumsLabel = ev.coveredInstNums.map((n) => `#${n}`).join(', ');
            return {
              to: borrower.email,
              recipientName: borrower.name,
              fundName: latestState.fundConfig.fundName,
              currency: latestState.fundConfig.currency,
              eventTitle: approve
                ? `Qard Hasan Installment ${kistiNumsLabel} Verified`
                : `Qard Hasan Installment ${kistiNumsLabel} Denied — Action Needed`,
              transactionType: 'Loan Installment Verification',
              referenceId: `${ev.loan.id}#${ev.num}`,
              amount: ev.verifiedAmount,
              statusLabel: approve
                ? ev.loan.status === 'repaid'
                  ? 'Paid — Loan Fully Repaid'
                  : 'Verified & Credited'
                : 'Rejected — Needs Correction',
              summaryText: approve
                ? `Installment ${kistiNumsLabel} for loan ${ev.loan.applicationId || ev.loan.id} was verified by ${viewer.name}. Remaining balance: ${ev.loan.remainingBalance} ${latestState.fundConfig.currency}.`
                : `Installment ${kistiNumsLabel} for loan ${ev.loan.applicationId || ev.loan.id} was declined by ${viewer.name}. Correction Note: "${reviewNote}".`,
              details: [
                { label: 'Loan ID', value: ev.loan.applicationId || ev.loan.id },
                {
                  label: 'Remaining Balance',
                  value: `${ev.loan.remainingBalance} ${latestState.fundConfig.currency}`,
                },
                { label: 'Verified By', value: viewer.name },
              ],
              timestampIso: ev.timestampIso,
            };
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item));

        if (emailPayloads.length > 0) {
          dispatchTransactionEmails(emailPayloads);
        }

        broadcastRealtimeEvent('repayment:verified', {
          bulk: true,
          count: processedEvents.length,
          approved: approve,
        });
        broadcastRealtimeEvent('notification:created', {
          type: approve ? 'loan_repayment_notice' : 'loan_repayment_rejected',
        });
        broadcastRealtimeEvent('audit:updated', {
          action: approve ? 'REPAYMENT_VERIFIED' : 'REPAYMENT_REJECTED',
          resourceType: 'repayment',
          bulk: true,
        });
      }

      const totalAmount = round2(processedEvents.reduce((sum, ev) => sum + ev.verifiedAmount, 0));
      const processedInstallmentCount = processedEvents.reduce(
        (sum, ev) => sum + ev.coveredInstNums.length,
        0
      );
      res.json({
        processedCount: processedInstallmentCount,
        paymentCount: processedEvents.length,
        skippedCount: skipped.length,
        totalAmount,
        processedKeys: processedEvents.map((ev) => ev.key),
        skipped,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_SMS_RECEIVER_VERIFIER') {
        res.status(403).json({
          error:
            'Only the designated Bank Account Holder (SMS Receiver) can approve or deny Central Account repayments.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can verify Central Account repayments.',
        });
        return;
      }
      console.error('Bulk verify installment error:', err);
      res.status(500).json({ error: 'Failed to process bulk installment verification.' });
    }
  }
);

apiRouter.post('/loans/:id/reschedule', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const requestedMonths = Number(req.body?.requestedMonths);
    const reason = String(req.body?.reason || '').trim();

    if (!Number.isInteger(requestedMonths) || requestedMonths < 1 || requestedMonths > 36) {
      res.status(400).json({ error: 'Requested remaining months must be between 1 and 36.' });
      return;
    }
    if (!reason || reason.length < 6) {
      res.status(400).json({ error: 'Provide a clear reason (at least 6 characters) for rescheduling.' });
      return;
    }

    let updatedLoan: LoanRequest | null = null;
    await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) return draft;
      if (loan.borrowerId !== viewer.id && viewer.role === 'member') {
        throw new Error('FORBIDDEN');
      }
      if (loan.status !== 'active' || loan.remainingBalance <= 0) {
        throw new Error('NOT_ACTIVE');
      }
      if (loan.rescheduleRequest?.status === 'pending') {
        throw new Error('ALREADY_PENDING');
      }
      const now = new Date();
      const { year: dhakaYear, month: dhakaMonth } = getDhakaCurrentYearMonth(now);
      const maturity = new Date(`${draft.fundConfig.maturityDate}T23:59:59.999Z`);
      if (now > maturity) {
        throw new Error('EXCEEDS_MATURITY:0');
      }
      const monthsRemainingUntilMaturity =
        (maturity.getUTCFullYear() - dhakaYear) * 12 +
        (maturity.getUTCMonth() + 1 - dhakaMonth);
      const maxAllowedReschedule = Math.max(1, Math.min(36, monthsRemainingUntilMaturity));
      if (requestedMonths > maxAllowedReschedule) {
        throw new Error(`EXCEEDS_MATURITY:${maxAllowedReschedule}`);
      }

      loan.rescheduleRequest = {
        requestedMonths,
        reason,
        status: 'pending',
        requestedAt: new Date().toISOString(),
      };
      updatedLoan = loan;

      const access = getMemberCommitteeAccess(draft, viewer.id);
      const accountsUsers = access.accountsMembers
        .map((seat) => draft.users.find((u) => u.id === seat.memberId && u.status === 'active'))
        .filter((u): u is StoredUser => Boolean(u));
      const staff =
        accountsUsers.length > 0
          ? accountsUsers
          : draft.users.filter((u) => userHasRole(u, 'admin') && u.status === 'active');
      staff.forEach((mgr) => {
        queueEmailNotification(draft, {
          type: 'loan_repayment_notice',
          recipientEmail: mgr.email,
          recipientName: mgr.name,
          recipientUserId: mgr.id,
          subject: `Loan Reschedule Request: ${loan.applicationId || loan.id} (${viewer.name})`,
          body: `${viewer.name} requested rescheduling remaining balance (${loan.remainingBalance} ${draft.fundConfig.currency}) of ${loan.applicationId || loan.id} across ${requestedMonths} remaining installments. Reason: "${reason}".`,
          relatedId: loan.id,
        });
      });

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_RESCHEDULE_REQUESTED',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} requested rescheduling ${loan.applicationId || loan.id} remaining balance over ${requestedMonths} installments`,
        payload: { loanId: loan.id, requestedMonths, remainingBalance: loan.remainingBalance },
      });
      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan not found.' });
      return;
    }

    broadcastRealtimeEvent('loan:reviewed', { loanId: id, decision: 'reschedule_requested' });
    broadcastRealtimeEvent('notification:created', { type: 'loan_repayment_notice' });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_RESCHEDULE_REQUESTED',
      resourceType: 'loan',
      resourceId: id,
    });
    res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer) });
  } catch (err) {
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      res.status(403).json({ error: 'Only the borrower or Accounts Committee can request rescheduling.' });
      return;
    }
    if (err instanceof Error && err.message === 'NOT_ACTIVE') {
      res.status(409).json({ error: 'Only active loans with remaining balance can be rescheduled.' });
      return;
    }
    if (err instanceof Error && err.message === 'ALREADY_PENDING') {
      res.status(409).json({ error: 'A reschedule request is already awaiting review.' });
      return;
    }
    if (err instanceof Error && err.message.startsWith('EXCEEDS_MATURITY:')) {
      const maxAllowed = Number(err.message.split(':')[1] || 0);
      res.status(400).json({
        error:
          maxAllowed <= 0
            ? 'Cooperative has reached maturity; active loan schedules can no longer be extended.'
            : `Requested reschedule duration cannot exceed ${maxAllowed} month(s) remaining before cooperative maturity.`,
      });
      return;
    }
    console.error('Reschedule request error:', err);
    res.status(500).json({ error: 'Failed to submit loan reschedule request.' });
  }
});

apiRouter.patch(
  '/loans/:id/reschedule/review',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const decision =
        req.body?.decision === 'approve'
          ? 'approve'
          : req.body?.decision === 'reject'
            ? 'reject'
            : null;
      const reviewNote = String(req.body?.reviewNote || '').trim();

      if (!decision) {
        res.status(400).json({ error: 'Decision must be "approve" or "reject".' });
        return;
      }

      let updatedLoan: LoanRequest | null = null;
      await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;
        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        if (!loan.rescheduleRequest || loan.rescheduleRequest.status !== 'pending') {
          throw new Error('NO_PENDING_RESCHEDULE');
        }

        const reviewedAt = new Date().toISOString();
        loan.rescheduleRequest.status = decision === 'approve' ? 'approved' : 'rejected';
        loan.rescheduleRequest.reviewedBy = viewer.name;
        loan.rescheduleRequest.reviewedAt = reviewedAt;
        loan.rescheduleRequest.reviewNote = reviewNote || undefined;

        if (decision === 'approve') {
          const settledOrPending: InstallmentItem[] = [];
          for (const inst of loan.installments) {
            const paidAmt = round2(Math.max(0, inst.paidAmount || 0));
            const pendingAmt = round2(Math.max(0, getInstallmentPendingAmount(inst)));

            if (inst.status === 'paid') {
              const settledAmt = paidAmt > 0 ? paidAmt : round2(inst.amount || 0);
              settledOrPending.push({
                ...inst,
                amount: settledAmt,
                paidAmount: settledAmt,
                pendingAmount: 0,
              });
            } else if (
              inst.status === 'pending_verification' ||
              inst.status === 'awaiting_recipient_ack'
            ) {
              const committedAmt = round2(paidAmt + pendingAmt);
              if (committedAmt > 0) {
                settledOrPending.push({
                  ...inst,
                  amount: Math.min(round2(inst.amount || committedAmt), committedAmt),
                  paidAmount: paidAmt,
                  pendingAmount: pendingAmt,
                });
              }
            } else if (paidAmt > 0) {
              // Freeze any partial repayment already settled so it is never erased or rescheduled
              settledOrPending.push({
                ...inst,
                amount: paidAmt,
                paidAmount: paidAmt,
                pendingAmount: 0,
                status: 'paid',
                paidAt: inst.paidAt || reviewedAt,
              });
            }
          }

          const allocatedSoFar = round2(
            settledOrPending.reduce((sum, i) => sum + round2(i.amount || 0), 0)
          );
          const remainingToSchedule = Math.max(0, round2(loan.amount - allocatedSoFar));
          if (remainingToSchedule <= 0) {
            loan.installments = [...settledOrPending];
            loan.installmentMonths = loan.installments.length;
            loan.monthlyInstallment = 0;
          } else {
            const dueDay = draft.fundConfig.monthlyDueDay ?? 10;
            const newCount = loan.rescheduleRequest.requestedMonths;
            const base = Math.floor((remainingToSchedule / newCount) * 100) / 100;
            const anchor = new Date();

            const newInstallments: InstallmentItem[] = Array.from({ length: newCount }, (_, idx) => {
              const isLast = idx === newCount - 1;
              const amt = isLast
                ? round2(remainingToSchedule - base * (newCount - 1))
                : base;
              return {
                installmentNumber: settledOrPending.length + idx + 1,
                dueDate: computeInstallmentDueDate(anchor, idx + 1, dueDay),
                amount: amt,
                paidAmount: 0,
                status: 'scheduled',
              };
            });

            loan.installments = [...settledOrPending, ...newInstallments];
            loan.installmentMonths = loan.installments.length;
            loan.monthlyInstallment = round2(remainingToSchedule / newCount);
          }

          loan.totalRepaid = round2(
            loan.installments.reduce((sum, i) => sum + round2(i.paidAmount || 0), 0)
          );
          loan.remainingBalance = Math.max(0, round2(loan.amount - loan.totalRepaid));
        }

        updatedLoan = loan;

        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (borrower) {
          queueEmailNotification(draft, {
            type: 'loan_repayment_notice',
            recipientEmail: borrower.email,
            recipientName: borrower.name,
            recipientUserId: borrower.id,
            subject: `Loan Reschedule ${decision === 'approve' ? 'Approved' : 'Declined'}: ${loan.applicationId || loan.id}`,
            body:
              decision === 'approve'
                ? `As-Salamu Alaikum ${borrower.name}, ${viewer.name} approved rescheduling ${loan.applicationId || loan.id} across ${loan.rescheduleRequest.requestedMonths} remaining installments.`
                : `As-Salamu Alaikum ${borrower.name}, ${viewer.name} declined rescheduling for ${loan.applicationId || loan.id}.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
            relatedId: loan.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: decision === 'approve' ? 'LOAN_RESCHEDULE_APPROVED' : 'LOAN_RESCHEDULE_REJECTED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} ${decision === 'approve' ? 'approved' : 'declined'} reschedule request for ${loan.applicationId || loan.id}`,
          payload: {
            loanId: loan.id,
            decision,
            requestedMonths: loan.rescheduleRequest.requestedMonths,
            reviewNote: reviewNote || undefined,
          },
        });
        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', { loanId: id, decision: `reschedule_${decision}` });
      broadcastRealtimeEvent('notification:created', { type: 'loan_repayment_notice' });
      broadcastRealtimeEvent('audit:updated', {
        action: decision === 'approve' ? 'LOAN_RESCHEDULE_APPROVED' : 'LOAN_RESCHEDULE_REJECTED',
        resourceType: 'loan',
        resourceId: id,
      });
      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer) });
    } catch (err) {
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Committee members cannot approve or decline their own loan reschedule request.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NO_PENDING_RESCHEDULE') {
        res.status(409).json({ error: 'No pending reschedule request exists on this loan.' });
        return;
      }
      console.error('Review reschedule error:', err);
      res.status(500).json({ error: 'Failed to review loan reschedule request.' });
    }
  }
);

}
