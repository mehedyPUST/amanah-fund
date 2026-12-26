import type { Router } from 'express';
import {
  SHURA_REQUIRED_SIGNATURES,
  appendAuditLog,
  broadcastRealtimeEvent,
  buildApplicantSignatureRecord,
  buildDashboardOverview,
  buildSignedLoanApplicationJson,
  canUserViewLoanDossier,
  computeInstallmentDueDate,
  computeLoanPriorityScore,
  computeRequiredApprovals,
  computeSha256Hash,
  countShuraApprovalsInRound,
  dispatchTransactionEmails,
  encryptSensitiveObject,
  evaluateLoanEligibility,
  extractApplicantProfileForDossier,
  generateUniqueLoanApplicationId,
  getDhakaCurrentYearMonth,
  getEffectiveMemberCommitteeAccess,
  getMemberCommitteeAccess,
  hydrateLoanForViewer,
  isAdminOnlyUser,
  loadAndSyncOverdueState,
  loadDatabaseState,
  nextLoanId,
  normalizeUrgencyLevel,
  queueEmailNotification,
  requireAuth,
  resolveProjectStartDate,
  sanitizeSignedLoanDocumentForViewer,
  updateDatabaseState,
  userHasRole,
  verifyMemberSecretCredential,
  type AuthenticatedRequest,
  type FundConfig,
  type InstallmentItem,
  type LoanRequest,
  type LoanUrgencyLevel,
  type SecretAuthMethod,
  type ShuraCommitteeReviewEntry,
  type StoredUser,
  type TransactionEmailSummaryInput,
} from '../shared.ts';

export function registerLoanApplicationAndReviewRoutes(apiRouter: Router): void {
apiRouter.get('/loans/eligibility', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadAndSyncOverdueState();
    const eligibility = evaluateLoanEligibility(
      state,
      req.authUser!.id,
      new Date(),
      req.authUser!.role
    );
    res.json({ eligibility });
  } catch (err) {
    console.error('Eligibility check error:', err);
    res.status(500).json({ error: 'Failed to evaluate eligibility.' });
  }
});

apiRouter.get('/loans', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadAndSyncOverdueState();
    const viewer = req.authUser!;
    const access = getEffectiveMemberCommitteeAccess(state, viewer);
    const isBankHolderOnly =
      viewer.role !== 'admin' &&
      !access.isAccountsMember &&
      !access.isShuraMember &&
      (access.isBankHolderMember || access.isSmsReceiver);
    const loans = state.loans.map((l) => {
      const hydrated = hydrateLoanForViewer(l, viewer, state);
      if (!isBankHolderOnly) return hydrated;
      return {
        ...hydrated,
        installments: (hydrated.installments || []).map((inst) => {
          const centralSubs = Array.isArray(inst.partialSubmissions)
            ? inst.partialSubmissions.filter((sub) => sub.settlementChannel !== 'p2p')
            : undefined;
          if (inst.settlementChannel === 'p2p') {
            return {
              ...inst,
              repaymentChannel: undefined,
              repaymentProvider: undefined,
              maskedReference: undefined,
              receiptPhotoUrl: undefined,
              decryptedReceipt: undefined,
              encryptedReceipt: undefined,
              p2pAssignmentId: undefined,
              p2pTargetLoanId: undefined,
              p2pRecipientUserId: undefined,
              p2pRecipientName: undefined,
              p2pRecipientCode: undefined,
              ...(centralSubs ? { partialSubmissions: centralSubs } : {}),
            };
          }
          return centralSubs ? { ...inst, partialSubmissions: centralSubs } : inst;
        }),
      };
    });
    res.json({ loans });
  } catch (err) {
    console.error('List loans error:', err);
    res.status(500).json({ error: 'Failed to load loan requests.' });
  }
});

