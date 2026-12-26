import type {
  AdminSystemStatus,
  AiRewriteContext,
  AiRewriteResult,
  AiRewriteTone,
  AuditLogEntry,
  CentralAccountConfig,
  CommitteesOverviewPayload,
  CommitteeKey,
  ConstitutionDocumentInfo,
  Contribution,
  ContributionRateReviewDecision,
  ContributionRateReviewRecord,
  CoopMeeting,
  CoopNotice,
  CoopRegisterLoansResponse,
  CoopRegisterSavingsResponse,
  DashboardOverview,
  DecisionPoll,
  DigitalAgreementRecord,
  EligibilityCheck,
  EmailNotification,
  EmailQueueCategory,
  EmailQueueStats,
  EmailQueueStatus,
  EmailTemplateCollection,
  EmailTemplateFormat,
  EmailTemplateKey,
  FaqCategory,
  FaqItem,
  FcmPushPlatform,
  FundConfig,
  FundSourceAllocationBreakdown,
  FundSourceKey,
  HalalProject,
  LoanRequest,
  LoanUrgencyLevel,
  MaritalStatus,
  MediaSyncReport,
  MemberGender,
  MemberPrimaryBankInfo,
  MemberPublicProfile,
  MemberSocialMedia,
  MemberSummary,
  MobileMemberOverviewIconsConfig,
  MonthlyLiquidityPlanSummary,
  MonthlyPaymentOrdersReport,
  MonthlySheetData,
  NomineeInfo,
  NoticePriority,
  NotificationPreferences,
  P2pAssigneePaymentDetails,
  P2pAssigneeResponseStatus,
  P2pAssignmentPaymentType,
  P2pAssignmentStatus,
  P2pMemberDuesSummary,
  P2pPaymentAssignment,
  P2pTargetLoanOption,
  PasswordResetRequest,
  PreApprovedPhoneRecord,
  ProfileChangePayload,
  ProfileChangeRequest,
  PublicUser,
  PushNotificationStatusResponse,
  PushTestResponse,
  ReceiptAiExtraction,
  RegisteredDeviceSummary,
  SessionRole,
  SettlementChannel,
  SignedLoanApplicationDocument,
  StructuredBdAddress,
  UploadDocumentCategory,
  UserRole,
  UserStatus,
} from '../../types/cooperative.ts';


type TotpChallengeHandler = (message: string) => Promise<string | null>;
let totpChallengeHandler: TotpChallengeHandler | null = null;

export function registerTotpChallengeHandler(handler: TotpChallengeHandler | null): void {
  totpChallengeHandler = handler;
}

function getClientLocaleHeader(): 'en' | 'bn' {
  if (typeof window === 'undefined') return 'bn';
  try {
    const saved = window.localStorage.getItem('amanah_locale');
    if (saved === 'bn' || saved === 'en') return saved;
  } catch {
    // ignore storage access errors
  }
  return document.documentElement?.lang === 'en' ? 'en' : 'bn';
}

export const SESSION_TOKEN_STORAGE_KEY = 'amanah_session_token_v1';
export const LOGOUT_MARKER_STORAGE_KEY = 'amanah_session_logged_out_v1';
export const AUTH_BROADCAST_CHANNEL = 'amanah_auth_channel';
const GOOGLE_ONBOARDING_KEY = 'amanah_google_onboarding';
let memorySessionToken: string | null = null;
let sessionTokenEpoch = 0;
let activeRoleSwitchCount = 0;
let lastRoleSwitchCompletedAt = 0;
let roleSwitchBarrierResolve: (() => void) | null = null;
let roleSwitchBarrierPromise: Promise<void> | null = null;
let pendingSessionCheck: Promise<boolean> | null = null;

export function isRoleSwitchTransitionActive(): boolean {
  if (activeRoleSwitchCount > 0) return true;
  return lastRoleSwitchCompletedAt > 0 && Date.now() - lastRoleSwitchCompletedAt < ROLE_SWITCH_GRACE_MS;
}

export function beginRoleSwitchTransition(): void {
  activeRoleSwitchCount += 1;
  if (!roleSwitchBarrierPromise) {
    roleSwitchBarrierPromise = new Promise<void>((resolve) => {
      roleSwitchBarrierResolve = resolve;
    });
  }
}

export function endRoleSwitchTransition(markCompleted: boolean): void {
  activeRoleSwitchCount = Math.max(0, activeRoleSwitchCount - 1);
  if (markCompleted) {
    lastRoleSwitchCompletedAt = Date.now();
  }
  if (activeRoleSwitchCount === 0 && roleSwitchBarrierResolve) {
    const resolve = roleSwitchBarrierResolve;
    roleSwitchBarrierResolve = null;
    roleSwitchBarrierPromise = null;
    resolve();
  }
}

