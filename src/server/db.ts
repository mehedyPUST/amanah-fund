import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MongoClient, type Db } from 'mongodb';
import type {
  AuditLogEntry,
  CommitteeTerm,
  Contribution,
  CoopMeeting,
  CoopNotice,
  DecisionPoll,
  EmailNotification,
  EmailQueueItem,
  EncryptedEnvelope,
  FaqItem,
  FcmDeviceTokenRecord,
  FundConfig,
  HalalProject,
  LoanRequest,
  MobileMemberOverviewIconsConfig,
  MonthlyPaymentOrderBatch,
  NotificationPreferences,
  P2pPaymentAssignment,
  PasswordResetRequest,
  PreApprovedPhoneRecord,
  ProfileChangeRequest,
  ThemePreference,
  UsedActivationOtpRecord,
  UserRole,
  UserStatus,
} from '../types/coop.ts';
import {
  isValidYearMonth,
  normalizeContributionRateReviews,
  normalizeContributionScheduleEntries,
} from '../utils/contributionSchedule.ts';
import { sortFaqItems } from '../utils/faqDefaults.ts';
import { sanitizeMobileMemberOverviewIcons } from '../utils/mobileOverviewTiles.ts';
import { normalizeBdMobile } from '../utils/phoneWhitelist.ts';
import { DEFAULT_PROJECT_START_DATE, isValidIsoDateYmd } from '../utils/projectDates.ts';
import { backfillLegacyLoanApplicationIds } from '../utils/loanApplicationId.ts';
import { normalizeUserRoles, resolveEffectiveSessionRole } from '../utils/roles.ts';

export interface StoredRegisteredDevice {
  deviceId: string;
  deviceName: string;
  pinHash: string;
  deviceSecretHash: string;
  failedAttempts: number;
  lockedUntil?: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface StoredMemberActivationMeta {
  memberCode: string;
  issuedAt: string;
  issuedById: string;
  issuedByName: string;
  emailSent: boolean;
  emailSentAt?: string;
  emailError?: string;
  activatedAt?: string;
  agreementAcceptedAt?: string;
  failedAttempts?: number;
  lastFailedAt?: string;
}

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  googleUid?: string;
  authProvider?: 'password' | 'google' | 'both';
  role: UserRole;
  roles?: UserRole[];
  memberCode: string;
  status: UserStatus;
  joinedAt: string;
  phoneMasked?: string;
  photoUrl?: string;
  totpEnabled?: boolean;
  encryptedTotpSecret?: EncryptedEnvelope;
  registeredDevices?: StoredRegisteredDevice[];
  tokenVersion?: number;
  notificationPreferences?: NotificationPreferences;
  mobileOverviewIcons?: MobileMemberOverviewIconsConfig | null;
  themePreference?: ThemePreference;
  encryptedRegistrationDetails?: EncryptedEnvelope;
  encryptedActivationOtp?: EncryptedEnvelope;
  activationMeta?: StoredMemberActivationMeta;
  passwordResetOtp?: StoredPasswordResetOtp;
  mustChangePassword?: boolean;
}

export interface StoredPasswordResetOtp {
  otpHash: string;
  salt: string;
  issuedAt: string;
  expiresAt: string;
  failedAttempts: number;
  lastFailedAt?: string;
}

export interface RevokedTokenRecord {
  id: string;
  userId?: string;
  revokedAt: string;
  expiresAt: string;
}

export interface VaultState {
  users: StoredUser[];
  fundConfig: FundConfig;
  contributions: Contribution[];
  loans: LoanRequest[];
  halalProjects: HalalProject[];
  emailNotifications: EmailNotification[];
  auditLogs: AuditLogEntry[];
  decisionPolls?: DecisionPoll[];
  meetings?: CoopMeeting[];
  notices?: CoopNotice[];
  profileChangeRequests?: ProfileChangeRequest[];
  passwordResetRequests?: PasswordResetRequest[];
  emailQueue?: EmailQueueItem[];
  faqs?: FaqItem[];
  preApprovedPhones?: PreApprovedPhoneRecord[];
  usedActivationOtps?: UsedActivationOtpRecord[];
  revokedTokens?: RevokedTokenRecord[];
  fcmTokens?: FcmDeviceTokenRecord[];
  committeeTerms?: CommitteeTerm[];
  p2pAssignments?: P2pPaymentAssignment[];
  monthlyPaymentOrderBatches?: MonthlyPaymentOrderBatch[];
}

const VAULT_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'amanah-data')
  : path.resolve(/* turbopackIgnore: true */ process.cwd(), 'data');
const VAULT_FILE = path.join(/* turbopackIgnore: true */ VAULT_DIR, 'amanah-coop-vault.json');

export type StorageEngine = 'mongodb_atlas' | 'encrypted_local_vault';

export type StorageReason =
  | 'connected'
  | 'missing_uri'
  | 'placeholder_uri'
  | 'invalid_uri_scheme'
  | 'connection_failed';

export interface StorageDiagnostic {
  storageEngine: StorageEngine;
  storageReason: StorageReason;
  connectionErrorCode: string | null;
}

interface TimedCacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface UserBootstrapSummary {
  hasMembers: boolean;
  activeMembersCount: number;
  activeReferences: Array<{ name: string; memberCode: string }>;
}

interface AmanahDbRuntime {
  mongoClient: MongoClient | null;
  mongoDb: Db | null;
  storageEngine: StorageEngine;
  storageReason: StorageReason;
  connectionErrorCode: string | null;
  initialized: boolean;
  lastMongoAttemptAt: number;
  initPromise: Promise<StorageEngine> | null;
  memoryState: VaultState | null;
  localVaultMtimeMs: number | null;
  vaultWriteQueue: Promise<void>;
  vaultCache: VaultState | null;
  vaultCacheExpiresAt: number;
  vaultLoadPromise: Promise<VaultState> | null;
  userCache: Map<string, TimedCacheEntry<StoredUser | null>>;
  fundConfigCache: TimedCacheEntry<FundConfig> | null;
  faqsCache: TimedCacheEntry<FaqItem[]> | null;
  preApprovedPhonesCache: TimedCacheEntry<PreApprovedPhoneRecord[]> | null;
  noticesCache: TimedCacheEntry<CoopNotice[]> | null;
  bootstrapSummaryCache: TimedCacheEntry<UserBootstrapSummary> | null;
  revokedTokenIds: Map<string, number>;
  revokedTokenIndexesReady: boolean;
  notificationsCommitHook:
    | ((addedNotifications: EmailNotification[], nextState: VaultState) => Promise<void>)
    | null;
}