apiRouter.post('/loans', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    if (isAdminOnlyUser(viewer)) {
      res.status(403).json({
        error:
          'Administrator accounts govern cooperative policy and cannot borrow Qard Hasan.',
      });
      return;
    }
    const rawAmount = Number(req.body?.amount);
    const installmentMonths = Number(req.body?.installmentMonths);
    const purpose = String(req.body?.purpose || '').trim();
    const urgencyLevel = normalizeUrgencyLevel(req.body?.urgencyLevel);
    const emergencyContext = String(req.body?.emergencyContext || '').trim();
    const disbursementAccount = String(req.body?.disbursementAccount || '').trim();
    const channel = req.body?.channel === 'mfs' ? 'mfs' : 'bank';
    const provider = String(req.body?.provider || '').trim();
    const bankBranch =
      channel === 'bank' ? String(req.body?.bankBranch || '').trim() : '';
    const bankAccountName =
      channel === 'bank' ? String(req.body?.bankAccountName || '').trim() : '';
    const authMethodRaw = String(req.body?.authMethod || '').trim().toLowerCase();
    const authMethod: SecretAuthMethod =
      authMethodRaw === 'pin' || authMethodRaw === 'password' ? authMethodRaw : 'auto';
    const authSecret = String(
      req.body?.authSecret ?? req.body?.pin ?? req.body?.password ?? ''
    );

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      res.status(400).json({ error: 'Loan amount must be positive.' });
      return;
    }
    const amount = Math.round(rawAmount * 100) / 100;
    if (amount < 100) {
      res.status(400).json({ error: 'Minimum Qard Hasan loan amount is 100.' });
      return;
    }
    if (
      !Number.isFinite(installmentMonths) ||
      !Number.isInteger(installmentMonths) ||
      installmentMonths < 1 ||
      installmentMonths > 60
    ) {
      res.status(400).json({
        error: 'Installment duration must be a whole number between 1 and 60 months.',
      });
      return;
    }
    if (!purpose || !disbursementAccount || !provider) {
      res.status(400).json({
        error: 'Loan purpose, payout channel provider, and payout account/number are required.',
      });
      return;
    }
    if (!authSecret.trim()) {
      res.status(400).json({
        error: 'Please enter your account password or 4-digit Mobile PIN to sign and submit.',
        code: 'AUTH_SECRET_REQUIRED',
      });
      return;
    }

    const encryptedSensitiveNotes = encryptSensitiveObject({
      emergencyContext: emergencyContext || purpose,
      disbursementAccount,
      channel,
      provider,
      ...(bankBranch ? { bankBranch } : {}),
      ...(bankAccountName ? { bankAccountName } : {}),
    });

    let createdLoan: LoanRequest | null = null;
    let shuraReviewEmails: TransactionEmailSummaryInput[] = [];
    let authFailure: { status: number; code: string; message: string } | null = null;
    let currency: FundConfig['currency'] = 'BDT';

    const latestState = await updateDatabaseState((draft) => {
      const dbUser = draft.users.find((u) => u.id === viewer.id);
      if (!dbUser || dbUser.status !== 'active') {
        throw new Error('UNVERIFIED_MEMBER');
      }

      const authCheck = verifyMemberSecretCredential(dbUser, authMethod, authSecret);
      if (!authCheck.ok && 'status' in authCheck) {
        authFailure = {
          status: authCheck.status,
          code: authCheck.code,
          message: authCheck.message,
        };
        return draft;
      }

      const eligibility = evaluateLoanEligibility(draft, viewer.id, new Date(), viewer.role);
      if (!eligibility.eligible) {
        const err = new Error('LOAN_INELIGIBLE') as Error & { eligibility?: typeof eligibility };
        err.eligibility = eligibility;
        throw err;
      }

      const savingsCapPct =
        typeof draft.fundConfig.loanSavingsCapPct === 'number' &&
        draft.fundConfig.loanSavingsCapPct > 0
          ? draft.fundConfig.loanSavingsCapPct
          : 75;
      const hardCap = Math.min(draft.fundConfig.maxLoanAmount || 50000, 50000);
      const effectiveMaxLoan = eligibility.effectiveMaxLoanAmount ?? hardCap;
      if (amount > hardCap || amount > effectiveMaxLoan) {
        throw new Error(
          `AMOUNT_EXCEEDS_SAVINGS_CAP:${effectiveMaxLoan}:${savingsCapPct}:${hardCap}`
        );
      }

      const effectiveMaxMonths =
        eligibility.effectiveMaxInstallmentMonths ?? draft.fundConfig.maxInstallmentMonths;
      if (installmentMonths > effectiveMaxMonths) {
        throw new Error(`MONTHS_EXCEED_MAX:${effectiveMaxMonths}`);
      }

      const overview = buildDashboardOverview(draft, viewer);
      const { activeVoters, requiredApprovals } = computeRequiredApprovals(draft);
      const nowDate = new Date();
      const id = nextLoanId(draft.loans, getDhakaCurrentYearMonth(nowDate).year);
      const applicationId = generateUniqueLoanApplicationId(draft.loans, nowDate, {
        memberCode: dbUser.memberCode || viewer.memberCode,
        projectStartDate: resolveProjectStartDate(draft.fundConfig),
      });
      const requestedAt = nowDate.toISOString();
      currency = draft.fundConfig.currency;

      const dueDay = draft.fundConfig.monthlyDueDay ?? 10;
      const baseInstallment = Math.floor((amount / installmentMonths) * 100) / 100;
      const installments: InstallmentItem[] = Array.from({ length: installmentMonths }, (_, idx) => {
        const isLast = idx === installmentMonths - 1;
        const installmentAmount = isLast
          ? Math.round((amount - baseInstallment * (installmentMonths - 1)) * 100) / 100
          : baseInstallment;

        return {
          installmentNumber: idx + 1,
          dueDate: computeInstallmentDueDate(requestedAt, idx + 1, dueDay),
          amount: installmentAmount,
          paidAmount: 0,
          status: 'scheduled',
        };
      });

      const profileExtras = extractApplicantProfileForDossier(dbUser);
      const applicantSignature = buildApplicantSignatureRecord({
        user: dbUser,
        applicationId,
        loanId: id,
        amount,
        installmentMonths,
        authMethod: authCheck.method,
        signedAt: requestedAt,
        signatureImageUrl: profileExtras.signatureUrl,
      });

      const committeeAccess = getMemberCommitteeAccess(draft, viewer.id);
      const shuraAssignedMembers = committeeAccess.shuraMembers.map((seat) => ({ ...seat }));
      const shuraRequiredSignatures = SHURA_REQUIRED_SIGNATURES;

      const priorityScore = computeLoanPriorityScore(urgencyLevel, requestedAt);

      const draftLoan: LoanRequest = {
        id,
        applicationId,
        borrowerId: viewer.id,
        borrowerName: viewer.name,
        borrowerCode: viewer.memberCode,
        amount,
        installmentMonths,
        monthlyInstallment: Math.round((amount / installmentMonths) * 100) / 100,
        purpose,
        urgencyLevel,
        priorityScore,
        encryptedSensitiveNotes,
        status: 'pending_shura_review',
        eligibilitySnapshot: eligibility,
        applicantSignature,
        shuraReviewRound: 1,
        shuraRequiredSignatures,
        shuraAssignedMembers,
        shuraReviews: [],
        shuraReviewHistory: [],
        votes: [],
        requiredApprovals,
        totalEligibleVoters: activeVoters,
        voteResultRevealed: false,
        installments,
        totalRepaid: 0,
        remainingBalance: amount,
        requestedAt,
        entryHash: computeSha256Hash({
          id,
          applicationId,
          borrowerId: viewer.id,
          amount,
          installmentMonths,
          purpose,
          signatureHash: applicantSignature.signatureHash,
        }),
      };

      draftLoan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan: draftLoan,
        sensitiveNotes: {
          emergencyContext: emergencyContext || purpose,
          disbursementAccount,
          channel,
          provider,
        },
        nowIso: requestedAt,
      });

      createdLoan = draftLoan;
      draft.loans.unshift(createdLoan);

      // Route to all active Shura Committee members' dashboards, push notifications & emails
      const seenShuraIds = new Set<string>();
      const shuraRecipients = shuraAssignedMembers
        .map((seat) => draft.users.find((u) => u.id === seat.memberId && u.status === 'active'))
        .filter((u): u is StoredUser => {
          if (!u || u.id === viewer.id || seenShuraIds.has(u.id)) return false;
          seenShuraIds.add(u.id);
          return true;
        });

      const fallbackReviewers =
        shuraRecipients.length > 0
          ? shuraRecipients
          : draft.users.filter(
              (u) => u.status === 'active' && u.id !== viewer.id && userHasRole(u, 'admin')
            );

      fallbackReviewers.forEach((shuraUser) => {
        queueEmailNotification(draft, {
          type: 'loan_shura_review_requested',
          recipientEmail: shuraUser.email,
          recipientName: shuraUser.name,
          recipientUserId: shuraUser.id,
          subject: `Shura Verification Needed: ${viewer.name} (${applicationId})`,
          body: `${viewer.name} (${viewer.memberCode}) submitted a signed Qard Hasan application (${applicationId}) for ${amount} ${currency} across ${installmentMonths} months. Please review the signed JSON dossier and sign or decline with reason in Qard Hasan → Shura Committee Queue.`,
          relatedId: id,
        });
      });

      shuraReviewEmails = fallbackReviewers
        .filter((u) => Boolean(u.email))
        .map((shuraUser) => ({
          to: shuraUser.email,
          recipientName: shuraUser.name,
          fundName: draft.fundConfig.fundName,
          currency,
          eventTitle: `Shura Verification Needed: ${applicationId}`,
          transactionType: 'Qard Hasan Shura Review',
          referenceId: applicationId,
          amount,
          statusLabel: `Pending Shura Review (0/${shuraRequiredSignatures})`,
          summaryText: `${viewer.name} (${viewer.memberCode}) submitted a signed Qard Hasan application (${applicationId}) for ${amount} ${currency} across ${installmentMonths} monthly installments. Please review and sign or decline in Shura Desk.`,
          details: [
            { label: 'Application ID', value: applicationId },
            { label: 'Applicant', value: `${viewer.name} (${viewer.memberCode})` },
            { label: 'Installments', value: `${installmentMonths} months` },
            { label: 'Urgency', value: urgencyLevel.toUpperCase() },
          ],
          timestampIso: requestedAt,
        }));

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_REQUEST_CREATED',
        resourceType: 'loan',
        resourceId: id,
        summary: `${viewer.name} submitted signed Qard Hasan application ${applicationId} (${amount} ${currency}, ${installmentMonths} months) via ${authCheck.method.toUpperCase()} — routed to Shura Committee (${shuraRecipients.length}/5 seats)`,
        payload: {
          loanId: id,
          applicationId,
          amount,
          installmentMonths,
          authMethod: authCheck.method,
          shuraSeatCount: shuraRecipients.length,
          availableLiquidityAtSubmission: overview.treasury.availableLiquidity,
        },
      });
      return draft;
    });

    if (authFailure) {
      const failure = authFailure as { status: number; code: string; message: string };
      res.status(failure.status).json({ error: failure.message, code: failure.code });
      return;
    }

    if (!createdLoan) {
      res.status(500).json({ error: 'Failed to record loan application.' });
      return;
    }

    const finalCreatedLoan = createdLoan as LoanRequest;
    {
      const borrower = latestState.users.find((u) => u.id === viewer.id);
      if (shuraReviewEmails.length > 0) {
        dispatchTransactionEmails(shuraReviewEmails);
      }
      if (borrower?.email) {
        dispatchTransactionEmails([
          {
            to: borrower.email,
            recipientName: borrower.name,
            fundName: latestState.fundConfig.fundName,
            currency: latestState.fundConfig.currency,
            eventTitle: 'Qard Hasan Application Signed & Submitted',
            transactionType: 'Qard Hasan Loan Request',
            referenceId: finalCreatedLoan.applicationId || finalCreatedLoan.id,
            amount: finalCreatedLoan.amount,
            statusLabel: 'Pending Shura Committee Review (0/5 Signatures)',
            summaryText: `Your Qard Hasan request (${finalCreatedLoan.applicationId}) for ${finalCreatedLoan.installmentMonths} monthly installments of ${finalCreatedLoan.monthlyInstallment} ${currency} has been digitally signed and sent to all Shura Committee members.`,
            details: [
              { label: 'Application ID', value: finalCreatedLoan.applicationId || finalCreatedLoan.id },
              { label: 'Installments', value: `${finalCreatedLoan.installmentMonths} months` },
              { label: 'Payout Channel', value: `${channel.toUpperCase()} · ${provider}` },
            ],
            timestampIso: finalCreatedLoan.requestedAt,
          },
        ]);
      }
    }

    broadcastRealtimeEvent('loan:created', {
      loanId: finalCreatedLoan.id,
      applicationId: finalCreatedLoan.applicationId,
      borrowerId: viewer.id,
      borrowerName: viewer.name,
      borrowerCode: viewer.memberCode,
      amount,
      currency,
      status: finalCreatedLoan.status,
      purpose,
    });
    broadcastRealtimeEvent('notification:created', {
      type: 'loan_shura_review_requested',
      loanId: finalCreatedLoan.id,
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_REQUEST_CREATED',
      resourceType: 'loan',
      resourceId: finalCreatedLoan.id,
    });

    res.status(201).json({ loan: hydrateLoanForViewer(finalCreatedLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'UNVERIFIED_MEMBER') {
        res.status(403).json({
          error: 'Only verified active members can submit a Qard Hasan loan request.',
        });
        return;
      }
      if (err.message === 'LOAN_INELIGIBLE') {
        const eligibility = (
          err as Error & { eligibility?: ReturnType<typeof evaluateLoanEligibility> }
        ).eligibility;
        res.status(400).json({
          error:
            eligibility?.reasons[0] || 'Member is not eligible for a Qard Hasan loan right now.',
          eligibility,
        });
        return;
      }
      if (err.message.startsWith('AMOUNT_EXCEEDS_MAX:')) {
        const cap = err.message.split(':')[1];
        res.status(400).json({ error: `Requested amount exceeds cooperative cap of ${cap}.` });
        return;
      }
      if (err.message.startsWith('AMOUNT_EXCEEDS_SAVINGS_CAP:')) {
        const [, cap, pct, hardCap] = err.message.split(':');
        res.status(400).json({
          error: `Requested amount cannot exceed ${cap} (the lower of ${pct}% of your own savings or ${hardCap || 50000}).`,
        });
        return;
      }
      if (err.message.startsWith('MONTHS_EXCEED_MAX:')) {
        const maxM = err.message.split(':')[1];
        res.status(400).json({ error: `Installment schedule cannot exceed ${maxM} months.` });
        return;
      }
    }
    console.error('Create loan error:', err);
    res.status(500).json({ error: 'Failed to submit loan request.' });
  }
});

