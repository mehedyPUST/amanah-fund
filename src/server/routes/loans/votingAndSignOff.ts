import type { Router } from 'express';
import {
  appendAuditLog,
  broadcastRealtimeEvent,
  buildDashboardOverview,
  buildSignedLoanApplicationJson,
  computeInstallmentDueDate,
  computeRequiredApprovals,
  computeSha256Hash,
  dispatchTransactionEmails,
  evaluateMonthlyCollectionPriorityPlan,
  getDhakaCurrentYearMonth,
  getEffectiveMemberCommitteeAccess,
  getMemberCommitteeAccess,
  hasAccountsCommitteeAccess,
  hasShuraCommitteeAccess,
  hydrateLoanForViewer,
  isAdminOnlyUser,
  isSafeUploadedUrl,
  loadDatabaseState,
  normalizeFundingBreakdown,
  queueEmailNotification,
  requireAuth,
  requireGovernanceAccess,
  round2,
  shiftYearMonth,
  updateDatabaseState,
  type AuthenticatedRequest,
  type FundSourceAllocationBreakdown,
  type FundSourceKey,
  type LoanRequest,
  type LoanVote,
  type StoredUser,
  type TransactionEmailSummaryInput,
} from '../shared.ts';

export function registerLoanVotingAndSignOffRoutes(apiRouter: Router): void {
apiRouter.post(
  '/loans/:id/initiate-vote',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      // Voting window in hours (default 48). Governance committee may set 1–720 (30 days).
      const rawHours = Number(req.body?.durationHours ?? req.body?.voteDurationHours ?? 48);
      const durationHours = Number.isFinite(rawHours)
        ? Math.min(720, Math.max(1, Math.round(rawHours)))
        : 48;
      let updatedLoan: LoanRequest | null = null;

      await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;
        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        if (loan.status !== 'pending_manager_review') {
          throw new Error('NOT_PENDING_MANAGER_REVIEW');
        }

        const { activeVoters, requiredApprovals } = computeRequiredApprovals(draft);
        if (activeVoters <= 0 || requiredApprovals <= 0) {
          throw new Error('NO_SHURA_SEATED');
        }
        const nowDate = new Date();
        const now = nowDate.toISOString();
        const deadline = new Date(nowDate.getTime() + durationHours * 60 * 60 * 1000).toISOString();
        loan.status = 'pending_vote';
        loan.voteInitiatedAt = now;
        loan.voteInitiatedBy = viewer.name;
        loan.voteDurationHours = durationHours;
        loan.voteDeadlineAt = deadline;
        loan.voteResultRevealed = false;
        loan.totalEligibleVoters = activeVoters;
        loan.requiredApprovals = requiredApprovals;

        const overview = buildDashboardOverview(draft, viewer);
        const shuraAccess = getMemberCommitteeAccess(draft, viewer.id);
        const shuraIds = new Set((shuraAccess.shuraMembers || []).map((s) => s.memberId));
        if (shuraIds.size === 0) {
          throw new Error('NO_SHURA_SEATED');
        }
        const eligibleVoters = draft.users.filter(
          (u) =>
            u.status === 'active' &&
            shuraIds.has(u.id) &&
            u.id !== loan.borrowerId
        );
        eligibleVoters.forEach((member) => {
          queueEmailNotification(draft, {
            type: 'loan_vote_requested',
            recipientEmail: member.email,
            recipientName: member.name,
            recipientUserId: member.id,
            subject: `Opinion Ballot Open — Qard Hasan Vote: ${loan.borrowerName} (${loan.applicationId || loan.id})`,
            body: `${viewer.name} opened voting on ${loan.borrowerName}'s ${loan.amount} ${draft.fundConfig.currency} Qard Hasan application for "${loan.purpose}". Ballot closes at ${deadline}. Cast or change your secret vote in Opinion Ballot until the deadline (Treasury liquidity: ${overview.treasury.availableLiquidity} ${draft.fundConfig.currency}).`,
            relatedId: loan.id,
          });
        });

        updatedLoan = loan;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'LOAN_VOTE_INITIATED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} initiated secret Opinion Ballot on ${loan.borrowerName}'s Qard Hasan request (${loan.applicationId || loan.id}) — ${durationHours}h window`,
          payload: {
            loanId: loan.id,
            requiredApprovals,
            totalEligibleVoters: activeVoters,
            durationHours,
            voteDeadlineAt: deadline,
          },
        });
        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', { loanId: id, decision: 'vote_initiated' });
      broadcastRealtimeEvent('notification:created', { type: 'loan_vote_requested', loanId: id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'LOAN_VOTE_INITIATED',
        resourceType: 'loan',
        resourceId: id,
      });
      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer) });
    } catch (err) {
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: You cannot initiate voting on your own Qard Hasan loan request.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_PENDING_MANAGER_REVIEW') {
        res.status(409).json({ error: 'This loan is not awaiting governance review to start voting.' });
        return;
      }
      if (err instanceof Error && err.message === 'NO_SHURA_SEATED') {
        res.status(409).json({
          error:
            'Cannot open a loan ballot until at least one active Shura committee member is seated.',
        });
        return;
      }
      console.error('Initiate loan vote error:', err);
      res.status(500).json({ error: 'Failed to initiate Qard Hasan voting.' });
    }
  }
);

apiRouter.post('/loans/:id/vote', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const rawDecision = String(req.body?.decision || '').toLowerCase();
    const decision =
      rawDecision === 'approve' || rawDecision === 'upvote'
        ? 'approve'
        : rawDecision === 'reject' || rawDecision === 'downvote'
          ? 'reject'
          : null;
    const comment = String(req.body?.comment || '').trim();

    if (!decision) {
      res.status(400).json({
        error: 'Vote decision must be "upvote", "downvote", "approve", or "reject".',
      });
      return;
    }

    const viewer = req.authUser!;
    if (viewer.status !== 'active') {
      res.status(403).json({
        error: 'Only verified active cooperative members can vote on Qard Hasan loan requests.',
      });
      return;
    }
    if (isAdminOnlyUser(viewer)) {
      res.status(403).json({
        error:
          'Administrator accounts inspect audit ballots only and do not cast member votes.',
      });
      return;
    }

    let updatedLoan: LoanRequest | null = null;

    await updateDatabaseState((draft) => {
      const voterRecord = draft.users.find((u) => u.id === viewer.id);
      if (!voterRecord || voterRecord.status !== 'active') {
        throw new Error('UNVERIFIED_MEMBER');
      }

      const access = getEffectiveMemberCommitteeAccess(draft, viewer);
      if (!access.isShuraMember) {
        throw new Error('SHURA_ONLY_VOTE');
      }

      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) return draft;

      if (loan.status !== 'pending_vote' || loan.voteResultRevealed) {
        throw new Error('VOTING_CLOSED');
      }
      if (loan.voteDeadlineAt && new Date(loan.voteDeadlineAt).getTime() < Date.now()) {
        throw new Error('VOTING_DEADLINE_PASSED');
      }
      if (loan.borrowerId === viewer.id) {
        throw new Error('CANNOT_VOTE_OWN');
      }

      const castAt = new Date().toISOString();
      const existingIdx = loan.votes.findIndex((v) => v.voterId === viewer.id);
      const ballot: LoanVote = {
        voterId: viewer.id,
        voterName: viewer.name,
        voterRole: viewer.role,
        decision,
        comment: comment || undefined,
        castAt,
        signatureHash: computeSha256Hash({
          loanId: loan.id,
          voterId: viewer.id,
          decision,
          castAt,
        }),
      };
      const isChange = existingIdx >= 0;
      if (isChange) {
        loan.votes[existingIdx] = ballot;
      } else {
        loan.votes.push(ballot);
      }
      loan.voteResultRevealed = false;
      updatedLoan = loan;

      appendAuditLog(draft, {
        actor: viewer,
        action: isChange ? 'LOAN_VOTE_CHANGED' : 'LOAN_VOTE_CAST',
        resourceType: 'vote',
        resourceId: loan.id,
        summary: isChange
          ? `An anonymized verified ballot was changed on Qard Hasan request ${loan.applicationId || loan.id} (${loan.votes.length} total ballots)`
          : `An anonymized verified ballot was cast on Qard Hasan request ${loan.applicationId || loan.id} (${loan.votes.length} total ballots cast)`,
        payload: {
          loanId: loan.id,
          decision,
          totalVotesCast: loan.votes.length,
          changed: isChange,
        },
      });

      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan request not found.' });
      return;
    }

    broadcastRealtimeEvent('loan:voted', { loanId: id });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_VOTE_CAST',
      resourceType: 'vote',
      resourceId: id,
    });
    res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer) });
  } catch (err) {
    if (err instanceof Error && err.message === 'UNVERIFIED_MEMBER') {
      res.status(403).json({
        error: 'Only verified active cooperative members can vote on Qard Hasan loan requests.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'VOTING_CLOSED') {
      res.status(409).json({ error: 'Voting has already closed for this loan request.' });
      return;
    }
    if (err instanceof Error && err.message === 'VOTING_DEADLINE_PASSED') {
      res.status(409).json({
        error: 'The voting deadline has passed. Ballots can no longer be cast or changed.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'CANNOT_VOTE_OWN') {
      res.status(403).json({ error: 'You cannot vote on your own Qard Hasan application.' });
      return;
    }
    if (err instanceof Error && err.message === 'SHURA_ONLY_VOTE') {
      res.status(403).json({
        error:
          'Only seated Shura committee members may cast ballots on Qard Hasan loan applications.',
      });
      return;
    }
    console.error('Vote error:', err);
    res.status(500).json({ error: 'Failed to record vote.' });
  }
});

/** Seated Committee / Admin may extend the ballot deadline before results are revealed. */
apiRouter.post(
  '/loans/:id/extend-vote-deadline',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const extraHoursRaw = Number(req.body?.additionalHours ?? req.body?.hours ?? 24);
      const additionalHours = Number.isFinite(extraHoursRaw)
        ? Math.min(720, Math.max(1, Math.round(extraHoursRaw)))
        : 24;
      let updatedLoan: LoanRequest | null = null;

      await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;
        if (loan.status !== 'pending_vote' || loan.voteResultRevealed) {
          throw new Error('VOTING_NOT_OPEN');
        }
        const base = loan.voteDeadlineAt
          ? new Date(loan.voteDeadlineAt)
          : new Date();
        // If deadline already passed, extend from now; otherwise from current deadline.
        const from = base.getTime() < Date.now() ? new Date() : base;
        const nextDeadline = new Date(from.getTime() + additionalHours * 60 * 60 * 1000).toISOString();
        loan.voteDeadlineAt = nextDeadline;
        loan.voteDurationHours = (loan.voteDurationHours || 0) + additionalHours;
        updatedLoan = loan;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'LOAN_VOTE_DEADLINE_EXTENDED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} extended ballot deadline on ${loan.applicationId || loan.id} by ${additionalHours}h (new deadline ${nextDeadline})`,
          payload: {
            loanId: loan.id,
            additionalHours,
            voteDeadlineAt: nextDeadline,
          },
        });
        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', { loanId: id, decision: 'deadline_extended' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'LOAN_VOTE_DEADLINE_EXTENDED',
        resourceType: 'loan',
        resourceId: id,
      });
      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer) });
    } catch (err) {
      if (err instanceof Error && err.message === 'VOTING_NOT_OPEN') {
        res.status(409).json({
          error: 'Ballot is not open; deadline can only be extended before results are revealed.',
        });
        return;
      }
      console.error('Extend vote deadline error:', err);
      res.status(500).json({ error: 'Failed to extend voting deadline.' });
    }
  }
);