const IS_SERVERLESS =
  process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
const MONGO_RETRY_COOLDOWN_MS = 15_000;
const MONGO_WRITE_RETRY_COOLDOWN_MS = 1_500;
const VAULT_READ_CACHE_TTL_MS = IS_SERVERLESS ? 0 : 5_000;
const PUBLIC_SLICE_CACHE_TTL_MS = IS_SERVERLESS ? 0 : 15_000;
const SCHEMA_INIT_VERSION = 3;

const globalForDb = globalThis as typeof globalThis & {
  __amanahDbRuntime?: AmanahDbRuntime;
};

const runtime: AmanahDbRuntime =
  globalForDb.__amanahDbRuntime ??
  (globalForDb.__amanahDbRuntime = {
    mongoClient: null,
    mongoDb: null,
    storageEngine: 'encrypted_local_vault',
    storageReason: 'missing_uri',
    connectionErrorCode: null,
    initialized: false,
    lastMongoAttemptAt: 0,
    initPromise: null,
    memoryState: null,
    localVaultMtimeMs: null,
    vaultWriteQueue: Promise.resolve(),
    vaultCache: null,
    vaultCacheExpiresAt: 0,
    vaultLoadPromise: null,
    userCache: new Map(),
    fundConfigCache: null,
    faqsCache: null,
    preApprovedPhonesCache: null,
    noticesCache: null,
    bootstrapSummaryCache: null,
    revokedTokenIds: new Map(),
    revokedTokenIndexesReady: false,
    notificationsCommitHook: null,
  });

export function registerVaultNotificationsCommitHook(
  hook: ((addedNotifications: EmailNotification[], nextState: VaultState) => Promise<void>) | null
): void {
  runtime.notificationsCommitHook = hook;
}

// Ensure fields exist if runtime survived hot reload from an older shape
if (!runtime.userCache) runtime.userCache = new Map();
if (!runtime.revokedTokenIds) runtime.revokedTokenIds = new Map();
if (runtime.localVaultMtimeMs === undefined) runtime.localVaultMtimeMs = null;

function invalidateReadCaches(): void {
  runtime.vaultCache = null;
  runtime.vaultCacheExpiresAt = 0;
  runtime.userCache.clear();
  runtime.fundConfigCache = null;
  runtime.faqsCache = null;
  runtime.preApprovedPhonesCache = null;
  runtime.noticesCache = null;
  runtime.bootstrapSummaryCache = null;
}

function hydrateReadCachesFromState(state: VaultState): void {
  if (IS_SERVERLESS) {
    // Serverless multi-instance deployments must not retain cross-request read caches
    // because another function instance may mutate MongoDB between requests.
    invalidateReadCaches();
    return;
  }
  const now = Date.now();
  runtime.vaultCache = structuredClone(state);
  runtime.vaultCacheExpiresAt = now + VAULT_READ_CACHE_TTL_MS;
  runtime.userCache.clear();
  runtime.fundConfigCache = {
    value: structuredClone(state.fundConfig),
    expiresAt: now + PUBLIC_SLICE_CACHE_TTL_MS,
  };
  runtime.faqsCache = {
    value: sortFaqItems(Array.isArray(state.faqs) ? structuredClone(state.faqs) : []),
    expiresAt: now + PUBLIC_SLICE_CACHE_TTL_MS,
  };
  runtime.preApprovedPhonesCache = {
    value: Array.isArray(state.preApprovedPhones)
      ? structuredClone(state.preApprovedPhones)
      : [],
    expiresAt: now + PUBLIC_SLICE_CACHE_TTL_MS,
  };
  runtime.noticesCache = {
    value: structuredClone(state.notices || []),
    expiresAt: now + PUBLIC_SLICE_CACHE_TTL_MS,
  };
  const activeUsers = state.users.filter((u) => u.status === 'active');
  runtime.bootstrapSummaryCache = {
    value: {
      hasMembers: state.users.length > 0,
      activeMembersCount: activeUsers.length,
      activeReferences: activeUsers.map((u) => ({ name: u.name, memberCode: u.memberCode })),
    },
    expiresAt: now + PUBLIC_SLICE_CACHE_TTL_MS,
  };
}