/** Shura Committee review (5-of-5 signatures advance to Accounts Committee; any decline returns to applicant with mandatory reason). */
apiRouter.post('/loans/:id/shura-review', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const decisionRaw = String(req.body?.decision || '').trim().toLowerCase();
    const decision: 'approve' | 'decline' | null =
      decisionRaw === 'approve' ? 'approve' : decisionRaw === 'decline' ? 'decline' : null;
    const reason = String(req.body?.reason ?? req.body?.note ?? '').trim();

    if (!decision) {
      res.status(400).json({ error: 'Decision must be "approve" or "decline".' });
      return;
    }
    if (decision === 'decline' && reason.length < 3) {
      res.status(400).json({
        error: 'A clear reason or message is mandatory when declining a Qard Hasan application.',
      });
      return;
    }

    let updatedLoan: LoanRequest | null = null;
    let reachedAllSignatures = false;

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) return draft;

      const access = getEffectiveMemberCommitteeAccess(draft, viewer);
      if (!access.isShuraMember) {
        throw new Error('NOT_SHURA_MEMBER');
      }
      if (loan.borrowerId === viewer.id) {
        throw new Error('CANNOT_SELF_REVIEW');
      }
      if (loan.status !== 'pending_shura_review') {
        throw new Error('NOT_PENDING_SHURA_REVIEW');
      }

      const round = loan.shuraReviewRound || 1;
      loan.shuraReviews = Array.isArray(loan.shuraReviews) ? loan.shuraReviews : [];
      loan.shuraReviewHistory = Array.isArray(loan.shuraReviewHistory)
        ? loan.shuraReviewHistory
        : [];

      const alreadyReviewedInRound = loan.shuraReviews.some(
        (r) => r.memberId === viewer.id && r.round === round
      );
      if (alreadyReviewedInRound) {
        throw new Error('ALREADY_REVIEWED_SHURA_ROUND');
      }

      const reviewedAt = new Date().toISOString();
      const seat = access.shuraMembers.find((m) => m.memberId === viewer.id);
      const entry: ShuraCommitteeReviewEntry = {
        memberId: viewer.id,
        memberName: viewer.name,
        memberCode: viewer.memberCode,
        photoUrl: seat?.photoUrl,
        decision,
        ...(reason ? { reason } : {}),
        reviewedAt,
        round,
        signatureHash: computeSha256Hash({
          kind: 'shura_review',
          loanId: loan.id,
          applicationId: loan.applicationId || loan.id,
          round,
          memberId: viewer.id,
          decision,
          reason: reason || undefined,
          reviewedAt,
        }),
      };

      loan.shuraReviews.push(entry);
      loan.shuraReviewHistory.push(entry);

      const borrower = draft.users.find((u) => u.id === loan.borrowerId);
      const appId = loan.applicationId || loan.id;
      const currency = draft.fundConfig.currency;

      if (decision === 'decline') {
        loan.status = 'shura_declined';
        loan.shuraDeclineSummary = {
          declinedById: viewer.id,
          declinedByName: viewer.name,
          declinedByCode: viewer.memberCode,
          reason,
          declinedAt: reviewedAt,
          round,
        };
        loan.signedApplicationJson = buildSignedLoanApplicationJson({
          state: draft,
          loan,
          nowIso: reviewedAt,
        });

        if (borrower) {
          queueEmailNotification(draft, {
            type: 'loan_shura_declined',
            recipientEmail: borrower.email,
            recipientName: borrower.name,
            recipientUserId: borrower.id,
            subject: `Shura Declined Application (${appId})`,
            body: `${appId} was declined by Shura: "${reason}". Open Qard Hasan to acknowledge or appeal.`,
            relatedId: loan.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: 'LOAN_SHURA_DECLINED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `A Shura Committee member declined Qard Hasan application ${appId} (Round ${round}) and returned it to ${loan.borrowerName}: "${reason}"`,
          payload: {
            loanId: loan.id,
            applicationId: appId,
            round,
            reason,
          },
        });
      } else {
        const requiredSignatures = Math.max(
          SHURA_REQUIRED_SIGNATURES,
          loan.shuraRequiredSignatures || SHURA_REQUIRED_SIGNATURES
        );
        loan.shuraRequiredSignatures = requiredSignatures;
        const { approveCount, hasDecline } = countShuraApprovalsInRound(loan);

        if (
          access.shuraMembers.length >= SHURA_REQUIRED_SIGNATURES &&
          approveCount >= requiredSignatures &&
          !hasDecline
        ) {
          reachedAllSignatures = true;

          loan.status = 'approved_pending_disbursement';
          loan.approvedAt = reviewedAt;
          loan.shuraCompletedAt = reviewedAt;
          loan.shuraDeclineSummary = undefined;
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso: reviewedAt,
          });

          // Single concise borrower notification covering both Shura completion and Accounts handover
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_shura_all_signed',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Shura Approved & Sent to Accounts (${appId})`,
              body: `All ${approveCount} Shura members signed ${appId} (${loan.amount} ${currency}). Forwarded to Accounts Committee for disbursement.`,
              relatedId: loan.id,
            });
          }

          // Notify all Accounts Committee members
          const accountsUsers = access.accountsMembers
            .map((seatItem) =>
              draft.users.find((u) => u.id === seatItem.memberId && u.status === 'active')
            )
            .filter((u): u is StoredUser => Boolean(u));
          const fallbackDisbursers =
            accountsUsers.length > 0
              ? accountsUsers
              : draft.users.filter((u) => u.status === 'active' && userHasRole(u, 'admin'));

          fallbackDisbursers.forEach((accUser) => {
            queueEmailNotification(draft, {
              type: 'loan_accounts_handover',
              recipientEmail: accUser.email,
              recipientName: accUser.name,
              recipientUserId: accUser.id,
              subject: `Accounts Disbursement Required: ${loan.borrowerName} (${appId})`,
              body: `${loan.borrowerName}'s ${appId} (${loan.amount} ${currency}) has all ${approveCount} Shura signatures. Open Accounts Desk to disburse.`,
              relatedId: loan.id,
            });
          });

          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_SHURA_APPROVED_HANDOVER',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `Shura member ${viewer.name} added signature #${approveCount}/${requiredSignatures} on ${appId} — forwarded to Accounts Committee`,
            payload: {
              loanId: loan.id,
              applicationId: appId,
              round,
              approveCount,
              requiredSignatures,
            },
          });
        } else {
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso: reviewedAt,
          });
          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_SHURA_SIGNED',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `A confidential Shura Committee signature was recorded on Qard Hasan application ${appId} (${approveCount}/${requiredSignatures})`,
            payload: {
              loanId: loan.id,
              applicationId: appId,
              round,
              approveCount,
              requiredSignatures,
            },
          });
        }
      }

      updatedLoan = loan;
      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }

    const finalLoan = updatedLoan as LoanRequest;
    if (decision === 'decline') {
      const borrower = latestState.users.find((u) => u.id === finalLoan.borrowerId);
      const appId = finalLoan.applicationId || finalLoan.id;
      if (borrower?.email) {
        dispatchTransactionEmails([
          {
            to: borrower.email,
            recipientName: borrower.name,
            fundName: latestState.fundConfig.fundName,
            currency: latestState.fundConfig.currency,
            eventTitle: 'Qard Hasan Application Declined by Shura Committee',
            transactionType: 'Qard Hasan Shura Decision',
            referenceId: appId,
            amount: finalLoan.amount,
            statusLabel: 'Declined — Action Required',
            summaryText: `Your Qard Hasan application (${appId}) has been declined by the Shura Committee. Reviewer identity is strictly confidential. Reason: "${reason}". Open your Qard Hasan dashboard to either Acknowledge & Dismiss this application or Appeal / Resend it for reconsideration.`,
            details: [
              { label: 'Application ID', value: appId },
              { label: 'Reviewed By', value: 'Shura Committee (Confidential)' },
              { label: 'Reason', value: reason },
              { label: 'Next Options', value: 'Acknowledge & Dismiss, or Appeal / Resend for Reconsideration' },
            ],
            timestampIso: finalLoan.shuraDeclineSummary?.declinedAt || new Date().toISOString(),
          },
        ]);
      }
    }
    broadcastRealtimeEvent('loan:reviewed', {
      loanId: finalLoan.id,
      applicationId: finalLoan.applicationId,
      borrowerId: finalLoan.borrowerId,
      decision,
      status: finalLoan.status,
    });
    if (decision === 'decline') {
      broadcastRealtimeEvent('notification:created', {
        type: 'loan_shura_declined',
        recipientUserId: finalLoan.borrowerId,
        loanId: finalLoan.id,
      });
    } else if (reachedAllSignatures) {
      broadcastRealtimeEvent('notification:created', {
        type: 'loan_accounts_handover',
        recipientUserId: finalLoan.borrowerId,
        loanId: finalLoan.id,
      });
    }
    broadcastRealtimeEvent('audit:updated', {
      action:
        decision === 'decline'
          ? 'LOAN_SHURA_DECLINED'
          : reachedAllSignatures
            ? 'LOAN_SHURA_APPROVED_HANDOVER'
            : 'LOAN_SHURA_SIGNED',
      resourceType: 'loan',
      resourceId: finalLoan.id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'ADMIN_CANNOT_SHURA_SIGN' || err.message === 'NOT_SHURA_MEMBER') {
        res.status(403).json({
          error: 'Only active Shura Committee members can review and sign Qard Hasan applications.',
        });
        return;
      }
      if (err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Shura Committee members cannot review or sign their own loan application.',
        });
        return;
      }
      if (err.message === 'NOT_PENDING_SHURA_REVIEW') {
        res.status(409).json({
          error: 'This application is not currently awaiting Shura Committee verification.',
        });
        return;
      }
      if (err.message === 'ALREADY_REVIEWED_SHURA_ROUND') {
        res.status(409).json({
          error: 'You have already signed this application in the current review round.',
        });
        return;
      }
      if (err.message === 'DECLINE_REASON_REQUIRED') {
        res.status(400).json({
          error: 'A clear reason or message is mandatory when declining an application.',
        });
        return;
      }
    }
    console.error('Shura review error:', err);
    res.status(500).json({ error: 'Failed to submit Shura Committee decision.' });
  }
});