apiRouter.post(
  '/loans/:id/reveal-vote',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      let updatedLoan: LoanRequest | null = null;
      let passed = false;

      await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;
        if (loan.status !== 'pending_vote') {
          throw new Error('VOTING_NOT_OPEN');
        }

        const now = new Date().toISOString();
        const approveCount = loan.votes.filter((v) => v.decision === 'approve').length;
        const rejectCount = loan.votes.filter((v) => v.decision === 'reject').length;
        passed = approveCount >= loan.requiredApprovals;

        loan.voteResultRevealed = true;
        loan.voteResultRevealedAt = now;
        loan.voteResultRevealedBy = viewer.name;

        if (passed) {
          loan.status = 'approved_pending_disbursement';
          loan.approvedAt = now;
        } else {
          loan.status = 'rejected';
        }

        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (borrower) {
          queueEmailNotification(draft, {
            type: passed ? 'loan_approved_confirmation' : 'loan_rejected_notice',
            recipientEmail: borrower.email,
            recipientName: borrower.name,
            recipientUserId: borrower.id,
            subject: passed
              ? `Qard Hasan Vote Passed (${approveCount} Approve / ${rejectCount} Reject): ${loan.applicationId || loan.id}`
              : `Qard Hasan Vote Closed — Not Approved: ${loan.applicationId || loan.id}`,
            body: passed
              ? `As-Salamu Alaikum ${borrower.name}, vote result for ${loan.applicationId || loan.id} is out (${approveCount}–${rejectCount}). Approved and awaiting Accounts disbursement.`
              : `As-Salamu Alaikum ${borrower.name}, vote result for ${loan.applicationId || loan.id} is out (${approveCount}–${rejectCount}; ${loan.requiredApprovals} required). Request not approved.`,
            relatedId: loan.id,
          });
        }

        updatedLoan = loan;

        appendAuditLog(draft, {
          actor: viewer,
          action: passed ? 'LOAN_VOTE_REVEALED_APPROVED' : 'LOAN_VOTE_REVEALED_REJECTED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} stopped voting and revealed results for ${loan.applicationId || loan.id}: ${approveCount} approve, ${rejectCount} reject -> ${loan.status}`,
          payload: {
            loanId: loan.id,
            approveCount,
            rejectCount,
            requiredApprovals: loan.requiredApprovals,
            resultingStatus: loan.status,
          },
        });
        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      {
        const finalLoan = updatedLoan as LoanRequest;
        const st = await loadDatabaseState();
        const borrower = st.users.find((u) => u.id === finalLoan.borrowerId);
        if (borrower?.email) {
          const approveVotes = finalLoan.votes.filter((v) => v.decision === 'approve').length;
          const rejectVotes = finalLoan.votes.filter((v) => v.decision === 'reject').length;
          dispatchTransactionEmails([
            {
              to: borrower.email,
              recipientName: borrower.name,
              fundName: st.fundConfig.fundName,
              currency: st.fundConfig.currency,
              eventTitle: passed
                ? 'Qard Hasan Opinion Ballot Passed'
                : 'Qard Hasan Opinion Ballot Closed — Not Approved',
              transactionType: 'Qard Hasan Vote Result',
              referenceId: finalLoan.id,
              amount: finalLoan.amount,
              statusLabel: passed ? 'Approved — Awaiting Disbursement' : 'Declined',
              summaryText: passed
                ? `${viewer.name} revealed your Qard Hasan ballot result (${approveVotes} Approve / ${rejectVotes} Reject). Accounts Committee disbursement will be confirmed shortly.`
                : `${viewer.name} revealed your Qard Hasan ballot result (${approveVotes} Approve / ${rejectVotes} Reject; ${finalLoan.requiredApprovals} required).`,
              details: [
                { label: 'Ballot Tally', value: `${approveVotes} Approve · ${rejectVotes} Reject` },
                { label: 'Revealed By', value: viewer.name },
              ],
              timestampIso: finalLoan.voteResultRevealedAt,
            },
          ]);
        }
      }

      broadcastRealtimeEvent('loan:voted', { loanId: id });
      broadcastRealtimeEvent('loan:reviewed', {
        loanId: id,
        borrowerId: (updatedLoan as LoanRequest).borrowerId,
        decision: passed ? 'approve' : 'reject',
      });
      broadcastRealtimeEvent('notification:created', {
        type: passed ? 'loan_approved_confirmation' : 'loan_rejected_notice',
      });
      broadcastRealtimeEvent('audit:updated', {
        action: passed ? 'LOAN_VOTE_REVEALED_APPROVED' : 'LOAN_VOTE_REVEALED_REJECTED',
        resourceType: 'loan',
        resourceId: id,
      });

      res.json({
        loan: hydrateLoanForViewer(updatedLoan, viewer),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'VOTING_NOT_OPEN') {
        res.status(409).json({ error: 'Voting is not currently open on this loan.' });
        return;
      }
      console.error('Reveal loan vote error:', err);
      res.status(500).json({ error: 'Failed to reveal loan vote results.' });
    }
  }
);

