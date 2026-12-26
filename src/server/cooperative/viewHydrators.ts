import {
  type Contribution,
  type ContributionSensitiveDetails,
  DecisionPoll,
  HalalProject,
  LoanRequest,
  LoanSensitiveDetails,
  PollAudience,
  PollBallotMode,
  PublicUser,
  RepaymentReceiptDetails,
  UserRole,
} from '../../types/cooperative.ts';



import {
  decryptSensitiveObject,
} from '../crypto.ts';








import {
  type StoredUser,
  type DatabaseState,
} from '../database.ts';
import {
  buildSignedLoanApplicationJson,
  canUserViewLoanDossier,
  getEffectiveMemberCommitteeAccess,
  getMemberCommitteeAccess,
  isShuraRoundFinalApproved,
  redactShuraDeclineSummary,
  sanitizeShuraReviewsForViewer,
  sanitizeSignedLoanDocumentForViewer,
} from '../loanWorkflowService.ts';


export function hydrateContributionForViewer(
  contribution: Contribution,
  viewer: PublicUser,
  state?: DatabaseState
): Contribution {
  const access = state ? getEffectiveMemberCommitteeAccess(state, viewer) : null;
  const isP2pRecipient =
    contribution.settlementChannel === 'p2p' && contribution.p2pRecipientUserId === viewer.id;
  const isCentralBankHolder =
    (Boolean(access?.isSmsReceiver) || Boolean(access?.isBankHolderMember)) &&
    contribution.settlementChannel !== 'p2p';
  const canDecrypt =
    viewer.role === 'admin' ||
    Boolean(access?.isAccountsMember) ||
    isCentralBankHolder ||
    isP2pRecipient ||
    viewer.id === contribution.userId;

  if (!canDecrypt) {
    return { ...contribution, decryptedDetails: undefined };
  }
  try {
    const decryptedDetails = decryptSensitiveObject<ContributionSensitiveDetails>(
      contribution.encryptedDetails
    );
    return { ...contribution, decryptedDetails };
  } catch {
    return contribution;
  }
}