export function parseMongoUri(rawUri: string | undefined): {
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

function extractSafeErrorCode(err: unknown): string {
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
export function createEmptyVaultState(): VaultState {
  const now = new Date().toISOString();
  const fundConfig: FundConfig = {
    id: 'default-config',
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
function purgeOrphanRecords(state: VaultState): { state: VaultState; changed: boolean } {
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

export function normalizeVaultState(state: VaultState): VaultState {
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
                  const status: import('../types/coop.ts').MeetingRescheduleRequestStatus =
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

function isMongoConnectionError(err: unknown): boolean {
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

async function resetMongoConnection(err?: unknown): Promise<void> {
  const client = runtime.mongoClient;
  runtime.mongoClient = null;
  runtime.mongoDb = null;
  runtime.lastMongoAttemptAt = 0;
  runtime.revokedTokenIndexesReady = false;
  invalidateReadCaches();
  if (err) {
    runtime.storageEngine = 'encrypted_local_vault';
    runtime.storageReason = 'connection_failed';
    runtime.connectionErrorCode = extractSafeErrorCode(err);
  }
  if (client) {
    await client.close().catch(() => undefined);
  }
}

function readLocalVault(): VaultState {
  if (!fs.existsSync(VAULT_DIR)) {
    fs.mkdirSync(VAULT_DIR, { recursive: true });
  }
  if (!fs.existsSync(VAULT_FILE)) {
    const empty = createEmptyVaultState();
    fs.writeFileSync(VAULT_FILE, JSON.stringify(empty, null, 2), 'utf8');
    runtime.memoryState = empty;
    try {
      runtime.localVaultMtimeMs = fs.statSync(VAULT_FILE).mtimeMs;
    } catch {
      runtime.localVaultMtimeMs = null;
    }
    return structuredClone(empty);
  }

  let currentMtimeMs: number | null = null;
  try {
    currentMtimeMs = fs.statSync(VAULT_FILE).mtimeMs;
  } catch {
    currentMtimeMs = null;
  }

  if (
    runtime.memoryState &&
    currentMtimeMs !== null &&
    runtime.localVaultMtimeMs === currentMtimeMs
  ) {
    return structuredClone(runtime.memoryState);
  }

  const raw = fs.readFileSync(VAULT_FILE, 'utf8');
  const parsed = JSON.parse(raw) as VaultState;
  const { changed } = purgeOrphanRecords(parsed);
  runtime.memoryState = normalizeVaultState(parsed);
  if (changed) {
    fs.writeFileSync(VAULT_FILE, JSON.stringify(runtime.memoryState, null, 2), 'utf8');
    try {
      currentMtimeMs = fs.statSync(VAULT_FILE).mtimeMs;
    } catch {
      currentMtimeMs = null;
    }
  }
  runtime.localVaultMtimeMs = currentMtimeMs;
  return structuredClone(runtime.memoryState);
}

function writeLocalVault(state: VaultState): void {
  runtime.memoryState = structuredClone(state);
  if (!fs.existsSync(VAULT_DIR)) {
    fs.mkdirSync(VAULT_DIR, { recursive: true });
  }
  fs.writeFileSync(VAULT_FILE, JSON.stringify(state, null, 2), 'utf8');
  try {
    runtime.localVaultMtimeMs = fs.statSync(VAULT_FILE).mtimeMs;
  } catch {
    runtime.localVaultMtimeMs = null;
  }
}

export async function initDatabase(options?: {
  forceRetry?: boolean;
  forWrite?: boolean;
}): Promise<StorageEngine> {
  if (runtime.mongoDb && runtime.storageEngine === 'mongodb_atlas') {
    return runtime.storageEngine;
  }

  const parsedUri = parseMongoUri(process.env.MONGODB_URI);

  if (runtime.initialized && !options?.forceRetry) {
    if (!parsedUri.uri) {
      runtime.storageReason = parsedUri.reason ?? 'missing_uri';
      return runtime.storageEngine;
    }
    const cooldown = options?.forWrite
      ? MONGO_WRITE_RETRY_COOLDOWN_MS
      : MONGO_RETRY_COOLDOWN_MS;
    // Allow automatic recovery from transient Atlas cold-start / network timeouts
    if (Date.now() - runtime.lastMongoAttemptAt < cooldown) {
      return runtime.storageEngine;
    }
  }

  if (runtime.initPromise) {
    return runtime.initPromise;
  }

  const runInit = async (): Promise<StorageEngine> => {
    const dbName = (process.env.MONGODB_DB_NAME || '').trim() || 'amanah_coop';

    if (parsedUri.uri) {
      runtime.lastMongoAttemptAt = Date.now();
      let candidateClient: MongoClient | null = null;
      try {
        candidateClient = new MongoClient(parsedUri.uri, {
          serverSelectionTimeoutMS: 10_000,
          connectTimeoutMS: 10_000,
          socketTimeoutMS: 20_000,
          maxPoolSize: 5,
          minPoolSize: 0,
        });
        await candidateClient.connect();
        candidateClient.on('topologyClosed', () => {
          if (runtime.mongoClient === candidateClient) {
            runtime.mongoClient = null;
            runtime.mongoDb = null;
            runtime.revokedTokenIndexesReady = false;
            runtime.storageEngine = 'encrypted_local_vault';
            runtime.storageReason = 'connection_failed';
            runtime.connectionErrorCode = 'MongoTopologyClosedError';
            invalidateReadCaches();
          }
        });
        const db = candidateClient.db(dbName);
        runtime.mongoClient = candidateClient;
        runtime.mongoDb = db;
        runtime.storageEngine = 'mongodb_atlas';
        runtime.storageReason = 'connected';
        runtime.connectionErrorCode = null;
        invalidateReadCaches();

        const existingConfig = await db
          .collection<FundConfig & { schemaInitVersion?: number }>('fundConfig')
          .findOne({
            id: 'default-config',
          });
        if (!existingConfig) {
          const empty = createEmptyVaultState();
          await db.collection('fundConfig').insertOne(empty.fundConfig);
        }

        // Run one-time index creation once per database
        // rather than repeating MongoDB round-trips on every serverless cold start.
        if (existingConfig?.schemaInitVersion !== SCHEMA_INIT_VERSION) {
          // No demo users or sample content are inserted. First signup becomes admin.
          await Promise.allSettled([
            db.collection('users').createIndex({ id: 1 }, { unique: true }),
            db.collection('users').createIndex({ email: 1 }),
            db.collection('contributions').createIndex({ id: 1 }, { unique: true }),
            db.collection('contributions').createIndex({ userId: 1, billingMonth: 1 }),
            db.collection('loans').createIndex({ id: 1 }, { unique: true }),
            db.collection('loans').createIndex({ borrowerId: 1, status: 1 }),
            db.collection('halalProjects').createIndex({ id: 1 }, { unique: true }),
            db.collection('emailNotifications').createIndex({ id: 1 }, { unique: true }),
            db.collection('emailNotifications').createIndex({ recipientUserId: 1, createdAt: -1 }),
            db.collection('auditLogs').createIndex({ id: 1 }, { unique: true }),
            db.collection('auditLogs').createIndex({ timestamp: -1 }),
            db.collection('decisionPolls').createIndex({ id: 1 }, { unique: true }),
            db.collection('decisionPolls').createIndex({ createdAt: -1 }),
            db.collection('meetings').createIndex({ id: 1 }, { unique: true }),
            db.collection('meetings').createIndex({ scheduledFor: 1 }),
            db.collection('notices').createIndex({ id: 1 }, { unique: true }),
            db.collection('notices').createIndex({ createdAt: -1 }),
            db.collection('profileChangeRequests').createIndex({ id: 1 }, { unique: true }),
            db.collection('profileChangeRequests').createIndex({ requestedAt: -1 }),
            db.collection('passwordResetRequests').createIndex({ id: 1 }, { unique: true }),
            db.collection('passwordResetRequests').createIndex({ requestedAt: -1 }),
            db.collection('emailQueue').createIndex({ id: 1 }, { unique: true }),
            db.collection('emailQueue').createIndex({ status: 1, nextAttemptAt: 1 }),
            db.collection('emailQueue').createIndex({ createdAt: -1 }),
            db.collection('faqs').createIndex({ id: 1 }, { unique: true }),
            db.collection('faqs').createIndex({ sortOrder: 1 }),
            db.collection('preApprovedPhones').createIndex({ id: 1 }, { unique: true }),
            db.collection('preApprovedPhones').createIndex({ phone: 1 }, { unique: true }),
            db.collection('usedActivationOtps').createIndex({ id: 1 }, { unique: true }),
            db.collection('usedActivationOtps').createIndex({ otp: 1 }, { unique: true }),
            db.collection('fcmTokens').createIndex({ id: 1 }, { unique: true }),
            db.collection('fcmTokens').createIndex({ userId: 1 }),
            db.collection('fcmTokens').createIndex({ token: 1 }),
            db.collection('committeeTerms').createIndex({ id: 1 }, { unique: true }),
            db.collection('committeeTerms').createIndex({ status: 1, termNumber: -1 }),
            db.collection('p2pAssignments').createIndex({ id: 1 }, { unique: true }),
            db.collection('p2pAssignments').createIndex({ payerUserId: 1, status: 1 }),
            db.collection('p2pAssignments').createIndex({ targetLoanId: 1, status: 1 }),
            db.collection('monthlyPaymentOrderBatches').createIndex({ id: 1 }, { unique: true }),
            db.collection('monthlyPaymentOrderBatches').createIndex({ month: 1 }, { unique: true }),
          ]);

          await db
            .collection('fundConfig')
            .updateOne({ id: 'default-config' }, { $set: { schemaInitVersion: SCHEMA_INIT_VERSION } })
            .catch(() => undefined);
        }

        runtime.initialized = true;
        return runtime.storageEngine;
      } catch (err) {
        const safeCode = extractSafeErrorCode(err);
        console.warn(
          `[DB] MongoDB Atlas connection failed (${safeCode}); falling back to encrypted local vault (will retry automatically):`,
          err instanceof Error ? err.message : safeCode
        );
        if (candidateClient) {
          await candidateClient.close().catch(() => undefined);
        }
        runtime.mongoClient = null;
        runtime.mongoDb = null;
        runtime.storageEngine = 'encrypted_local_vault';
        runtime.storageReason = 'connection_failed';
        runtime.connectionErrorCode = safeCode;
        if (!IS_SERVERLESS) {
          readLocalVault();
        }
        runtime.initialized = true;
        return runtime.storageEngine;
      }
    }

    runtime.mongoClient = null;
    runtime.mongoDb = null;
    runtime.storageEngine = 'encrypted_local_vault';
    runtime.storageReason = parsedUri.reason ?? 'missing_uri';
    runtime.connectionErrorCode = null;
    readLocalVault();
    runtime.initialized = true;
    return runtime.storageEngine;
  };

  runtime.initPromise = runInit().finally(() => {
    runtime.initPromise = null;
  });
  return runtime.initPromise;
}

async function runWithMongoRecovery<T>(
  operation: (mongoDb: Db) => Promise<T>,
  options?: { forWrite?: boolean }
): Promise<{ usedMongo: true; value: T } | { usedMongo: false }> {
  await initDatabase({ forWrite: options?.forWrite });
  const parsedUri = parseMongoUri(process.env.MONGODB_URI);

  if (!runtime.mongoDb && parsedUri.uri && (options?.forWrite || IS_SERVERLESS)) {
    await initDatabase({ forceRetry: true, forWrite: options?.forWrite });
  }

  let mongoDb = runtime.mongoDb;
  if (!mongoDb) {
    if (parsedUri.uri && (options?.forWrite || IS_SERVERLESS)) {
      throw new Error(
        `MongoDB Atlas is configured but currently unreachable (${runtime.connectionErrorCode || runtime.storageReason}). Refusing ephemeral fallback to prevent unsynced data.`
      );
    }
    return { usedMongo: false };
  }

  try {
    const value = await operation(mongoDb);
    return { usedMongo: true, value };
  } catch (err) {
    if (!isMongoConnectionError(err)) {
      throw err;
    }
    console.warn(
      `[DB] MongoDB operation failed with connection error (${extractSafeErrorCode(err)}); reconnecting and retrying once.`
    );
    await resetMongoConnection(err);
    await initDatabase({ forceRetry: true, forWrite: options?.forWrite });
    mongoDb = runtime.mongoDb;
    if (!mongoDb) {
      throw new Error(
        `MongoDB Atlas connection lost and reconnect failed (${runtime.connectionErrorCode || 'connection_failed'}).`
      );
    }
    const retriedValue = await operation(mongoDb);
    return { usedMongo: true, value: retriedValue };
  }
}

export function getStorageEngine(): StorageEngine {
  return runtime.storageEngine;
}

export function getStorageDiagnostic(): StorageDiagnostic {
  return {
    storageEngine: runtime.storageEngine,
    storageReason: runtime.storageReason,
    connectionErrorCode: runtime.connectionErrorCode,
  };
}

async function fetchVaultStateFromMongo(mongoDb: Db): Promise<VaultState> {
  const [
    users,
    configDoc,
    contributions,
    loans,
    halalProjects,
    emailNotifications,
    auditLogs,
    decisionPolls,
    meetings,
    notices,
    profileChangeRequests,
    passwordResetRequests,
    emailQueue,
    faqs,
    preApprovedPhones,
    usedActivationOtps,
    fcmTokens,
    committeeTerms,
    p2pAssignments,
    monthlyPaymentOrderBatches,
  ] = await Promise.all([
    mongoDb.collection<StoredUser>('users').find({}, { projection: { _id: 0 } }).toArray(),
    mongoDb.collection<FundConfig>('fundConfig').findOne({ id: 'default-config' }, { projection: { _id: 0 } }),
    mongoDb.collection<Contribution>('contributions').find({}, { projection: { _id: 0 } }).sort({ submittedAt: -1 }).toArray(),
    mongoDb.collection<LoanRequest>('loans').find({}, { projection: { _id: 0 } }).sort({ requestedAt: -1 }).toArray(),
    mongoDb.collection<HalalProject>('halalProjects').find({}, { projection: { _id: 0 } }).toArray(),
    mongoDb.collection<EmailNotification>('emailNotifications').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    mongoDb.collection<AuditLogEntry>('auditLogs').find({}, { projection: { _id: 0 } }).sort({ timestamp: -1 }).toArray(),
    mongoDb.collection<DecisionPoll>('decisionPolls').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    mongoDb.collection<CoopMeeting>('meetings').find({}, { projection: { _id: 0 } }).sort({ scheduledFor: 1 }).toArray(),
    mongoDb.collection<CoopNotice>('notices').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    mongoDb.collection<ProfileChangeRequest>('profileChangeRequests').find({}, { projection: { _id: 0 } }).sort({ requestedAt: -1 }).toArray(),
    mongoDb.collection<PasswordResetRequest>('passwordResetRequests').find({}, { projection: { _id: 0 } }).sort({ requestedAt: -1 }).toArray(),
    mongoDb.collection<EmailQueueItem>('emailQueue').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    mongoDb.collection<FaqItem>('faqs').find({}, { projection: { _id: 0 } }).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    mongoDb.collection<PreApprovedPhoneRecord>('preApprovedPhones').find({}, { projection: { _id: 0 } }).sort({ addedAt: -1 }).toArray(),
    mongoDb.collection<UsedActivationOtpRecord>('usedActivationOtps').find({}, { projection: { _id: 0 } }).toArray(),
    mongoDb.collection<FcmDeviceTokenRecord>('fcmTokens').find({}, { projection: { _id: 0 } }).toArray(),
    mongoDb.collection<CommitteeTerm>('committeeTerms').find({}, { projection: { _id: 0 } }).sort({ termNumber: -1, createdAt: -1 }).toArray(),
    mongoDb.collection<P2pPaymentAssignment>('p2pAssignments').find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
    mongoDb.collection<MonthlyPaymentOrderBatch>('monthlyPaymentOrderBatches').find({}, { projection: { _id: 0 } }).sort({ month: -1 }).toArray(),
  ]);

  return normalizeVaultState({
    users,
    fundConfig: configDoc || createEmptyVaultState().fundConfig,
    contributions,
    loans,
    halalProjects,
    emailNotifications,
    auditLogs,
    decisionPolls,
    meetings,
    notices,
    profileChangeRequests,
    passwordResetRequests,
    emailQueue,
    faqs,
    preApprovedPhones,
    usedActivationOtps,
    fcmTokens,
    committeeTerms,
    p2pAssignments,
    monthlyPaymentOrderBatches,
  });
}

export async function loadVaultState(options?: { bypassCache?: boolean }): Promise<VaultState> {
  const bypass = IS_SERVERLESS || Boolean(options?.bypassCache);
  if (!bypass && runtime.vaultCache && Date.now() < runtime.vaultCacheExpiresAt) {
    return structuredClone(runtime.vaultCache);
  }
  if (!bypass && runtime.vaultLoadPromise) {
    const shared = await runtime.vaultLoadPromise;
    return structuredClone(shared);
  }

  const loadPromise = (async () => {
    const res = await runWithMongoRecovery((mongoDb) => fetchVaultStateFromMongo(mongoDb));
    if (res.usedMongo) {
      hydrateReadCachesFromState(res.value);
      return res.value;
    }
    return readLocalVault();
  })().finally(() => {
    if (runtime.vaultLoadPromise === loadPromise) {
      runtime.vaultLoadPromise = null;
    }
  });

  if (!bypass) {
    runtime.vaultLoadPromise = loadPromise;
  }
  const fresh = await loadPromise;
  return structuredClone(fresh);
}

/** Lightweight single-collection auth lookup so middleware does not load all 17 collections. */
export async function findActiveUserByIds(ids: string[]): Promise<StoredUser | null> {
  if (ids.length === 0) return null;

  const now = Date.now();
  if (!IS_SERVERLESS && runtime.vaultCache && now < runtime.vaultCacheExpiresAt) {
    for (const id of ids) {
      const found = runtime.vaultCache.users.find((u) => u.id === id && u.status === 'active');
      if (found) return structuredClone(found);
    }
    return null;
  }

  if (!IS_SERVERLESS) {
    // Check per-user short-TTL cache before hitting MongoDB
    let allCached = true;
    for (const id of ids) {
      const cached = runtime.userCache.get(id);
      if (!cached || now >= cached.expiresAt) {
        allCached = false;
        break;
      }
      if (cached.value && cached.value.status === 'active') {
        return structuredClone(cached.value);
      }
    }
    if (allCached) return null;
  }

  const res = await runWithMongoRecovery((mongoDb) =>
    mongoDb
      .collection<StoredUser>('users')
      .find({ id: { $in: ids }, status: 'active' }, { projection: { _id: 0 } })
      .toArray()
  );

  if (!res.usedMongo) {
    const state = readLocalVault();
    for (const id of ids) {
      const found = state.users.find((u) => u.id === id && u.status === 'active');
      if (found) return found;
    }
    return null;
  }

  const byId = new Map(res.value.map((u) => [u.id, u]));
  if (!IS_SERVERLESS) {
    const expiresAt = Date.now() + VAULT_READ_CACHE_TTL_MS;
    for (const id of ids) {
      runtime.userCache.set(id, { value: byId.get(id) ?? null, expiresAt });
    }
  }
  for (const id of ids) {
    const found = byId.get(id);
    if (found) return structuredClone(found);
  }
  return null;
}

/** Lightweight single-collection loader for fundConfig / constitution metadata. */
export async function loadFundConfigOnly(): Promise<FundConfig> {
  const now = Date.now();
  if (!IS_SERVERLESS && runtime.fundConfigCache && now < runtime.fundConfigCache.expiresAt) {
    return structuredClone(runtime.fundConfigCache.value);
  }
  const res = await runWithMongoRecovery((mongoDb) =>
    mongoDb.collection<FundConfig>('fundConfig').findOne({ id: 'default-config' }, { projection: { _id: 0 } })
  );
  if (!res.usedMongo) {
    return readLocalVault().fundConfig;
  }
  const cfg = res.value || createEmptyVaultState().fundConfig;
  if (!IS_SERVERLESS) {
    runtime.fundConfigCache = {
      value: structuredClone(cfg),
      expiresAt: Date.now() + PUBLIC_SLICE_CACHE_TTL_MS,
    };
  }
  return structuredClone(cfg);
}

/** Lightweight single-collection loader for FAQs. */
export async function loadFaqsOnly(): Promise<FaqItem[]> {
  const now = Date.now();
  if (!IS_SERVERLESS && runtime.faqsCache && now < runtime.faqsCache.expiresAt) {
    return structuredClone(runtime.faqsCache.value);
  }
  const res = await runWithMongoRecovery((mongoDb) =>
    mongoDb
      .collection<FaqItem>('faqs')
      .find({}, { projection: { _id: 0 } })
      .sort({ sortOrder: 1, createdAt: 1 })
      .toArray()
  );
  if (!res.usedMongo) {
    const state = readLocalVault();
    return sortFaqItems(Array.isArray(state.faqs) ? state.faqs : []);
  }
  const sorted = sortFaqItems(res.value);
  if (!IS_SERVERLESS) {
    runtime.faqsCache = {
      value: structuredClone(sorted),
      expiresAt: Date.now() + PUBLIC_SLICE_CACHE_TTL_MS,
    };
  }
  return structuredClone(sorted);
}

/** Lightweight single-collection loader for pre-approved mobile whitelist. */
export async function loadPreApprovedPhonesOnly(): Promise<PreApprovedPhoneRecord[]> {
  const now = Date.now();
  if (!IS_SERVERLESS && runtime.preApprovedPhonesCache && now < runtime.preApprovedPhonesCache.expiresAt) {
    return structuredClone(runtime.preApprovedPhonesCache.value);
  }
  const res = await runWithMongoRecovery((mongoDb) =>
    mongoDb
      .collection<PreApprovedPhoneRecord>('preApprovedPhones')
      .find({}, { projection: { _id: 0 } })
      .sort({ addedAt: -1 })
      .toArray()
  );
  if (!res.usedMongo) {
    return readLocalVault().preApprovedPhones || [];
  }
  if (!IS_SERVERLESS) {
    runtime.preApprovedPhonesCache = {
      value: structuredClone(res.value),
      expiresAt: Date.now() + PUBLIC_SLICE_CACHE_TTL_MS,
    };
  }
  return structuredClone(res.value);
}

/** Lightweight single-collection loader for cooperative notices. */
export async function loadNoticesOnly(): Promise<CoopNotice[]> {
  const now = Date.now();
  if (!IS_SERVERLESS && runtime.noticesCache && now < runtime.noticesCache.expiresAt) {
    return structuredClone(runtime.noticesCache.value);
  }
  const res = await runWithMongoRecovery((mongoDb) =>
    mongoDb
      .collection<CoopNotice>('notices')
      .find({}, { projection: { _id: 0 } })
      .sort({ createdAt: -1 })
      .toArray()
  );
  if (!res.usedMongo) {
    return readLocalVault().notices || [];
  }
  if (!IS_SERVERLESS) {
    runtime.noticesCache = {
      value: structuredClone(res.value),
      expiresAt: Date.now() + PUBLIC_SLICE_CACHE_TTL_MS,
    };
  }
  return structuredClone(res.value);
}

/** Lightweight single-collection loader for login/signup bootstrap & reference lists. */
export async function loadUserBootstrapSummary(): Promise<UserBootstrapSummary> {
  const now = Date.now();
  if (!IS_SERVERLESS && runtime.bootstrapSummaryCache && now < runtime.bootstrapSummaryCache.expiresAt) {
    return structuredClone(runtime.bootstrapSummaryCache.value);
  }
  const res = await runWithMongoRecovery((mongoDb) =>
    mongoDb
      .collection<Pick<StoredUser, 'name' | 'memberCode' | 'status'>>('users')
      .find({}, { projection: { _id: 0, name: 1, memberCode: 1, status: 1 } })
      .toArray()
  );
  if (!res.usedMongo) {
    const state = readLocalVault();
    const active = state.users.filter((u) => u.status === 'active');
    return {
      hasMembers: state.users.length > 0,
      activeMembersCount: active.length,
      activeReferences: active.map((u) => ({ name: u.name, memberCode: u.memberCode })),
    };
  }
  const active = res.value.filter((u) => u.status === 'active');
  const summary: UserBootstrapSummary = {
    hasMembers: res.value.length > 0,
    activeMembersCount: active.length,
    activeReferences: active.map((u) => ({ name: u.name, memberCode: u.memberCode })),
  };
  if (!IS_SERVERLESS) {
    runtime.bootstrapSummaryCache = {
      value: structuredClone(summary),
      expiresAt: Date.now() + PUBLIC_SLICE_CACHE_TTL_MS,
    };
  }
  return structuredClone(summary);
}

async function syncCollectionById<T extends { id: string }>(
  db: Db,
  collectionName: string,
  prevItems: T[],
  nextItems: T[]
): Promise<void> {
  const collection = db.collection<T>(collectionName);
  const prevMap = new Map(prevItems.map((item) => [item.id, JSON.stringify(item)]));
  const nextIds = new Set(nextItems.map((item) => item.id));

  const removedIds = prevItems.filter((item) => !nextIds.has(item.id)).map((item) => item.id);
  const changedOrNew = nextItems.filter((item) => prevMap.get(item.id) !== JSON.stringify(item));

  if (removedIds.length > 0) {
    await collection.deleteMany({ id: { $in: removedIds } } as never);
  }
  if (changedOrNew.length > 0) {
    await collection.bulkWrite(
      changedOrNew.map((doc) => ({
        replaceOne: {
          filter: { id: doc.id } as never,
          replacement: doc,
          upsert: true,
        },
      })),
      { ordered: false }
    );
  }
}

async function persistVaultCollectionsToMongo(
  mongoDb: Db,
  current: VaultState,
  next: VaultState
): Promise<void> {
  const configChanged = JSON.stringify(current.fundConfig) !== JSON.stringify(next.fundConfig);
  await Promise.all([
    syncCollectionById(mongoDb, 'users', current.users, next.users),
    configChanged
      ? mongoDb
          .collection('fundConfig')
          .replaceOne(
            { id: 'default-config' },
            { ...next.fundConfig, schemaInitVersion: SCHEMA_INIT_VERSION },
            { upsert: true }
          )
      : Promise.resolve(),
    syncCollectionById(mongoDb, 'contributions', current.contributions, next.contributions),
    syncCollectionById(mongoDb, 'loans', current.loans, next.loans),
    syncCollectionById(mongoDb, 'halalProjects', current.halalProjects, next.halalProjects),
    syncCollectionById(
      mongoDb,
      'emailNotifications',
      current.emailNotifications,
      next.emailNotifications
    ),
    syncCollectionById(mongoDb, 'auditLogs', current.auditLogs, next.auditLogs),
    syncCollectionById(
      mongoDb,
      'decisionPolls',
      current.decisionPolls || [],
      next.decisionPolls || []
    ),
    syncCollectionById(mongoDb, 'meetings', current.meetings || [], next.meetings || []),
    syncCollectionById(mongoDb, 'notices', current.notices || [], next.notices || []),
    syncCollectionById(
      mongoDb,
      'profileChangeRequests',
      current.profileChangeRequests || [],
      next.profileChangeRequests || []
    ),
    syncCollectionById(
      mongoDb,
      'passwordResetRequests',
      current.passwordResetRequests || [],
      next.passwordResetRequests || []
    ),
    syncCollectionById(mongoDb, 'emailQueue', current.emailQueue || [], next.emailQueue || []),
    syncCollectionById(mongoDb, 'faqs', current.faqs || [], next.faqs || []),
    syncCollectionById(
      mongoDb,
      'preApprovedPhones',
      current.preApprovedPhones || [],
      next.preApprovedPhones || []
    ),
    syncCollectionById(
      mongoDb,
      'usedActivationOtps',
      current.usedActivationOtps || [],
      next.usedActivationOtps || []
    ),
    syncCollectionById(mongoDb, 'fcmTokens', current.fcmTokens || [], next.fcmTokens || []),
    syncCollectionById(
      mongoDb,
      'committeeTerms',
      current.committeeTerms || [],
      next.committeeTerms || []
    ),
    syncCollectionById(
      mongoDb,
      'p2pAssignments',
      current.p2pAssignments || [],
      next.p2pAssignments || []
    ),
    syncCollectionById(
      mongoDb,
      'monthlyPaymentOrderBatches',
      current.monthlyPaymentOrderBatches || [],
      next.monthlyPaymentOrderBatches || []
    ),
  ]);
}

export async function updateVaultState(
  mutator: (state: VaultState) => VaultState | Promise<VaultState>
): Promise<VaultState> {
  let addedNotifications: EmailNotification[] = [];
  const run = async (): Promise<VaultState> => {
    let current = await loadVaultState({ bypassCache: true });
    let next = await mutator(structuredClone(current));

    const parsedUri = parseMongoUri(process.env.MONGODB_URI);
    if (!runtime.mongoDb && parsedUri.uri) {
      await initDatabase({ forceRetry: true, forWrite: true });
    }

    if (runtime.mongoDb) {
      try {
        await persistVaultCollectionsToMongo(runtime.mongoDb, current, next);
      } catch (err) {
        if (!isMongoConnectionError(err)) {
          throw err;
        }
        console.warn(
          `[DB] MongoDB write failed with connection error (${extractSafeErrorCode(err)}); reconnecting and re-applying mutation once.`
        );
        await resetMongoConnection(err);
        await initDatabase({ forceRetry: true, forWrite: true });
        if (!runtime.mongoDb) {
          throw new Error(
            `MongoDB Atlas connection lost during save (${runtime.connectionErrorCode || 'connection_failed'}).`
          );
        }
        current = await fetchVaultStateFromMongo(runtime.mongoDb);
        next = await mutator(structuredClone(current));
        await persistVaultCollectionsToMongo(runtime.mongoDb, current, next);
      }
      hydrateReadCachesFromState(next);
    } else if (parsedUri.uri) {
      throw new Error(
        `MongoDB Atlas is configured but unavailable (${runtime.connectionErrorCode || runtime.storageReason}). Changes were not saved locally to avoid desynchronization.`
      );
    } else {
      invalidateReadCaches();
      writeLocalVault(next);
    }

    if (runtime.notificationsCommitHook && (next.fcmTokens?.length || 0) > 0) {
      const prevNotifIds = new Set((current.emailNotifications || []).map((n) => n.id));
      addedNotifications = (next.emailNotifications || []).filter(
        (n) => !prevNotifIds.has(n.id)
      );
    }

    return next;
  };

  const result = runtime.vaultWriteQueue.then(run, run);
  runtime.vaultWriteQueue = result.then(
    () => undefined,
    () => undefined
  );
  const next = await result;

  if (runtime.notificationsCommitHook && addedNotifications.length > 0) {
    try {
      await Promise.race([
        runtime.notificationsCommitHook(addedNotifications, structuredClone(next)),
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ]);
    } catch (err) {
      console.warn('[FCM] Post-commit notification push hook failed:', err);
    }
  }

  return next;
}

function pruneInMemoryRevokedTokens(nowMs: number): void {
  for (const [id, expMs] of runtime.revokedTokenIds.entries()) {
    if (!Number.isFinite(expMs) || expMs <= nowMs) {
      runtime.revokedTokenIds.delete(id);
    }
  }
}

async function ensureRevokedTokenIndexes(mongoDb: Db): Promise<void> {
  if (runtime.revokedTokenIndexesReady) return;
  runtime.revokedTokenIndexesReady = true;
  await Promise.allSettled([
    mongoDb.collection('revokedTokens').createIndex({ id: 1 }, { unique: true }),
    mongoDb.collection('revokedTokens').createIndex({ expiresAt: 1 }),
  ]);
}

/** Persist revoked JWT identifiers so signed-out sessions cannot be replayed across instances. */
export async function revokeSessionTokens(
  entries: Array<{ id: string; userId?: string; expiresAt: string }>
): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  pruneInMemoryRevokedTokens(nowMs);

  const normalized: RevokedTokenRecord[] = [];
  const seen = new Set<string>();
  for (const raw of entries) {
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id || seen.has(id)) continue;
    const expMs = Date.parse(raw.expiresAt);
    const validExpMs =
      Number.isFinite(expMs) && expMs > nowMs ? expMs : nowMs + 7 * 24 * 60 * 60 * 1000;
    seen.add(id);
    runtime.revokedTokenIds.set(id, validExpMs);
    normalized.push({
      id,
      ...(raw.userId ? { userId: raw.userId } : {}),
      revokedAt: nowIso,
      expiresAt: new Date(validExpMs).toISOString(),
    });
  }

  if (normalized.length === 0) return;

  await initDatabase();
  const mongoDb = runtime.mongoDb;
  if (mongoDb) {
    await ensureRevokedTokenIndexes(mongoDb);
    const col = mongoDb.collection<RevokedTokenRecord>('revokedTokens');
    await col.bulkWrite(
      normalized.map((doc) => ({
        replaceOne: {
          filter: { id: doc.id },
          replacement: doc,
          upsert: true,
        },
      })),
      { ordered: false }
    );
    // Best-effort cleanup of already-expired revocation tombstones
    void col.deleteMany({ expiresAt: { $lt: nowIso } }).catch(() => undefined);
    return;
  }

  // Local encrypted vault mode: serialize write onto vaultWriteQueue so it never races with updateVaultState
  const persistLocal = async (): Promise<void> => {
    const state = readLocalVault();
    const byId = new Map<string, RevokedTokenRecord>();
    for (const existing of state.revokedTokens || []) {
      const expMs = Date.parse(existing.expiresAt);
      if (existing.id && Number.isFinite(expMs) && expMs > nowMs) {
        byId.set(existing.id, existing);
      }
    }
    for (const item of normalized) {
      byId.set(item.id, item);
    }
    state.revokedTokens = Array.from(byId.values());
    writeLocalVault(state);
  };

  const queued = runtime.vaultWriteQueue.then(persistLocal, persistLocal);
  runtime.vaultWriteQueue = queued.then(
    () => undefined,
    () => undefined
  );
  await queued;
}

/** Check which of the given token IDs have been revoked (checks memory + persistent store). */
export async function findRevokedTokenIds(tokenIds: string[]): Promise<Set<string>> {
  const revoked = new Set<string>();
  if (tokenIds.length === 0) return revoked;

  const nowMs = Date.now();
  pruneInMemoryRevokedTokens(nowMs);

  const unchecked: string[] = [];
  for (const rawId of tokenIds) {
    const id = rawId.trim();
    if (!id) continue;
    const memExp = runtime.revokedTokenIds.get(id);
    if (memExp !== undefined && memExp > nowMs) {
      revoked.add(id);
    } else if (!unchecked.includes(id)) {
      unchecked.push(id);
    }
  }

  if (unchecked.length === 0) return revoked;

  try {
    await initDatabase();
    const mongoDb = runtime.mongoDb;
    if (mongoDb) {
      const docs = await mongoDb
        .collection<RevokedTokenRecord>('revokedTokens')
        .find({ id: { $in: unchecked } }, { projection: { _id: 0, id: 1, expiresAt: 1 } })
        .toArray();
      for (const doc of docs) {
        const expMs = Date.parse(doc.expiresAt);
        if (doc.id && Number.isFinite(expMs) && expMs > nowMs) {
          runtime.revokedTokenIds.set(doc.id, expMs);
          revoked.add(doc.id);
        }
      }
      return revoked;
    }

    const state = readLocalVault();
    const uncheckedSet = new Set(unchecked);
    for (const entry of state.revokedTokens || []) {
      if (!entry.id || !uncheckedSet.has(entry.id)) continue;
      const expMs = Date.parse(entry.expiresAt);
      if (Number.isFinite(expMs) && expMs > nowMs) {
        runtime.revokedTokenIds.set(entry.id, expMs);
        revoked.add(entry.id);
      }
    }
  } catch (err) {
    console.warn('[Auth] Revocation lookup error (falling back to in-memory revocation set):', err);
  }

  return revoked;
}

