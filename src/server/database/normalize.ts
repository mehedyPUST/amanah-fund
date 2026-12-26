import type { CoopMeeting, FundConfig, PreApprovedPhoneRecord } from '../../types/cooperative.ts';
import {
  isValidYearMonth,
  normalizeContributionRateReviews,
  normalizeContributionScheduleEntries,
} from '../../utils/contributionSchedule.ts';
import { sortFaqItems } from '../../utils/faqDefaults.ts';
import { sanitizeMobileMemberOverviewIcons } from '../../utils/mobileOverviewTiles.ts';
import { normalizeBdMobile } from '../../utils/phoneWhitelist.ts';
import { DEFAULT_PROJECT_START_DATE, isValidIsoDateYmd } from '../../utils/projectDates.ts';
import { backfillLegacyLoanApplicationIds } from '../../utils/loanApplicationId.ts';
import { normalizeUserRoles, resolveEffectiveSessionRole } from '../../utils/roles.ts';
import {
  DEFAULT_FUND_CONFIG_ID,
  type DatabaseState,
  type StorageReason,
} from './types.ts';

export function parseMongoConnectionUri(rawUri: string | undefined): {
  uri: string | null;
  reason: Exclude<StorageReason, 'connected' | 'connection_failed'> | null;
} {
  if (!rawUri) {
    return { uri: null, reason: 'missing_uri' };
  }
  let cleaned = rawUri.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (!cleaned) {
    return { uri: null, reason: 'missing_uri' };
  }
  if (/<(username|password|db_password|cluster)>/i.test(cleaned)) {
    return { uri: null, reason: 'placeholder_uri' };
  }
  if (!/^mongodb(\+srv)?:\/\//i.test(cleaned)) {
    return { uri: null, reason: 'invalid_uri_scheme' };
  }
  return { uri: cleaned, reason: null };
}

export function extractSafeErrorCode(err: unknown): string {
  if (!err || typeof err !== 'object') return 'UNKNOWN_ERROR';
  const e = err as { name?: unknown; code?: unknown; codeName?: unknown };
  const codeName = typeof e.codeName === 'string' && e.codeName.trim() ? e.codeName.trim() : null;
  const code =
    typeof e.code === 'string' || typeof e.code === 'number' ? String(e.code).trim() : null;
  const name = typeof e.name === 'string' && e.name.trim() ? e.name.trim() : null;
  if (name && codeName) return `${name}:${codeName}`;
  if (name && code) return `${name}:${code}`;
  return name || codeName || code || 'CONNECTION_ERROR';
}

/** Empty cooperative vault — no demo users, loans, or sample content.
 *  Fund defaults are starting values only; admins change them in Site Settings.
 *  The first registered account becomes the bootstrap admin (see /auth/register). */
export function createEmptyDatabaseState(): DatabaseState {
  const now = new Date().toISOString();
  const fundConfig: FundConfig = {
    id: DEFAULT_FUND_CONFIG_ID,
    fundName: 'Amanah — Savings, Investment & Interest-Free Loan Fund Group',
    currency: 'BDT',
    monthlyContributionAmount: 3000,
    maxLoanAmount: 50000,
    maxInstallmentMonths: 10,
    voteThresholdNumerator: 3,
    voteThresholdDenominator: 4,
    projectStartDate: DEFAULT_PROJECT_START_DATE,
    maturityDate: '2036-12-31',
    maxMembersCap: 20,
    membershipIntakeDeadline: '2027-07-31',
    loanSavingsCapPct: 75,
    monthlyDueDay: 10,
    registrationFeeAmount: 200,
    monthlyReportAutoEmail: true,
    halalInvestmentThesis:
      'VISION-36 (Jan 2027 – Dec 2036): Deploy accumulated Halal capital with 75% member approval into 1 land share per member share, Islamic schools across at least 3 districts, residential housing societies in City Corporations, and Maktab institutions in northern and hill-tract districts as capacity permits.',
    updatedAt: now,
    updatedBy: 'System',
  };

  return {
    users: [],
    fundConfig,
    contributions: [],
    loans: [],
    halalProjects: [],
    emailNotifications: [],
    auditLogs: [],
    decisionPolls: [],
    meetings: [],
    notices: [],
    profileChangeRequests: [],
    passwordResetRequests: [],
    emailQueue: [],
    faqs: [],
    preApprovedPhones: [],
    usedActivationOtps: [],
    revokedTokens: [],
    fcmTokens: [],
    committeeTerms: [],
    p2pAssignments: [],
    monthlyPaymentOrderBatches: [],
  };
}