/** Shura Committee or Admin sets/updates Qard Hasan loan priority tier. */
apiRouter.patch('/loans/:id/priority', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const rawUrgency = String(req.body?.urgencyLevel || '').trim().toLowerCase();
    const urgencyLevel: LoanUrgencyLevel | null =
      rawUrgency === 'emergency'
        ? 'emergency'
        : rawUrgency === 'high'
          ? 'high'
          : rawUrgency === 'normal'
            ? 'normal'
            : null;
    if (!urgencyLevel) {
      res.status(400).json({
        error: 'Priority urgencyLevel must be "normal", "high", or "emergency".',
      });
      return;
    }
    const note = String(req.body?.note || '').trim().slice(0, 300);

    let updatedLoan: LoanRequest | null = null;
    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) return draft;

      const access = getEffectiveMemberCommitteeAccess(draft, viewer);
      if (viewer.role !== 'admin' && !access.isShuraMember) {
        throw new Error('NOT_SHURA_OR_ADMIN');
      }
      if (loan.borrowerId === viewer.id) {
        throw new Error('CANNOT_SELF_PRIORITIZE');
      }
      if (
        ![
          'pending_shura_review',
          'shura_declined',
          'pending_manager_review',
          'pending_vote',
          'pending_accounts_decision',
          'approved_pending_disbursement',
          'deferred_next_month',
        ].includes(loan.status)
      ) {
        throw new Error('CANNOT_UPDATE_PRIORITY_FOR_STATUS');
      }

      const nowIso = new Date().toISOString();
      loan.urgencyLevel = urgencyLevel;
      loan.priorityScore = computeLoanPriorityScore(urgencyLevel, loan.requestedAt);
      loan.priorityUpdatedBy = viewer.name;
      loan.priorityUpdatedAt = nowIso;
      if (note) {
        loan.priorityNote = note;
      } else {
        delete loan.priorityNote;
      }

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_PRIORITY_UPDATED',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} set Qard Hasan priority for ${loan.applicationId || loan.id} to ${urgencyLevel.toUpperCase()}${note ? ` (${note})` : ''}`,
        payload: {
          loanId: loan.id,
          applicationId: loan.applicationId || loan.id,
          urgencyLevel,
          priorityScore: loan.priorityScore,
          note: note || undefined,
        },
      });

      updatedLoan = loan;
      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }

    const finalLoan = updatedLoan as LoanRequest;
    broadcastRealtimeEvent('loan:reviewed', {
      loanId: finalLoan.id,
      status: finalLoan.status,
      urgencyLevel: finalLoan.urgencyLevel,
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_PRIORITY_UPDATED',
      resourceType: 'loan',
      resourceId: finalLoan.id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'NOT_SHURA_OR_ADMIN') {
        res.status(403).json({
          error: 'Only active Shura Committee members or administrators can update Qard Hasan priority.',
        });
        return;
      }
      if (err.message === 'CANNOT_SELF_PRIORITIZE') {
        res.status(403).json({
          error: 'Shura members cannot alter the priority tier of their own loan application.',
        });
        return;
      }
      if (err.message === 'CANNOT_UPDATE_PRIORITY_FOR_STATUS') {
        res.status(409).json({
          error: 'Priority can only be adjusted before loan disbursement or final rejection.',
        });
        return;
      }
    }
    console.error('Loan priority update error:', err);
    res.status(500).json({ error: 'Failed to update Qard Hasan priority.' });
  }
});