export function hydrateLoanForViewer(
  loan: LoanRequest,
  viewer: PublicUser,
  state?: DatabaseState
): LoanRequest {
  const access = state ? getEffectiveMemberCommitteeAccess(state, viewer) : null;
  const canDecryptSensitive = state
    ? canUserViewLoanDossier(state, viewer, loan)
    : viewer.role === 'admin' || viewer.id === loan.borrowerId;

  let decryptedSensitiveNotes: LoanSensitiveDetails | undefined;
  if (canDecryptSensitive) {
    try {
      decryptedSensitiveNotes = decryptSensitiveObject<LoanSensitiveDetails>(
        loan.encryptedSensitiveNotes
      );
    } catch {
      decryptedSensitiveNotes = undefined;
    }
  }

  const hydratedInstallments = (loan.installments || []).map((inst) => {
    const isInstP2pRecipient =
      (inst.settlementChannel === 'p2p' && inst.p2pRecipientUserId === viewer.id) ||
      (Array.isArray(inst.partialSubmissions) &&
        inst.partialSubmissions.some(
          (sub) => sub.settlementChannel === 'p2p' && sub.p2pRecipientUserId === viewer.id
        ));
    const isCentralInst = inst.settlementChannel !== 'p2p';
    const canSeeReceipt =
      canDecryptSensitive ||
      isInstP2pRecipient ||
      Boolean(access?.isAccountsMember) ||
      (isCentralInst && (Boolean(access?.isSmsReceiver) || Boolean(access?.isBankHolderMember)));

    const hydratedPartialSubmissions = Array.isArray(inst.partialSubmissions)
      ? inst.partialSubmissions.map((sub) => {
          const isCentralSub = sub.settlementChannel !== 'p2p';
          const canSeeSubReceipt =
            canDecryptSensitive ||
            (sub.settlementChannel === 'p2p' && sub.p2pRecipientUserId === viewer.id) ||
            Boolean(access?.isAccountsMember) ||
            (isCentralSub &&
              (Boolean(access?.isSmsReceiver) || Boolean(access?.isBankHolderMember)));
          if (!sub.encryptedReceipt || !canSeeSubReceipt) {
            return { ...sub, decryptedReceipt: undefined };
          }
          try {
            const decryptedReceipt = decryptSensitiveObject<RepaymentReceiptDetails>(
              sub.encryptedReceipt
            );
            return { ...sub, decryptedReceipt };
          } catch {
            return sub;
          }
        })
      : undefined;

    if (!inst.encryptedReceipt || !canSeeReceipt) {
      return {
        ...inst,
        decryptedReceipt: undefined,
        ...(hydratedPartialSubmissions ? { partialSubmissions: hydratedPartialSubmissions } : {}),
      };
    }
    try {
      const decryptedReceipt = decryptSensitiveObject<RepaymentReceiptDetails>(
        inst.encryptedReceipt
      );
      return {
        ...inst,
        decryptedReceipt,
        ...(hydratedPartialSubmissions ? { partialSubmissions: hydratedPartialSubmissions } : {}),
      };
    } catch {
      return {
        ...inst,
        ...(hydratedPartialSubmissions ? { partialSubmissions: hydratedPartialSubmissions } : {}),
      };
    }
  });

  const safeVotes = loan.votes || [];
  const isAdmin = viewer.role === 'admin';
  const approveCountRaw = safeVotes.filter((v) => v.decision === 'approve').length;
  const rejectCountRaw = safeVotes.filter((v) => v.decision === 'reject').length;
  // Historical/pre-existing decided loans without voteResultRevealed explicitly false are considered revealed
  const isRevealed =
    Boolean(loan.voteResultRevealed) ||
    (loan.voteResultRevealed !== false &&
      loan.status !== 'pending_vote' &&
      loan.status !== 'pending_manager_review' &&
      loan.status !== 'pending_shura_review');

  // Before reveal: everyone sees only the number of ballots cast — not the tally.
  // After reveal (or admin audit): show approve/reject counts.
  // Voter identities are never exposed to Shura or general members — only a count.
  const showTally = isAdmin || isRevealed;

  const selfVote = safeVotes.find((v) => v.voterId === viewer.id);
  const selfVotesOnly = selfVote
    ? [
        {
          ...selfVote,
          isSelf: true,
          voterId: viewer.id,
          voterName: 'You (Shura Member)',
          voterRole: selfVote.voterRole,
        },
      ]
    : [];

  const rawSignedApplicationJson = canDecryptSensitive
    ? loan.signedApplicationJson ||
      (state
        ? buildSignedLoanApplicationJson({
            state,
            loan,
            sensitiveNotes: decryptedSensitiveNotes,
          })
        : undefined)
    : undefined;

  const activeShuraRound = loan.shuraReviewRound || 1;
  const rawShuraReviews = Array.isArray(loan.shuraReviews) ? loan.shuraReviews : [];
  const rawShuraHistory = Array.isArray(loan.shuraReviewHistory) ? loan.shuraReviewHistory : [];
  const shuraFinalApproved = isShuraRoundFinalApproved(loan);
  const shuraVotesCount = rawShuraReviews.filter(
    (r) => (r.round || 1) === activeShuraRound
  ).length;
  const hasCurrentUserShuraReviewed = rawShuraReviews.some(
    (r) => r.memberId === viewer.id && (r.round || 1) === activeShuraRound
  );
  const sanitizedShuraReviews = sanitizeShuraReviewsForViewer({
    reviews: rawShuraReviews,
    round: activeShuraRound,
    viewerId: viewer.id,
    revealApprovedIdentities: shuraFinalApproved,
  });
  // Never reveal peer voter or decliner identities in prior round history.
  const sanitizedShuraHistory = sanitizeShuraReviewsForViewer({
    reviews: rawShuraHistory,
    round: activeShuraRound,
    viewerId: viewer.id,
    revealApprovedIdentities: false,
  });
  const sanitizedShuraDeclineSummary = redactShuraDeclineSummary(loan.shuraDeclineSummary);
  const signedApplicationJson = rawSignedApplicationJson
    ? sanitizeSignedLoanDocumentForViewer(rawSignedApplicationJson, loan, viewer.id)
    : undefined;

  return {
    ...loan,
    shuraVotesCount,
    hasCurrentUserShuraReviewed,
    shuraAssignedMembers: shuraFinalApproved ? loan.shuraAssignedMembers : undefined,
    shuraReviews: sanitizedShuraReviews,
    shuraReviewHistory: sanitizedShuraHistory,
    shuraDeclineSummary: sanitizedShuraDeclineSummary,
    // Non-admins: only their own ballot (no peer identities). Admins get an audit ledger separately.
    votes: isAdmin ? [] : selfVotesOnly,
    voteResultRevealed: isRevealed,
    totalVotesCast: loan.votes.length,
    approveCount: showTally ? approveCountRaw : undefined,
    rejectCount: showTally ? rejectCountRaw : undefined,
    // Admin-only full ledger for compliance audits — never sent to Shura or members.
    adminVoteLedger: isAdmin
      ? loan.votes.map((v) => ({
          ...v,
          isSelf: v.voterId === viewer.id,
        }))
      : undefined,
    decryptedSensitiveNotes,
    signedApplicationJson,
    installments: hydratedInstallments,
  };
}

