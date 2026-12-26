import type { Router } from 'express';
import {
  appendAuditLog,
  broadcastRealtimeEvent,
  computeLoanPriorityScore,
  computeMemberP2pDuesSummary,
  computeTargetLoanP2pFundingSummary,
  getDhakaCurrentYearMonth,
  getMemberCommitteeAccess,
  hasAccountsCommitteeAccess,
  hasGovernanceCommitteeAccess,
  hydrateP2pAssignmentForViewer,
  isAdminOnlyUser,
  loadAndSyncOverdueState,
  loadDatabaseState,
  normalizeUrgencyLevel,
  queueEmailNotification,
  requireAuth,
  resolveLoanPayoutInfo,
  resolveRelevantBillingMonth,
  round2,
  updateDatabaseState,
  userHasRole,
  validateP2pAssignmentAllocations,
  type AuthenticatedRequest,
  type P2pAllocationRequestItem,
  type P2pAssigneePaymentDetails,
  type P2pAssigneeResponseStatus,
  type P2pAssignmentPaymentType,
  type P2pPaymentAssignment,
  type StoredUser,
} from '../shared.ts';

export function registerP2pAssignmentRoutes(apiRouter: Router): void {
apiRouter.get('/p2p/targets', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const viewerDb = state.users.find((u) => u.id === viewer.id);
    if (!viewerDb || viewerDb.status !== 'active') {
      res.status(403).json({ error: 'Only active cooperative members can view P2P transfer targets.' });
      return;
    }

    const targets = state.loans
      .filter(
        (l) =>
          l.borrowerId !== viewer.id &&
          (l.status === 'approved_pending_disbursement' || l.status === 'pending_accounts_decision') &&
          (!l.accountsDecision || l.accountsDecision.settlementChannel === 'p2p')
      )
      .map((l) => {
        const payout = resolveLoanPayoutInfo(state, l);
        const funding = computeTargetLoanP2pFundingSummary(state, l.id);
        return {
          loanId: l.id,
          applicationId: l.applicationId || l.id,
          borrowerId: l.borrowerId,
          borrowerName: l.borrowerName,
          borrowerCode: l.borrowerCode,
          amount: l.amount,
          p2pFundedAmount: funding.settledAmount,
          p2pInFlightSubmittedAmount: funding.inFlightSubmittedAmount,
          p2pOpenAssignedAmount: funding.openAssignedAmount,
          remainingAssignableAmount: funding.remainingAssignableAmount,
          remainingToFund: funding.remainingAssignableAmount,
          urgencyLevel: normalizeUrgencyLevel(l.urgencyLevel),
          priorityScore:
            l.priorityScore ||
            computeLoanPriorityScore(normalizeUrgencyLevel(l.urgencyLevel), l.requestedAt),
          isDesignatedP2p: l.accountsDecision?.settlementChannel === 'p2p',
          fundingSource: l.accountsDecision?.fundingSource || 'monthly_contributions',
          payoutChannel: payout.payoutChannel,
          provider: payout.provider,
          disbursementAccount: payout.disbursementAccount,
          accountMasked: payout.accountMasked,
        };
      })
      .sort(
        (a, b) =>
          Number(b.remainingAssignableAmount > 0) - Number(a.remainingAssignableAmount > 0) ||
          Number(b.isDesignatedP2p) - Number(a.isDesignatedP2p) ||
          b.priorityScore - a.priorityScore
      );

    res.json({ targets });
  } catch (err) {
    console.error('List P2P targets error:', err);
    res.status(500).json({ error: 'Failed to load P2P borrower targets.' });
  }
});

// ---------------------------------------------------------------------------
// 3b. Accounts Committee Direct P2P Payment Assignments
// ---------------------------------------------------------------------------

apiRouter.get('/p2p-assignments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const isGovernance = hasGovernanceCommitteeAccess(state, viewer);
    const rawType = typeof req.query?.paymentType === 'string' ? req.query.paymentType.trim() : '';
    const rawStatus = typeof req.query?.status === 'string' ? req.query.status.trim() : '';

    const list = (state.p2pAssignments || []).filter((item) => {
      if (rawType && item.paymentType !== rawType) return false;
      if (rawStatus && item.status !== rawStatus) return false;
      if (isGovernance) return true;
      return item.payerUserId === viewer.id || item.recipientUserId === viewer.id;
    });

    res.json({
      assignments: list.map((item) => hydrateP2pAssignmentForViewer(item, viewer, state)),
    });
  } catch (err) {
    console.error('List P2P assignments error:', err);
    res.status(500).json({ error: 'Failed to load P2P payment assignments.' });
  }
});

apiRouter.get('/p2p-assignments/payer-dues', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadAndSyncOverdueState();
    const viewer = req.authUser!;
    if (!hasGovernanceCommitteeAccess(state, viewer)) {
      res.status(403).json({
        error: 'Only seated Accounts/Shura Committee members or administrators can inspect member P2P dues.',
      });
      return;
    }

    const rawMonth = typeof req.query?.month === 'string' ? req.query.month.trim() : undefined;
    const relevantMonth = resolveRelevantBillingMonth(rawMonth);

    const members = state.users
      .filter((u) => u.status === 'active' && !isAdminOnlyUser(u))
      .map((u) => computeMemberP2pDuesSummary(state, u.id, { relevantMonth }))
      .filter((summary): summary is NonNullable<typeof summary> => Boolean(summary))
      .sort((a, b) => a.memberCode.localeCompare(b.memberCode));

    res.json({
      relevantMonth,
      currentMonthKey: getDhakaCurrentYearMonth().monthKey,
      members,
    });
  } catch (err) {
    console.error('Load P2P payer dues error:', err);
    res.status(500).json({ error: 'Failed to compute member P2P dues breakdown.' });
  }
});

