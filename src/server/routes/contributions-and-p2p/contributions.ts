import type { Router } from 'express';
import {
  allocateContributionAmountFifo,
  appendAuditLog,
  broadcastRealtimeEvent,
  computeSha256Hash,
  computeTargetLoanP2pFundingSummary,
  decryptSensitiveObject,
  dispatchTransactionEmails,
  encryptSensitiveObject,
  getDhakaCurrentYearMonth,
  getEffectiveMemberCommitteeAccess,
  getMemberCommitteeAccess,
  getMemberOpenP2pAssignedByMonth,
  hasCentralDepositVerifierAccess,
  hydrateContributionForViewer,
  isAdminOnlyUser,
  isSafeUploadedUrl,
  loadDatabaseState,
  maskReference,
  queueEmailNotification,
  requireAuth,
  resolveCentralDepositReviewers,
  resolveMonthlyContributionTarget,
  round2,
  updateDatabaseState,
  type AuthenticatedRequest,
  type Contribution,
  type LoanRequest,
  type P2pPaymentAssignment,
  type SettlementChannel,
  type TransactionEmailSummaryInput,
} from '../shared.ts';

export function registerContributionRoutes(apiRouter: Router): void {
apiRouter.get('/contributions', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const access = getEffectiveMemberCommitteeAccess(state, viewer);
    const isGovernance =
      viewer.role === 'admin' || access.isAccountsMember || access.isShuraMember;
    const isBankHolderOnly =
      !isGovernance && (access.isBankHolderMember || access.isSmsReceiver);

    const list = isGovernance
      ? state.contributions
      : isBankHolderOnly
        ? state.contributions.filter((c) => c.settlementChannel !== 'p2p')
        : state.contributions.filter(
            (c) => c.userId === viewer.id || c.p2pRecipientUserId === viewer.id
          );

    const hydrated = list.map((c) => hydrateContributionForViewer(c, viewer, state));
    res.json({ contributions: hydrated });
  } catch (err) {
    console.error('List contributions error:', err);
    res.status(500).json({ error: 'Failed to load savings records.' });
  }
});