apiRouter.patch(
  '/loans/:id/admin-review',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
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

      const viewer = req.authUser!;
      let updatedLoan: LoanRequest | null = null;
      let reviewedBorrowerId = '';

      await updateDatabaseState((draft) => {
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        if (loan.status !== 'pending_vote' && loan.status !== 'pending_manager_review') {
          throw new Error('ALREADY_REVIEWED');
        }

        const reviewedAt = new Date().toISOString();
        loan.adminDecision = decision === 'approve' ? 'approved' : 'rejected';
        loan.adminReviewedAt = reviewedAt;
        loan.adminReviewedBy = viewer.name;
        loan.adminReviewNote = reviewNote || undefined;
        loan.voteResultRevealed = true;
        reviewedBorrowerId = loan.borrowerId;

        if (decision === 'approve') {
          const overview = buildDashboardOverview(draft, viewer);
          if (loan.amount > overview.treasury.availableLiquidity) {
            throw new Error('INSUFFICIENT_LIQUIDITY');
          }
          loan.status = 'approved_pending_disbursement';
          loan.approvedAt = reviewedAt;
        } else {
          loan.status = 'rejected';
        }

        updatedLoan = loan;

        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (borrower) {
          queueEmailNotification(draft, {
            type: decision === 'approve' ? 'loan_approved_confirmation' : 'loan_rejected_notice',
            recipientEmail: borrower.email,
            recipientName: borrower.name,
            recipientUserId: borrower.id,
            subject:
              decision === 'approve'
                ? `Qard Hasan Approved by Administration: ${loan.applicationId || loan.id}`
                : `Qard Hasan Request Declined: ${loan.applicationId || loan.id}`,
            body:
              decision === 'approve'
                ? `As-Salamu Alaikum ${borrower.name}, your Qard Hasan (${loan.applicationId || loan.id}, ${loan.amount} ${draft.fundConfig.currency}) was approved by ${viewer.name} and queued for disbursement.${reviewNote ? ` Note: ${reviewNote}` : ''}`
                : `As-Salamu Alaikum ${borrower.name}, your Qard Hasan (${loan.applicationId || loan.id}, ${loan.amount} ${draft.fundConfig.currency}) was declined by ${viewer.name}.${reviewNote ? ` Reason: ${reviewNote}` : ''}`,
            relatedId: loan.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: decision === 'approve' ? 'LOAN_ADMIN_APPROVED' : 'LOAN_ADMIN_REJECTED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} ${decision === 'approve' ? 'approved' : 'declined'} ${loan.borrowerName}'s Qard Hasan request (${loan.applicationId || loan.id}) in administrative review`,
          payload: {
            loanId: loan.id,
            decision,
            reviewNote: reviewNote || undefined,
            resultingStatus: loan.status,
          },
        });

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      {
        const finalLoan = updatedLoan as LoanRequest;
        const st = await loadDatabaseState();
        const borrower = st.users.find((u) => u.id === finalLoan.borrowerId);
        if (borrower?.email) {
          dispatchTransactionEmails([
            {
              to: borrower.email,
              recipientName: borrower.name,
              fundName: st.fundConfig.fundName,
              currency: st.fundConfig.currency,
              eventTitle:
                decision === 'approve'
                  ? 'Qard Hasan Approved by Administration'
                  : 'Qard Hasan Declined in Review',
              transactionType: 'Qard Hasan Review',
              referenceId: finalLoan.applicationId || finalLoan.id,
              amount: finalLoan.amount,
              statusLabel: decision === 'approve' ? 'Approved Pending Disbursement' : 'Declined',
              summaryText:
                decision === 'approve'
                  ? `Your Qard Hasan application (${finalLoan.applicationId || finalLoan.id}) was approved by ${viewer.name} and queued for disbursement.`
                  : `Your Qard Hasan application (${finalLoan.applicationId || finalLoan.id}) was declined by ${viewer.name}.${reviewNote ? ` Note: "${reviewNote}"` : ''}`,
              details: [{ label: 'Reviewed By', value: viewer.name }],
              timestampIso: finalLoan.adminReviewedAt,
            },
          ]);
        }
      }

      const notifType =
        decision === 'approve' ? 'loan_approved_confirmation' : 'loan_rejected_notice';
      broadcastRealtimeEvent('loan:reviewed', {
        loanId: id,
        borrowerId: reviewedBorrowerId,
        decision,
      });
      broadcastRealtimeEvent('loan:voted', { loanId: id });
      broadcastRealtimeEvent('notification:created', {
        type: notifType,
        recipientUserId: reviewedBorrowerId,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: decision === 'approve' ? 'LOAN_ADMIN_APPROVED' : 'LOAN_ADMIN_REJECTED',
        resourceType: 'loan',
        resourceId: id,
      });
      res.json({
        loan: hydrateLoanForViewer(updatedLoan, viewer),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Committee members cannot approve or decline their own Qard Hasan loan request.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'ALREADY_REVIEWED') {
        res.status(409).json({ error: 'This loan request is no longer pending review.' });
        return;
      }
      if (err instanceof Error && err.message === 'INSUFFICIENT_LIQUIDITY') {
        res.status(400).json({
          error: 'Insufficient available central treasury liquidity to approve this loan for disbursement.',
        });
        return;
      }
      console.error('Admin loan review error:', err);
      res.status(500).json({ error: 'Failed to process administrative loan review.' });
    }
  }
);

apiRouter.post(
  '/loans/accounts-priority-defer',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const note = String(req.body?.note || '').trim();
      const targetLoanIds = Array.isArray(req.body?.loanIds)
        ? new Set((req.body.loanIds as unknown[]).map((x) => String(x || '').trim()).filter(Boolean))
        : null;

      let deferredLoans: LoanRequest[] = [];
      let resultingPlan: ReturnType<typeof evaluateMonthlyCollectionPriorityPlan> | null = null;

      const latestState = await updateDatabaseState((draft) => {
        if (!hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
        }

        const now = new Date();
        const plan = evaluateMonthlyCollectionPriorityPlan(draft, now);
        const nextMonthKey = shiftYearMonth(plan.monthKey, 1);
        const nowIso = now.toISOString();

        const candidates = (plan.priorityQueue || []).filter((item) => {
          if (item.recommendedAction !== 'defer_next_month') return false;
          if (targetLoanIds && targetLoanIds.size > 0) return targetLoanIds.has(item.loanId);
          return true;
        });

        for (const candidate of candidates) {
          const loan = draft.loans.find((l) => l.id === candidate.loanId);
          if (!loan) continue;
          if (loan.borrowerId === viewer.id) continue;

          loan.status = 'deferred_next_month';
          loan.deferredFromMonth = plan.monthKey;
          loan.deferredToMonth = nextMonthKey;
          loan.deferralReason =
            note ||
            `Deferred to ${nextMonthKey} because ${plan.monthKey} monthly collection (${plan.monthlyTotalCollection}) was insufficient relative to higher-priority applications.`;
          loan.deferredAt = nowIso;
          loan.deferredBy = viewer.name;
          const breakdownRes = normalizeFundingBreakdown({
            loanAmount: loan.amount,
            requestedSource: 'monthly_contributions',
          });
          loan.accountsDecision = {
            decidedById: viewer.id,
            decidedByName: viewer.name,
            decidedByCode: viewer.memberCode,
            decidedAt: nowIso,
            action: 'defer_next_month',
            settlementChannel: 'central_account',
            fundingSource: 'monthly_contributions',
            fundingBreakdown: breakdownRes.ok
              ? breakdownRes.fundingBreakdown
              : {
                  fromMonthlyContributions: loan.amount,
                  fromInstallmentRefunds: 0,
                  fromCentralOwnFund: 0,
                },
            scheduledForMonth: nextMonthKey,
            note: loan.deferralReason,
            signatureHash: computeSha256Hash({
              kind: 'accounts_defer_next_month',
              loanId: loan.id,
              decidedBy: viewer.id,
              decidedAt: nowIso,
              nextMonthKey,
            }),
          };
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso,
          });
          deferredLoans.push(loan);

          const borrower = draft.users.find((u) => u.id === loan.borrowerId);
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_deferred_next_month',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Qard Hasan Carried Forward to ${nextMonthKey} (${loan.applicationId || loan.id})`,
              body: `As-Salamu Alaikum ${borrower.name}, due to ${plan.monthKey} capacity and priority order, your Qard Hasan (${loan.applicationId || loan.id}, ${loan.amount} ${draft.fundConfig.currency}) is scheduled for ${nextMonthKey}.`,
              relatedId: loan.id,
            });
          }
        }

        if (deferredLoans.length > 0) {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'ACCOUNTS_PRIORITY_BATCH_DEFERRAL',
            resourceType: 'loan',
            resourceId: deferredLoans[0].id,
            summary: `${viewer.name} (Accounts) deferred ${deferredLoans.length} lower-priority Qard Hasan loan(s) to ${nextMonthKey} due to ${plan.monthKey} collection shortfall`,
            payload: {
              monthKey: plan.monthKey,
              nextMonthKey,
              shortfallAmount: plan.shortfallAmount,
              deferredLoanIds: deferredLoans.map((l) => l.id),
            },
          });
        }

        resultingPlan = evaluateMonthlyCollectionPriorityPlan(draft, now);
        return draft;
      });

      if (deferredLoans.length > 0) {
        broadcastRealtimeEvent('loan:reviewed', {
          decision: 'deferred_next_month',
          deferredCount: deferredLoans.length,
        });
        broadcastRealtimeEvent('notification:created', { type: 'loan_deferred_next_month' });
        broadcastRealtimeEvent('audit:updated', {
          action: 'ACCOUNTS_PRIORITY_BATCH_DEFERRAL',
          resourceType: 'loan',
          resourceId: deferredLoans[0].id,
        });
      }

      res.json({
        deferredLoans: deferredLoans.map((l) => hydrateLoanForViewer(l, viewer, latestState)),
        monthlyLiquidityPlan: resultingPlan,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can execute priority next-month deferral.',
        });
        return;
      }
      console.error('Accounts priority deferral error:', err);
      res.status(500).json({ error: 'Failed to process priority next-month deferral.' });
    }
  }
);