/** Applicant revises & re-submits a Shura-declined application with PIN/password verification. */
apiRouter.post('/loans/:id/resubmit', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const rawAmount = Number(req.body?.amount);
    const installmentMonths = Number(req.body?.installmentMonths);
    const purpose = String(req.body?.purpose || '').trim();
    const emergencyContext = String(req.body?.emergencyContext || '').trim();
    const disbursementAccount = String(req.body?.disbursementAccount || '').trim();
    const channel: 'bank' | 'mfs' = req.body?.channel === 'mfs' ? 'mfs' : 'bank';
    const provider = String(req.body?.provider || '').trim();
    const bankBranch =
      channel === 'bank' ? String(req.body?.bankBranch || '').trim() : '';
    const bankAccountName =
      channel === 'bank' ? String(req.body?.bankAccountName || '').trim() : '';
    const resubmissionNote = String(req.body?.resubmissionNote || '').trim();
    const authMethodRaw = String(req.body?.authMethod || '').trim().toLowerCase();
    const authMethod: SecretAuthMethod =
      authMethodRaw === 'pin' || authMethodRaw === 'password' ? authMethodRaw : 'auto';
    const authSecret = String(
      req.body?.authSecret ?? req.body?.pin ?? req.body?.password ?? ''
    );

    if (!Number.isFinite(rawAmount) || rawAmount < 100) {
      res.status(400).json({ error: 'Loan amount must be at least 100.' });
      return;
    }
    const amount = Math.round(rawAmount * 100) / 100;
    if (
      !Number.isFinite(installmentMonths) ||
      !Number.isInteger(installmentMonths) ||
      installmentMonths < 1 ||
      installmentMonths > 60
    ) {
      res.status(400).json({
        error: 'Installment duration must be a whole number between 1 and 60 months.',
      });
      return;
    }
    if (!purpose || !disbursementAccount || !provider) {
      res.status(400).json({
        error: 'Loan purpose, payout provider, and payout account/number are required.',
      });
      return;
    }
    if (!authSecret.trim()) {
      res.status(400).json({
        error: 'Please enter your account password or 4-digit Mobile PIN to re-submit.',
        code: 'AUTH_SECRET_REQUIRED',
      });
      return;
    }

    let updatedLoan: LoanRequest | null = null;
    let shuraResubmitEmails: TransactionEmailSummaryInput[] = [];
    let authFailure: { status: number; code: string; message: string } | null = null;

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) throw new Error('LOAN_NOT_FOUND');
      if (loan.borrowerId !== viewer.id) throw new Error('NOT_BORROWER');
      if (loan.status !== 'shura_declined') throw new Error('NOT_SHURA_DECLINED');

      const dbUser = draft.users.find((u) => u.id === viewer.id);
      if (!dbUser || dbUser.status !== 'active') throw new Error('UNVERIFIED_MEMBER');

      const authCheck = verifyMemberSecretCredential(dbUser, authMethod, authSecret);
      if (!authCheck.ok && 'status' in authCheck) {
        authFailure = {
          status: authCheck.status,
          code: authCheck.code,
          message: authCheck.message,
        };
        return draft;
      }

      const eligibility = evaluateLoanEligibility(draft, viewer.id, new Date(), viewer.role);
      if (!eligibility.eligible) {
        const err = new Error('LOAN_INELIGIBLE') as Error & { eligibility?: typeof eligibility };
        err.eligibility = eligibility;
        throw err;
      }
      const savingsCapPct =
        typeof draft.fundConfig.loanSavingsCapPct === 'number' &&
        draft.fundConfig.loanSavingsCapPct > 0
          ? draft.fundConfig.loanSavingsCapPct
          : 75;
      const hardCap = Math.min(draft.fundConfig.maxLoanAmount || 50000, 50000);
      const effectiveMaxLoan = eligibility.effectiveMaxLoanAmount ?? hardCap;
      if (amount > hardCap || amount > effectiveMaxLoan) {
        throw new Error(
          `AMOUNT_EXCEEDS_SAVINGS_CAP:${effectiveMaxLoan}:${savingsCapPct}:${hardCap}`
        );
      }
      const effectiveMaxMonths =
        eligibility.effectiveMaxInstallmentMonths ?? draft.fundConfig.maxInstallmentMonths;
      if (installmentMonths > effectiveMaxMonths) {
        throw new Error(`MONTHS_EXCEED_MAX:${effectiveMaxMonths}`);
      }

      const nowIso = new Date().toISOString();
      const dueDay = draft.fundConfig.monthlyDueDay ?? 10;
      const baseInstallment = Math.floor((amount / installmentMonths) * 100) / 100;
      const installments: InstallmentItem[] = Array.from({ length: installmentMonths }, (_, idx) => {
        const isLast = idx === installmentMonths - 1;
        const installmentAmount = isLast
          ? Math.round((amount - baseInstallment * (installmentMonths - 1)) * 100) / 100
          : baseInstallment;
        return {
          installmentNumber: idx + 1,
          dueDate: computeInstallmentDueDate(nowIso, idx + 1, dueDay),
          amount: installmentAmount,
          paidAmount: 0,
          status: 'scheduled',
        };
      });

      const appId =
        loan.applicationId ||
        generateUniqueLoanApplicationId(draft.loans, new Date(), {
          memberCode: dbUser.memberCode || viewer.memberCode,
          projectStartDate: resolveProjectStartDate(draft.fundConfig),
        });
      const profileExtras = extractApplicantProfileForDossier(dbUser);
      const applicantSignature = buildApplicantSignatureRecord({
        user: dbUser,
        applicationId: appId,
        loanId: loan.id,
        amount,
        installmentMonths,
        authMethod: authCheck.method,
        signedAt: nowIso,
        signatureImageUrl: profileExtras.signatureUrl,
      });

      const nextRound = (loan.shuraReviewRound || 1) + 1;
      const committeeAccess = getMemberCommitteeAccess(draft, viewer.id);
      const shuraAssignedMembers = committeeAccess.shuraMembers.map((seat) => ({ ...seat }));
      const shuraRequiredSignatures = SHURA_REQUIRED_SIGNATURES;

      const updatedEmergencyContext = resubmissionNote
        ? `${emergencyContext || purpose} [Applicant Revision Note: ${resubmissionNote}]`
        : emergencyContext || purpose;

      const sensitivePayload = {
        emergencyContext: updatedEmergencyContext,
        disbursementAccount,
        channel,
        provider,
        ...(bankBranch ? { bankBranch } : {}),
        ...(bankAccountName ? { bankAccountName } : {}),
      };

      const urgencyLevel = req.body?.urgencyLevel
        ? normalizeUrgencyLevel(req.body?.urgencyLevel)
        : normalizeUrgencyLevel(loan.urgencyLevel);

      loan.applicationId = appId;
      loan.amount = amount;
      loan.installmentMonths = installmentMonths;
      loan.monthlyInstallment = Math.round((amount / installmentMonths) * 100) / 100;
      loan.remainingBalance = amount;
      loan.purpose = purpose;
      loan.urgencyLevel = urgencyLevel;
      loan.priorityScore = computeLoanPriorityScore(urgencyLevel, loan.requestedAt);
      loan.encryptedSensitiveNotes = encryptSensitiveObject(sensitivePayload);
      loan.eligibilitySnapshot = eligibility;
      loan.applicantSignature = applicantSignature;
      loan.status = 'pending_shura_review';
      loan.shuraReviewRound = nextRound;
      loan.shuraRequiredSignatures = shuraRequiredSignatures;
      loan.shuraAssignedMembers = shuraAssignedMembers;
      loan.shuraReviews = [];
      loan.shuraDeclineSummary = undefined;
      loan.installments = installments;
      loan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan,
        sensitiveNotes: sensitivePayload,
        nowIso,
      });

      const seenShuraIds = new Set<string>();
      const shuraRecipients = shuraAssignedMembers
        .map((seat) => draft.users.find((u) => u.id === seat.memberId && u.status === 'active'))
        .filter((u): u is StoredUser => {
          if (!u || u.id === viewer.id || seenShuraIds.has(u.id)) return false;
          seenShuraIds.add(u.id);
          return true;
        });
      const fallbackReviewers =
        shuraRecipients.length > 0
          ? shuraRecipients
          : draft.users.filter(
              (u) => u.status === 'active' && u.id !== viewer.id && userHasRole(u, 'admin')
            );

      fallbackReviewers.forEach((shuraUser) => {
        queueEmailNotification(draft, {
          type: 'loan_shura_review_requested',
          recipientEmail: shuraUser.email,
          recipientName: shuraUser.name,
          recipientUserId: shuraUser.id,
          subject: `Re-submitted for Shura Review (Round ${nextRound}): ${viewer.name} (${appId})`,
          body: `${viewer.name} (${viewer.memberCode}) revised and re-submitted Qard Hasan application ${appId} (${amount} ${draft.fundConfig.currency}).${resubmissionNote ? ` Applicant note: "${resubmissionNote}".` : ''} Please verify and sign in Qard Hasan → Shura Committee Queue.`,
          relatedId: loan.id,
        });
      });

      shuraResubmitEmails = fallbackReviewers
        .filter((u) => Boolean(u.email))
        .map((shuraUser) => ({
          to: shuraUser.email,
          recipientName: shuraUser.name,
          fundName: draft.fundConfig.fundName,
          currency: draft.fundConfig.currency,
          eventTitle: `Qard Hasan Re-submitted for Shura Review (Round ${nextRound})`,
          transactionType: 'Qard Hasan Shura Review',
          referenceId: appId,
          amount,
          statusLabel: `Pending Shura Review (0/${shuraRequiredSignatures})`,
          summaryText: `${viewer.name} (${viewer.memberCode}) revised and re-submitted Qard Hasan application ${appId} (${amount} ${draft.fundConfig.currency}).${resubmissionNote ? ` Applicant note: "${resubmissionNote}".` : ''} Please review in Shura Desk.`,
          details: [
            { label: 'Application ID', value: appId },
            { label: 'Applicant', value: `${viewer.name} (${viewer.memberCode})` },
            { label: 'Review Round', value: `Round ${nextRound}` },
            { label: 'Installments', value: `${installmentMonths} months` },
          ],
          timestampIso: nowIso,
        }));

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_RESUBMITTED_TO_SHURA',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} re-submitted ${appId} to Shura Committee for verification Round ${nextRound} via ${authCheck.method.toUpperCase()}`,
        payload: {
          loanId: loan.id,
          applicationId: appId,
          round: nextRound,
          amount,
          installmentMonths,
        },
      });

      updatedLoan = loan;
      return draft;
    });

    if (authFailure) {
      const failure = authFailure as { status: number; code: string; message: string };
      res.status(failure.status).json({ error: failure.message, code: failure.code });
      return;
    }

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }

    if (shuraResubmitEmails.length > 0) {
      dispatchTransactionEmails(shuraResubmitEmails);
    }

    const finalLoan = updatedLoan as LoanRequest;
    broadcastRealtimeEvent('loan:reviewed', {
      loanId: finalLoan.id,
      applicationId: finalLoan.applicationId,
      borrowerId: finalLoan.borrowerId,
      decision: 'resubmitted',
      status: finalLoan.status,
    });
    broadcastRealtimeEvent('notification:created', {
      type: 'loan_shura_review_requested',
      loanId: finalLoan.id,
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_RESUBMITTED_TO_SHURA',
      resourceType: 'loan',
      resourceId: finalLoan.id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Loan application not found.' });
        return;
      }
      if (err.message === 'NOT_BORROWER') {
        res.status(403).json({ error: 'Only the applicant can re-submit this application.' });
        return;
      }
      if (err.message === 'NOT_SHURA_DECLINED') {
        res.status(409).json({
          error: 'Only applications declined and returned by the Shura Committee can be re-submitted.',
        });
        return;
      }
      if (err.message === 'LOAN_INELIGIBLE') {
        const eligibility = (
          err as Error & { eligibility?: ReturnType<typeof evaluateLoanEligibility> }
        ).eligibility;
        res.status(400).json({
          error: eligibility?.reasons[0] || 'Member is currently ineligible for Qard Hasan.',
          eligibility,
        });
        return;
      }
      if (err.message.startsWith('AMOUNT_EXCEEDS_SAVINGS_CAP:')) {
        const [, cap, pct, hardCap] = err.message.split(':');
        res.status(400).json({
          error: `Requested amount cannot exceed ${cap} (the lower of ${pct}% of your own savings or ${hardCap || 50000}).`,
        });
        return;
      }
      if (err.message.startsWith('MONTHS_EXCEED_MAX:')) {
        const maxM = err.message.split(':')[1];
        res.status(400).json({ error: `Installment schedule cannot exceed ${maxM} months.` });
        return;
      }
    }
    console.error('Resubmit loan error:', err);
    res.status(500).json({ error: 'Failed to re-submit loan application.' });
  }
});