apiRouter.post('/contributions', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    if (isAdminOnlyUser(viewer)) {
      res.status(403).json({
        error:
          'Administrator accounts govern site settings, member roles, and audits only and cannot submit member contributions.',
      });
      return;
    }
    const rawMonths = Array.isArray(req.body?.billingMonths)
      ? (req.body.billingMonths as unknown[]).map((m) => String(m || '').trim()).filter(Boolean)
      : [];
    const singleBillingMonth = String(req.body?.billingMonth || '').trim();
    const billingMonths = Array.from(
      new Set(rawMonths.length > 0 ? rawMonths : singleBillingMonth ? [singleBillingMonth] : [])
    ).sort();

    const amount = Number(req.body?.amount);
    const channel = req.body?.channel === 'mfs' ? 'mfs' : 'bank';
    const providerName = String(req.body?.providerName || '').trim();
    const referenceId = String(req.body?.referenceId || '').trim();
    const senderAccount = String(req.body?.senderAccount || '').trim();
    const senderAccountHolder = String(req.body?.senderAccountHolder || '').trim().slice(0, 120);
    const notes = String(req.body?.notes || '').trim();
    const receiptPhotoUrl = String(req.body?.receiptPhotoUrl || '').trim();
    const receiptAiSummary = String(req.body?.receiptAiSummary || '').trim();
    const p2pAssignmentId = String(req.body?.p2pAssignmentId || '').trim();
    const settlementChannel: SettlementChannel =
      p2pAssignmentId || req.body?.settlementChannel === 'p2p' ? 'p2p' : 'central_account';
    let p2pTargetLoanId = String(req.body?.p2pTargetLoanId || '').trim();

    if (billingMonths.length === 0 || billingMonths.length > 12) {
      res.status(400).json({ error: 'Select between 1 and 12 billing months.' });
      return;
    }
    if (!billingMonths.every((m) => /^\d{4}-\d{2}$/.test(m))) {
      res.status(400).json({ error: 'All billing months must be in YYYY-MM format.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Savings amount must be greater than zero.' });
      return;
    }
    if (!providerName || !referenceId || !senderAccount) {
      res
        .status(400)
        .json({ error: 'Provider/bank name, sender account/number, and TrxID/reference are required.' });
      return;
    }
    if (settlementChannel === 'p2p' && !p2pTargetLoanId && !p2pAssignmentId) {
      res.status(400).json({
        error: 'Select the approved Qard Hasan borrower to receive this P2P direct transfer.',
      });
      return;
    }
    if (receiptPhotoUrl && !isSafeUploadedUrl(receiptPhotoUrl)) {
      res.status(400).json({ error: 'Invalid savings receipt attachment URL.' });
      return;
    }

    const count = billingMonths.length;
    const batchGroupId =
      count > 1 ? `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : undefined;
    const submittedAt = new Date().toISOString();
    const createdList: Contribution[] = [];

    const latestState = await updateDatabaseState((draft) => {
      const refDate = new Date();
      const currentMonthKey = getDhakaCurrentYearMonth(refDate).monthKey;
      const futureMonths = billingMonths.filter((m) => m > currentMonthKey);
      if (futureMonths.length > 0) {
        throw new Error(`FUTURE_BILLING_MONTHS:${futureMonths.join(', ')}`);
      }
      const remainingDueByMonth = new Map<string, number>();
      const duplicateMonths = billingMonths.filter((m) => {
        const monthTarget = resolveMonthlyContributionTarget(draft.fundConfig, m, refDate);
        const committed = round2(
          draft.contributions
            .filter(
              (c) => c.userId === viewer.id && c.billingMonth === m && c.status !== 'rejected'
            )
            .reduce((sum, c) => sum + c.amount, 0)
        );
        remainingDueByMonth.set(m, round2(Math.max(0, monthTarget - committed)));
        return committed >= monthTarget;
      });
      if (duplicateMonths.length > 0) {
        throw new Error(`DUPLICATE_MONTHS:${duplicateMonths.join(', ')}`);
      }

      const openP2pByMonth = getMemberOpenP2pAssignedByMonth(draft.p2pAssignments, viewer.id);
      if (settlementChannel === 'central_account') {
        const hasReservedOnSelected = billingMonths.some(
          (m) => (openP2pByMonth.get(m) || 0) > 0
        );
        if (hasReservedOnSelected) {
          const remainingCentralByMonth = new Map<string, number>();
          let totalCentralCap = 0;
          const zeroCentralMonths: string[] = [];
          for (const m of billingMonths) {
            const remDue = remainingDueByMonth.get(m) ?? 0;
            const openP2p = openP2pByMonth.get(m) || 0;
            const remCentral = round2(Math.max(0, remDue - openP2p));
            remainingCentralByMonth.set(m, remCentral);
            totalCentralCap = round2(totalCentralCap + remCentral);
            if (openP2p > 0 && remCentral <= 0) {
              zeroCentralMonths.push(m);
            }
          }
          if (zeroCentralMonths.length > 0) {
            throw new Error(`P2P_RESERVED_FOR_CONTRIBUTION:${zeroCentralMonths.join(', ')}`);
          }
          if (amount > totalCentralCap) {
            throw new Error(`CENTRAL_EXCEEDS_UNASSIGNED_DUE:${totalCentralCap}`);
          }
        }
      }

      let linkedAssignment: P2pPaymentAssignment | undefined;
      if (p2pAssignmentId) {
        linkedAssignment = (draft.p2pAssignments || []).find((a) => a.id === p2pAssignmentId);
        if (!linkedAssignment) {
          throw new Error('P2P_ASSIGNMENT_NOT_FOUND');
        }
        if (linkedAssignment.payerUserId !== viewer.id) {
          throw new Error('P2P_ASSIGNMENT_NOT_YOURS');
        }
        if (linkedAssignment.paymentType !== 'contribution') {
          throw new Error('P2P_ASSIGNMENT_TYPE_MISMATCH');
        }
        if (linkedAssignment.status !== 'assigned') {
          throw new Error('P2P_ASSIGNMENT_NOT_OPEN');
        }
        if (!p2pTargetLoanId) {
          p2pTargetLoanId = linkedAssignment.targetLoanId;
        }
      }

      let targetLoan: LoanRequest | undefined;
      let targetAccountMasked: string | undefined;
      if (settlementChannel === 'p2p') {
        targetLoan = draft.loans.find((l) => l.id === p2pTargetLoanId);
        if (!targetLoan) {
          throw new Error('P2P_TARGET_LOAN_NOT_FOUND');
        }
        if (targetLoan.borrowerId === viewer.id) {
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
          if (targetFunding.remainingAssignableAmount <= 0 || amount > targetFunding.remainingAssignableAmount) {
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

      const linkedAllocs =
        linkedAssignment?.contributionAllocations &&
        linkedAssignment.contributionAllocations.length > 0 &&
        Math.abs(amount - linkedAssignment.assignedAmount) < 0.01 &&
        billingMonths.join(',') ===
          [...linkedAssignment.contributionAllocations.map((a) => a.billingMonth)].sort().join(',')
          ? linkedAssignment.contributionAllocations
          : null;

      const monthAllocations =
        linkedAllocs ||
        allocateContributionAmountFifo(amount, billingMonths, remainingDueByMonth);

      monthAllocations.forEach((alloc, idx) => {
        const month = alloc.billingMonth;
        const allocAmount = round2(alloc.amount);

        const id = `contrib-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        const encryptedDetails = encryptSensitiveObject({
          referenceId,
          senderAccount,
          ...(senderAccountHolder ? { senderAccountHolder } : {}),
          notes:
            notes ||
            (monthAllocations.length > 1
              ? `Multi-month consolidated contribution (${month}, batch ${idx + 1}/${monthAllocations.length})`
              : `Monthly contribution for ${month}`),
        });

        const item: Contribution = {
          id,
          userId: viewer.id,
          memberName: viewer.name,
          memberCode: viewer.memberCode,
          billingMonth: month,
          amount: allocAmount,
          channel,
          providerName,
          maskedReference: maskReference(referenceId),
          receiptPhotoUrl: receiptPhotoUrl || undefined,
          receiptAiSummary: receiptAiSummary || undefined,
          batchGroupId: monthAllocations.length > 1 ? batchGroupId : undefined,
          encryptedDetails,
          status: settlementChannel === 'p2p' ? 'awaiting_recipient_ack' : 'pending',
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
                p2pPayerConfirmedAt: submittedAt,
              }
            : {}),
          submittedAt,
          entryHash: computeSha256Hash({
            id,
            userId: viewer.id,
            billingMonth: month,
            amount: allocAmount,
            channel,
            settlementChannel,
            p2pAssignmentId: linkedAssignment?.id,
            p2pTargetLoanId: targetLoan?.id,
            referenceId,
            batchGroupId: monthAllocations.length > 1 ? batchGroupId : undefined,
          }),
        };

        draft.contributions.unshift(item);
        createdList.push(item);
      });

      if (linkedAssignment && createdList[0]) {
        linkedAssignment.status = 'submitted';
        linkedAssignment.linkedTransactionId = createdList[0].id;
        linkedAssignment.submittedAt = submittedAt;
        linkedAssignment.updatedAt = submittedAt;
      }

      const monthsLabel = billingMonths.join(', ');
      if (settlementChannel === 'p2p' && targetLoan) {
        const recipientUser = draft.users.find((u) => u.id === targetLoan!.borrowerId);
        if (recipientUser) {
          queueEmailNotification(draft, {
            type: 'p2p_transfer_ack_requested',
            recipientEmail: recipientUser.email,
            recipientName: recipientUser.name,
            recipientUserId: recipientUser.id,
            subject: `Confirm P2P Receipt (${amount} ${draft.fundConfig.currency})`,
            body: `${viewer.name} (${viewer.memberCode}) sent ${amount} ${draft.fundConfig.currency} via ${providerName} (Ref ${maskReference(referenceId)}) for ${targetLoan.applicationId || targetLoan.id}. Tap to confirm receipt.`,
            relatedId: createdList[0].id,
          });
        }
      } else {
        const reviewers = resolveCentralDepositReviewers(draft);
        reviewers.forEach((acct) => {
          queueEmailNotification(draft, {
            type: 'contribution_placed_manager',
            recipientEmail: acct.email,
            recipientName: acct.name,
            recipientUserId: acct.id,
            subject:
              count > 1
                ? `Savings Batch (${count} mo): ${viewer.name}`
                : `Savings Verification: ${viewer.name} (${monthsLabel})`,
            body: `${viewer.name} (${viewer.memberCode}) sent ${amount} ${draft.fundConfig.currency} via ${channel.toUpperCase()} · ${providerName} (${maskReference(referenceId)}) for ${monthsLabel}. Verify SMS receipt.`,
            relatedId: createdList[0].id,
          });
        });
      }

      appendAuditLog(draft, {
        actor: viewer,
        action: settlementChannel === 'p2p' ? 'CONTRIBUTION_P2P_SUBMITTED' : 'CONTRIBUTION_SUBMITTED',
        resourceType: 'contribution',
        resourceId: createdList[0].id,
        summary:
          settlementChannel === 'p2p' && targetLoan
            ? `${viewer.name} confirmed P2P direct contribution (${amount}) to ${targetLoan.borrowerName} (${targetLoan.applicationId || targetLoan.id}) awaiting recipient acknowledgement`
            : `${viewer.name} submitted ${channel.toUpperCase()} central contribution (${providerName}) for ${monthsLabel} totaling ${amount}`,
        payload: {
          contributionIds: createdList.map((c) => c.id),
          billingMonths,
          amount,
          channel,
          settlementChannel,
          p2pTargetLoanId: targetLoan?.id,
          providerName,
          batchGroupId,
        },
      });
      return draft;
    });

    let txEmailPayload: TransactionEmailSummaryInput | null = null;
    {
      const submitter = latestState.users.find((u) => u.id === viewer.id);
      const monthsLabel = billingMonths.join(', ');
      if (submitter?.email) {
        txEmailPayload = {
          to: submitter.email,
          recipientName: submitter.name,
          fundName: latestState.fundConfig.fundName,
          currency: latestState.fundConfig.currency,
          eventTitle:
            settlementChannel === 'p2p'
              ? 'P2P Direct Savings Submitted'
              : 'Monthly Savings Submitted',
          transactionType:
            settlementChannel === 'p2p' ? 'P2P Savings Transfer' : 'Savings Request',
          referenceId: createdList[0].id,
          amount,
          statusLabel:
            settlementChannel === 'p2p'
              ? 'Awaiting Recipient Borrower Acknowledgement'
              : 'Pending Accounts Committee Verification',
          summaryText:
            settlementChannel === 'p2p'
              ? `Your P2P contribution (${monthsLabel}) via ${providerName} has been sent to the designated borrower (${createdList[0].p2pRecipientName || ''}) and will enter the cooperative ledger once they confirm receipt.`
              : `Your Central Account contribution request (${monthsLabel}) via ${channel.toUpperCase()} (${providerName}) has been received and queued for Accounts Committee verification.`,
          details: [
            { label: 'Billing Month(s)', value: monthsLabel },
            { label: 'Settlement Mode', value: settlementChannel === 'p2p' ? 'P2P Direct' : 'Central Account' },
            { label: 'Channel / Provider', value: `${channel.toUpperCase()} · ${providerName}` },
            { label: 'Transaction Ref', value: maskReference(referenceId) },
          ],
          timestampIso: createdList[0].submittedAt,
        };
      }
    }
    if (txEmailPayload) dispatchTransactionEmails([txEmailPayload]);

    broadcastRealtimeEvent('contribution:submitted', {
      contributionId: createdList[0].id,
      billingMonth: billingMonths[0],
      amount,
      count,
      settlementChannel,
    });
    broadcastRealtimeEvent('notification:created', {
      type: settlementChannel === 'p2p' ? 'p2p_transfer_ack_requested' : 'contribution_placed_manager',
    });
    broadcastRealtimeEvent('audit:updated', {
      action: settlementChannel === 'p2p' ? 'CONTRIBUTION_P2P_SUBMITTED' : 'CONTRIBUTION_SUBMITTED',
      resourceType: 'contribution',
      resourceId: createdList[0].id,
    });

    if (p2pAssignmentId) {
      broadcastRealtimeEvent('p2p:assignment-updated', {
        assignmentId: p2pAssignmentId,
        action: 'submitted',
        payerUserId: viewer.id,
        recipientUserId: createdList[0]?.p2pRecipientUserId,
      });
    }

    res.status(201).json({
      contribution: hydrateContributionForViewer(createdList[0], viewer, latestState),
      contributions: createdList.map((c) => hydrateContributionForViewer(c, viewer, latestState)),
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('FUTURE_BILLING_MONTHS:')) {
      const months = err.message.slice('FUTURE_BILLING_MONTHS:'.length);
      res.status(400).json({
        code: 'FUTURE_BILLING_MONTHS',
        error: `Advance monthly savings deposits are not allowed. Future month(s) cannot be deposited yet: ${months}.`,
      });
      return;
    }
    if (err instanceof Error && err.message.startsWith('P2P_RESERVED_FOR_CONTRIBUTION:')) {
      const months = err.message.slice('P2P_RESERVED_FOR_CONTRIBUTION:'.length);
      res.status(409).json({
        code: 'P2P_RESERVED_FOR_CONTRIBUTION',
        error: `Savings for ${months} are already covered by an open P2P payment assignment. Complete the P2P transfer or ask Accounts Committee to cancel the assignment before paying to Central Account.`,
      });
      return;
    }
    if (err instanceof Error && err.message.startsWith('CENTRAL_EXCEEDS_UNASSIGNED_DUE:')) {
      const cap = err.message.slice('CENTRAL_EXCEEDS_UNASSIGNED_DUE:'.length);
      res.status(409).json({
        code: 'CENTRAL_EXCEEDS_UNASSIGNED_DUE',
        error: `Central Account payment exceeds your remaining unassigned savings balance (${cap}) after subtracting active P2P assignments.`,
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
    if (err instanceof Error && err.message.startsWith('DUPLICATE_MONTHS:')) {
      const months = err.message.slice('DUPLICATE_MONTHS:'.length);
      res.status(409).json({
        error: `A pending or approved savings entry already exists for: ${months}.`,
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
      res.status(400).json({ error: 'This P2P assignment is for loan installment, not monthly savings.' });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_ASSIGNMENT_NOT_OPEN') {
      res.status(409).json({ error: 'This P2P payment assignment has already been submitted or closed.' });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_TARGET_LOAN_NOT_FOUND') {
      res.status(404).json({ error: 'Selected P2P recipient loan was not found.' });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_SELF_TRANSFER_FORBIDDEN') {
      res.status(403).json({ error: 'You cannot route a P2P payment to your own loan.' });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_TARGET_LOAN_NOT_ELIGIBLE') {
      res.status(409).json({ error: 'Selected loan is not currently eligible to receive P2P funds.' });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_TARGET_IS_CENTRAL_ONLY') {
      res.status(409).json({
        error: 'Accounts Committee designated that loan for Central Account payout, not P2P.',
      });
      return;
    }
    console.error('Create contribution error:', err);
    res.status(500).json({ error: 'Failed to submit savings request.' });
  }
});

apiRouter.post(
  '/contributions/:id/p2p-acknowledge',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const decision =
        req.body?.decision === 'acknowledge'
          ? 'acknowledge'
          : req.body?.decision === 'dispute'
            ? 'dispute'
            : null;
      const note = String(req.body?.note || '').trim();
      if (!decision) {
        res.status(400).json({ error: 'Decision must be "acknowledge" or "dispute".' });
        return;
      }
      if (decision === 'dispute' && note.length < 3) {
        res.status(400).json({
          error: 'Please enter a brief explanation when disputing a P2P transfer receipt.',
        });
        return;
      }

      const viewer = req.authUser!;
      let updated: Contribution | null = null;
      let batchUpdated: Contribution[] = [];

      const latestState = await updateDatabaseState((draft) => {
        const target = draft.contributions.find((c) => c.id === id);
        if (!target) return draft;

        if (target.settlementChannel !== 'p2p') {
          throw new Error('NOT_P2P_CONTRIBUTION');
        }
        if (target.p2pRecipientUserId !== viewer.id) {
          throw new Error('NOT_P2P_RECIPIENT');
        }
        if (target.status !== 'awaiting_recipient_ack') {
          throw new Error('ALREADY_ACKNOWLEDGED');
        }

        const targets =
          target.batchGroupId && target.p2pAssignmentId
            ? draft.contributions.filter(
                (c) =>
                  c.userId === target.userId &&
                  c.batchGroupId === target.batchGroupId &&
                  c.p2pAssignmentId === target.p2pAssignmentId &&
                  c.status === 'awaiting_recipient_ack'
              )
            : [target];

        const nowIso = new Date().toISOString();
        const resolvedNote =
          note ||
          (decision === 'acknowledge'
            ? 'P2P receipt acknowledged by borrower recipient.'
            : 'P2P receipt disputed by recipient.');

        for (const entry of targets) {
          entry.p2pRecipientConfirmedAt = nowIso;
          entry.p2pRecipientConfirmedBy = viewer.id;
          entry.p2pRecipientNote = resolvedNote;
          entry.reviewedAt = nowIso;
          entry.reviewedBy = viewer.id;
          entry.reviewerName = `${viewer.name} (P2P Recipient)`;
          entry.reviewNote = resolvedNote;
          entry.status = decision === 'acknowledge' ? 'approved' : 'rejected';
        }

        const totalBatchAmount = round2(targets.reduce((sum, entry) => sum + entry.amount, 0));
        const monthsLabel = targets
          .map((entry) => entry.billingMonth)
          .sort()
          .join(', ');

        if (decision === 'acknowledge' && target.p2pTargetLoanId) {
          const targetLoan = draft.loans.find((l) => l.id === target.p2pTargetLoanId);
          if (targetLoan) {
            targetLoan.p2pFundedAmount = round2(
              (targetLoan.p2pFundedAmount || 0) + totalBatchAmount
            );
            targetLoan.p2pFundedContributionsCount =
              (targetLoan.p2pFundedContributionsCount || 0) + targets.length;
          }
        }

        if (target.p2pAssignmentId) {
          const assignment = (draft.p2pAssignments || []).find(
            (a) => a.id === target.p2pAssignmentId
          );
          if (assignment && assignment.status !== 'cancelled') {
            assignment.status = decision === 'acknowledge' ? 'completed' : 'assigned';
            assignment.updatedAt = nowIso;
            if (decision === 'acknowledge') {
              assignment.completedAt = nowIso;
            } else {
              assignment.submittedAt = undefined;
              assignment.linkedTransactionId = undefined;
            }
          }
        }

        updated = target;
        batchUpdated = targets;

        const payer = draft.users.find((u) => u.id === target.userId);
        if (payer) {
          queueEmailNotification(draft, {
            type:
              decision === 'acknowledge'
                ? 'p2p_transfer_acknowledged'
                : 'p2p_transfer_disputed',
            recipientEmail: payer.email,
            recipientName: payer.name,
            recipientUserId: payer.id,
            subject:
              decision === 'acknowledge'
                ? `P2P Receipt Confirmed: ${totalBatchAmount} ${draft.fundConfig.currency} (${monthsLabel})`
                : `P2P Receipt Disputed (${monthsLabel})`,
            body:
              decision === 'acknowledge'
                ? `As-Salamu Alaikum ${payer.name}, ${viewer.name} confirmed receipt of your P2P contribution (${totalBatchAmount} ${draft.fundConfig.currency} for ${monthsLabel}).`
                : `As-Salamu Alaikum ${payer.name}, ${viewer.name} disputed your P2P transfer (${totalBatchAmount} ${draft.fundConfig.currency} for ${monthsLabel}). Note: "${note}".`,
            relatedId: target.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action:
            decision === 'acknowledge'
              ? 'CONTRIBUTION_P2P_ACKNOWLEDGED'
              : 'CONTRIBUTION_P2P_DISPUTED',
          resourceType: 'contribution',
          resourceId: target.id,
          summary: `${viewer.name} ${decision === 'acknowledge' ? 'acknowledged receipt of' : 'disputed'} P2P savings (${totalBatchAmount}) from ${target.memberName}${targets.length > 1 ? ` covering ${monthsLabel}` : ''}`,
          payload: {
            contributionId: target.id,
            contributionIds: targets.map((entry) => entry.id),
            payerId: target.userId,
            recipientId: viewer.id,
            amount: totalBatchAmount,
            decision,
            note: target.p2pRecipientNote,
          },
        });

        return draft;
      });

      if (!updated) {
        res.status(404).json({ error: 'Savings record not found.' });
        return;
      }

      broadcastRealtimeEvent('contribution:reviewed', {
        contributionId: (updated as Contribution).id,
        decision: decision === 'acknowledge' ? 'approved' : 'rejected',
        settlementChannel: 'p2p',
      });
      broadcastRealtimeEvent('notification:created', {
        type:
          decision === 'acknowledge' ? 'p2p_transfer_acknowledged' : 'p2p_transfer_disputed',
      });
      broadcastRealtimeEvent('audit:updated', {
        action:
          decision === 'acknowledge'
            ? 'CONTRIBUTION_P2P_ACKNOWLEDGED'
            : 'CONTRIBUTION_P2P_DISPUTED',
        resourceType: 'contribution',
        resourceId: (updated as Contribution).id,
      });
      if ((updated as Contribution).p2pAssignmentId) {
        broadcastRealtimeEvent('p2p:assignment-updated', {
          assignmentId: (updated as Contribution).p2pAssignmentId,
          action: decision === 'acknowledge' ? 'completed' : 'assigned',
          payerUserId: (updated as Contribution).userId,
          recipientUserId: viewer.id,
        });
      }

      res.json({
        contribution: hydrateContributionForViewer(updated, viewer, latestState),
        contributions: batchUpdated.map((entry) =>
          hydrateContributionForViewer(entry, viewer, latestState)
        ),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_P2P_CONTRIBUTION') {
        res.status(409).json({
          error: 'Only P2P direct savings require recipient acknowledgement.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_P2P_RECIPIENT') {
        res.status(403).json({
          error: 'Only the designated recipient borrower can acknowledge or dispute this P2P transfer.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'ALREADY_ACKNOWLEDGED') {
        res.status(409).json({ error: 'This P2P savings entry has already been settled or disputed.' });
        return;
      }
      console.error('P2P contribution acknowledge error:', err);
      res.status(500).json({ error: 'Failed to process P2P receipt confirmation.' });
    }
  }
);

apiRouter.patch(
  '/contributions/:id/review',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const decision =
        req.body?.decision === 'approved'
          ? 'approved'
          : req.body?.decision === 'rejected'
            ? 'rejected'
            : null;
      const reviewNote = String(req.body?.reviewNote || '').trim();

      if (!decision) {
        res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
        return;
      }
      if (decision === 'rejected' && !reviewNote) {
        res.status(400).json({
          error:
            'A correction note is required when denying a contribution so the member can fix and resubmit.',
        });
        return;
      }

      const viewer = req.authUser!;
      let updated: Contribution | null = null;

      const latestState = await updateDatabaseState((draft) => {
        if (!hasCentralDepositVerifierAccess(draft, viewer)) {
          const access = getMemberCommitteeAccess(draft, viewer.id);
          throw new Error(
            access.hasDesignatedSmsReceiver
              ? 'NOT_SMS_RECEIVER_VERIFIER'
              : 'NOT_ACCOUNTS_COMMITTEE_MEMBER'
          );
        }

        const idx = draft.contributions.findIndex((c) => c.id === id);
        if (idx === -1) return draft;

        const target = draft.contributions[idx];
        const effectiveAccess = getEffectiveMemberCommitteeAccess(draft, viewer);
        const isSmsReceiverVerifier =
          effectiveAccess.hasDesignatedSmsReceiver && effectiveAccess.isSmsReceiver;
        const isSelfReview = target.userId === viewer.id;
        if (isSelfReview && !isSmsReceiverVerifier) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        if (target.settlementChannel === 'p2p') {
          throw new Error('P2P_REQUIRES_RECIPIENT_ACK');
        }
        if (target.status !== 'pending') {
          throw new Error('ALREADY_REVIEWED');
        }

        const verifierRoleLabel = effectiveAccess.hasDesignatedSmsReceiver
          ? 'Bank Account Holder (SMS Receiver)'
          : 'Accounts Committee';

        target.status = decision;
        target.reviewedAt = new Date().toISOString();
        target.reviewedBy = viewer.id;
        target.reviewerName = viewer.name;
        target.reviewNote =
          reviewNote ||
          (isSelfReview && isSmsReceiverVerifier
            ? `Self-confirmed against Central Account Bank/MFS SMS statement by ${verifierRoleLabel}.`
            : `Confirmed against Central Account Bank/MFS SMS statement by ${verifierRoleLabel}.`);

        updated = target;

        const member = draft.users.find((u) => u.id === target.userId);
        if (member) {
          if (decision === 'approved') {
            queueEmailNotification(draft, {
              type: 'contribution_accepted',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Savings Accepted: ${target.amount} ${draft.fundConfig.currency} (${target.billingMonth})`,
              body: `Your ${target.billingMonth} savings (${target.amount} ${draft.fundConfig.currency}) via ${target.providerName} was verified by ${viewer.name}.`,
              relatedId: target.id,
            });
          } else {
            queueEmailNotification(draft, {
              type: 'contribution_rejected',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Savings Denied (${target.billingMonth})`,
              body: `${target.amount} ${draft.fundConfig.currency} for ${target.billingMonth} was denied: "${target.reviewNote}". Update details and resubmit.`,
              relatedId: target.id,
            });
          }
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: decision === 'approved' ? 'CONTRIBUTION_APPROVED' : 'CONTRIBUTION_REJECTED',
          resourceType: 'contribution',
          resourceId: target.id,
          summary: `${viewer.name} (${verifierRoleLabel}) ${decision} ${target.memberName}'s ${target.billingMonth} Central savings (${target.amount})`,
          payload: {
            contributionId: target.id,
            memberId: target.userId,
            amount: target.amount,
            settlementChannel: target.settlementChannel || 'central_account',
            decision,
            verifierRole: verifierRoleLabel,
            smsReceiverSelfVerified: isSelfReview && isSmsReceiverVerifier ? true : undefined,
            reviewNote: target.reviewNote,
          },
        });

        return draft;
      });

      if (!updated) {
        res.status(404).json({ error: 'Savings request not found.' });
        return;
      }

      {
        const finalC = updated as Contribution;
        const member = latestState.users.find((u) => u.id === finalC.userId);
        if (member?.email) {
          dispatchTransactionEmails([
            {
              to: member.email,
              recipientName: member.name,
              fundName: latestState.fundConfig.fundName,
              currency: latestState.fundConfig.currency,
              eventTitle:
                decision === 'approved'
                  ? 'Monthly Savings Approved'
                  : 'Monthly Savings Denied — Action Needed',
              transactionType: 'Savings Verification',
              referenceId: finalC.id,
              amount: finalC.amount,
              statusLabel: decision === 'approved' ? 'Approved & Credited' : 'Rejected',
              summaryText:
                decision === 'approved'
                  ? `Your ${finalC.billingMonth} contribution via ${finalC.providerName} was verified by ${viewer.name} and added to the central cooperative fund balance.`
                  : `Your ${finalC.billingMonth} contribution was declined by ${viewer.name}. Correction Note: "${finalC.reviewNote || 'Review details'}".`,
              details: [
                { label: 'Billing Month', value: finalC.billingMonth },
                { label: 'Provider', value: finalC.providerName },
                { label: 'Confirmed By', value: viewer.name },
              ],
              timestampIso: finalC.reviewedAt,
            },
          ]);
        }
      }

      broadcastRealtimeEvent('contribution:reviewed', {
        contributionId: (updated as Contribution).id,
        decision,
      });
      broadcastRealtimeEvent('notification:created', {
        type: decision === 'approved' ? 'contribution_accepted' : 'contribution_rejected',
      });
      broadcastRealtimeEvent('audit:updated', {
        action: decision === 'approved' ? 'CONTRIBUTION_APPROVED' : 'CONTRIBUTION_REJECTED',
        resourceType: 'contribution',
        resourceId: (updated as Contribution).id,
      });
      res.json({ contribution: hydrateContributionForViewer(updated, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_SMS_RECEIVER_VERIFIER') {
        res.status(403).json({
          error:
            'Only the designated Bank Account Holder (SMS Receiver) can approve or deny Central Account contributions.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can verify Central Account savings.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'P2P_REQUIRES_RECIPIENT_ACK') {
        res.status(409).json({
          error: 'P2P savings enter the ledger only after the designated recipient borrower acknowledges receipt.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Committee members cannot approve or decline their own savings.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'ALREADY_REVIEWED') {
        res.status(409).json({ error: 'This savings entry has already been reviewed.' });
        return;
      }
      console.error('Review contribution error:', err);
      res.status(500).json({ error: 'Failed to review savings.' });
    }
  }
);

apiRouter.post(
  '/contributions/bulk-review',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const uniqueIds = Array.from(
        new Set(
          rawIds
            .map((id) => String(id || '').trim())
            .filter((id) => id.length > 0)
        )
      );
      const decision =
        req.body?.decision === 'approved'
          ? 'approved'
          : req.body?.decision === 'rejected'
            ? 'rejected'
            : null;
      const reviewNote = String(req.body?.reviewNote || '').trim();

      if (!decision) {
        res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
        return;
      }
      if (uniqueIds.length === 0) {
        res.status(400).json({ error: 'Please select at least one contribution.' });
        return;
      }
      if (uniqueIds.length > 100) {
        res.status(400).json({ error: 'You can process at most 100 contributions at once.' });
        return;
      }
      if (decision === 'rejected' && !reviewNote) {
        res.status(400).json({
          error:
            'A correction note is required when denying contributions so members can fix and resubmit.',
        });
        return;
      }

      const viewer = req.authUser!;
      const processedContributions: Contribution[] = [];
      const skipped: Array<{ id: string; reason: string }> = [];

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

        for (const id of uniqueIds) {
          const target = draft.contributions.find((c) => c.id === id);
          if (!target) {
            skipped.push({ id, reason: 'NOT_FOUND' });
            continue;
          }
          const isSelfReview = target.userId === viewer.id;
          if (isSelfReview && !isSmsReceiverVerifier) {
            skipped.push({ id, reason: 'CANNOT_SELF_REVIEW' });
            continue;
          }
          if (target.settlementChannel === 'p2p') {
            skipped.push({ id, reason: 'P2P_REQUIRES_RECIPIENT_ACK' });
            continue;
          }
          if (target.status !== 'pending') {
            skipped.push({ id, reason: 'ALREADY_REVIEWED' });
            continue;
          }

          target.status = decision;
          target.reviewedAt = nowIso;
          target.reviewedBy = viewer.id;
          target.reviewerName = viewer.name;
          target.reviewNote =
            reviewNote ||
            (isSelfReview && isSmsReceiverVerifier
              ? `Self-confirmed (bulk) against Central Account Bank/MFS SMS statement by ${verifierRoleLabel}.`
              : `Confirmed (bulk) against Central Account Bank/MFS SMS statement by ${verifierRoleLabel}.`);

          processedContributions.push(target);

          const member = draft.users.find((u) => u.id === target.userId);
          if (member) {
            if (decision === 'approved') {
              queueEmailNotification(draft, {
                type: 'contribution_accepted',
                recipientEmail: member.email,
                recipientName: member.name,
                recipientUserId: member.id,
                subject: `Savings Accepted: ${target.amount} ${draft.fundConfig.currency} (${target.billingMonth})`,
                body: `As-Salamu Alaikum ${member.name}, your Central savings of ${target.amount} ${draft.fundConfig.currency} (${target.billingMonth}) via ${target.providerName} was verified by ${viewer.name} (${verifierRoleLabel}).`,
                relatedId: target.id,
              });
            } else {
              queueEmailNotification(draft, {
                type: 'contribution_rejected',
                recipientEmail: member.email,
                recipientName: member.name,
                recipientUserId: member.id,
                subject: `Savings Denied — Action Needed (${target.billingMonth})`,
                body: `As-Salamu Alaikum ${member.name}, your ${target.billingMonth} savings (${target.amount} ${draft.fundConfig.currency}) was denied by ${viewer.name}. Note: "${target.reviewNote}". Please fix details and resubmit.`,
                relatedId: target.id,
              });
            }
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: decision === 'approved' ? 'CONTRIBUTION_APPROVED' : 'CONTRIBUTION_REJECTED',
            resourceType: 'contribution',
            resourceId: target.id,
            summary: `${viewer.name} (${verifierRoleLabel}) bulk ${decision} ${target.memberName}'s ${target.billingMonth} Central savings (${target.amount})`,
            payload: {
              contributionId: target.id,
              memberId: target.userId,
              amount: target.amount,
              settlementChannel: target.settlementChannel || 'central_account',
              decision,
              bulkAction: true,
              bulkBatchSize: uniqueIds.length,
              verifierRole: verifierRoleLabel,
              smsReceiverSelfVerified: isSelfReview && isSmsReceiverVerifier ? true : undefined,
              reviewNote: target.reviewNote,
            },
          });
        }

        return draft;
      });

      if (processedContributions.length > 0) {
        const emailPayloads = processedContributions
          .map((finalC) => {
            const member = latestState.users.find((u) => u.id === finalC.userId);
            if (!member?.email) return null;
            return {
              to: member.email,
              recipientName: member.name,
              fundName: latestState.fundConfig.fundName,
              currency: latestState.fundConfig.currency,
              eventTitle:
                decision === 'approved'
                  ? 'Monthly Savings Approved'
                  : 'Monthly Savings Denied — Action Needed',
              transactionType: 'Savings Verification',
              referenceId: finalC.id,
              amount: finalC.amount,
              statusLabel: decision === 'approved' ? 'Approved & Credited' : 'Rejected',
              summaryText:
                decision === 'approved'
                  ? `Your ${finalC.billingMonth} contribution via ${finalC.providerName} was verified by ${viewer.name} and added to the central cooperative fund balance.`
                  : `Your ${finalC.billingMonth} contribution was declined by ${viewer.name}. Correction Note: "${finalC.reviewNote || 'Review details'}".`,
              details: [
                { label: 'Billing Month', value: finalC.billingMonth },
                { label: 'Provider', value: finalC.providerName },
                { label: 'Confirmed By', value: viewer.name },
              ],
              timestampIso: finalC.reviewedAt,
            };
          })
          .filter((item): item is NonNullable<typeof item> => Boolean(item));

        if (emailPayloads.length > 0) {
          dispatchTransactionEmails(emailPayloads);
        }

        broadcastRealtimeEvent('contribution:reviewed', {
          bulk: true,
          count: processedContributions.length,
          decision,
        });
        broadcastRealtimeEvent('notification:created', {
          type: decision === 'approved' ? 'contribution_accepted' : 'contribution_rejected',
        });
        broadcastRealtimeEvent('audit:updated', {
          action: decision === 'approved' ? 'CONTRIBUTION_APPROVED' : 'CONTRIBUTION_REJECTED',
          resourceType: 'contribution',
          bulk: true,
        });
      }

      const totalAmount = round2(processedContributions.reduce((sum, c) => sum + c.amount, 0));
      res.json({
        processedCount: processedContributions.length,
        skippedCount: skipped.length,
        totalAmount,
        processedIds: processedContributions.map((c) => c.id),
        skipped,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_SMS_RECEIVER_VERIFIER') {
        res.status(403).json({
          error:
            'Only the designated Bank Account Holder (SMS Receiver) can approve or deny Central Account contributions.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can verify Central Account savings.',
        });
        return;
      }
      console.error('Bulk review contribution error:', err);
      res.status(500).json({ error: 'Failed to process bulk savings review.' });
    }
  }
);


}