apiRouter.post('/p2p-assignments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const payerUserId = String(req.body?.payerUserId || '').trim();
    const targetLoanId = String(req.body?.targetLoanId || '').trim();
    const note = String(req.body?.note || '').trim().slice(0, 500);
    const rawRelevantMonth = req.body?.relevantMonth
      ? String(req.body.relevantMonth).trim()
      : '';
    if (rawRelevantMonth && !/^\d{4}-\d{2}$/.test(rawRelevantMonth)) {
      res.status(400).json({ error: 'Relevant month must use YYYY-MM format.' });
      return;
    }
    const relevantMonth = resolveRelevantBillingMonth(rawRelevantMonth || undefined);

    if (!payerUserId || !targetLoanId) {
      res.status(400).json({
        error: 'Select both the sending member and the receiving borrower loan.',
      });
      return;
    }

    const requestedAllocations: P2pAllocationRequestItem[] = [];
    if (req.body?.mode === 'both') {
      const contributionAmount = Number(req.body?.contributionAmount);
      const installmentAmount = Number(req.body?.installmentAmount);
      const billingMonth = req.body?.billingMonth ? String(req.body.billingMonth).trim() : '';
      const billingMonths = Array.isArray(req.body?.billingMonths)
        ? (req.body.billingMonths as unknown[]).map((m) => String(m || '').trim()).filter(Boolean)
        : [];
      const contributionConsolidated = Boolean(req.body?.contributionConsolidated);
      const installmentNumberRaw =
        req.body?.installmentNumber !== undefined && req.body?.installmentNumber !== ''
          ? Number(req.body.installmentNumber)
          : undefined;
      const installmentNumbers = Array.isArray(req.body?.installmentNumbers)
        ? (req.body.installmentNumbers as unknown[])
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1)
        : [];
      const installmentConsolidated = Boolean(req.body?.installmentConsolidated);
      const dueDate = req.body?.dueDate ? String(req.body.dueDate).trim() : '';

      if (!Number.isFinite(contributionAmount) || contributionAmount <= 0) {
        res.status(400).json({ error: 'Savings transfer amount must be greater than zero.' });
        return;
      }
      if (!Number.isFinite(installmentAmount) || installmentAmount <= 0) {
        res.status(400).json({ error: 'Loan installment transfer amount must be greater than zero.' });
        return;
      }
      if (billingMonth && !/^\d{4}-\d{2}$/.test(billingMonth)) {
        res.status(400).json({ error: 'Billing month must use YYYY-MM format.' });
        return;
      }
      if (billingMonths.some((m) => !/^\d{4}-\d{2}$/.test(m))) {
        res.status(400).json({ error: 'All billing months must use YYYY-MM format.' });
        return;
      }
      if (
        installmentNumberRaw !== undefined &&
        (!Number.isInteger(installmentNumberRaw) || installmentNumberRaw < 1)
      ) {
        res.status(400).json({ error: 'Installment number must be a positive integer.' });
        return;
      }
      requestedAllocations.push(
        {
          paymentType: 'contribution',
          assignedAmount: contributionAmount,
          ...(billingMonth ? { billingMonth } : {}),
          ...(billingMonths.length > 0 ? { billingMonths } : {}),
          ...(contributionConsolidated ? { consolidated: true } : {}),
        },
        {
          paymentType: 'installment',
          assignedAmount: installmentAmount,
          ...(installmentNumberRaw !== undefined ? { installmentNumber: installmentNumberRaw } : {}),
          ...(installmentNumbers.length > 0 ? { installmentNumbers } : {}),
          ...(installmentConsolidated ? { consolidated: true } : {}),
          ...(dueDate ? { dueDate } : {}),
        }
      );
    } else if (Array.isArray(req.body?.allocations)) {
      const rawList = req.body.allocations as Array<Record<string, unknown>>;
      if (rawList.length === 0 || rawList.length > 10) {
        res.status(400).json({ error: 'Provide between 1 and 10 P2P payment allocations.' });
        return;
      }
      for (const entry of rawList) {
        const pt: P2pAssignmentPaymentType | null =
          entry?.paymentType === 'contribution'
            ? 'contribution'
            : entry?.paymentType === 'installment'
              ? 'installment'
              : null;
        if (!pt) {
          res.status(400).json({
            error: 'Each allocation paymentType must be "contribution" or "installment".',
          });
          return;
        }
        const amt = Number(entry?.assignedAmount);
        if (!Number.isFinite(amt) || amt <= 0) {
          res.status(400).json({ error: 'Assigned transfer amount must be greater than zero.' });
          return;
        }
        const bm = entry?.billingMonth ? String(entry.billingMonth).trim() : '';
        if (bm && !/^\d{4}-\d{2}$/.test(bm)) {
          res.status(400).json({ error: 'Billing month must use YYYY-MM format.' });
          return;
        }
        const bms = Array.isArray(entry?.billingMonths)
          ? (entry.billingMonths as unknown[]).map((m) => String(m || '').trim()).filter(Boolean)
          : [];
        if (bms.some((m) => !/^\d{4}-\d{2}$/.test(m))) {
          res.status(400).json({ error: 'All billing months must use YYYY-MM format.' });
          return;
        }
        const instNum =
          entry?.installmentNumber !== undefined && entry?.installmentNumber !== ''
            ? Number(entry.installmentNumber)
            : undefined;
        if (instNum !== undefined && (!Number.isInteger(instNum) || instNum < 1)) {
          res.status(400).json({ error: 'Installment number must be a positive integer.' });
          return;
        }
        const instNums = Array.isArray(entry?.installmentNumbers)
          ? (entry.installmentNumbers as unknown[])
              .map((n) => Number(n))
              .filter((n) => Number.isInteger(n) && n >= 1)
          : [];
        const consolidated = Boolean(entry?.consolidated);
        const dueDate = entry?.dueDate ? String(entry.dueDate).trim() : '';
        requestedAllocations.push({
          paymentType: pt,
          assignedAmount: amt,
          ...(bm ? { billingMonth: bm } : {}),
          ...(bms.length > 0 ? { billingMonths: bms } : {}),
          ...(instNum !== undefined ? { installmentNumber: instNum } : {}),
          ...(instNums.length > 0 ? { installmentNumbers: instNums } : {}),
          ...(consolidated ? { consolidated: true } : {}),
          ...(dueDate ? { dueDate } : {}),
        });
      }
    } else {
      const paymentType: P2pAssignmentPaymentType | null =
        req.body?.paymentType === 'contribution'
          ? 'contribution'
          : req.body?.paymentType === 'installment'
            ? 'installment'
            : null;
      const assignedAmount = Number(req.body?.assignedAmount);
      const billingMonth = req.body?.billingMonth ? String(req.body.billingMonth).trim() : '';
      const billingMonths = Array.isArray(req.body?.billingMonths)
        ? (req.body.billingMonths as unknown[]).map((m) => String(m || '').trim()).filter(Boolean)
        : [];
      const installmentNumberRaw =
        req.body?.installmentNumber !== undefined && req.body?.installmentNumber !== ''
          ? Number(req.body.installmentNumber)
          : undefined;
      const installmentNumbers = Array.isArray(req.body?.installmentNumbers)
        ? (req.body.installmentNumbers as unknown[])
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1)
        : [];
      const consolidated = Boolean(req.body?.consolidated);
      const dueDate = req.body?.dueDate ? String(req.body.dueDate).trim() : '';

      if (!paymentType) {
        res.status(400).json({
          error: 'Payment type must be "contribution" (Monthly Savings) or "installment" (Loan Installment).',
        });
        return;
      }
      if (!Number.isFinite(assignedAmount) || assignedAmount <= 0) {
        res.status(400).json({ error: 'Assigned transfer amount must be greater than zero.' });
        return;
      }
      if (billingMonth && !/^\d{4}-\d{2}$/.test(billingMonth)) {
        res.status(400).json({ error: 'Billing month must use YYYY-MM format.' });
        return;
      }
      if (billingMonths.some((m) => !/^\d{4}-\d{2}$/.test(m))) {
        res.status(400).json({ error: 'All billing months must use YYYY-MM format.' });
        return;
      }
      if (
        installmentNumberRaw !== undefined &&
        (!Number.isInteger(installmentNumberRaw) || installmentNumberRaw < 1)
      ) {
        res.status(400).json({ error: 'Installment number must be a positive integer.' });
        return;
      }
      requestedAllocations.push({
        paymentType,
        assignedAmount,
        ...(billingMonth ? { billingMonth } : {}),
        ...(billingMonths.length > 0 ? { billingMonths } : {}),
        ...(installmentNumberRaw !== undefined ? { installmentNumber: installmentNumberRaw } : {}),
        ...(installmentNumbers.length > 0 ? { installmentNumbers } : {}),
        ...(consolidated ? { consolidated: true } : {}),
        ...(dueDate ? { dueDate } : {}),
      });
    }

    const createdAssignments: P2pPaymentAssignment[] = [];
    const latestState = await updateDatabaseState((draft) => {
      if (!hasAccountsCommitteeAccess(draft, viewer)) {
        throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
      }

      const payer = draft.users.find((u) => u.id === payerUserId && u.status === 'active');
      if (!payer || isAdminOnlyUser(payer)) {
        throw new Error('PAYER_NOT_FOUND');
      }

      const targetLoan = draft.loans.find((l) => l.id === targetLoanId);
      if (!targetLoan) {
        throw new Error('P2P_TARGET_LOAN_NOT_FOUND');
      }
      if (targetLoan.borrowerId === payer.id) {
        throw new Error('P2P_SELF_TRANSFER_FORBIDDEN');
      }
      if (
        targetLoan.status !== 'approved_pending_disbursement' &&
        targetLoan.status !== 'pending_accounts_decision'
      ) {
        throw new Error('P2P_TARGET_LOAN_NOT_ELIGIBLE');
      }
      if (targetLoan.accountsDecision?.settlementChannel === 'central_account') {
        throw new Error('P2P_TARGET_IS_CENTRAL_ONLY');
      }

      const validation = validateP2pAssignmentAllocations(
        draft,
        payer.id,
        requestedAllocations,
        { relevantMonth }
      );
      if (!validation.ok || 'code' in validation) {
        const errCode = 'code' in validation ? validation.code : 'INVALID_ALLOCATION';
        const errMsg = 'message' in validation ? validation.message : 'Invalid P2P allocation.';
        throw new Error(`DUE_VALIDATION:${errCode}:${errMsg}`);
      }

      const targetFunding = computeTargetLoanP2pFundingSummary(draft, targetLoan.id);
      const requestedGrandTotal = round2(
        validation.resolvedItems.reduce((sum, entry) => sum + entry.assignedAmount, 0)
      );
      if (targetFunding.remainingAssignableAmount <= 0) {
        throw new Error(
          `DUE_VALIDATION:P2P_EXCEEDS_TARGET_LOAN_DEMAND:${targetLoan.borrowerName}'s loan (${targetLoan.applicationId || targetLoan.id}) already has its full demanded amount (${targetFunding.targetAmount}) funded or assigned.`
        );
      }
      if (requestedGrandTotal > targetFunding.remainingAssignableAmount) {
        throw new Error(
          `DUE_VALIDATION:P2P_EXCEEDS_TARGET_LOAN_DEMAND:Assigned total (${requestedGrandTotal}) exceeds borrower ${targetLoan.borrowerName}'s remaining demanded loan balance (${targetFunding.remainingAssignableAmount} of ${targetFunding.targetAmount}).`
        );
      }

      const payout = resolveLoanPayoutInfo(draft, targetLoan);
      const nowIso = new Date().toISOString();
      const batchGroupId =
        validation.resolvedItems.length > 1
          ? `p2p-grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : undefined;

      draft.p2pAssignments = Array.isArray(draft.p2pAssignments) ? draft.p2pAssignments : [];

      for (let idx = 0; idx < validation.resolvedItems.length; idx += 1) {
        const item = validation.resolvedItems[idx];
        const assignment: P2pPaymentAssignment = {
          id: `p2p-asn-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          paymentType: item.paymentType,
          payerUserId: payer.id,
          payerName: payer.name,
          payerCode: payer.memberCode,
          targetLoanId: targetLoan.id,
          targetApplicationId: targetLoan.applicationId || targetLoan.id,
          recipientUserId: targetLoan.borrowerId,
          recipientName: targetLoan.borrowerName,
          recipientCode: targetLoan.borrowerCode,
          recipientChannel: payout.payoutChannel,
          recipientProvider: payout.provider,
          recipientAccountMasked: payout.accountMasked,
          assignedAmount: round2(item.assignedAmount),
          ...(item.isPartial ? { isPartial: true } : {}),
          ...(batchGroupId ? { batchGroupId } : {}),
          ...(item.resolvedBillingMonth
            ? { billingMonth: item.resolvedBillingMonth }
            : item.billingMonth
              ? { billingMonth: item.billingMonth }
              : {}),
          ...(item.resolvedBillingMonths?.length
            ? { billingMonths: item.resolvedBillingMonths }
            : {}),
          ...(item.resolvedContributionAllocations?.length
            ? { contributionAllocations: item.resolvedContributionAllocations }
            : {}),
          ...(item.resolvedInstallmentNumber !== undefined
            ? { installmentNumber: item.resolvedInstallmentNumber }
            : {}),
          ...(item.resolvedInstallmentNumbers?.length
            ? { installmentNumbers: item.resolvedInstallmentNumbers }
            : {}),
          ...(item.resolvedInstallmentAllocations?.length
            ? { installmentAllocations: item.resolvedInstallmentAllocations }
            : {}),
          ...(item.resolvedDueDate ? { dueDate: item.resolvedDueDate } : {}),
          ...(note ? { note } : {}),
          status: 'assigned',
          assignedById: viewer.id,
          assignedByName: viewer.name,
          assignedByCode: viewer.memberCode,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.p2pAssignments.unshift(assignment);
        createdAssignments.push(assignment);

        appendAuditLog(draft, {
          actor: viewer,
          action: 'P2P_PAYMENT_ASSIGNED',
          resourceType: 'loan',
          resourceId: assignment.id,
          summary: `${viewer.name} (Accounts) assigned ${payer.name} to send ${round2(item.assignedAmount)} (${item.paymentType}${item.isPartial ? ', partial' : ''}) via P2P to ${targetLoan.borrowerName} (${targetLoan.applicationId || targetLoan.id})`,
          payload: {
            assignmentId: assignment.id,
            batchGroupId,
            paymentType: item.paymentType,
            payerUserId: payer.id,
            targetLoanId: targetLoan.id,
            recipientUserId: targetLoan.borrowerId,
            assignedAmount: assignment.assignedAmount,
            isPartial: Boolean(item.isPartial),
            billingMonth: assignment.billingMonth || undefined,
            billingMonths: assignment.billingMonths || undefined,
            installmentNumber: assignment.installmentNumber,
            installmentNumbers: assignment.installmentNumbers || undefined,
            ...(note ? { note } : {}),
          },
        });
      }

      const totalAssignedNow = round2(
        createdAssignments.reduce((s, a) => s + a.assignedAmount, 0)
      );
      const breakdownLabel = createdAssignments
        .map((a) =>
          a.paymentType === 'contribution'
            ? `Monthly Savings${a.billingMonths?.length ? ` (${a.billingMonths.join(', ')})` : a.billingMonth ? ` (${a.billingMonth})` : ''}: ${a.assignedAmount}`
            : `Qard Hasan Installment${a.installmentNumbers?.length ? ` #${a.installmentNumbers.join(', #')}` : a.installmentNumber ? ` #${a.installmentNumber}` : ''}: ${a.assignedAmount}`
        )
        .join(' + ');

      queueEmailNotification(draft, {
        type: 'p2p_payment_assigned',
        recipientEmail: payer.email,
        recipientName: payer.name,
        recipientUserId: payer.id,
        subject: `P2P Payment Instruction (${createdAssignments.length > 1 ? 'Savings + Installment' : createdAssignments[0].paymentType === 'contribution' ? 'Monthly Savings' : 'Loan Installment'}): ${totalAssignedNow} ${draft.fundConfig.currency}`,
        body: `As-Salamu Alaikum ${payer.name}, send ${totalAssignedNow} ${draft.fundConfig.currency} (${breakdownLabel}) via P2P (${payout.provider}${payout.accountMasked ? ` · ${payout.accountMasked}` : ''}) to ${targetLoan.borrowerName} (${targetLoan.borrowerCode}) for ${targetLoan.applicationId || targetLoan.id}.${note ? ` Note: "${note}"` : ''} Open dashboard to view details and submit TrxID.`,
        relatedId: createdAssignments[0].id,
      });

      return draft;
    });

    for (const item of createdAssignments) {
      broadcastRealtimeEvent('p2p:assignment-updated', {
        assignmentId: item.id,
        action: 'assigned',
        payerUserId,
        recipientUserId: item.recipientUserId,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'P2P_PAYMENT_ASSIGNED',
        resourceType: 'loan',
        resourceId: item.id,
      });
    }
    broadcastRealtimeEvent('notification:created', {
      type: 'p2p_payment_assigned',
      recipientUserId: payerUserId,
    });

    const hydratedAssignments = createdAssignments.map((a) =>
      hydrateP2pAssignmentForViewer(a, viewer, latestState)
    );
    const updatedPayerDues = computeMemberP2pDuesSummary(latestState, payerUserId, {
      relevantMonth,
    });

    res.status(201).json({
      assignment: hydratedAssignments[0],
      assignments: hydratedAssignments,
      payerDues: updatedPayerDues,
    });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message.startsWith('DUE_VALIDATION:')) {
        const [, code, ...msgParts] = err.message.split(':');
        const message = msgParts.join(':');
        if (code === 'PAYER_NOT_FOUND') {
          res.status(404).json({ error: message, code });
          return;
        }
        if (code === 'PAYER_HAS_NO_ACTIVE_LOAN' || code === 'INSTALLMENT_ALREADY_SETTLED') {
          res.status(409).json({ error: message, code });
          return;
        }
        if (code === 'INSTALLMENT_NOT_FOUND') {
          res.status(404).json({ error: message, code });
          return;
        }
        res.status(400).json({ error: message, code });
        return;
      }
      if (err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can assign member P2P payments.',
        });
        return;
      }
      if (err.message === 'PAYER_NOT_FOUND') {
        res.status(404).json({ error: 'Selected paying member was not found or is inactive.' });
        return;
      }
      if (err.message === 'P2P_TARGET_LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Selected recipient borrower loan was not found.' });
        return;
      }
      if (err.message === 'P2P_SELF_TRANSFER_FORBIDDEN') {
        res.status(400).json({ error: 'A member cannot be assigned to send P2P funds to their own loan.' });
        return;
      }
      if (err.message === 'P2P_TARGET_LOAN_NOT_ELIGIBLE') {
        res.status(409).json({
          error: 'Selected recipient loan is not currently awaiting disbursement funding.',
        });
        return;
      }
      if (err.message === 'P2P_TARGET_IS_CENTRAL_ONLY') {
        res.status(409).json({
          error: 'Accounts Committee marked that loan for Central Account settlement, not P2P.',
        });
        return;
      }
      if (err.message === 'PAYER_HAS_NO_ACTIVE_LOAN') {
        res.status(409).json({
          error: 'Selected member does not have an active Qard Hasan loan to pay an installment for.',
        });
        return;
      }
      if (err.message === 'INSTALLMENT_NOT_FOUND') {
        res.status(404).json({ error: 'Selected installment number was not found on the member loan.' });
        return;
      }
      if (err.message === 'INSTALLMENT_ALREADY_SETTLED') {
        res.status(409).json({
          error: 'That installment is already paid or awaiting confirmation.',
        });
        return;
      }
    }
    console.error('Create P2P assignment error:', err);
    res.status(500).json({ error: 'Failed to assign P2P payment.' });
  }
});