export function hydrateHalalProjectForViewer(
  project: HalalProject,
  viewer: PublicUser
): HalalProject {
  const anonymizedVotes = project.votes.map((v, idx) => {
    const isSelf = v.voterId === viewer.id;
    return {
      ...v,
      isSelf,
      voterId: isSelf ? viewer.id : `anon-${v.signatureHash.slice(0, 8)}-${idx + 1}`,
      voterName: isSelf ? 'You (Verified Member)' : `Anonymous Member #${idx + 1}`,
      voterRole: (isSelf ? v.voterRole : 'member') as UserRole,
    };
  });

  const isAdmin = viewer.role === 'admin';
  const yesCountRaw = project.votes.filter((v) => v.decision === 'yes').length;
  const noCountRaw = project.votes.filter((v) => v.decision === 'no').length;
  const isRevealed =
    Boolean(project.voteResultRevealed) ||
    (project.voteResultRevealed !== false && project.votingStatus !== 'open');

  return {
    ...project,
    votes: isAdmin ? anonymizedVotes : anonymizedVotes.filter((v) => v.isSelf),
    voteResultRevealed: isRevealed,
    totalVotesCast: project.votes.length,
    yesCount: isAdmin || isRevealed ? yesCountRaw : undefined,
    noCount: isAdmin || isRevealed ? noCountRaw : undefined,
    adminVoteLedger: isAdmin
      ? project.votes.map((v) => ({
          ...v,
          isSelf: v.voterId === viewer.id,
        }))
      : undefined,
  };
}

function matchesPollAudience(
  audience: PollAudience,
  memberIds: string[] | undefined,
  userId: string,
  access: { isShuraMember: boolean; isAccountsMember: boolean },
  isAdmin: boolean,
  isActive: boolean
): boolean {
  if (!isActive && !isAdmin) return false;
  if (audience === 'shura_committee') return access.isShuraMember;
  if (audience === 'accounts_committee') return access.isAccountsMember;
  if (audience === 'selected_members') {
    return Array.isArray(memberIds) && memberIds.includes(userId);
  }
  return isActive;
}

export function resolvePollEffectiveVisibility(poll: DecisionPoll): {
  audience: PollAudience;
  memberIds?: string[];
} {
  const audience: PollAudience =
    poll.visibilityAudience === 'shura_committee' ||
    poll.visibilityAudience === 'accounts_committee' ||
    poll.visibilityAudience === 'selected_members'
      ? poll.visibilityAudience
      : 'all_members';
  return {
    audience,
    memberIds:
      audience === 'selected_members' && Array.isArray(poll.visibilityMemberIds)
        ? poll.visibilityMemberIds
        : undefined,
  };
}

export function resolvePollEffectiveVoters(poll: DecisionPoll): {
  audience: PollAudience;
  memberIds?: string[];
} {
  if (
    poll.voterAudience === 'all_members' ||
    poll.voterAudience === 'shura_committee' ||
    poll.voterAudience === 'accounts_committee' ||
    poll.voterAudience === 'selected_members'
  ) {
    return {
      audience: poll.voterAudience,
      memberIds:
        poll.voterAudience === 'selected_members' && Array.isArray(poll.voterMemberIds)
          ? poll.voterMemberIds
          : undefined,
    };
  }
  // Default voters to match the visibility audience for legacy or omitted values.
  return resolvePollEffectiveVisibility(poll);
}