export function getClientSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  // Read localStorage first so cross-tab logins/logouts take precedence over per-tab sessionStorage.
  let localStorageReadable = false;
  try {
    const fromLocal = window.localStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    localStorageReadable = true;
    if (fromLocal && fromLocal.trim()) {
      const clean = fromLocal.trim();
      memorySessionToken = clean;
      try {
        window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
      } catch {
        // ignore storage errors
      }
      return memorySessionToken;
    }
    // If localStorage explicitly records a logout (or cleared token across tabs),
    // never resurrect a stale token lingering in per-tab sessionStorage or memory.
    const loggedOutMarker = window.localStorage.getItem(LOGOUT_MARKER_STORAGE_KEY);
    if (loggedOutMarker) {
      memorySessionToken = null;
      try {
        window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      return null;
    }
  } catch {
    // localStorage unavailable (e.g., third-party iframe restriction) — fall through to sessionStorage
  }
  if (!localStorageReadable) {
    try {
      const fromSession = window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
      if (fromSession && fromSession.trim()) {
        memorySessionToken = fromSession.trim();
        return memorySessionToken;
      }
    } catch {
      // ignore storage errors
    }
    return memorySessionToken;
  }
  // localStorage is readable and has no session token and no logout marker:
  // allow sessionStorage/memory fallback only when localStorage write was unavailable (quota),
  // otherwise keep consistent with empty storage.
  try {
    const fromSession = window.sessionStorage.getItem(SESSION_TOKEN_STORAGE_KEY);
    if (fromSession && fromSession.trim()) {
      memorySessionToken = fromSession.trim();
      return memorySessionToken;
    }
  } catch {
    // ignore storage errors
  }
  return memorySessionToken;
}