/** Download / preview full signed JSON application dossier with all signatures. */
apiRouter.get('/loans/:id/signed-document', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const state = await loadDatabaseState();
    const loan = state.loans.find((l) => l.id === id);
    if (!loan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }
    if (!canUserViewLoanDossier(state, viewer, loan)) {
      res.status(403).json({
        error: 'You do not have permission to view this signed loan application dossier.',
      });
      return;
    }
    const rawDocument =
      loan.signedApplicationJson || buildSignedLoanApplicationJson({ state, loan });
    const document = sanitizeSignedLoanDocumentForViewer(rawDocument, loan, viewer.id);
    res.json({ document });
  } catch (err) {
    console.error('Fetch signed loan document error:', err);
    res.status(500).json({ error: 'Failed to load signed loan application dossier.' });
  }
});

/** Applicant appeals / resends a Shura-declined application for reconsideration without necessarily altering terms. */
apiRouter.post('/loans/:id/appeal', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const appealNote = String(req.body?.appealNote ?? req.body?.note ?? '').trim();

    if (appealNote.length < 3) {
      res.status(400).json({
        error: 'Please provide a brief appeal message explaining why the application should be reconsidered.',
      });
      return;
    }
    if (appealNote.length > 1000) {
      res.status(400).json({ error: 'Appeal message must be 1,000 characters or fewer.' });
      return;
    }

    let updatedLoan: LoanRequest | null = null;
    let shuraEmails: TransactionEmailSummaryInput[] = [];

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) throw new Error('LOAN_NOT_FOUND');
      if (loan.borrowerId !== viewer.id) throw new Error('NOT_BORROWER');
      if (loan.status !== 'shura_declined') throw new Error('NOT_SHURA_DECLINED');

      const dbUser = draft.users.find((u) => u.id === viewer.id);
      if (!dbUser || dbUser.status !== 'active') throw new Error('UNVERIFIED_MEMBER');

      const eligibility = evaluateLoanEligibility(draft, viewer.id, new Date(), viewer.role);
      if (!eligibility.eligible) {
        const err = new Error('LOAN_INELIGIBLE') as Error & { eligibility?: typeof eligibility };
        err.eligibility = eligibility;
        throw err;
      }

      const nowIso = new Date().toISOString();
      const nextRound = (loan.shuraReviewRound || 1) + 1;
      const appId = loan.applicationId || loan.id;
      const committeeAccess = getMemberCommitteeAccess(draft, viewer.id);
      const shuraAssignedMembers = committeeAccess.shuraMembers.map((seat) => ({ ...seat }));

      loan.status = 'pending_shura_review';
      loan.shuraReviewRound = nextRound;
      loan.shuraRequiredSignatures = SHURA_REQUIRED_SIGNATURES;
      loan.shuraAssignedMembers = shuraAssignedMembers;
      loan.shuraReviews = [];
      loan.shuraDeclineSummary = undefined;
      loan.appealNote = appealNote;
      loan.appealedAt = nowIso;
      loan.applicantDeclineResponse = 'appealed';
      loan.applicantDeclineRespondedAt = nowIso;
      loan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan,
        nowIso,
      });

      const seenShuraIds = new Set<string>();
      const shuraRecipients = shuraAssignedMembers
        .map((seat) => draft.users.find((u) => u.id === seat.memberId && u.status === 'active'))
        .filter((u): u is StoredUser => {
          if (!u || u.id === viewer.id || seenShuraIds.has(u.id)) return false;
          seenShuraIds.add(u.id);
          return true;
        });
      const fallbackReviewers =
        shuraRecipients.length > 0
          ? shuraRecipients
          : draft.users.filter(
              (u) => u.status === 'active' && u.id !== viewer.id && userHasRole(u, 'admin')
            );

      fallbackReviewers.forEach((shuraUser) => {
        queueEmailNotification(draft, {
          type: 'loan_shura_review_requested',
          recipientEmail: shuraUser.email,
          recipientName: shuraUser.name,
          recipientUserId: shuraUser.id,
          subject: `Appeal for Reconsideration (Round ${nextRound}): ${viewer.name} (${appId})`,
          body: `${viewer.name} (${viewer.memberCode}) appealed and resent Qard Hasan application ${appId} (${loan.amount} ${draft.fundConfig.currency}) for Shura reconsideration. Appeal note: "${appealNote}". Please review on your Shura dashboard.`,
          relatedId: loan.id,
        });
      });

      shuraEmails = fallbackReviewers
        .filter((u) => Boolean(u.email))
        .map((shuraUser) => ({
          to: shuraUser.email,
          recipientName: shuraUser.name,
          fundName: draft.fundConfig.fundName,
          currency: draft.fundConfig.currency,
          eventTitle: `Qard Hasan Appeal for Reconsideration (Round ${nextRound})`,
          transactionType: 'Qard Hasan Shura Appeal',
          referenceId: appId,
          amount: loan.amount,
          statusLabel: `Pending Shura Reconsideration (0/${SHURA_REQUIRED_SIGNATURES})`,
          summaryText: `${viewer.name} (${viewer.memberCode}) appealed and resent application ${appId} for Shura Committee reconsideration. Appeal message: "${appealNote}".`,
          details: [
            { label: 'Application ID', value: appId },
            { label: 'Applicant', value: `${viewer.name} (${viewer.memberCode})` },
            { label: 'Appeal Round', value: `Round ${nextRound}` },
            { label: 'Appeal Note', value: appealNote },
          ],
          timestampIso: nowIso,
        }));

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_APPEALED_FOR_RECONSIDERATION',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} appealed and resent Qard Hasan application ${appId} for Shura reconsideration (Round ${nextRound})`,
        payload: {
          loanId: loan.id,
          applicationId: appId,
          round: nextRound,
          appealNote,
        },
      });

      updatedLoan = loan;
      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }

    if (shuraEmails.length > 0) {
      dispatchTransactionEmails(shuraEmails);
    }

    const finalLoan = updatedLoan as LoanRequest;
    broadcastRealtimeEvent('loan:reviewed', {
      loanId: finalLoan.id,
      applicationId: finalLoan.applicationId,
      borrowerId: finalLoan.borrowerId,
      decision: 'appealed',
      status: finalLoan.status,
    });
    broadcastRealtimeEvent('notification:created', {
      type: 'loan_shura_review_requested',
      loanId: finalLoan.id,
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_APPEALED_FOR_RECONSIDERATION',
      resourceType: 'loan',
      resourceId: finalLoan.id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Loan application not found.' });
        return;
      }
      if (err.message === 'NOT_BORROWER') {
        res.status(403).json({ error: 'Only the applicant can appeal this application.' });
        return;
      }
      if (err.message === 'NOT_SHURA_DECLINED') {
        res.status(409).json({
          error: 'Only applications declined by the Shura Committee can be appealed.',
        });
        return;
      }
      if (err.message === 'UNVERIFIED_MEMBER') {
        res.status(403).json({ error: 'Your membership must be active to appeal.' });
        return;
      }
      if (err.message === 'LOAN_INELIGIBLE') {
        const eligibility = (
          err as Error & { eligibility?: ReturnType<typeof evaluateLoanEligibility> }
        ).eligibility;
        res.status(400).json({
          error: eligibility?.reasons[0] || 'Member is currently ineligible for Qard Hasan.',
          eligibility,
        });
        return;
      }
    }
    console.error('Appeal loan error:', err);
    res.status(500).json({ error: 'Failed to submit appeal for reconsideration.' });
  }
});