/** Drop records whose owner user no longer exists (structure hygiene only). */
export function purgeOrphanRecords(state: DatabaseState): { state: DatabaseState; changed: boolean } {
  let changed = false;
  const realUserIds = new Set((state.users || []).map((u) => u.id));

  const beforeContribs = (state.contributions || []).length;
  state.contributions = (state.contributions || []).filter((c) => realUserIds.has(c.userId));
  if (state.contributions.length !== beforeContribs) changed = true;

  const beforeLoans = (state.loans || []).length;
  state.loans = (state.loans || []).filter((l) => realUserIds.has(l.borrowerId));
  if (state.loans.length !== beforeLoans) changed = true;

  const beforeNotifs = (state.emailNotifications || []).length;
  state.emailNotifications = (state.emailNotifications || []).filter(
    (n) => !n.recipientUserId || realUserIds.has(n.recipientUserId)
  );
  if (state.emailNotifications.length !== beforeNotifs) changed = true;

  const beforeTokens = (state.fcmTokens || []).length;
  state.fcmTokens = (state.fcmTokens || []).filter(
    (t) => t && typeof t.token === 'string' && t.token.trim().length > 0 && realUserIds.has(t.userId)
  );
  if (state.fcmTokens.length !== beforeTokens) changed = true;

  const beforeP2p = (state.p2pAssignments || []).length;
  state.p2pAssignments = (state.p2pAssignments || []).filter(
    (a) => realUserIds.has(a.payerUserId) && realUserIds.has(a.recipientUserId)
  );
  if (state.p2pAssignments.length !== beforeP2p) changed = true;

  return { state, changed };
}