export function canUserViewPoll(
  poll: DecisionPoll,
  state: DatabaseState,
  viewer: Pick<PublicUser, 'id' | 'role' | 'status' | 'activeSessionRole' | 'sessionRoleLocked'>
): boolean {
  if (viewer.role === 'admin') return true;
  if (poll.createdById === viewer.id) return true;
  if (viewer.status !== 'active') return false;

  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  const vis = resolvePollEffectiveVisibility(poll);
  if (matchesPollAudience(vis.audience, vis.memberIds, viewer.id, access, false, true)) {
    return true;
  }
  // Anyone explicitly permitted to vote can also view the poll so they can cast their ballot.
  const voters = resolvePollEffectiveVoters(poll);
  return matchesPollAudience(voters.audience, voters.memberIds, viewer.id, access, false, true);
}

export function canUserVoteOnPoll(
  poll: DecisionPoll,
  state: DatabaseState,
  viewer: Pick<PublicUser, 'id' | 'role' | 'status' | 'activeSessionRole' | 'sessionRoleLocked'>
): boolean {
  if (viewer.role === 'admin') return false;
  if (viewer.status !== 'active') return false;

  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  const voters = resolvePollEffectiveVoters(poll);
  return matchesPollAudience(voters.audience, voters.memberIds, viewer.id, access, false, true);
}

export function shouldNotifyMemberForPoll(
  poll: DecisionPoll,
  state: DatabaseState,
  member: StoredUser
): boolean {
  if (member.status !== 'active') return false;
  if (poll.createdById === member.id) return true;
  const access = getMemberCommitteeAccess(state, member.id);
  const vis = resolvePollEffectiveVisibility(poll);
  if (matchesPollAudience(vis.audience, vis.memberIds, member.id, access, false, true)) {
    return true;
  }
  const voters = resolvePollEffectiveVoters(poll);
  return matchesPollAudience(voters.audience, voters.memberIds, member.id, access, false, true);
}

export function hydrateDecisionPollForViewer(
  poll: DecisionPoll,
  viewer: PublicUser,
  state?: DatabaseState
): DecisionPoll {
  const isAdmin = viewer.role === 'admin';
  const isCreator = poll.createdById === viewer.id;
  const isRevealed = Boolean(poll.voteResultRevealed);
  const ballotMode: PollBallotMode = poll.ballotMode === 'open' ? 'open' : 'secret';
  const isOpenBallot = ballotMode === 'open';

  const vis = resolvePollEffectiveVisibility(poll);
  const voters = resolvePollEffectiveVoters(poll);

  const hydratedVotes = isOpenBallot
    ? poll.votes.map((v) => ({
        ...v,
        isSelf: v.voterId === viewer.id,
      }))
    : poll.votes.map((v, idx) => {
        const isSelf = v.voterId === viewer.id;
        return {
          ...v,
          isSelf,
          voterId: isSelf ? viewer.id : `anon-${v.signatureHash.slice(0, 8)}-${idx + 1}`,
          voterName: isSelf ? 'You (Verified Member)' : `Anonymous Member #${idx + 1}`,
          voterRole: (isSelf ? v.voterRole : 'member') as UserRole,
        };
      });

  const canSeeTally = isAdmin || isRevealed || isOpenBallot;
  const options = poll.options.map((opt) => ({
    ...opt,
    voteCount: canSeeTally
      ? poll.votes.filter((v) => v.optionId === opt.id).length
      : undefined,
  }));

  const canViewerVote = state
    ? canUserVoteOnPoll(poll, state, viewer)
    : !isAdmin && viewer.status === 'active';

  return {
    ...poll,
    ballotMode,
    visibilityAudience: vis.audience,
    visibilityMemberIds: isAdmin || isCreator ? vis.memberIds : undefined,
    visibilityMemberCount:
      vis.audience === 'selected_members' ? (vis.memberIds?.length ?? 0) : undefined,
    voterAudience: voters.audience,
    voterMemberIds: isAdmin || isCreator ? voters.memberIds : undefined,
    voterMemberCount:
      voters.audience === 'selected_members' ? (voters.memberIds?.length ?? 0) : undefined,
    canViewerVote,
    options,
    votes: isOpenBallot || isAdmin ? hydratedVotes : hydratedVotes.filter((v) => v.isSelf),
    totalVotesCast: poll.votes.length,
    adminVoteLedger: isAdmin
      ? poll.votes.map((v) => ({
          ...v,
          isSelf: v.voterId === viewer.id,
        }))
      : undefined,
  };
}

