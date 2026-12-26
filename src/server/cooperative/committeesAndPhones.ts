import {
  areAllCommitteeSeatsFilled,
  COMMITTEE_SEAT_LIMITS,
  type CommitteeEligibleMember,
  type CommitteeEndDateMode,
  type CommitteeKey,
  type CommitteeMemberSeat,
  type CommitteesOverviewPayload,
  type CommitteeTerm,
  PreApprovedPhoneRecord,
  PublicUser,
  UserRegistrationDetails,
} from '../../types/cooperative.ts';



import {
  decryptSensitiveObject,
} from '../crypto.ts';

import {
  normalizeUserRoles,
  userHasRole,
} from '../../utils/roles.ts';

import {
  getDhakaTodayYmd,
} from '../../utils/format.ts';
import {
  normalizeBdMobile,
} from '../../utils/phoneWhitelist.ts';



import {
  type StoredUser,
  type DatabaseState,
} from '../database.ts';


import {
  appendAuditLog,
} from './notificationsAndAudit.ts';
import {
  addUtcMonthsKeepingDay,
} from './nomineesAndReports.ts';

export function calculateCommitteeEndDate(startDateYmd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateYmd)) {
    throw new Error('Start date must use YYYY-MM-DD format.');
  }
  const anniversary = addUtcMonthsKeepingDay(startDateYmd, 12);
  const endObj = new Date(anniversary.getTime() - 24 * 60 * 60 * 1000);
  return endObj.toISOString().slice(0, 10);
}