/** Applicant acknowledges a Shura decline and dismisses/closes the application. */
apiRouter.post('/loans/:id/acknowledge-dismiss', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    const note = String(req.body?.note || '').trim().slice(0, 500);
    let updatedLoan: LoanRequest | null = null;

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) throw new Error('LOAN_NOT_FOUND');
      if (loan.borrowerId !== viewer.id) throw new Error('NOT_BORROWER');
      if (loan.status !== 'shura_declined') throw new Error('NOT_SHURA_DECLINED');

      const nowIso = new Date().toISOString();
      loan.status = 'rejected';
      loan.applicantDeclineResponse = 'acknowledged_dismissed';
      loan.applicantDeclineRespondedAt = nowIso;
      loan.adminDecision = 'rejected';
      loan.adminReviewedAt = nowIso;
      loan.adminReviewedBy = viewer.name;
      loan.adminReviewNote = note
        ? `Acknowledged & dismissed by applicant: ${note}`
        : 'Acknowledged & dismissed by applicant after Shura Committee decline.';
      loan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan,
        nowIso,
      });

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_DECLINE_ACKNOWLEDGED_DISMISSED',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} acknowledged the Shura decline and dismissed Qard Hasan application ${loan.applicationId || loan.id}`,
        payload: {
          loanId: loan.id,
          applicationId: loan.applicationId,
          ...(note ? { note } : {}),
        },
      });

      updatedLoan = loan;
      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }

    const finalLoan = updatedLoan as LoanRequest;
    broadcastRealtimeEvent('loan:updated', {
      loanId: finalLoan.id,
      status: 'rejected',
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_DECLINE_ACKNOWLEDGED_DISMISSED',
      resourceType: 'loan',
      resourceId: finalLoan.id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Loan application not found.' });
        return;
      }
      if (err.message === 'NOT_BORROWER') {
        res.status(403).json({ error: 'Only the applicant can dismiss this application.' });
        return;
      }
      if (err.message === 'NOT_SHURA_DECLINED') {
        res.status(409).json({
          error: 'Only applications declined by the Shura Committee can be acknowledged and dismissed.',
        });
        return;
      }
    }
    console.error('Acknowledge dismiss loan error:', err);
    res.status(500).json({ error: 'Failed to acknowledge and dismiss application.' });
  }
});