apiRouter.post(
  '/loans/accounts-return-to-shura',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const note = String(req.body?.note || '').trim();
      const targetLoanIds = Array.isArray(req.body?.loanIds)
        ? new Set((req.body.loanIds as unknown[]).map((x) => String(x || '').trim()).filter(Boolean))
        : null;

      let returnedLoans: LoanRequest[] = [];
      let shuraReturnEmails: TransactionEmailSummaryInput[] = [];
      let collectionGoal = 0;
      let totalDemand = 0;
      let monthKey = '';

      const latestState = await updateDatabaseState((draft) => {
        if (!hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const overview = buildDashboardOverview(draft, viewer);
        monthKey = overview.treasury.thisMonthKey;
        const monthlySavingsTarget = overview.treasury.thisMonthContributionTarget || 0;
        const monthlyKistiTarget = overview.treasury.thisMonthHasanInstallmentNeed || 0;
        collectionGoal = round2(monthlySavingsTarget + monthlyKistiTarget);

        const eligibleLoans = draft.loans.filter(
          (l) =>
            (l.status === 'pending_accounts_decision' ||
              l.status === 'approved_pending_disbursement') &&
            l.centralChequeDisbursement?.status !== 'pending_bank_entry'
        );

        totalDemand = round2(eligibleLoans.reduce((sum, l) => sum + l.amount, 0));

        const targets =
          targetLoanIds && targetLoanIds.size > 0
            ? eligibleLoans.filter((l) => targetLoanIds.has(l.id))
            : eligibleLoans;

        if (targets.length === 0) {
          throw new Error('NO_APPLICATIONS_TO_RETURN');
        }

        const reason =
          note ||
          `Total Shura-approved Qard Hasan demand (${totalDemand} ${draft.fundConfig.currency}) exceeds this month's collection goal (${collectionGoal} ${draft.fundConfig.currency}). Please re-order priority, waitlist lower-priority applications for next month, or mark approved ones for central fund cheque disbursement.`;

        for (const loan of targets) {
          loan.status = 'pending_accounts_decision';
          loan.shuraPriorityReview = {
            returnedById: viewer.id,
            returnedByName: viewer.name,
            returnedByCode: viewer.memberCode,
            returnedAt: nowIso,
            reason,
            monthKey,
            totalDemand,
            collectionGoal,
          };
          returnedLoans.push(loan);
        }

        const access = getMemberCommitteeAccess(draft, '');
        const seenShuraIds = new Set<string>();
        const shuraUsers = access.shuraMembers
          .map((seat) => draft.users.find((u) => u.id === seat.memberId && u.status === 'active'))
          .filter((u): u is StoredUser => {
            if (!u || seenShuraIds.has(u.id)) return false;
            seenShuraIds.add(u.id);
            return true;
          });
        const appIds = returnedLoans.map((l) => l.applicationId || l.id).join(', ');
        for (const shuraUser of shuraUsers) {
          queueEmailNotification(draft, {
            type: 'loan_shura_review_requested',
            recipientEmail: shuraUser.email,
            recipientName: shuraUser.name,
            recipientUserId: shuraUser.id,
            subject: `Priority Re-Order Requested by Accounts Committee (${returnedLoans.length})`,
            body: `As-Salamu Alaikum ${shuraUser.name}, ${viewer.name} returned ${returnedLoans.length} Qard Hasan application(s) (${appIds}) for priority re-ordering. Demand: ${totalDemand} vs. ${monthKey} goal: ${collectionGoal} ${draft.fundConfig.currency}. Reason: "${reason}".`,
            relatedId: returnedLoans[0].id,
          });
        }
        shuraReturnEmails = shuraUsers
          .filter((u) => Boolean(u.email))
          .map((shuraUser) => ({
            to: shuraUser.email,
            recipientName: shuraUser.name,
            fundName: draft.fundConfig.fundName,
            currency: draft.fundConfig.currency,
            eventTitle: `Priority Re-Order Requested (${returnedLoans.length})`,
            transactionType: 'Qard Hasan Priority Review',
            referenceId: appIds,
            amount: totalDemand,
            statusLabel: 'Returned to Shura Desk',
            summaryText: `Accounts Committee member ${viewer.name} returned ${returnedLoans.length} approved Qard Hasan application(s) (${appIds}) for priority re-ordering. Reason: "${reason}".`,
            details: [
              { label: 'Applications', value: appIds },
              { label: 'Collection Goal', value: `${collectionGoal} ${draft.fundConfig.currency}` },
              { label: 'Total Demand', value: `${totalDemand} ${draft.fundConfig.currency}` },
            ],
            timestampIso: nowIso,
          }));

        appendAuditLog(draft, {
          actor: viewer,
          action: 'ACCOUNTS_RETURNED_LOANS_TO_SHURA',
          resourceType: 'loan',
          resourceId: returnedLoans[0].id,
          summary: `${viewer.name} (Accounts) returned ${returnedLoans.length} Qard Hasan application(s) to Shura for priority re-ordering (Demand ${totalDemand} vs Goal ${collectionGoal})`,
          payload: {
            monthKey,
            collectionGoal,
            totalDemand,
            returnedLoanIds: returnedLoans.map((l) => l.id),
            note: reason,
          },
        });

        return draft;
      });

      if (shuraReturnEmails.length > 0) {
        dispatchTransactionEmails(shuraReturnEmails);
      }

      broadcastRealtimeEvent('loan:reviewed', {
        decision: 'returned_to_shura',
        count: returnedLoans.length,
      });
      broadcastRealtimeEvent('notification:created', { type: 'loan_shura_review_requested' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'ACCOUNTS_RETURNED_LOANS_TO_SHURA',
        resourceType: 'loan',
        resourceId: returnedLoans[0].id,
      });

      res.json({
        returnedLoans: returnedLoans.map((l) => hydrateLoanForViewer(l, viewer, latestState)),
        monthKey,
        collectionGoal,
        totalDemand,
        overage: round2(Math.max(0, totalDemand - collectionGoal)),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only seated Accounts Committee members can return applications to Shura.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NO_APPLICATIONS_TO_RETURN') {
        res.status(409).json({
          error: 'No eligible Shura-approved applications are waiting for this month.',
        });
        return;
      }
      console.error('Return loans to Shura error:', err);
      res.status(500).json({ error: 'Failed to return applications to Shura Committee.' });
    }
  }
);