export function normalizeDatabaseState(state: DatabaseState): DatabaseState {
  purgeOrphanRecords(state);
  state.users = (state.users || []).map((u) => {
    const normalizedRoles = normalizeUserRoles(u.role, u.roles);
    const normalizedPrimary = resolveEffectiveSessionRole(normalizedRoles, u.role, u.role);
    if (
      normalizedPrimary === u.role &&
      Array.isArray(u.roles) &&
      JSON.stringify(u.roles) === JSON.stringify(normalizedRoles)
    ) {
      return u;
    }
    return {
      ...u,
      role: normalizedPrimary,
      roles: normalizedRoles,
    };
  });
  state.emailNotifications = Array.isArray(state.emailNotifications)
    ? state.emailNotifications
    : [];
  state.decisionPolls = Array.isArray(state.decisionPolls)
    ? state.decisionPolls
    : [];
  state.meetings = Array.isArray(state.meetings)
    ? state.meetings
        .filter((raw): raw is CoopMeeting => Boolean(raw && typeof raw === 'object'))
        .map((m) => {
          const toIso = (val: unknown): string | undefined => {
            if (val instanceof Date && Number.isFinite(val.getTime())) return val.toISOString();
            if (typeof val === 'string' && val.trim()) return val.trim();
            return undefined;
          };
          const rawStatus =
            typeof m.status === 'string' ? m.status.trim().toLowerCase() : 'scheduled';
          const normalizedStatus: CoopMeeting['status'] =
            rawStatus === 'completed' || rawStatus === 'cancelled' ? rawStatus : 'scheduled';
          const scheduledFor = toIso(m.scheduledFor) || toIso(m.createdAt) || new Date().toISOString();
          const createdAt = toIso(m.createdAt) || scheduledFor;
          const completedAt = toIso(m.completedAt);
          const minutesRecordedAt = toIso(m.minutesRecordedAt);
          const reminder30SentAt = toIso(m.reminder30SentAt);
          const reminder30ForScheduledFor = toIso(m.reminder30ForScheduledFor);
          const normalizedMinutesEntries = Array.isArray(m.minutesEntries)
            ? m.minutesEntries
                .filter((entry) => Boolean(entry && typeof entry === 'object'))
                .map((entry) => ({
                  ...entry,
                  id: String(entry.id || `min-${Date.now()}`),
                  authorId: String(entry.authorId || ''),
                  authorName: String(entry.authorName || 'Member'),
                  minutes: String(entry.minutes || ''),
                  recordedAt: toIso(entry.recordedAt) || createdAt,
                  ...(toIso(entry.updatedAt) ? { updatedAt: toIso(entry.updatedAt) } : {}),
                }))
            : [];
          const platformLink =
            typeof m.platformLink === 'string' && m.platformLink.trim()
              ? m.platformLink.trim()
              : undefined;
          const locationOrLink =
            typeof m.locationOrLink === 'string' && m.locationOrLink.trim()
              ? m.locationOrLink.trim()
              : platformLink || '';
          const normalizedRescheduleRequests = Array.isArray(m.rescheduleRequests)
            ? m.rescheduleRequests
                .filter((reqItem) => Boolean(reqItem && typeof reqItem === 'object'))
                .map((reqItem) => {
                  const rs = String(reqItem.status || 'pending').trim().toLowerCase();
                  const status: import('../../types/cooperative.ts').MeetingRescheduleRequestStatus =
                    rs === 'rescheduled' || rs === 'declined' ? rs : 'pending';
                  const resolvedAt = toIso(reqItem.resolvedAt);
                  const newScheduledFor = toIso(reqItem.newScheduledFor);
                  return {
                    id: String(reqItem.id || `rsch-${Date.now()}`),
                    meetingId: String(reqItem.meetingId || m.id || ''),
                    requesterId: String(reqItem.requesterId || ''),
                    requesterName: String(reqItem.requesterName || 'Member'),
                    requesterCode: String(reqItem.requesterCode || ''),
                    reason: String(reqItem.reason || ''),
                    originalScheduledFor: toIso(reqItem.originalScheduledFor) || scheduledFor,
                    status,
                    requestedAt: toIso(reqItem.requestedAt) || createdAt,
                    ...(resolvedAt ? { resolvedAt } : {}),
                    ...(reqItem.resolvedById ? { resolvedById: String(reqItem.resolvedById) } : {}),
                    ...(reqItem.resolvedByName ? { resolvedByName: String(reqItem.resolvedByName) } : {}),
                    ...(reqItem.resolutionNote ? { resolutionNote: String(reqItem.resolutionNote) } : {}),
                    ...(newScheduledFor ? { newScheduledFor } : {}),
                  };
                })
            : [];
          return {
            ...m,
            id: String(m.id || `mtg-${Date.now()}`),
            title: String(m.title || 'Untitled Meeting'),
            agenda: typeof m.agenda === 'string' ? m.agenda : '',
            scheduledFor,
            createdAt,
            ...(completedAt ? { completedAt } : {}),
            ...(minutesRecordedAt ? { minutesRecordedAt } : {}),
            ...(reminder30SentAt ? { reminder30SentAt } : {}),
            ...(reminder30ForScheduledFor ? { reminder30ForScheduledFor } : {}),
            locationOrLink,
            ...(platformLink ? { platformLink } : {}),
            status: normalizedStatus,
            createdById: String(m.createdById || ''),
            createdByName: String(m.createdByName || 'Governance'),
            rsvps: Array.isArray(m.rsvps) ? m.rsvps : [],
            rescheduleRequests: normalizedRescheduleRequests,
            minutesEntries: normalizedMinutesEntries,
            attendedMemberIds: Array.isArray(m.attendedMemberIds) ? m.attendedMemberIds : [],
            ...(Array.isArray(m.audienceMemberIds) ? { audienceMemberIds: m.audienceMemberIds } : {}),
          };
        })
    : [];
  state.notices = Array.isArray(state.notices)
    ? state.notices
    : [];
  state.profileChangeRequests = Array.isArray(state.profileChangeRequests)
    ? state.profileChangeRequests
    : [];
  state.passwordResetRequests = Array.isArray(state.passwordResetRequests)
    ? state.passwordResetRequests
    : [];
  state.emailQueue = Array.isArray(state.emailQueue)
    ? state.emailQueue
    : [];
  state.usedActivationOtps = Array.isArray(state.usedActivationOtps)
    ? state.usedActivationOtps
    : [];
  state.fcmTokens = Array.isArray(state.fcmTokens) ? state.fcmTokens : [];
  state.committeeTerms = Array.isArray(state.committeeTerms)
    ? state.committeeTerms.map((term) => {
        const bankHolders = Array.isArray(term.bankHolderMembers) ? term.bankHolderMembers : [];
        const rawSmsId =
          typeof term.smsReceiverMemberId === 'string' && term.smsReceiverMemberId.trim()
            ? term.smsReceiverMemberId.trim()
            : bankHolders.find((m) => m.isSmsReceiver)?.memberId;
        const resolvedSmsId =
          rawSmsId && bankHolders.some((m) => m.memberId === rawSmsId) ? rawSmsId : undefined;
        return {
          ...term,
          shuraMembers: Array.isArray(term.shuraMembers) ? term.shuraMembers : [],
          accountsMembers: Array.isArray(term.accountsMembers) ? term.accountsMembers : [],
          bankHolderMembers: bankHolders.map((seat) => {
            if (resolvedSmsId && seat.memberId === resolvedSmsId) {
              return { ...seat, isSmsReceiver: true };
            }
            if ('isSmsReceiver' in seat) {
              const rest = { ...seat };
              delete rest.isSmsReceiver;
              return rest;
            }
            return seat;
          }),
          ...(resolvedSmsId ? { smsReceiverMemberId: resolvedSmsId } : { smsReceiverMemberId: undefined }),
        };
      })
    : [];
  state.p2pAssignments = Array.isArray(state.p2pAssignments) ? state.p2pAssignments : [];
  state.monthlyPaymentOrderBatches = Array.isArray(state.monthlyPaymentOrderBatches)
    ? state.monthlyPaymentOrderBatches
    : [];
  const nowMs = Date.now();
  state.revokedTokens = Array.isArray(state.revokedTokens)
    ? state.revokedTokens.filter((entry) => {
        if (!entry || typeof entry.id !== 'string' || !entry.id.trim()) return false;
        const expMs = Date.parse(entry.expiresAt);
        return Number.isFinite(expMs) && expMs > nowMs;
      })
    : [];
  state.faqs = Array.isArray(state.faqs) ? sortFaqItems(state.faqs) : [];
  if (!Array.isArray(state.preApprovedPhones)) {
    state.preApprovedPhones = [];
  } else {
    const seenPhones = new Set<string>();
    const cleanPhones: PreApprovedPhoneRecord[] = [];
    for (const item of state.preApprovedPhones) {
      if (!item) continue;
      const canonical = normalizeBdMobile(item.phone);
      if (!canonical || seenPhones.has(canonical)) continue;
      seenPhones.add(canonical);
      cleanPhones.push({
        ...item,
        id: item.id || `prephone-${canonical}`,
        phone: canonical,
        addedByName: item.addedByName || 'Administrator',
        addedAt: item.addedAt || new Date().toISOString(),
      });
    }
    state.preApprovedPhones = cleanPhones;
  }
  if (state.fundConfig) {
    if ('guarantorThresholdAmount' in state.fundConfig) {
      delete (state.fundConfig as unknown as Record<string, unknown>).guarantorThresholdAmount;
    }
    if ('requiredGuarantorsCount' in state.fundConfig) {
      delete (state.fundConfig as unknown as Record<string, unknown>).requiredGuarantorsCount;
    }
    if ('managerCycleMonths' in state.fundConfig) {
      delete (state.fundConfig as unknown as Record<string, unknown>).managerCycleMonths;
    }
    if ('managerCycleStartDate' in state.fundConfig) {
      delete (state.fundConfig as unknown as Record<string, unknown>).managerCycleStartDate;
    }
    if (!isValidIsoDateYmd(state.fundConfig.projectStartDate)) {
      state.fundConfig.projectStartDate = DEFAULT_PROJECT_START_DATE;
    }
    if (state.fundConfig.monthlyReportAutoEmail === undefined) {
      state.fundConfig.monthlyReportAutoEmail = true;
    }
    if (state.fundConfig.loanSavingsCapPct === undefined) {
      state.fundConfig.loanSavingsCapPct = 75;
    }
    if (state.fundConfig.monthlyDueDay === undefined) {
      state.fundConfig.monthlyDueDay = 10;
    }
    if (!state.fundConfig.maxLoanAmount || state.fundConfig.maxLoanAmount <= 0) {
      state.fundConfig.maxLoanAmount = 50000;
    }
    if ('maxLoansPerYear' in state.fundConfig) {
      delete (state.fundConfig as unknown as Record<string, unknown>).maxLoansPerYear;
    }
    if (state.fundConfig.monthlyContributionSchedule !== undefined) {
      const normalizedSchedule = normalizeContributionScheduleEntries(
        state.fundConfig.monthlyContributionSchedule
      );
      if (normalizedSchedule.length > 0) {
        state.fundConfig.monthlyContributionSchedule = normalizedSchedule;
      } else {
        delete state.fundConfig.monthlyContributionSchedule;
      }
    }
    if (
      state.fundConfig.monthlyContributionEffectiveMonth !== undefined &&
      !isValidYearMonth(state.fundConfig.monthlyContributionEffectiveMonth)
    ) {
      delete state.fundConfig.monthlyContributionEffectiveMonth;
    }
    if (state.fundConfig.contributionReviewIntervalMonths !== undefined) {
      const interval = Number(state.fundConfig.contributionReviewIntervalMonths);
      if (Number.isInteger(interval) && interval >= 1 && interval <= 24) {
        state.fundConfig.contributionReviewIntervalMonths = interval;
      } else {
        delete state.fundConfig.contributionReviewIntervalMonths;
      }
    }
    if (state.fundConfig.contributionRateReviews !== undefined) {
      const normalizedReviews = normalizeContributionRateReviews(
        state.fundConfig.contributionRateReviews
      );
      if (normalizedReviews.length > 0) {
        state.fundConfig.contributionRateReviews = normalizedReviews;
      } else {
        delete state.fundConfig.contributionRateReviews;
      }
    }
    if (
      state.fundConfig.lastContributionRateReviewMonth !== undefined &&
      !isValidYearMonth(state.fundConfig.lastContributionRateReviewMonth)
    ) {
      delete state.fundConfig.lastContributionRateReviewMonth;
    }
    if (
      state.fundConfig.lastContributionRateReviewOutcome !== undefined &&
      state.fundConfig.lastContributionRateReviewOutcome !== 'kept' &&
      state.fundConfig.lastContributionRateReviewOutcome !== 'changed'
    ) {
      delete state.fundConfig.lastContributionRateReviewOutcome;
    }
    if (state.fundConfig.mobileMemberOverviewIcons !== undefined) {
      const cleanIcons = sanitizeMobileMemberOverviewIcons(
        state.fundConfig.mobileMemberOverviewIcons,
        { allowManagerTiles: false }
      );
      if (cleanIcons) {
        state.fundConfig.mobileMemberOverviewIcons = cleanIcons;
      } else {
        delete state.fundConfig.mobileMemberOverviewIcons;
      }
    }
  }
  state.loans = backfillLegacyLoanApplicationIds(
    Array.isArray(state.loans) ? state.loans : [],
    state.users,
    state.fundConfig?.projectStartDate
  ).map((loan) => {
    const rawLoan = loan as unknown as Record<string, unknown>;
    if (rawLoan.status === 'pending_guarantor' || 'guarantors' in rawLoan) {
      const cleaned = { ...loan };
      if ((cleaned.status as string) === 'pending_guarantor') {
        cleaned.status = 'pending_shura_review';
      }
      delete (cleaned as unknown as Record<string, unknown>).guarantors;
      return cleaned;
    }
    return loan;
  });
  const activeVoters = Math.max(1, state.users.filter((u) => u.status === 'active').length);
  const reqApprovals = Math.max(
    1,
    Math.ceil(
      (activeVoters * (state.fundConfig.voteThresholdNumerator || 3)) /
        (state.fundConfig.voteThresholdDenominator || 4)
    )
  );

  state.halalProjects = (state.halalProjects || []).map((proj) => {
    const votes = Array.isArray(proj.votes) ? proj.votes : [];
    const yesCount = votes.filter((v) => v.decision === 'yes').length;
    const noCount = votes.filter((v) => v.decision === 'no').length;
    const totalEligibleVoters = proj.totalEligibleVoters || activeVoters;
    const requiredApprovals = proj.requiredApprovals || reqApprovals;
    let votingStatus = proj.votingStatus;
    if (!votingStatus) {
      if (yesCount >= requiredApprovals || proj.status === 'vetted') {
        votingStatus = 'approved';
      } else if (noCount > totalEligibleVoters - requiredApprovals) {
        votingStatus = 'rejected';
      } else {
        votingStatus = 'open';
      }
    }
    return {
      ...proj,
      votes,
      totalEligibleVoters,
      requiredApprovals,
      votingStatus,
    };
  });
  return state;
}