export function syncClientSessionTokenFromStorage(token: string | null): void {
  if (typeof window === 'undefined') return;
  const clean = token && token.trim() ? token.trim() : null;
  if (clean !== memorySessionToken) {
    sessionTokenEpoch += 1;
  }
  memorySessionToken = clean;
  try {
    if (clean) {
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(GOOGLE_ONBOARDING_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function setClientSessionToken(token: string | null): void {
  if (typeof window === 'undefined') return;
  const clean = token && token.trim() ? token.trim() : null;
  if (clean !== memorySessionToken) {
    sessionTokenEpoch += 1;
  }
  memorySessionToken = clean;
  try {
    if (clean) {
      window.sessionStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
    } else {
      window.sessionStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.sessionStorage.removeItem(GOOGLE_ONBOARDING_KEY);
    }
  } catch {
    // ignore storage errors
  }
  try {
    if (clean) {
      window.localStorage.removeItem(LOGOUT_MARKER_STORAGE_KEY);
      window.localStorage.setItem(SESSION_TOKEN_STORAGE_KEY, clean);
    } else {
      window.localStorage.removeItem(SESSION_TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(GOOGLE_ONBOARDING_KEY);
      window.localStorage.setItem(LOGOUT_MARKER_STORAGE_KEY, String(Date.now()));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearClientSessionToken(): void {
  setClientSessionToken(null);
}

const API_REQUEST_TIMEOUT_MS = 20_000;
export const ROLE_SWITCH_TIMEOUT_MS = 45_000;
const ROLE_SWITCH_GRACE_MS = 5_000;
const SESSION_CONFIRM_TIMEOUT_MS = 15_000;

function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): { promise: Promise<Response>; cancel: () => void } {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  const promise = fetch(url, {
    ...init,
    signal: controller.signal,
  }).finally(() => {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  });

  return {
    promise,
    cancel: () => controller.abort(),
  };
}

export async function probeSessionUserWithoutLogout(): Promise<{
  status: number;
  user: PublicUser | null;
}> {
  if (typeof window === 'undefined') return { status: 0, user: null };
  try {
    const activeToken = getClientSessionToken();
    const { promise } = fetchWithTimeout(
      '/api/auth/me',
      {
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'x-amanah-locale': getClientLocaleHeader(),
          ...(activeToken ? { 'X-Amanah-Session': activeToken } : {}),
        },
      },
      SESSION_CONFIRM_TIMEOUT_MS
    );
    const res = await promise;
    if (res.ok) {
      const data = (await res.json()) as { user?: PublicUser };
      return { status: res.status, user: data?.user || null };
    }
    return { status: res.status, user: null };
  } catch {
    return { status: 0, user: null };
  }
}

async function confirmSessionInvalidOnServer(
  tokenUsedForRequest: string | null,
  epochUsedForRequest: number
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (pendingSessionCheck) return pendingSessionCheck;

  pendingSessionCheck = (async () => {
    try {
      // Wait for any active role switch to finish so we never evaluate a token that is mid-rotation.
      if (roleSwitchBarrierPromise) {
        await roleSwitchBarrierPromise;
      }
      if (
        isRoleSwitchTransitionActive() ||
        epochUsedForRequest !== sessionTokenEpoch ||
        getClientSessionToken() !== tokenUsedForRequest
      ) {
        return false;
      }
      const activeToken = getClientSessionToken();
      const { promise } = fetchWithTimeout(
        '/api/auth/me',
        {
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'x-amanah-locale': getClientLocaleHeader(),
            ...(activeToken ? { 'X-Amanah-Session': activeToken } : {}),
          },
        },
        SESSION_CONFIRM_TIMEOUT_MS
      );
      const res = await promise;
      // Only confirm unauthorized when /api/auth/me explicitly returns 401
      // and no fresh login or role switch swapped the token while verifying.
      return (
        res.status === 401 &&
        !isRoleSwitchTransitionActive() &&
        epochUsedForRequest === sessionTokenEpoch &&
        getClientSessionToken() === tokenUsedForRequest
      );
    } catch {
      // Network/transient failure must never log out a live session
      return false;
    } finally {
      pendingSessionCheck = null;
    }
  })();

  return pendingSessionCheck;
}

export async function apiRequest<T>(
  path: string,
  init?: RequestInit,
  hasRetriedTotp = false,
  timeoutMs: number = API_REQUEST_TIMEOUT_MS
): Promise<T> {
  const sessionToken = getClientSessionToken();
  const tokenUsedForRequest = sessionToken;
  const epochUsedForRequest = sessionTokenEpoch;
  let res: Response;
  try {
    const { promise } = fetchWithTimeout(
      path,
      {
        credentials: 'include',
        cache: 'no-store',
        ...init,
        headers: {
          'Content-Type': 'application/json',
          'x-amanah-locale': getClientLocaleHeader(),
          ...(sessionToken ? { 'X-Amanah-Session': sessionToken } : {}),
          ...(init?.headers || {}),
        },
      },
      timeoutMs
    );
    res = await promise;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && !init?.signal?.aborted) {
      const timeoutErr = new Error('Request timed out. Please check your connection and try again.') as Error & {
        code?: string;
        status?: number;
      };
      timeoutErr.code = 'REQUEST_TIMEOUT';
      timeoutErr.status = 408;
      throw timeoutErr;
    }
    throw err;
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code = '';
    try {
      const data = (await res.json()) as { error?: string; code?: string };
      if (data?.error) message = data.error;
      if (data?.code) code = data.code;
    } catch {
      // ignore non-json
    }

    if (res.status === 403 && code === 'TOTP_REQUIRED' && !hasRetriedTotp && totpChallengeHandler) {
      const totpCode = await totpChallengeHandler(message);
      if (!totpCode) {
        throw new Error('Two-factor authentication cancelled.');
      }
      return apiRequest<T>(
        path,
        {
          ...init,
          headers: {
            ...(init?.headers || {}),
            'X-TOTP-Code': totpCode,
          },
        },
        true,
        timeoutMs
      );
    }

    const isWorkspaceOAuthRoute = path.startsWith('/api/workspace/');
    const isRoleSwitchRoute = path === '/api/auth/switch-role';
    if (
      res.status === 401 &&
      typeof window !== 'undefined' &&
      !isWorkspaceOAuthRoute &&
      !isRoleSwitchRoute &&
      path !== '/api/auth/login' &&
      path !== '/api/auth/google' &&
      path !== '/api/auth/activate-membership' &&
      path !== '/api/auth/pin-login' &&
      path !== '/api/auth/register' &&
      path !== '/api/auth/logout'
    ) {
      const currentToken = getClientSessionToken();
      const staleTokenResponse =
        epochUsedForRequest !== sessionTokenEpoch || currentToken !== tokenUsedForRequest;
      if (!staleTokenResponse && !isRoleSwitchTransitionActive()) {
        if (path === '/api/auth/me') {
          clearClientSessionToken();
        } else {
          const confirmedInvalid = await confirmSessionInvalidOnServer(
            tokenUsedForRequest,
            epochUsedForRequest
          );
          if (
            confirmedInvalid &&
            !isRoleSwitchTransitionActive() &&
            epochUsedForRequest === sessionTokenEpoch &&
            getClientSessionToken() === tokenUsedForRequest
          ) {
            clearClientSessionToken();
            window.dispatchEvent(new CustomEvent('amanah:unauthorized'));
          }
        }
      }
    }

    const errObj = new Error(message) as Error & { code?: string; status?: number };
    errObj.status = res.status;
    if (code) errObj.code = code;
    throw errObj;
  }

  return (await res.json()) as T;
}