apiRouter.post(
  '/loans/:id/shura-priority-action',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const rawAction = String(req.body?.action || '').trim();
      const action =
        rawAction === 'waitlist_next_month' ||
        rawAction === 'mark_central_cheque' ||
        rawAction === 'keep_this_month'
          ? rawAction
          : null;
      if (!action) {
        res.status(400).json({
          error: 'Action must be "waitlist_next_month", "mark_central_cheque", or "keep_this_month".',
        });
        return;
      }
      const note = String(req.body?.note || '').trim();
      const requestedDeferMonth = String(req.body?.deferToMonth || '').trim();
      let updatedLoan: LoanRequest | null = null;

      const latestState = await updateDatabaseState((draft) => {
        if (!hasShuraCommitteeAccess(draft, viewer)) {
          throw new Error('NOT_SHURA_COMMITTEE_MEMBER');
        }
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;
        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        if (
          loan.status !== 'pending_accounts_decision' &&
          loan.status !== 'approved_pending_disbursement' &&
          loan.status !== 'deferred_next_month'
        ) {
          throw new Error('INVALID_STATUS_FOR_SHURA_PRIORITY');
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const { monthKey: currentMonthKey } = getDhakaCurrentYearMonth(now);
        const nextMonthKey =
          requestedDeferMonth && /^\d{4}-\d{2}$/.test(requestedDeferMonth)
            ? requestedDeferMonth
            : shiftYearMonth(currentMonthKey, 1);
        const appId = loan.applicationId || loan.id;
        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        const access = getMemberCommitteeAccess(draft, '');

        if (action === 'waitlist_next_month') {
          loan.status = 'deferred_next_month';
          loan.deferredFromMonth = currentMonthKey;
          loan.deferredToMonth = nextMonthKey;
          loan.deferralReason =
            note ||
            `Placed on ${nextMonthKey} waiting list by Shura Committee after priority review against ${currentMonthKey} collection goal.`;
          loan.deferredAt = nowIso;
          loan.deferredBy = viewer.name;
          loan.shuraPriorityReview = undefined;
          if (loan.centralChequeDisbursement?.status === 'pending_bank_entry') {
            loan.centralChequeDisbursement = undefined;
          }

          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_deferred_next_month',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Qard Hasan Waitlisted for ${nextMonthKey} (${appId})`,
              body: `As-Salamu Alaikum ${borrower.name}, after priority review, Shura placed your Qard Hasan (${appId}, ${loan.amount} ${draft.fundConfig.currency}) on the ${nextMonthKey} waitlist.`,
              relatedId: loan.id,
            });
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: 'SHURA_WAITLISTED_LOAN_NEXT_MONTH',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Shura) waitlisted ${appId} (${loan.amount}) for ${nextMonthKey}`,
            payload: { loanId: loan.id, nextMonthKey, note: loan.deferralReason },
          });
        } else if (action === 'mark_central_cheque') {
          loan.status = 'approved_pending_disbursement';
          loan.shuraPriorityReview = undefined;
          loan.deferralReason = undefined;
          loan.deferredAt = undefined;
          loan.deferredBy = undefined;
          loan.centralChequeDisbursement = {
            status: 'pending_bank_entry',
            markedById: viewer.id,
            markedByName: viewer.name,
            markedByCode: viewer.memberCode,
            markedAt: nowIso,
            ...(note ? { note } : {}),
          };
          const breakdownRes = normalizeFundingBreakdown({
            loanAmount: loan.amount,
            requestedSource: loan.accountsDecision?.fundingSource || 'central_own_fund',
          });
          loan.accountsDecision = {
            decidedById: viewer.id,
            decidedByName: viewer.name,
            decidedByCode: viewer.memberCode,
            decidedAt: nowIso,
            action: 'approve_allocate',
            settlementChannel: 'central_account',
            fundingSource: loan.accountsDecision?.fundingSource || 'central_own_fund',
            fundingBreakdown: breakdownRes.ok
              ? breakdownRes.fundingBreakdown
              : {
                  fromMonthlyContributions: 0,
                  fromInstallmentRefunds: 0,
                  fromCentralOwnFund: loan.amount,
                },
            note:
              note ||
              `Marked by Shura Committee (${viewer.name}) for central fund cheque disbursement by any Bank Account Holder.`,
            signatureHash: computeSha256Hash({
              kind: 'shura_mark_central_cheque',
              loanId: loan.id,
              markedBy: viewer.id,
              markedAt: nowIso,
            }),
          };

          const bankHolderUsers = access.bankHolderMembers
            .map((seat) => draft.users.find((u) => u.id === seat.memberId && u.status === 'active'))
            .filter((u): u is StoredUser => Boolean(u));
          for (const holder of bankHolderUsers) {
            queueEmailNotification(draft, {
              type: 'loan_accounts_handover',
              recipientEmail: holder.email,
              recipientName: holder.name,
              recipientUserId: holder.id,
              subject: `Cheque Disbursement Ready: ${appId} (${loan.amount} ${draft.fundConfig.currency})`,
              body: `As-Salamu Alaikum ${holder.name}, ${viewer.name} marked ${appId} (${loan.borrowerName}, ${loan.amount} ${draft.fundConfig.currency}) for central cheque disbursement. Record the cheque in Bank Desk.`,
              relatedId: loan.id,
            });
          }
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_approved_confirmation',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Qard Hasan Scheduled for Central Fund Cheque (${appId})`,
              body: `As-Salamu Alaikum ${borrower.name}, Shura marked your Qard Hasan (${appId}, ${loan.amount} ${draft.fundConfig.currency}) for central cheque disbursement. It activates once recorded.`,
              relatedId: loan.id,
            });
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: 'SHURA_MARKED_LOAN_CENTRAL_CHEQUE',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Shura) marked ${appId} (${loan.amount}) for central fund cheque disbursement`,
            payload: { loanId: loan.id, note: note || undefined },
          });
        } else {
          loan.status = 'approved_pending_disbursement';
          loan.shuraPriorityReview = undefined;
          appendAuditLog(draft, {
            actor: viewer,
            action: 'SHURA_CONFIRMED_LOAN_THIS_MONTH',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Shura) kept ${appId} (${loan.amount}) prioritized for this month`,
            payload: { loanId: loan.id, note: note || undefined },
          });
        }

        loan.signedApplicationJson = buildSignedLoanApplicationJson({
          state: draft,
          loan,
          nowIso,
        });
        updatedLoan = loan;
        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', {
        loanId: id,
        decision: action,
      });
      broadcastRealtimeEvent('notification:created', { type: 'loan_accounts_handover' });
      broadcastRealtimeEvent('audit:updated', {
        action: `SHURA_PRIORITY_${action.toUpperCase()}`,
        resourceType: 'loan',
        resourceId: id,
      });

      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_SHURA_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only seated Shura Committee members can update priority disposition.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Shura members cannot prioritize their own loan application.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'INVALID_STATUS_FOR_SHURA_PRIORITY') {
        res.status(409).json({
          error: 'Only Shura-approved pending or waitlisted applications can be updated here.',
        });
        return;
      }
      console.error('Shura priority action error:', err);
      res.status(500).json({ error: 'Failed to update Shura priority disposition.' });
    }
  }
);