export function isDatabaseConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: unknown; code?: unknown; message?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';
  const msg = typeof e.message === 'string' ? e.message : '';
  if (
    name === 'MongoNetworkError' ||
    name === 'MongoNetworkTimeoutError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongoTopologyClosedError' ||
    name === 'MongoNotConnectedError' ||
    name === 'MongoWaitQueueTimeoutError'
  ) {
    return true;
  }
  return /topology\s+is\s+closed|not\s+connected|ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|server\s+selection\s+timed\s+out/i.test(
    msg
  );
}

export function areJsonValuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return Number.isNaN(a) && Number.isNaN(b);
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() === b.getTime();
  }
  const isArrA = Array.isArray(a);
  if (isArrA !== Array.isArray(b)) return false;
  if (isArrA) {
    const arrA = a as unknown[];
    const arrB = b as unknown[];
    if (arrA.length !== arrB.length) return false;
    for (let i = 0; i < arrA.length; i += 1) {
      if (!areJsonValuesEqual(arrA[i], arrB[i])) return false;
    }
    return true;
  }
  const objA = a as Record<string, unknown>;
  const objB = b as Record<string, unknown>;
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(objB, key)) return false;
    if (!areJsonValuesEqual(objA[key], objB[key])) return false;
  }
  return true;
}