function addUtcDaysYmd(ymd: string, days: number): string {
  const base = Date.parse(`${ymd}T00:00:00Z`);
  if (!Number.isFinite(base)) {
    return new Date().toISOString().slice(0, 10);
  }
  return new Date(base + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function toCommitteeEligibleMember(u: StoredUser): CommitteeEligibleMember {
  const roles = normalizeUserRoles(u.role, u.roles);
  return {
    id: u.id,
    name: u.name,
    memberCode: u.memberCode,
    role: roles[0] || u.role,
    roles,
    ...(u.photoUrl ? { photoUrl: u.photoUrl } : {}),
    joinedAt: u.joinedAt,
  };
}

function resolveCommitteeSeats(
  state: DatabaseState,
  memberIdsRaw: unknown,
  key: CommitteeKey,
  nowIso: string,
  previousSeats: CommitteeMemberSeat[] = []
): CommitteeMemberSeat[] {
  if (memberIdsRaw === undefined || memberIdsRaw === null) {
    return [];
  }
  if (!Array.isArray(memberIdsRaw)) {
    throw new Error(`Invalid member list provided for ${key}.`);
  }

  const limit = COMMITTEE_SEAT_LIMITS[key];
  const cleanedIds = memberIdsRaw
    .map((id) => (typeof id === 'string' ? id.trim() : ''))
    .filter(Boolean);

  if (cleanedIds.length > limit) {
    throw new Error(
      `Seat limit exceeded for ${key}: maximum ${limit} general members allowed.`
    );
  }

  const seen = new Set<string>();
  for (const id of cleanedIds) {
    if (seen.has(id)) {
      throw new Error(`Duplicate member selected in ${key} committee.`);
    }
    seen.add(id);
  }

  const prevAssignedAtById = new Map(previousSeats.map((s) => [s.memberId, s.assignedAt]));
  const userById = new Map((state.users || []).map((u) => [u.id, u]));

  const seats: CommitteeMemberSeat[] = [];
  for (const memberId of cleanedIds) {
    const user = userById.get(memberId);
    if (!user || user.status !== 'active') {
      throw new Error(`Selected member (${memberId}) is not an active account.`);
    }
    if (!userHasRole(user, 'member')) {
      throw new Error(
        `${user.name} must hold the General Member role to serve on a cooperative committee.`
      );
    }
    const roles = normalizeUserRoles(user.role, user.roles);
    seats.push({
      memberId: user.id,
      memberName: user.name,
      memberCode: user.memberCode,
      ...(user.photoUrl ? { photoUrl: user.photoUrl } : {}),
      role: user.role,
      roles,
      assignedAt: prevAssignedAtById.get(user.id) || nowIso,
    });
  }
  return seats;
}

function syncBankHolderSmsReceiverFlag(
  seats: CommitteeMemberSeat[],
  smsReceiverMemberId?: string
): CommitteeMemberSeat[] {
  return seats.map((seat) => {
    if (smsReceiverMemberId && seat.memberId === smsReceiverMemberId) {
      return { ...seat, isSmsReceiver: true };
    }
    if ('isSmsReceiver' in seat) {
      const rest = { ...seat };
      delete rest.isSmsReceiver;
      return rest;
    }
    return seat;
  });
}

function resolveValidatedSmsReceiverId(
  bankHolderSeats: CommitteeMemberSeat[],
  requestedSmsReceiverId: string | null | undefined,
  requestedSmsReceiverIds?: unknown
): string | undefined {
  if (Array.isArray(requestedSmsReceiverIds)) {
    const cleaned = Array.from(
      new Set(
        requestedSmsReceiverIds
          .map((id) => (typeof id === 'string' ? id.trim() : ''))
          .filter(Boolean)
      )
    );
    if (cleaned.length > 1) {
      throw new Error('Only 1 Bank Account Holder member can be marked as the SMS Receiver.');
    }
    if (cleaned.length === 1 && !requestedSmsReceiverId) {
      requestedSmsReceiverId = cleaned[0];
    }
  }
  const trimmed = typeof requestedSmsReceiverId === 'string' ? requestedSmsReceiverId.trim() : '';
  if (!trimmed) {
    return undefined;
  }
  if (!bankHolderSeats.some((seat) => seat.memberId === trimmed)) {
    throw new Error(
      'SMS Receiver must be an assigned member of the Bank Account Holders committee (1 person only).'
    );
  }
  return trimmed;
}

function hydrateActiveTermSnapshots(state: DatabaseState, term: CommitteeTerm): CommitteeTerm {
  const userById = new Map((state.users || []).map((u) => [u.id, u]));
  const refreshSeat = (seat: CommitteeMemberSeat): CommitteeMemberSeat => {
    const liveUser = userById.get(seat.memberId);
    if (!liveUser) return seat;
    return {
      ...seat,
      memberName: liveUser.name,
      memberCode: liveUser.memberCode,
      photoUrl: liveUser.photoUrl,
      role: liveUser.role,
      roles: normalizeUserRoles(liveUser.role, liveUser.roles),
    };
  };

  const bankHolders = (term.bankHolderMembers || []).map(refreshSeat);
  const rawSmsId =
    typeof term.smsReceiverMemberId === 'string' && term.smsReceiverMemberId.trim()
      ? term.smsReceiverMemberId.trim()
      : bankHolders.find((m) => m.isSmsReceiver)?.memberId;
  const resolvedSmsId =
    rawSmsId && bankHolders.some((m) => m.memberId === rawSmsId) ? rawSmsId : undefined;

  return {
    ...term,
    shuraMembers: (term.shuraMembers || []).map(refreshSeat),
    accountsMembers: (term.accountsMembers || []).map(refreshSeat),
    bankHolderMembers: syncBankHolderSmsReceiverFlag(bankHolders, resolvedSmsId),
    ...(resolvedSmsId ? { smsReceiverMemberId: resolvedSmsId } : { smsReceiverMemberId: undefined }),
  };
}

export function buildCommitteesOverview(
  state: DatabaseState,
  referenceDate = new Date()
): CommitteesOverviewPayload {
  const activeUsers = (state.users || [])
    .filter((u) => u.status === 'active')
    .sort((a, b) => a.memberCode.localeCompare(b.memberCode) || a.name.localeCompare(b.name));

  const eligibleMembers = activeUsers
    .filter((u) => userHasRole(u, 'member'))
    .map(toCommitteeEligibleMember);

  const siteAdmins = activeUsers
    .filter((u) => userHasRole(u, 'admin'))
    .map(toCommitteeEligibleMember);

  const terms = [...(state.committeeTerms || [])].sort(
    (a, b) =>
      (b.termNumber || 0) - (a.termNumber || 0) ||
      (b.startDate || '').localeCompare(a.startDate || '') ||
      (b.createdAt || '').localeCompare(a.createdAt || '')
  );

  const rawActive = terms.find((t) => t.status === 'active') || null;
  const activeTerm = rawActive ? hydrateActiveTermSnapshots(state, rawActive) : null;
  const historyTerms = terms.filter((t) => t.status === 'archived');

  const todayYmd = getDhakaTodayYmd(referenceDate);
  let isActiveTermExpired = false;
  let daysRemaining: number | null = null;
  if (activeTerm && /^\d{4}-\d{2}-\d{2}$/.test(activeTerm.endDate)) {
    isActiveTermExpired = todayYmd > activeTerm.endDate;
    const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
    const endMs = Date.parse(`${activeTerm.endDate}T00:00:00Z`);
    if (Number.isFinite(todayMs) && Number.isFinite(endMs)) {
      daysRemaining = Math.ceil((endMs - todayMs) / (24 * 60 * 60 * 1000));
    }
  }

  return {
    activeTerm,
    historyTerms,
    eligibleMembers,
    orgSummary: {
      siteAdmins,
      generalMembersCount: eligibleMembers.length,
    },
    seatLimits: { ...COMMITTEE_SEAT_LIMITS },
    termLengthYears: 1,
    isActiveTermExpired,
    daysRemaining,
  };
}

export interface CommitteeTermMutationInput {
  title?: string;
  startDate?: string;
  endDate?: string;
  endDateMode?: CommitteeEndDateMode;
  notes?: string;
  shuraMemberIds?: string[];
  accountsMemberIds?: string[];
  bankHolderMemberIds?: string[];
  smsReceiverMemberId?: string | null;
  smsReceiverMemberIds?: unknown;
  archivePrevious?: boolean;
}

export function createCommitteeTermInState(
  state: DatabaseState,
  actor: PublicUser,
  input: CommitteeTermMutationInput,
  now = new Date()
): CommitteeTerm {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const nowIso = now.toISOString();
  const activeTerms = state.committeeTerms.filter((t) => t.status === 'active');

  if (activeTerms.length > 0 && !input.archivePrevious) {
    throw new Error('An active committee term already exists. Archive and renew it instead.');
  }

  if (
    input.endDateMode !== undefined &&
    input.endDateMode !== 'auto' &&
    input.endDateMode !== 'custom'
  ) {
    throw new Error('Invalid end date mode.');
  }

  const startDate =
    typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
      ? input.startDate.trim()
      : nowIso.slice(0, 10);
  if (
    input.endDateMode === 'custom' &&
    !(typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim()))
  ) {
    throw new Error('Custom end date must use YYYY-MM-DD format.');
  }
  const endDate =
    input.endDateMode === 'auto'
      ? calculateCommitteeEndDate(startDate)
      : typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
        ? input.endDate.trim()
        : calculateCommitteeEndDate(startDate);

  if (endDate < startDate) {
    throw new Error('End date cannot be earlier than start date.');
  }

  const maxTermNumber = state.committeeTerms.reduce(
    (max, term) => Math.max(max, Number(term.termNumber) || 0),
    0
  );
  const nextTermNumber = maxTermNumber + 1;
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 120)
      : `Committee Term #${nextTermNumber} (${startDate.slice(0, 4)}–${endDate.slice(0, 4)})`;

  const shuraMembers = resolveCommitteeSeats(state, input.shuraMemberIds, 'shura', nowIso);
  const accountsMembers = resolveCommitteeSeats(state, input.accountsMemberIds, 'accounts', nowIso);
  const rawBankHolderMembers = resolveCommitteeSeats(
    state,
    input.bankHolderMemberIds,
    'bank_holders',
    nowIso
  );
  const smsReceiverMemberId = resolveValidatedSmsReceiverId(
    rawBankHolderMembers,
    input.smsReceiverMemberId,
    input.smsReceiverMemberIds
  );
  const bankHolderMembers = syncBankHolderSmsReceiverFlag(
    rawBankHolderMembers,
    smsReceiverMemberId
  );

  if (activeTerms.length > 0 && input.archivePrevious) {
    for (const prev of activeTerms) {
      prev.status = 'archived';
      prev.archivedAt = nowIso;
      prev.archivedBy = actor.name;
      prev.updatedAt = nowIso;
      prev.updatedBy = actor.name;
    }
  }

  const created: CommitteeTerm = {
    id: `cmterm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    termNumber: nextTermNumber,
    title,
    startDate,
    endDate,
    status: 'active',
    shuraMembers,
    accountsMembers,
    bankHolderMembers,
    ...(smsReceiverMemberId ? { smsReceiverMemberId } : {}),
    ...(typeof input.notes === 'string' && input.notes.trim()
      ? { notes: input.notes.trim().slice(0, 600) }
      : {}),
    createdAt: nowIso,
    createdBy: actor.name,
    updatedAt: nowIso,
    updatedBy: actor.name,
  };

  state.committeeTerms.unshift(created);
  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_TERM_CREATED',
    resourceType: 'committee',
    resourceId: created.id,
    summary: `${actor.name} formed ${created.title} (${created.startDate} to ${created.endDate}): Shura ${shuraMembers.length}/5, Accounts ${accountsMembers.length}/4, Bank Holders ${bankHolderMembers.length}/3`,
    payload: {
      termNumber: created.termNumber,
      title: created.title,
      startDate: created.startDate,
      endDate: created.endDate,
      shuraMemberIds: shuraMembers.map((m) => m.memberId),
      accountsMemberIds: accountsMembers.map((m) => m.memberId),
      bankHolderMemberIds: bankHolderMembers.map((m) => m.memberId),
      ...(smsReceiverMemberId ? { smsReceiverMemberId } : {}),
    },
  });

  return created;
}

export function updateCommitteeTermInState(
  state: DatabaseState,
  actor: PublicUser,
  termId: string,
  input: CommitteeTermMutationInput,
  now = new Date()
): CommitteeTerm {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const target = state.committeeTerms.find((t) => t.id === termId);
  if (!target) {
    throw new Error('Committee term not found.');
  }
  if (target.status !== 'active') {
    throw new Error('Archived committee history records cannot be modified.');
  }

  if (
    input.endDateMode !== undefined &&
    input.endDateMode !== 'auto' &&
    input.endDateMode !== 'custom'
  ) {
    throw new Error('Invalid end date mode.');
  }

  const nowIso = now.toISOString();
  const nextStartDate =
    input.startDate !== undefined
      ? /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
        ? input.startDate.trim()
        : (() => {
            throw new Error('Start date must use YYYY-MM-DD format.');
          })()
      : target.startDate;
  if (
    input.endDateMode === 'custom' &&
    !(typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim()))
  ) {
    throw new Error('Custom end date must use YYYY-MM-DD format.');
  }
  const nextEndDate =
    input.endDateMode === 'auto'
      ? calculateCommitteeEndDate(nextStartDate)
      : input.endDate !== undefined
        ? /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
          ? input.endDate.trim()
          : (() => {
              throw new Error('End date must use YYYY-MM-DD format.');
            })()
        : target.endDate;

  if (nextEndDate < nextStartDate) {
    throw new Error('End date cannot be earlier than start date.');
  }

  const nextShuraMembers =
    input.shuraMemberIds !== undefined
      ? resolveCommitteeSeats(state, input.shuraMemberIds, 'shura', nowIso, target.shuraMembers)
      : target.shuraMembers;
  const nextAccountsMembers =
    input.accountsMemberIds !== undefined
      ? resolveCommitteeSeats(
          state,
          input.accountsMemberIds,
          'accounts',
          nowIso,
          target.accountsMembers
        )
      : target.accountsMembers;
  const nextBankHolderRaw =
    input.bankHolderMemberIds !== undefined
      ? resolveCommitteeSeats(
          state,
          input.bankHolderMemberIds,
          'bank_holders',
          nowIso,
          target.bankHolderMembers
        )
      : target.bankHolderMembers;

  const seatsAreFull = areAllCommitteeSeatsFilled({
    shuraCount: nextShuraMembers.length,
    accountsCount: nextAccountsMembers.length,
    bankHolderCount: nextBankHolderRaw.length,
  });
  const effectiveDatesChanged = nextStartDate !== target.startDate || nextEndDate !== target.endDate;
  if ((effectiveDatesChanged || input.endDateMode !== undefined) && !seatsAreFull) {
    throw new Error(
      'All 12 committee seats must be filled (Shura 5/5, Accounts 4/4, Bank Holders 3/3) before setting or updating the effective period.'
    );
  }

  let nextSmsReceiverId: string | undefined;
  if (input.smsReceiverMemberId !== undefined || input.smsReceiverMemberIds !== undefined) {
    nextSmsReceiverId = resolveValidatedSmsReceiverId(
      nextBankHolderRaw,
      input.smsReceiverMemberId,
      input.smsReceiverMemberIds
    );
  } else if (
    target.smsReceiverMemberId &&
    nextBankHolderRaw.some((seat) => seat.memberId === target.smsReceiverMemberId)
  ) {
    nextSmsReceiverId = target.smsReceiverMemberId;
  } else {
    nextSmsReceiverId = undefined;
  }

  target.shuraMembers = nextShuraMembers;
  target.accountsMembers = nextAccountsMembers;
  target.bankHolderMembers = syncBankHolderSmsReceiverFlag(nextBankHolderRaw, nextSmsReceiverId);
  if (nextSmsReceiverId) {
    target.smsReceiverMemberId = nextSmsReceiverId;
  } else {
    delete target.smsReceiverMemberId;
  }

  if (typeof input.title === 'string' && input.title.trim()) {
    target.title = input.title.trim().slice(0, 120);
  }
  if (input.notes !== undefined) {
    const trimmedNotes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 600) : '';
    if (trimmedNotes) {
      target.notes = trimmedNotes;
    } else {
      delete target.notes;
    }
  }
  target.startDate = nextStartDate;
  target.endDate = nextEndDate;
  target.updatedAt = nowIso;
  target.updatedBy = actor.name;

  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_TERM_UPDATED',
    resourceType: 'committee',
    resourceId: target.id,
    summary: `${actor.name} updated ${target.title} (${target.startDate} to ${target.endDate}): Shura ${target.shuraMembers.length}/5, Accounts ${target.accountsMembers.length}/4, Bank Holders ${target.bankHolderMembers.length}/3`,
    payload: {
      termNumber: target.termNumber,
      title: target.title,
      startDate: target.startDate,
      endDate: target.endDate,
      shuraMemberIds: target.shuraMembers.map((m) => m.memberId),
      accountsMemberIds: target.accountsMembers.map((m) => m.memberId),
      bankHolderMemberIds: target.bankHolderMembers.map((m) => m.memberId),
      ...(nextSmsReceiverId ? { smsReceiverMemberId: nextSmsReceiverId } : {}),
    },
  });

  return target;
}

export function removeCommitteeMemberInState(
  state: DatabaseState,
  actor: PublicUser,
  termId: string,
  committeeKey: CommitteeKey,
  memberId: string,
  now = new Date()
): CommitteeTerm {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const target = state.committeeTerms.find((t) => t.id === termId);
  if (!target) {
    throw new Error('Committee term not found.');
  }
  if (target.status !== 'active') {
    throw new Error('Archived committee history records cannot be modified.');
  }

  const trimmedMemberId = String(memberId || '').trim();
  if (!trimmedMemberId) {
    throw new Error('Invalid committee member identifier.');
  }

  const getSeatList = (): CommitteeMemberSeat[] => {
    if (committeeKey === 'shura') return target.shuraMembers || [];
    if (committeeKey === 'accounts') return target.accountsMembers || [];
    if (committeeKey === 'bank_holders') return target.bankHolderMembers || [];
    throw new Error('Invalid committee key.');
  };

  const currentSeats = getSeatList();
  const removedSeat = currentSeats.find((s) => s.memberId === trimmedMemberId);
  if (!removedSeat) {
    throw new Error('Member is not currently assigned to this committee.');
  }

  const filtered = currentSeats.filter((s) => s.memberId !== trimmedMemberId);
  const nowIso = now.toISOString();

  if (committeeKey === 'shura') {
    target.shuraMembers = filtered;
  } else if (committeeKey === 'accounts') {
    target.accountsMembers = filtered;
  } else {
    const nextSmsId =
      target.smsReceiverMemberId === trimmedMemberId ? undefined : target.smsReceiverMemberId;
    if (nextSmsId) {
      target.smsReceiverMemberId = nextSmsId;
    } else {
      delete target.smsReceiverMemberId;
    }
    target.bankHolderMembers = syncBankHolderSmsReceiverFlag(filtered, nextSmsId);
  }

  target.updatedAt = nowIso;
  target.updatedBy = actor.name;

  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_MEMBER_REMOVED',
    resourceType: 'committee',
    resourceId: target.id,
    summary: `${actor.name} removed ${removedSeat.memberName} (${removedSeat.memberCode}) from ${committeeKey} in ${target.title}`,
    payload: {
      termId: target.id,
      termNumber: target.termNumber,
      committeeKey,
      removedMemberId: removedSeat.memberId,
      removedMemberName: removedSeat.memberName,
      removedMemberCode: removedSeat.memberCode,
      wasSmsReceiver: Boolean(removedSeat.isSmsReceiver),
    },
  });

  return target;
}

export function archiveAndRenewCommitteeTermInState(
  state: DatabaseState,
  actor: PublicUser,
  termId: string,
  input: CommitteeTermMutationInput = {},
  now = new Date()
): { archivedTerm: CommitteeTerm; newTerm: CommitteeTerm } {
  state.committeeTerms = Array.isArray(state.committeeTerms) ? state.committeeTerms : [];
  const target = state.committeeTerms.find((t) => t.id === termId);
  if (!target) {
    throw new Error('Committee term not found.');
  }
  if (target.status !== 'active') {
    throw new Error('Only the active committee term can be archived and renewed.');
  }

  if (
    input.endDateMode !== undefined &&
    input.endDateMode !== 'auto' &&
    input.endDateMode !== 'custom'
  ) {
    throw new Error('Invalid end date mode.');
  }

  const nowIso = now.toISOString();
  const defaultNextStart = /^\d{4}-\d{2}-\d{2}$/.test(target.endDate)
    ? addUtcDaysYmd(target.endDate, 1)
    : nowIso.slice(0, 10);

  const nextStartDate =
    typeof input.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate.trim())
      ? input.startDate.trim()
      : defaultNextStart;
  if (
    input.endDateMode === 'custom' &&
    !(typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim()))
  ) {
    throw new Error('Custom end date must use YYYY-MM-DD format.');
  }
  const nextEndDate =
    input.endDateMode === 'auto'
      ? calculateCommitteeEndDate(nextStartDate)
      : typeof input.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.endDate.trim())
        ? input.endDate.trim()
        : calculateCommitteeEndDate(nextStartDate);

  if (nextEndDate < nextStartDate) {
    throw new Error('New term end date cannot be earlier than start date.');
  }

  const shuraMembers = resolveCommitteeSeats(state, input.shuraMemberIds, 'shura', nowIso);
  const accountsMembers = resolveCommitteeSeats(state, input.accountsMemberIds, 'accounts', nowIso);
  const rawBankHolderMembers = resolveCommitteeSeats(
    state,
    input.bankHolderMemberIds,
    'bank_holders',
    nowIso
  );
  const smsReceiverMemberId = resolveValidatedSmsReceiverId(
    rawBankHolderMembers,
    input.smsReceiverMemberId,
    input.smsReceiverMemberIds
  );
  const bankHolderMembers = syncBankHolderSmsReceiverFlag(
    rawBankHolderMembers,
    smsReceiverMemberId
  );

  const maxTermNumber = state.committeeTerms.reduce(
    (max, term) => Math.max(max, Number(term.termNumber) || 0),
    0
  );
  const nextTermNumber = maxTermNumber + 1;
  const nextTitle =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim().slice(0, 120)
      : `Committee Term #${nextTermNumber} (${nextStartDate.slice(0, 4)}–${nextEndDate.slice(0, 4)})`;

  // Archive target and any stray active terms cleanly into history
  for (const active of state.committeeTerms) {
    if (active.status === 'active') {
      active.status = 'archived';
      active.archivedAt = nowIso;
      active.archivedBy = actor.name;
      active.updatedAt = nowIso;
      active.updatedBy = actor.name;
    }
  }

  const newTerm: CommitteeTerm = {
    id: `cmterm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    termNumber: nextTermNumber,
    title: nextTitle,
    startDate: nextStartDate,
    endDate: nextEndDate,
    status: 'active',
    shuraMembers,
    accountsMembers,
    bankHolderMembers,
    ...(smsReceiverMemberId ? { smsReceiverMemberId } : {}),
    ...(typeof input.notes === 'string' && input.notes.trim()
      ? { notes: input.notes.trim().slice(0, 600) }
      : {}),
    createdAt: nowIso,
    createdBy: actor.name,
    updatedAt: nowIso,
    updatedBy: actor.name,
  };

  state.committeeTerms.unshift(newTerm);
  appendAuditLog(state, {
    actor,
    action: 'COMMITTEE_TERM_RENEWED',
    resourceType: 'committee',
    resourceId: newTerm.id,
    summary: `${actor.name} archived ${target.title} to history and formed ${newTerm.title} (${newTerm.startDate} to ${newTerm.endDate})`,
    payload: {
      archivedTermId: target.id,
      archivedTermNumber: target.termNumber,
      newTermId: newTerm.id,
      newTermNumber: newTerm.termNumber,
      startDate: newTerm.startDate,
      endDate: newTerm.endDate,
      shuraMemberIds: shuraMembers.map((m) => m.memberId),
      accountsMemberIds: accountsMembers.map((m) => m.memberId),
      bankHolderMemberIds: bankHolderMembers.map((m) => m.memberId),
      ...(smsReceiverMemberId ? { smsReceiverMemberId } : {}),
    },
  });

  return { archivedTerm: target, newTerm };
}

export function extractUserCanonicalMobile(user: StoredUser): string | null {
  if (!user.encryptedRegistrationDetails) return null;
  try {
    const details = decryptSensitiveObject<UserRegistrationDetails>(
      user.encryptedRegistrationDetails
    );
    return normalizeBdMobile(details?.mobile || '') || null;
  } catch {
    return null;
  }
}

export function isCanonicalMobileAlreadyRegistered(
  users: StoredUser[],
  preApprovedPhones: PreApprovedPhoneRecord[] | undefined,
  canonicalMobile: string
): boolean {
  const target = normalizeBdMobile(canonicalMobile);
  if (!target) return false;
  const userIds = new Set(users.map((u) => u.id));
  const matchedEntry = (preApprovedPhones || []).find(
    (entry) => normalizeBdMobile(entry.phone) === target
  );
  if (matchedEntry?.joinedUserId && userIds.has(matchedEntry.joinedUserId)) {
    return true;
  }
  return users.some((u) => extractUserCanonicalMobile(u) === target);
}

export function resolvePreApprovedPhonesWithJoinStatus(
  phones: PreApprovedPhoneRecord[] | undefined,
  users: StoredUser[]
): PreApprovedPhoneRecord[] {
  const list = Array.isArray(phones) ? phones : [];
  if (list.length === 0) return [];
  const userById = new Map(users.map((u) => [u.id, u]));
  const userByMobile = new Map<string, StoredUser>();
  for (const user of users) {
    const mobile = extractUserCanonicalMobile(user);
    if (mobile && !userByMobile.has(mobile)) {
      userByMobile.set(mobile, user);
    }
  }

  return list.map((entry) => {
    const canonical = normalizeBdMobile(entry.phone) || entry.phone;
    const explicitUser = entry.joinedUserId ? userById.get(entry.joinedUserId) : undefined;
    const matchedUser = explicitUser || userByMobile.get(canonical);

    if (matchedUser) {
      return {
        ...entry,
        phone: canonical,
        joinedUserId: matchedUser.id,
        joinedMemberName: matchedUser.name,
        joinedMemberCode: matchedUser.memberCode,
        joinedAt: entry.joinedAt || matchedUser.joinedAt,
      };
    }

    const {
      joinedUserId: _u,
      joinedMemberName: _n,
      joinedMemberCode: _c,
      joinedAt: _t,
      ...unjoined
    } = entry;
    return {
      ...unjoined,
      phone: canonical,
    };
  });
}