apiRouter.post(
  '/loans/:id/bank-cheque-disburse',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const chequeNumber = String(req.body?.chequeNumber || req.body?.transactionNumber || '').trim();
      const bankName = String(req.body?.bankName || req.body?.provider || '').trim();
      const chequeDate = String(req.body?.chequeDate || '').trim();
      const receiptPhotoUrl = String(req.body?.receiptPhotoUrl || '').trim();
      const entryNotes = String(req.body?.notes || '').trim();

      if (chequeNumber.length < 3) {
        res.status(400).json({
          error: 'A valid cheque number or transaction reference (at least 3 characters) is required.',
        });
        return;
      }
      if (receiptPhotoUrl && !isSafeUploadedUrl(receiptPhotoUrl)) {
        res.status(400).json({ error: 'Invalid cheque receipt attachment URL.' });
        return;
      }

      let updatedLoan: LoanRequest | null = null;

      const latestState = await updateDatabaseState((draft) => {
        const access = getEffectiveMemberCommitteeAccess(draft, viewer);
        if (!access.isBankHolderMember) {
          throw new Error('NOT_BANK_HOLDER_MEMBER');
        }
        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;
        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }
        if (
          loan.centralChequeDisbursement?.status !== 'pending_bank_entry' ||
          (loan.status !== 'approved_pending_disbursement' &&
            loan.status !== 'pending_accounts_decision')
        ) {
          throw new Error('NOT_MARKED_FOR_CENTRAL_CHEQUE');
        }

        const overview = buildDashboardOverview(draft, viewer);
        if (loan.amount > overview.treasury.availableLiquidity) {
          throw new Error('INSUFFICIENT_LIQUIDITY');
        }

        const signedAt = new Date().toISOString();
        const finalBankName = bankName || 'Cooperative Central Bank';
        const breakdownRes = normalizeFundingBreakdown({
          loanAmount: loan.amount,
          requestedSource: loan.accountsDecision?.fundingSource || 'central_own_fund',
          requestedBreakdown: loan.accountsDecision?.fundingBreakdown,
        });
        const fundingSource: FundSourceKey = breakdownRes.ok
          ? breakdownRes.fundingSource
          : 'central_own_fund';
        const fundingBreakdown: FundSourceAllocationBreakdown = breakdownRes.ok
          ? breakdownRes.fundingBreakdown
          : {
              fromMonthlyContributions: 0,
              fromInstallmentRefunds: 0,
              fromCentralOwnFund: loan.amount,
            };

        const signatureHash = computeSha256Hash({
          kind: 'bank_cheque_disburse',
          loanId: loan.id,
          amount: loan.amount,
          chequeNumber,
          bankName: finalBankName,
          enteredBy: viewer.id,
          signedAt,
        });

        loan.status = 'active';
        loan.approvedAt = loan.approvedAt || signedAt;
        loan.disbursedAt = signedAt;
        loan.remainingBalance = loan.amount;
        loan.centralChequeDisbursement = {
          ...loan.centralChequeDisbursement,
          status: 'disbursed',
          chequeNumber,
          ...(chequeDate ? { chequeDate } : {}),
          bankName: finalBankName,
          enteredById: viewer.id,
          enteredByName: viewer.name,
          enteredByCode: viewer.memberCode,
          enteredAt: signedAt,
          ...(receiptPhotoUrl ? { receiptPhotoUrl } : {}),
          ...(entryNotes ? { entryNotes } : {}),
        };
        loan.disbursementSignature = {
          signedById: viewer.id,
          signedByName: viewer.name,
          signedByRole: viewer.role,
          signedAt,
          signatureHash,
          transactionNumber: chequeNumber,
        };
        loan.accountsDisbursement = {
          disbursedById: viewer.id,
          disbursedByName: viewer.name,
          disbursedByCode: viewer.memberCode,
          disbursedByRole: viewer.role,
          disbursedAt: signedAt,
          channel: 'bank',
          provider: finalBankName,
          transactionNumber: chequeNumber,
          ...(receiptPhotoUrl ? { receiptPhotoUrl } : {}),
          ...(entryNotes ? { notes: entryNotes } : {}),
          signatureHash,
          settlementChannel: 'central_account',
          fundingSource,
          fundingBreakdown,
        };

        const dueDay = draft.fundConfig.monthlyDueDay ?? 10;
        if (!Array.isArray(loan.installments) || loan.installments.length === 0) {
          const perMonth = round2(loan.amount / loan.installmentMonths);
          loan.installments = Array.from({ length: loan.installmentMonths }, (_, idx) => {
            const amount =
              idx === loan.installmentMonths - 1
                ? round2(loan.amount - perMonth * (loan.installmentMonths - 1))
                : perMonth;
            return {
              installmentNumber: idx + 1,
              dueDate: computeInstallmentDueDate(signedAt, idx + 1, dueDay),
              amount,
              paidAmount: 0,
              status: 'scheduled' as const,
            };
          });
        } else {
          loan.installments = loan.installments.map((inst, idx) => ({
            ...inst,
            dueDate: computeInstallmentDueDate(signedAt, idx + 1, dueDay),
          }));
        }

        loan.signedApplicationJson = buildSignedLoanApplicationJson({
          state: draft,
          loan,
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
            subject: `Qard Hasan Active (Cheque #${chequeNumber}): ${appId}`,
            body: `${appId} (${loan.amount} ${draft.fundConfig.currency}) disbursed via cheque #${chequeNumber} (${finalBankName}). 1st installment due ${firstDueDate}.`,
            relatedId: loan.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: 'BANK_HOLDER_CHEQUE_DISBURSED_LOAN',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} (Bank Account Holder) recorded cheque #${chequeNumber} (${finalBankName}) and initiated Qard Hasan ${appId} (${loan.amount})`,
          payload: {
            loanId: loan.id,
            applicationId: appId,
            chequeNumber,
            bankName: finalBankName,
            chequeDate: chequeDate || undefined,
            amount: loan.amount,
            firstInstallmentDueDate: firstDueDate,
            signatureHash,
          },
        });

        updatedLoan = loan;
        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', {
        loanId: id,
        decision: 'active',
        via: 'central_cheque',
      });
      broadcastRealtimeEvent('notification:created', { type: 'loan_disbursed_active' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'BANK_HOLDER_CHEQUE_DISBURSED_LOAN',
        resourceType: 'loan',
        resourceId: id,
      });

      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_BANK_HOLDER_MEMBER') {
        res.status(403).json({
          error: 'Only seated Bank Account Holders can record central fund cheque disbursements.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Bank Account Holders cannot disburse their own loan.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_MARKED_FOR_CENTRAL_CHEQUE') {
        res.status(409).json({
          error: 'This application is not currently marked for central fund cheque disbursement.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'INSUFFICIENT_LIQUIDITY') {
        res.status(400).json({
          error: 'Insufficient available cooperative fund liquidity to initiate this cheque disbursement.',
        });
        return;
      }
      console.error('Bank cheque disbursement error:', err);
      res.status(500).json({ error: 'Failed to record cheque disbursement and initiate Qard Hasan.' });
    }
  }
);

}