/** Borrower may withdraw a pending or returned application so they can re-apply later. */
apiRouter.post('/loans/:id/withdraw', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    let updatedLoan: LoanRequest | null = null;

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) throw new Error('LOAN_NOT_FOUND');
      if (loan.borrowerId !== viewer.id) throw new Error('NOT_BORROWER');
      const previousStatus = loan.status;
      if (
        previousStatus !== 'pending_manager_review' &&
        previousStatus !== 'pending_shura_review' &&
        previousStatus !== 'shura_declined'
      ) {
        throw new Error('NOT_WITHDRAWABLE');
      }

      loan.status = 'rejected';
      loan.adminDecision = 'rejected';
      loan.adminReviewedAt = new Date().toISOString();
      loan.adminReviewedBy = viewer.name;
      loan.adminReviewNote = 'Withdrawn by applicant before disbursement.';
      loan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan,
        nowIso: loan.adminReviewedAt,
      });
      updatedLoan = loan;

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_WITHDRAWN_BY_BORROWER',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} withdrew Qard Hasan application ${loan.applicationId || loan.id} (was ${previousStatus})`,
        payload: { loanId: loan.id, applicationId: loan.applicationId, amount: loan.amount, previousStatus },
      });
      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan application not found.' });
      return;
    }

    broadcastRealtimeEvent('loan:updated', {
      loanId: (updatedLoan as LoanRequest).id,
      status: 'rejected',
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_WITHDRAWN_BY_BORROWER',
      resourceType: 'loan',
      resourceId: (updatedLoan as LoanRequest).id,
    });

    res.json({ loan: hydrateLoanForViewer(updatedLoan as LoanRequest, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'LOAN_NOT_FOUND') {
        res.status(404).json({ error: 'Loan application not found.' });
        return;
      }
      if (err.message === 'NOT_BORROWER') {
        res.status(403).json({ error: 'Only the borrower can withdraw this application.' });
        return;
      }
      if (err.message === 'NOT_WITHDRAWABLE') {
        res.status(400).json({
          error:
            'Only pending or Shura-returned applications before disbursement can be withdrawn.',
        });
        return;
      }
    }
    console.error('Withdraw loan error:', err);
    res.status(500).json({ error: 'Failed to withdraw loan application.' });
  }
});
}