apiRouter.patch(
  '/p2p-assignments/:id/cancel',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const reason = String(req.body?.reason || '').trim();

      let updated: P2pPaymentAssignment | null = null;
      const latestState = await updateDatabaseState((draft) => {
        if (!hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
        }
        const assignment = (draft.p2pAssignments || []).find((a) => a.id === id);
        if (!assignment) return draft;
        if (assignment.status === 'submitted') {
          throw new Error('CANNOT_CANCEL_PAID');
        }
        const hasSubmittedContrib = (draft.contributions || []).some(
          (c) => c.p2pAssignmentId === assignment.id && c.status !== 'rejected'
        );
        const hasSubmittedInst = (draft.loans || []).some((l) =>
          (l.installments || []).some((inst) => {
            if (Array.isArray(inst.partialSubmissions) && inst.partialSubmissions.length > 0) {
              return inst.partialSubmissions.some(
                (s) => s.p2pAssignmentId === assignment.id && s.status !== 'rejected'
              );
            }
            return (
              inst.p2pAssignmentId === assignment.id &&
              (inst.status === 'paid' ||
                inst.status === 'awaiting_recipient_ack' ||
                inst.status === 'pending_verification')
            );
          })
        );
        if (hasSubmittedContrib || hasSubmittedInst) {
          throw new Error('CANNOT_CANCEL_PAID');
        }
        if (assignment.status === 'completed' || assignment.status === 'cancelled') {
          throw new Error('CANNOT_CANCEL');
        }
        const nowIso = new Date().toISOString();
        assignment.status = 'cancelled';
        assignment.cancelledAt = nowIso;
        assignment.cancelledReason = reason || `Cancelled by Accounts Committee (${viewer.name})`;
        assignment.updatedAt = nowIso;
        updated = assignment;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'P2P_PAYMENT_ASSIGNMENT_CANCELLED',
          resourceType: 'loan',
          resourceId: assignment.id,
          summary: `${viewer.name} (Accounts) cancelled P2P payment assignment ${assignment.id} for ${assignment.payerName}`,
          payload: {
            assignmentId: assignment.id,
            reason: assignment.cancelledReason,
          },
        });
        return draft;
      });

      if (!updated) {
        res.status(404).json({ error: 'P2P payment assignment not found.' });
        return;
      }

      const finalAssignment = updated as P2pPaymentAssignment;
      broadcastRealtimeEvent('p2p:assignment-updated', {
        assignmentId: finalAssignment.id,
        action: 'cancelled',
        payerUserId: finalAssignment.payerUserId,
        recipientUserId: finalAssignment.recipientUserId,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'P2P_PAYMENT_ASSIGNMENT_CANCELLED',
        resourceType: 'loan',
        resourceId: finalAssignment.id,
      });

      res.json({
        assignment: hydrateP2pAssignmentForViewer(finalAssignment, viewer, latestState),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can cancel P2P payment assignments.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_CANCEL_PAID') {
        res.status(409).json({
          code: 'CANNOT_CANCEL_PAID',
          error:
            'This P2P assignment cannot be cancelled because the assigned member has already paid or submitted the transfer.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_CANCEL') {
        res.status(409).json({
          code: 'CANNOT_CANCEL',
          error: 'Completed or already cancelled P2P assignments cannot be cancelled.',
        });
        return;
      }
      console.error('Cancel P2P assignment error:', err);
      res.status(500).json({ error: 'Failed to cancel P2P payment assignment.' });
    }
  }
);

const P2P_PRESET_RESPONSE_TEXT: Record<'will_pay' | 'unable_to_pay', string> = {
  will_pay: "I will complete this payment on time, Insha'Allah.",
  unable_to_pay:
    'I am unable to make this payment this month. If this disbursement is urgent, please reassign it to another member.',
};

function sanitizeP2pTextField(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

apiRouter.patch(
  '/p2p-assignments/:id/respond',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const rawStatus = typeof req.body?.responseStatus === 'string' ? req.body.responseStatus.trim() : '';
      const responseStatus: P2pAssigneeResponseStatus | null =
        rawStatus === 'will_pay' || rawStatus === 'unable_to_pay' || rawStatus === 'custom'
          ? rawStatus
          : null;

      if (!responseStatus) {
        res.status(400).json({
          error: 'Invalid response option. Choose will_pay, unable_to_pay, or custom.',
        });
        return;
      }

      const customMessage = sanitizeP2pTextField(req.body?.message, 500);
      if (responseStatus === 'custom' && !customMessage) {
        res.status(400).json({
          error: 'Please enter your custom message.',
        });
        return;
      }

      const needsReassignment =
        responseStatus === 'unable_to_pay'
          ? true
          : responseStatus === 'custom'
            ? Boolean(req.body?.needsReassignment)
            : false;

      const applyToBatch = req.body?.applyToBatch !== false;
      const rawDetails =
        req.body?.paymentDetails && typeof req.body.paymentDetails === 'object'
          ? (req.body.paymentDetails as Record<string, unknown>)
          : null;

      const shouldAcceptDetails = !needsReassignment && (responseStatus === 'will_pay' || rawDetails !== null);
      let validatedDetails: Omit<P2pAssigneePaymentDetails, 'submittedAt'> | undefined;

      if (shouldAcceptDetails) {
        const hasAnyDetailInput =
          rawDetails !== null &&
          (sanitizeP2pTextField(rawDetails.providerName, 80).length > 0 ||
            sanitizeP2pTextField(rawDetails.senderAccount, 64).length > 0 ||
            sanitizeP2pTextField(rawDetails.referenceId, 80).length > 0 ||
            sanitizeP2pTextField(rawDetails.plannedDate, 20).length > 0 ||
            sanitizeP2pTextField(rawDetails.note, 300).length > 0);

        if (responseStatus === 'will_pay' || hasAnyDetailInput) {
          const channelRaw =
            rawDetails && typeof rawDetails.channel === 'string'
              ? rawDetails.channel.trim()
              : '';
          if (channelRaw !== 'bank' && channelRaw !== 'mfs') {
            res.status(400).json({
              error: 'Please select a payment method (MFS or Bank Transfer).',
            });
            return;
          }
          const providerName = sanitizeP2pTextField(rawDetails?.providerName, 80);
          if (!providerName) {
            res.status(400).json({
              error: 'Please select or specify your payment provider or bank name.',
            });
            return;
          }
          const senderAccount = sanitizeP2pTextField(rawDetails?.senderAccount, 64);
          if (senderAccount.length < 4) {
            res.status(400).json({
              error: 'Please enter a valid sender account or mobile number (minimum 4 characters).',
            });
            return;
          }
          const referenceId = sanitizeP2pTextField(rawDetails?.referenceId, 80);
          const plannedDate = sanitizeP2pTextField(rawDetails?.plannedDate, 20);
          if (plannedDate && !/^\d{4}-\d{2}-\d{2}$/.test(plannedDate)) {
            res.status(400).json({
              error: 'Expected transfer date must be in YYYY-MM-DD format.',
            });
            return;
          }
          const detailNote = sanitizeP2pTextField(rawDetails?.note, 300);
          validatedDetails = {
            channel: channelRaw,
            providerName,
            senderAccount,
            ...(referenceId ? { referenceId } : {}),
            ...(plannedDate ? { plannedDate } : {}),
            ...(detailNote ? { note: detailNote } : {}),
          };
        }
      }

      const finalMessage =
        responseStatus === 'custom'
          ? customMessage
          : P2P_PRESET_RESPONSE_TEXT[responseStatus];

      let updatedList: P2pPaymentAssignment[] = [];
      let notifiedAccountsIds: string[] = [];
      let notifiedRecipientUserId: string | null = null;
      let emittedNotifType:
        | 'p2p_assignment_reassignment_needed'
        | 'p2p_assignment_payment_details'
        | null = null;

      const latestState = await updateDatabaseState((draft) => {
        const primary = (draft.p2pAssignments || []).find((a) => a.id === id);
        if (!primary) {
          throw new Error('P2P_ASSIGNMENT_NOT_FOUND');
        }
        if (primary.payerUserId !== viewer.id) {
          throw new Error('P2P_NOT_ASSIGNED_PAYER');
        }
        if (primary.status !== 'assigned') {
          throw new Error(
            primary.status === 'submitted'
              ? 'P2P_ALREADY_SUBMITTED'
              : 'P2P_NOT_OPEN'
          );
        }

        const targets =
          applyToBatch && primary.batchGroupId
            ? (draft.p2pAssignments || []).filter(
                (a) =>
                  a.batchGroupId === primary.batchGroupId &&
                  a.payerUserId === viewer.id &&
                  a.status === 'assigned'
              )
            : [primary];

        const nowIso = new Date().toISOString();
        const storedPaymentDetails: P2pAssigneePaymentDetails | undefined = validatedDetails
          ? {
              ...validatedDetails,
              submittedAt: nowIso,
            }
          : undefined;

        for (const item of targets) {
          item.assigneeResponseStatus = responseStatus;
          item.assigneeResponseMessage = finalMessage;
          item.assigneeRespondedAt = nowIso;
          item.assigneeNeedsReassignment = needsReassignment;
          if (needsReassignment) {
            item.assigneePaymentDetails = undefined;
          } else if (storedPaymentDetails) {
            item.assigneePaymentDetails = storedPaymentDetails;
          }
          item.updatedAt = nowIso;
        }
        updatedList = targets;

        // Mark payer's own p2p_payment_assigned notifications for these assignments as read
        const targetIds = new Set(targets.map((t) => t.id));
        for (const n of draft.emailNotifications) {
          if (
            n.type === 'p2p_payment_assigned' &&
            n.recipientUserId === viewer.id &&
            n.relatedId &&
            targetIds.has(n.relatedId)
          ) {
            n.readByRecipient = true;
          }
        }

        const targetLoan = draft.loans.find((l) => l.id === primary.targetLoanId);
        const appId = primary.targetApplicationId || targetLoan?.applicationId || primary.targetLoanId;
        const totalAmount = round2(targets.reduce((sum, a) => sum + a.assignedAmount, 0));
        const breakdownLabel = targets
          .map((a) =>
            a.paymentType === 'contribution'
              ? `Monthly Savings${a.billingMonths?.length ? ` (${a.billingMonths.join(', ')})` : a.billingMonth ? ` (${a.billingMonth})` : ''}: ${a.assignedAmount}`
              : `Loan Installment${a.installmentNumbers?.length ? ` #${a.installmentNumbers.join(', #')}` : a.installmentNumber ? ` #${a.installmentNumber}` : ''}: ${a.assignedAmount}`
          )
          .join(' + ');
        const currency = draft.fundConfig.currency;

        if (needsReassignment || !storedPaymentDetails) {
          // Immediately alert Accounts Committee (fallback to active Admins if no seated Accounts members)
          const access = getMemberCommitteeAccess(draft, viewer.id);
          const accountsUsers = access.accountsMembers
            .map((seatItem) =>
              draft.users.find((u) => u.id === seatItem.memberId && u.status === 'active')
            )
            .filter((u): u is StoredUser => Boolean(u));
          const recipients =
            accountsUsers.length > 0
              ? accountsUsers
              : draft.users.filter((u) => u.status === 'active' && userHasRole(u, 'admin'));

          emittedNotifType = 'p2p_assignment_reassignment_needed';
          const uniqueRecipientIds = new Set<string>();
          for (const accUser of recipients) {
            if (uniqueRecipientIds.has(accUser.id)) continue;
            uniqueRecipientIds.add(accUser.id);
            notifiedAccountsIds.push(accUser.id);
            queueEmailNotification(draft, {
              type: 'p2p_assignment_reassignment_needed',
              recipientEmail: accUser.email,
              recipientName: accUser.name,
              recipientUserId: accUser.id,
              subject: needsReassignment
                ? `P2P Reassignment Needed: ${viewer.name} → ${primary.recipientName} (${appId})`
                : `P2P Update: ${viewer.name} → ${primary.recipientName} (${appId})`,
              body: needsReassignment
                ? `${viewer.name} (${viewer.memberCode}) can't complete ${totalAmount} ${currency} for ${appId}: "${finalMessage}". Reassign in Accounts Desk.`
                : `${viewer.name} (${viewer.memberCode}) updated ${appId} (${totalAmount} ${currency}): "${finalMessage}".`,
              relatedId: primary.id,
            });
          }
        } else if (storedPaymentDetails) {
          // Forward assignee's payment details directly to the loan applicant's desk
          const borrower = draft.users.find((u) => u.id === primary.recipientUserId);
          if (borrower) {
            emittedNotifType = 'p2p_assignment_payment_details';
            notifiedRecipientUserId = borrower.id;
            const detailsParts = [
              `${storedPaymentDetails.channel.toUpperCase()} · ${storedPaymentDetails.providerName}`,
              `From: ${storedPaymentDetails.senderAccount}`,
              ...(storedPaymentDetails.referenceId
                ? [`Ref: ${storedPaymentDetails.referenceId}`]
                : []),
              ...(storedPaymentDetails.plannedDate
                ? [`Date: ${storedPaymentDetails.plannedDate}`]
                : []),
              ...(storedPaymentDetails.note ? [`Note: ${storedPaymentDetails.note}`] : []),
            ];
            queueEmailNotification(draft, {
              type: 'p2p_assignment_payment_details',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `P2P Details from ${viewer.name} · ${totalAmount} ${currency} (${appId})`,
              body: `${viewer.name} submitted payment details for ${appId} (${totalAmount} ${currency}): ${detailsParts.join(' · ')}.`,
              relatedId: primary.id,
            });
          }
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: needsReassignment
            ? 'P2P_ASSIGNEE_UNABLE_REASSIGNMENT_REQUESTED'
            : 'P2P_ASSIGNEE_RESPONDED',
          resourceType: 'loan',
          resourceId: primary.id,
          summary: `${viewer.name} responded (${responseStatus}${needsReassignment ? ', reassignment requested' : ''}) to P2P assignment ${primary.id} (${totalAmount} ${currency}) for ${primary.recipientName} (${appId})`,
          payload: {
            assignmentId: primary.id,
            batchGroupId: primary.batchGroupId,
            responseStatus,
            needsReassignment,
            hasPaymentDetails: Boolean(storedPaymentDetails),
            targetLoanId: primary.targetLoanId,
          },
        });

        return draft;
      });

      const hydratedList = updatedList.map((item) =>
        hydrateP2pAssignmentForViewer(item, viewer, latestState)
      );
      for (const item of updatedList) {
        broadcastRealtimeEvent('p2p:assignment-updated', {
          assignmentId: item.id,
          action: needsReassignment ? 'reassignment_requested' : 'assignee_responded',
          payerUserId: item.payerUserId,
          recipientUserId: item.recipientUserId,
        });
      }
      if (emittedNotifType === 'p2p_assignment_reassignment_needed') {
        for (const accId of notifiedAccountsIds) {
          broadcastRealtimeEvent('notification:created', {
            type: 'p2p_assignment_reassignment_needed',
            recipientUserId: accId,
          });
        }
      } else if (emittedNotifType === 'p2p_assignment_payment_details' && notifiedRecipientUserId) {
        broadcastRealtimeEvent('notification:created', {
          type: 'p2p_assignment_payment_details',
          recipientUserId: notifiedRecipientUserId,
        });
      }
      broadcastRealtimeEvent('audit:updated', {
        action: needsReassignment
          ? 'P2P_ASSIGNEE_UNABLE_REASSIGNMENT_REQUESTED'
          : 'P2P_ASSIGNEE_RESPONDED',
        resourceType: 'loan',
        resourceId: id,
      });

      res.json({
        assignment: hydratedList[0],
        assignments: hydratedList,
      });
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'P2P_ASSIGNMENT_NOT_FOUND') {
          res.status(404).json({ error: 'P2P payment assignment not found.' });
          return;
        }
        if (err.message === 'P2P_NOT_ASSIGNED_PAYER') {
          res.status(403).json({
            error: 'Only the member assigned to this P2P payment can respond to it.',
          });
          return;
        }
        if (err.message === 'P2P_ALREADY_SUBMITTED') {
          res.status(409).json({
            error: 'Payment has already been submitted for this P2P assignment.',
          });
          return;
        }
        if (err.message === 'P2P_NOT_OPEN') {
          res.status(409).json({
            error: 'This P2P assignment is no longer active.',
          });
          return;
        }
      }
      console.error('Respond to P2P assignment error:', err);
      res.status(500).json({ error: 'Failed to save your P2P assignment response.' });
    }
  }
);

}
