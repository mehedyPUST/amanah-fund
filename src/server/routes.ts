import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { type Response, Router } from 'express';
import QRCode from 'qrcode';
import type {
  AccountsCommitteeDecision,
  AccountsDisbursementRecord,
  AiRewriteContext,
  AiRewriteTone,
  CentralAccountConfig,
  CommitteeKey,
  Contribution,
  FundSourceAllocationBreakdown,
  FundSourceKey,
  SettlementChannel,
  ContributionRateReviewDecision,
  ContributionRateReviewRecord,
  CoopMeeting,
  CoopNotice,
  DecisionPoll,
  MeetingAudience,
  MeetingMinutesEntry,
  PollAudience,
  PollBallotMode,
  EmailTemplateCollection,
  FaqCategory,
  FaqItem,
  FundConfig,
  HalalProject,
  InstallmentItem,
  InstallmentSubmissionEntry,
  LoanRequest,
  LoanUrgencyLevel,
  LoanVote,
  MaritalStatus,
  MediaSyncReport,
  MemberGender,
  MemberPrimaryBankInfo,
  MemberSocialMedia,
  MobileMemberOverviewIconsConfig,
  MonthlyPaymentOrderBatch,
  NoticePriority,
  NotificationPreferences,
  P2pAssigneePaymentDetails,
  P2pAssigneeResponseStatus,
  P2pAssignmentPaymentType,
  P2pPaymentAssignment,
  PreApprovedPhoneRecord,
  ProfileChangePayload,
  ProfileChangeRequest,
  ProfitDistributionAllocation,
  ProfitDistributionRecord,
  PublicUser,
  RegisteredDeviceSummary,
  SessionRole,
  ShuraCommitteeReviewEntry,
  StructuredBdAddress,
  UploadDocumentCategory,
  UserRegistrationDetails,
  UserRole,
  UserStatus,
} from '../types/cooperative.ts';
import { extractBdDistrict, formatBdAddress } from '../utils/bangladeshLocations.ts';
import { sanitizeCentralAccountConfig } from '../utils/centralAccount.ts';
import {
  applyMonthlyContributionRateChange,
  computeContributionRateReviewStatus,
  isValidYearMonth,
  normalizeContributionRateReviews,
  normalizeContributionScheduleEntries,
  resolveContributionReviewIntervalMonths,
  resolveMonthlyContributionTarget,
  shiftYearMonth,
} from '../utils/contributionSchedule.ts';
import {
  buildContentDispositionHeader,
  buildSemanticDownloadFileName,
} from '../utils/fileNames.ts';
import {
  computeInstallmentDueDate,
  formatBillingMonth,
  getDhakaCurrentYearMonth,
  getDhakaTodayYmd,
  round2,
} from '../utils/format.ts';
import {
  isStrictGmailAddress,
  isValidEmailSyntax,
  normalizeEmail,
  validateOptionalSecondaryEmail,
} from '../utils/emailValidation.ts';
import { containsBanglaScript, isValidBanglaName } from '../utils/inputLanguage.ts';
import { sanitizeMobileMemberOverviewIcons } from '../utils/mobileOverviewTiles.ts';
import {
  buildLegacyMinutesSummaryFromEntries,
  canUserFinalizeMeetingMinutes,
  canUserViewMeeting,
  canUserWriteMeetingMinutes,
  getAllowedMeetingAudiences,
  getDefaultMeetingAudience,
  isMeetingAudienceAllowed,
} from '../utils/meetings.ts';
import { buildMonthlyPaymentOrdersReport } from '../utils/monthlyPaymentOrders.ts';
import { validateStrongPassword } from '../utils/passwordStrength.ts';
import {
  type P2pAllocationRequestItem,
  allocateContributionAmountFifo,
  allocateInstallmentAmountFifo,
  computeMemberP2pDuesSummary,
  computeTargetLoanP2pFundingSummary,
  getInstallmentPendingAmount,
  getInstallmentRemainingDueBeforeP2p,
  getMemberOpenP2pAssignedByInstallment,
  getMemberOpenP2pAssignedByMonth,
  resolveRelevantBillingMonth,
  validateP2pAssignmentAllocations,
} from '../utils/p2pDues.ts';
import { normalizeBdMobile, parseMultipleBdMobiles } from '../utils/phoneWhitelist.ts';
import {
  isContributionOnOrAfterProjectStart,
  resolveProjectStartDate,
} from '../utils/projectDates.ts';
import {
  isAdminOnlyUser,
  isSessionRole,
  isUserRole,
  normalizeUserRoles,
  resolveAvailableSessionRoles,
  resolveEffectiveActiveSessionRole,
  resolveEffectiveSessionRole,
  sanitizeRoleArray,
  sessionRoleToBaseRole,
  userHasRole,
} from '../utils/roles.ts';
import {
  buildDigitalAgreementRecord,
  decryptActivationOtpForEmailDelivery,
  decryptAdminActivationView,
  generateNextAdminCreatedMemberId,
  generateNextAmanahMemberId,
  issueMemberActivationInState,
  normalizeMemberIdInput,
  verifyMemberActivationInState,
} from './activationService.ts';
import {
  type AuthenticatedRequest,
  clearAuthCookie,
  DEFAULT_NOTIFICATION_PREFERENCES,
  enforceCsrfProtection,
  requireAuth,
  requireRole,
  resolveOptionalAuthUser,
  revokeRequestSessions,
  sanitizeUser,
  setAuthCookie,
  signActivationChallengeToken,
  signAuthToken,
  verifyActivationChallengeToken,
} from './auth.ts';
import {
  appendAuditLog,
  applyOverdueChecksToState,
  archiveAndRenewCommitteeTermInState,
  buildCommitteesOverview,
  buildDashboardOverview,
  buildGoogleSheetsBlueprint,
  buildMemberPublicProfile,
  buildMemberSummaries,
  buildMonthlySheetData,
  canUserViewPoll,
  canUserVoteOnPoll,
  computeRequiredApprovals,
  createCommitteeTermInState,
  escapeCsvCell,
  evaluateLoanEligibility,
  updateCommitteeTermInState,
  extractGoogleSpreadsheetId,
  extractPreviousProfileValues,
  extractUserCanonicalMobile,
  filterNotificationsForViewer,
  hydrateContributionForViewer,
  hydrateDecisionPollForViewer,
  hydrateHalalProjectForViewer,
  hydrateLoanForViewer,
  hydrateProfileChangeRequestsForViewer,
  isCanonicalMobileAlreadyRegistered,
  isSafeUploadedUrl,
  queueEmailNotification,
  removeCommitteeMemberInState,
  resolvePreApprovedPhonesWithJoinStatus,
  shouldNotifyMemberForPoll,
  validateAndNormalizeNominees,
  verifyDigitalAgreementByToken,
} from './cooperativeService.ts';
import {
  computeSha256Hash,
  decryptSensitiveObject,
  encryptSensitiveObject,
  getEncryptionKeyStatus,
  maskReference,
} from './crypto.ts';
import {
  getStorageDiagnostic,
  loadFaqsOnly,
  loadFundConfigOnly,
  loadNoticesOnly,
  loadPreApprovedPhonesOnly,
  loadUserBootstrapSummary,
  loadDatabaseState,
  registerNotificationCommitHook,
  type StoredUser,
  type DatabaseState,
  updateDatabaseState,
} from './database.ts';
import {
  buildApplicantSignatureRecord,
  buildSignedLoanApplicationJson,
  canUserViewLoanDossier,
  computeLoanPriorityScore,
  computeSeparatedFundPools,
  countShuraApprovalsInRound,
  evaluateMonthlyCollectionPriorityPlan,
  extractApplicantProfileForDossier,
  generateUniqueLoanApplicationId,
  getEffectiveMemberCommitteeAccess,
  getMemberCommitteeAccess,
  normalizeFundingBreakdown,
  normalizeUrgencyLevel,
  sanitizeSignedLoanDocumentForViewer,
  type SecretAuthMethod,
  SHURA_REQUIRED_SIGNATURES,
  verifyMemberSecretCredential,
} from './loanWorkflowService.ts';
import {
  buildEmailTemplatePreview,
  getSmtpAuthCooldownStatus,
  getSmtpStatusSummary,
  isSmtpConfigured,
  sendEmail,
  sendMemberActivationCodesEmail,
  sendMemberCodeUpdatedEmail,
  sendMembershipActivatedConfirmationEmail,
  sendMonthlyPdfSummaryEmail,
  sendPasswordResetOtpEmail,
  sendRegistrationApprovedEmail,
  sendRegistrationPendingAdminEmail,
  sendTempPasswordEmail,
  sendTransactionSummaryEmail,
  type TransactionEmailSummaryInput,
} from './emailService.ts';
import {
  computeEmailQueueStats,
  processDueEmailQueue,
  retryAllFailedEmailQueueItems,
  retryEmailQueueItemNow,
  sanitizeQueueItemForMonitor,
} from './emailQueueService.ts';
import { sortFaqItems } from '../utils/faqDefaults.ts';
import { verifyPaymentReceiptImage } from './receiptVerificationService.ts';
import {
  getGroqModel,
  isGroqConfigured,
  rewriteCooperativeText,
} from './textRewriteService.ts';
import { createRateLimiter } from './rateLimit.ts';
import {
  IDENTITY_DOC_CATEGORIES,
  checkImageKitHealth,
  createImageKitClientUploadAuth,
  deleteImageKitFile,
  deleteImageKitFilesBatch,
  getImageKitConfig,
  getImageKitEnvDiagnostics,
  isImageKitUrl,
  listImageKitFilesInFolder,
  uploadToImageKit,
  validateAndDecodeUpload,
} from './mediaStorageService.ts';
import {
  generateMonthlyFundSummaryPdfBuffer,
  getPreviousMonthKey,
  isMonthlyPdfScheduleDue,
} from './monthlyReportService.ts';
import {
  broadcastRealtimeEvent,
  registerSseClient,
} from './realtimeService.ts';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from './totp.ts';
import {
  isValidFourDigitPin,
  registerDeviceOnUser,
  revokeDeviceOnUser,
  verifyRegisteredDevicePinLogin,
} from './deviceAuthService.ts';
import { DEFAULT_PROJECT_START_DATE, isValidIsoDateYmd } from '../utils/projectDates.ts';
import {
  isValidEmailTemplateKey,
  mergeEmailTemplateCollections,
} from '../utils/emailTemplates.ts';
import { normalizeSafeHttpUrl, stripCrlf } from '../utils/safeUrl.ts';
import {
  dispatchPushForNewNotifications,
  getFirebaseVapidPublicKey,
  getPublicFirebaseWebConfig,
  isPushServerConfigured,
  removeFcmDeviceTokenInState,
  sanitizeFcmPlatform,
  sendTestPushToUser,
  upsertFcmDeviceTokenInState,
} from './pushNotificationService.ts';
import {
  GoogleIdTokenError,
  verifyGoogleFirebaseIdToken,
} from './googleAuthVerify.ts';
import {
  applyMeetingRemindersToState,
  getMeetingAudienceLabel,
  isMeetingDueFor30MinReminder,
  resolveMeetingRecipients,
} from './meetingReminderService.ts';

registerNotificationCommitHook(dispatchPushForNewNotifications);

function dispatchTransactionEmails(items: TransactionEmailSummaryInput[]): void {
  if (items.length === 0) return;
  void loadDatabaseState()
    .then((state) => {
      const templateOverrides = state.fundConfig?.emailTemplates;
      return Promise.allSettled(
        items.map((item) => sendTransactionSummaryEmail(item, templateOverrides))
      );
    })
    .catch((err) => {
      console.warn('[EmailService] Background transaction summary dispatch error:', err);
    });
}

function extractGoogleBearerToken(req: AuthenticatedRequest): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function encodeBase64Url(input: string): string {
  return Buffer.from(input, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function nextLoanId(loans: LoanRequest[], year = getDhakaCurrentYearMonth().year): string {
  // Use qh- prefix so sequential IDs never collide with old demo seed ids (loan-2026-00x).
  const prefix = `qh-${year}-`;
  const legacyPrefix = `loan-${year}-`;
  const existingIds = new Set(loans.map((l) => l.id));
  let maxNum = loans.reduce((max, l) => {
    let seq = 0;
    if (l.id.startsWith(prefix)) seq = Number(l.id.slice(prefix.length));
    else if (l.id.startsWith(legacyPrefix)) seq = Number(l.id.slice(legacyPrefix.length));
    return Number.isFinite(seq) && seq > max ? seq : max;
  }, 0);
  let candidate = `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  while (existingIds.has(candidate)) {
    maxNum += 1;
    candidate = `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  }
  return candidate;
}

function sanitizeUserWithSessionRoles(
  state: DatabaseState,
  user: StoredUser,
  options?: {
    activeBaseRole?: UserRole;
    activeSessionRole?: SessionRole;
    sessionRoleLocked?: boolean;
  }
): PublicUser {
  const rawAccess = getMemberCommitteeAccess(state, user.id);
  const availableSessionRoles = resolveAvailableSessionRoles(user, rawAccess);
  const fallbackBaseRole = options?.activeBaseRole || user.role;
  const resolvedSessionRole = resolveEffectiveActiveSessionRole(
    availableSessionRoles,
    options?.activeSessionRole,
    fallbackBaseRole
  );
  const effectiveBaseRole =
    options?.activeSessionRole || options?.sessionRoleLocked
      ? sessionRoleToBaseRole(resolvedSessionRole)
      : resolveEffectiveSessionRole(
          normalizeUserRoles(user.role, user.roles),
          fallbackBaseRole,
          user.role
        );
  return sanitizeUser(user, effectiveBaseRole, {
    activeSessionRole: resolvedSessionRole,
    availableSessionRoles,
    sessionRoleLocked: Boolean(options?.sessionRoleLocked),
  });
}

function hasAccountsCommitteeAccess(
  state: DatabaseState,
  viewer: Pick<PublicUser, 'id' | 'role' | 'activeSessionRole' | 'sessionRoleLocked'>
): boolean {
  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  if (access.accountsMembers.length > 0) {
    return access.isAccountsMember;
  }
  return viewer.role === 'admin';
}

function hasCentralDepositVerifierAccess(
  state: DatabaseState,
  viewer: Pick<PublicUser, 'id' | 'role' | 'activeSessionRole' | 'sessionRoleLocked'>
): boolean {
  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  if (access.hasDesignatedSmsReceiver) {
    return access.isSmsReceiver;
  }
  return hasAccountsCommitteeAccess(state, viewer);
}

function resolveCentralDepositReviewers(state: DatabaseState): StoredUser[] {
  const access = getMemberCommitteeAccess(state, '');
  if (access.hasDesignatedSmsReceiver && access.smsReceiverSeat) {
    const smsReceiver = state.users.find(
      (u) => u.id === access.smsReceiverSeat!.memberId && u.status === 'active'
    );
    if (smsReceiver) {
      return [smsReceiver];
    }
  }
  const accountsUsers = access.accountsMembers
    .map((seat) => state.users.find((u) => u.id === seat.memberId && u.status === 'active'))
    .filter((u): u is StoredUser => Boolean(u));
  if (accountsUsers.length > 0) {
    return accountsUsers;
  }
  return state.users.filter((u) => userHasRole(u, 'admin') && u.status === 'active');
}

function hasGovernanceCommitteeAccess(
  state: DatabaseState,
  viewer: Pick<PublicUser, 'id' | 'role' | 'activeSessionRole' | 'sessionRoleLocked'>
): boolean {
  if (viewer.role === 'admin') return true;
  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  return access.isAccountsMember || access.isShuraMember;
}

async function requireGovernanceAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: () => void
): Promise<void> {
  const viewer = req.authUser;
  if (!viewer) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (viewer.role === 'admin') {
    next();
    return;
  }
  try {
    const state = await loadDatabaseState();
    if (hasGovernanceCommitteeAccess(state, viewer)) {
      next();
      return;
    }
    res.status(403).json({
      error:
        'Only seated Accounts/Shura Committee members or administrators can perform this governance action.',
    });
  } catch (err) {
    console.error('Governance access check error:', err);
    res.status(500).json({ error: 'Failed to verify governance committee access.' });
  }
}

function hasShuraCommitteeAccess(
  state: DatabaseState,
  viewer: Pick<PublicUser, 'id' | 'role' | 'activeSessionRole' | 'sessionRoleLocked'>
): boolean {
  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  return access.isShuraMember;
}

async function requireShuraAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: () => void
): Promise<void> {
  const viewer = req.authUser;
  if (!viewer) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  try {
    const state = await loadDatabaseState();
    if (hasShuraCommitteeAccess(state, viewer)) {
      next();
      return;
    }
    res.status(403).json({
      error: 'Only seated Shura Committee members can create decision polls.',
    });
  } catch (err) {
    console.error('Shura access check error:', err);
    res.status(500).json({ error: 'Failed to verify Shura Committee access.' });
  }
}

function resolveLoanPayoutInfo(
  state: DatabaseState,
  loan: LoanRequest
): {
  payoutChannel: 'bank' | 'mfs';
  provider: string;
  disbursementAccount: string;
  accountMasked: string;
} {
  let payoutChannel: 'bank' | 'mfs' = 'bank';
  let provider = '';
  let disbursementAccount = '';
  try {
    const dec = decryptSensitiveObject<{
      channel?: 'bank' | 'mfs';
      provider?: string;
      disbursementAccount?: string;
    }>(loan.encryptedSensitiveNotes);
    payoutChannel = dec.channel === 'mfs' ? 'mfs' : 'bank';
    provider = String(dec.provider || '').trim();
    disbursementAccount = String(dec.disbursementAccount || '').trim();
  } catch {
    provider = '';
  }
  const borrowerUser = state.users.find((u) => u.id === loan.borrowerId);
  let fallbackBank = '';
  let fallbackAccount = '';
  if (!disbursementAccount && borrowerUser?.encryptedRegistrationDetails) {
    try {
      const reg = decryptSensitiveObject<UserRegistrationDetails>(
        borrowerUser.encryptedRegistrationDetails
      );
      fallbackBank = reg.primaryBankInfo?.bankName || '';
      fallbackAccount = reg.primaryBankInfo?.accountNo || reg.mobile || '';
    } catch {
      // ignore
    }
  }
  const finalAccount = disbursementAccount || fallbackAccount;
  return {
    payoutChannel,
    provider: provider || fallbackBank || 'Personal Bank / MFS',
    disbursementAccount: finalAccount,
    accountMasked: finalAccount ? maskReference(finalAccount) : '',
  };
}

function hydrateP2pAssignmentForViewer(
  assignment: P2pPaymentAssignment,
  viewer: { id: string; role: UserRole },
  state: DatabaseState
): P2pPaymentAssignment {
  const canViewFull =
    assignment.payerUserId === viewer.id ||
    assignment.recipientUserId === viewer.id ||
    hasGovernanceCommitteeAccess(state, viewer);
  if (!canViewFull) {
    return {
      ...assignment,
      recipientAccountFull: undefined,
      assigneePaymentDetails: undefined,
    };
  }
  const targetLoan = state.loans.find((l) => l.id === assignment.targetLoanId);
  const payout = targetLoan ? resolveLoanPayoutInfo(state, targetLoan) : null;
  return {
    ...assignment,
    recipientProvider: assignment.recipientProvider || payout?.provider,
    recipientChannel: assignment.recipientChannel || payout?.payoutChannel,
    recipientAccountMasked: assignment.recipientAccountMasked || payout?.accountMasked,
    recipientAccountFull: payout?.disbursementAccount || undefined,
  };
}

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const roleSwitchRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 120,
  keyPrefix: 'role-switch',
  message: 'Too many role switch attempts. Please wait a moment and try again.',
});

const passwordResetRequestLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 6,
  keyPrefix: 'pwd-reset-req',
  message: 'Too many password reset requests. Please wait a few minutes and try again.',
});

const passwordResetVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'pwd-reset-verify',
  message: 'Too many OTP verification attempts. Please wait a few minutes and try again.',
});

const adminPasswordResetLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: 'admin-pwd-reset',
  message: 'Too many admin password reset actions. Please wait a few minutes and try again.',
});

const uploadRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  keyPrefix: 'upload',
  message: 'Upload limit temporarily reached. Please wait a moment before uploading again.',
});

const geminiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'gemini',
  message: 'AI receipt verification rate limit reached. Please wait a minute before scanning again.',
});

const groqAiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'groq-ai',
  message: 'AI assistant rate limit reached. Please wait a few seconds before trying again.',
});

const publicVerifyRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  keyPrefix: 'public-verify',
  message: 'Too many agreement verification requests. Please wait a minute and try again.',
});

async function assertStepUpTotp(req: AuthenticatedRequest, res: Response): Promise<boolean> {
  const viewer = req.authUser;
  if (!viewer) {
    res.status(401).json({ error: 'Authentication required.' });
    return false;
  }
  const state = await loadDatabaseState();
  const dbUser = state.users.find((u) => u.id === viewer.id);
  if (!dbUser || !dbUser.totpEnabled || !dbUser.encryptedTotpSecret) {
    return true;
  }

  const headerCode = req.headers['x-totp-code'];
  const code = String(
    (Array.isArray(headerCode) ? headerCode[0] : headerCode) || req.body?.totpCode || ''
  ).trim();
  if (!code) {
    res.status(403).json({
      error: 'Two-factor authentication code required for this privileged action.',
      code: 'TOTP_REQUIRED',
    });
    return false;
  }

  try {
    const { secret } = decryptSensitiveObject<{ secret: string }>(dbUser.encryptedTotpSecret);
    if (!verifyTotpCode(secret, code)) {
      res.status(403).json({
        error: 'Invalid or expired two-factor authentication code.',
        code: 'TOTP_REQUIRED',
      });
      return false;
    }
    return true;
  } catch {
    res.status(403).json({
      error: 'Unable to verify two-factor authentication secret.',
      code: 'TOTP_REQUIRED',
    });
    return false;
  }
}

async function loadAndSyncOverdueState(): Promise<DatabaseState> {
  const state = await loadDatabaseState();
  try {
    const preview = applyOverdueChecksToState(structuredClone(state));
    if (!preview.changed) {
      return state;
    }

    let newlyOverdue: Array<{ loanId: string; borrowerId: string; installmentNumber: number }> = [];
    const updated = await updateDatabaseState((draft) => {
      const res = applyOverdueChecksToState(draft);
      newlyOverdue = res.newlyOverdue;
      return draft;
    });

    if (newlyOverdue.length > 0) {
      broadcastRealtimeEvent('repayment:overdue', { count: newlyOverdue.length });
      broadcastRealtimeEvent('notification:created', { type: 'loan_repayment_notice' });
    }
    return updated;
  } catch (err) {
    console.error('Overdue installment sync skipped due to error:', err);
    return state;
  }
}

export async function syncOverdueInstallments(): Promise<number> {
  const state = await loadDatabaseState();
  const preview = applyOverdueChecksToState(structuredClone(state));
  if (!preview.changed) return 0;

  let newlyOverdue: Array<{ loanId: string; borrowerId: string; installmentNumber: number }> = [];
  await updateDatabaseState((draft) => {
    const res = applyOverdueChecksToState(draft);
    newlyOverdue = res.newlyOverdue;
    return draft;
  });

  if (newlyOverdue.length > 0) {
    broadcastRealtimeEvent('repayment:overdue', { count: newlyOverdue.length });
    broadcastRealtimeEvent('notification:created', { type: 'loan_repayment_notice' });
  }
  return newlyOverdue.length;
}

let meetingReminderSweepInFlight: Promise<{ meetingsNotified: number; notificationCount: number }> | null = null;
let lastMeetingReminderCheckMs = 0;

export async function runMeetingReminderSweep(
  nowMs = Date.now()
): Promise<{ meetingsNotified: number; notificationCount: number }> {
  if (meetingReminderSweepInFlight) {
    return meetingReminderSweepInFlight;
  }

  const run = async () => {
    const state = await loadDatabaseState();
    const hasDue = (state.meetings || []).some((m) => isMeetingDueFor30MinReminder(m, nowMs));
    if (!hasDue) {
      return { meetingsNotified: 0, notificationCount: 0 };
    }

    let sweepResult = { meetingsNotified: 0, notificationCount: 0, emails: [] as ReturnType<typeof applyMeetingRemindersToState>['emails'] };
    await updateDatabaseState((draft) => {
      sweepResult = applyMeetingRemindersToState(draft, nowMs);
      return draft;
    });

    if (sweepResult.meetingsNotified > 0) {
      broadcastRealtimeEvent('meeting:updated', {
        reminder30SentCount: sweepResult.meetingsNotified,
      });
      if (sweepResult.notificationCount > 0) {
        broadcastRealtimeEvent('notification:created', {
          type: 'meeting_scheduled',
          reminder30: true,
        });
      }
      if (sweepResult.emails.length > 0) {
        void Promise.allSettled(
          sweepResult.emails.map((email) =>
            sendEmail({
              to: email.to,
              subject: email.subject,
              text: email.text,
              html: email.html,
              category: 'general',
            })
          )
        ).catch((err) => {
          console.warn('[MeetingReminder] Background email dispatch error:', err);
        });
      }
    }

    return {
      meetingsNotified: sweepResult.meetingsNotified,
      notificationCount: sweepResult.notificationCount,
    };
  };

  meetingReminderSweepInFlight = run().finally(() => {
    meetingReminderSweepInFlight = null;
  });
  return meetingReminderSweepInFlight;
}

function maybeTriggerMeetingReminderSweep(loadedState?: { meetings?: CoopMeeting[] }): void {
  const now = Date.now();
  if (now - lastMeetingReminderCheckMs < 30 * 1000) return;
  if (
    loadedState &&
    !(loadedState.meetings || []).some((m) => isMeetingDueFor30MinReminder(m, now))
  ) {
    lastMeetingReminderCheckMs = now;
    return;
  }
  lastMeetingReminderCheckMs = now;
  void runMeetingReminderSweep(now).catch((err) => {
    console.warn('[MeetingReminder] Non-blocking sweep failed:', err);
  });
}

export const apiRouter = Router();

apiRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

apiRouter.use(enforceCsrfProtection);

// Real-time Server-Sent Events stream for live voting and treasury synchronization
apiRouter.get('/events', requireAuth, (req: AuthenticatedRequest, res) => {
  registerSseClient(req.authUser!.id, res);
});

// ---------------------------------------------------------------------------
// 1. Authentication (JWT + HttpOnly Cookie) & Step-Up 2FA (TOTP)
// ---------------------------------------------------------------------------

apiRouter.use('/auth', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

apiRouter.post('/auth/login', authRateLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    let state = await loadDatabaseState();
    if (state.users.length === 0) {
      state = await loadDatabaseState({ bypassCache: true });
    }
    if (state.users.length === 0) {
      res.status(401).json({
        error:
          'No member accounts exist yet. Use "Join Amanah" to register the first cooperative administrator account.',
      });
      return;
    }
    let user = state.users.find((u) => u.email.toLowerCase() === email);
    let passwordMatched =
      user && user.passwordHash ? await bcrypt.compare(password, user.passwordHash) : false;

    // Retry once against fresh storage in case a password reset just occurred on another worker
    if (!user || !passwordMatched) {
      const freshState = await loadDatabaseState({ bypassCache: true });
      const freshUser = freshState.users.find((u) => u.email.toLowerCase() === email);
      if (freshUser) {
        state = freshState;
        user = freshUser;
        passwordMatched = freshUser.passwordHash
          ? await bcrypt.compare(password, freshUser.passwordHash)
          : false;
      }
    }

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!user.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!passwordMatched) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status === 'pending_approval') {
      res.status(403).json({
        error:
          'Your membership application is awaiting administrator review. Once approved, your official Member ID and 6-digit Activation OTP will be emailed to you.',
      });
      return;
    }
    if (user.status === 'pending_activation') {
      const activationToken = signActivationChallengeToken(user);
      res.json({
        activationRequired: true,
        activationToken,
        applicant: {
          id: user.id,
          name: user.name,
          email: user.email,
          fundName: state.fundConfig.fundName,
        },
        message:
          'Your application has been approved. Enter your official Member ID and 6-digit Activation OTP to confirm your final agreement and activate your Amanah account.',
      });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Account is suspended. Contact an administrator.' });
      return;
    }

    const initialSanitized = sanitizeUserWithSessionRoles(state, user);
    const initialSessionRole = initialSanitized.activeSessionRole || 'member';
    const initialBaseRole = sessionRoleToBaseRole(initialSessionRole);
    const sanitized = sanitizeUserWithSessionRoles(state, user, {
      activeBaseRole: initialBaseRole,
      activeSessionRole: initialSessionRole,
      sessionRoleLocked: true,
    });
    const token = signAuthToken(user, initialBaseRole, initialSessionRole);
    setAuthCookie(req, res, token);

    res.json({ user: sanitized, sessionToken: token });

    void updateDatabaseState((draft) => {
      appendAuditLog(draft, {
        actor: sanitized,
        action: 'AUTH_LOGIN',
        resourceType: 'auth',
        resourceId: sanitized.id,
        summary: `${sanitized.name} (${sanitized.role}) signed in via HttpOnly JWT session`,
        payload: { email: sanitized.email, role: sanitized.role },
      });
      return draft;
    })
      .then(() => {
        broadcastRealtimeEvent('audit:updated', {
          action: 'AUTH_LOGIN',
          resourceType: 'auth',
          resourceId: sanitized.id,
        });
      })
      .catch((auditErr) => {
        console.warn('Background login audit write failed:', auditErr);
      });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication service failed.' });
  }
});

apiRouter.post('/auth/google', authRateLimiter, async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }

    const verified = await verifyGoogleFirebaseIdToken(idToken);

    let state = await loadDatabaseState();
    if (state.users.length === 0) {
      state = await loadDatabaseState({ bypassCache: true });
    }
    if (state.users.length === 0) {
      res.status(401).json({
        error:
          'No member accounts exist yet. Use "Join Amanah" to register the first cooperative administrator account.',
      });
      return;
    }

    let user = state.users.find((u) => (u.email || '').toLowerCase() === verified.email);
    if (!user) {
      const freshState = await loadDatabaseState({ bypassCache: true });
      const freshUser = freshState.users.find(
        (u) => (u.email || '').toLowerCase() === verified.email
      );
      if (freshUser) {
        state = freshState;
        user = freshUser;
      }
    }

    if (!user) {
      res.status(401).json({
        error:
          'No Amanah account is registered with this Gmail address. Please use your registered Gmail or apply via Join Amanah.',
      });
      return;
    }
    if (user.status === 'pending_approval') {
      res.status(403).json({
        error:
          'Your membership application is awaiting administrator review. Once approved, your official Member ID and 6-digit Activation OTP will be emailed to you.',
      });
      return;
    }
    if (user.status === 'pending_activation') {
      const activationToken = signActivationChallengeToken(user);
      res.json({
        activationRequired: true,
        activationToken,
        applicant: {
          id: user.id,
          name: user.name,
          email: user.email,
          fundName: state.fundConfig.fundName,
        },
        message:
          'Your application has been approved. Enter your official Member ID and 6-digit Activation OTP to confirm your final agreement and activate your Amanah account.',
      });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Account is suspended. Contact an administrator.' });
      return;
    }

    const initialSanitized = sanitizeUserWithSessionRoles(state, user);
    const initialSessionRole = initialSanitized.activeSessionRole || 'member';
    const initialBaseRole = sessionRoleToBaseRole(initialSessionRole);
    const sanitized = sanitizeUserWithSessionRoles(state, user, {
      activeBaseRole: initialBaseRole,
      activeSessionRole: initialSessionRole,
      sessionRoleLocked: true,
    });
    const token = signAuthToken(user, initialBaseRole, initialSessionRole);
    setAuthCookie(req, res, token);

    res.json({ user: sanitized, sessionToken: token });

    void updateDatabaseState((draft) => {
      appendAuditLog(draft, {
        actor: sanitized,
        action: 'AUTH_LOGIN',
        resourceType: 'auth',
        resourceId: sanitized.id,
        summary: `${sanitized.name} (${sanitized.role}) signed in via verified Google Sign-In`,
        payload: { email: sanitized.email, role: sanitized.role, authMethod: 'google' },
      });
      return draft;
    })
      .then(() => {
        broadcastRealtimeEvent('audit:updated', {
          action: 'AUTH_LOGIN',
          resourceType: 'auth',
          resourceId: sanitized.id,
        });
      })
      .catch((auditErr) => {
        console.warn('Background Google login audit write failed:', auditErr);
      });
  } catch (err) {
    if (err instanceof GoogleIdTokenError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    console.error('Google login error:', err);
    res.status(500).json({ error: 'Google authentication service failed.' });
  }
});

apiRouter.post('/auth/activate-membership', authRateLimiter, async (req, res) => {
  try {
    const activationToken = String(req.body?.activationToken || '').trim();
    const fallbackEmail = String(req.body?.email || '').trim().toLowerCase();
    const fallbackPassword = String(req.body?.password || '');
    const memberCode = String(req.body?.memberCode || '').trim();
    const otp = String(req.body?.otp || '').trim();
    const agreedToTerms = Boolean(req.body?.agreedToTerms);

    let targetUserId = '';
    if (activationToken) {
      const payload = verifyActivationChallengeToken(activationToken);
      if (!payload) {
        res.status(401).json({
          error: 'Your activation session expired. Please sign in with your email and password again.',
          code: 'ACTIVATION_SESSION_EXPIRED',
        });
        return;
      }
      targetUserId = payload.sub;
    } else if (fallbackEmail && fallbackPassword) {
      const currentState = await loadDatabaseState();
      const matched = currentState.users.find((u) => u.email.toLowerCase() === fallbackEmail);
      if (!matched || !matched.passwordHash || !bcrypt.compareSync(fallbackPassword, matched.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      targetUserId = matched.id;
    } else {
      res.status(401).json({
        error: 'Activation session token is required. Please sign in first.',
        code: 'ACTIVATION_SESSION_EXPIRED',
      });
      return;
    }

    let verificationOutcome: ReturnType<typeof verifyMemberActivationInState> | null = null;
    const nextState = await updateDatabaseState((draft) => {
      verificationOutcome = verifyMemberActivationInState(draft, {
        userId: targetUserId,
        memberCode,
        otp,
        agreedToTerms,
      });
      return draft;
    });

    if (!verificationOutcome) {
      res.status(500).json({ error: 'Activation verification could not be completed.' });
      return;
    }

    const result = verificationOutcome as ReturnType<typeof verifyMemberActivationInState>;
    if ('code' in result) {
      const statusCode =
        result.code === 'TOO_MANY_ATTEMPTS'
          ? 429
          : result.code === 'ACCOUNT_SUSPENDED' || result.code === 'AWAITING_ADMIN_APPROVAL'
            ? 403
            : 400;
      res.status(statusCode).json({ error: result.message, code: result.code });
      return;
    }

    const activatedUser = result.user;
    const activatedAt = result.activatedAt;
    const initialSanitized = sanitizeUserWithSessionRoles(nextState, activatedUser);
    const initialSessionRole = initialSanitized.activeSessionRole || 'member';
    const initialBaseRole = sessionRoleToBaseRole(initialSessionRole);
    const sanitized = sanitizeUserWithSessionRoles(nextState, activatedUser, {
      activeBaseRole: initialBaseRole,
      activeSessionRole: initialSessionRole,
      sessionRoleLocked: true,
    });
    const sessionToken = signAuthToken(activatedUser, initialBaseRole, initialSessionRole);
    setAuthCookie(req, res, sessionToken);

    let confirmationEmailSent = false;
    let confirmationEmailReason: string | undefined;
    try {
      const emailRes = await Promise.race([
        sendMembershipActivatedConfirmationEmail({
          to: activatedUser.email,
          memberName: activatedUser.name,
          memberCode: activatedUser.memberCode,
          adminName: activatedUser.activationMeta?.issuedByName || 'Amanah Administration',
          fundName: nextState.fundConfig.fundName,
          activatedAtIso: activatedAt,
          templateOverrides: nextState.fundConfig.emailTemplates,
        }),
        new Promise<{ sent: false; reason: string }>((resolve) =>
          setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
        ),
      ]);
      confirmationEmailSent = emailRes.sent;
      confirmationEmailReason = emailRes.reason;
    } catch (emailErr) {
      confirmationEmailSent = false;
      confirmationEmailReason =
        emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
      console.warn(
        '[EmailService] Final membership confirmation email failed safely:',
        confirmationEmailReason
      );
    }

    broadcastRealtimeEvent('members:updated', { userId: activatedUser.id });
    broadcastRealtimeEvent('notification:created', { type: 'signup_approved' });
    broadcastRealtimeEvent('audit:updated', {
      action: 'MEMBER_ACTIVATION_COMPLETED',
      resourceType: 'auth',
      resourceId: activatedUser.id,
    });

    res.json({
      activated: true,
      user: sanitized,
      sessionToken,
      activatedAt,
      confirmationEmailSent,
      confirmationEmailReason,
    });
  } catch (err) {
    console.error('Membership activation error:', err);
    res.status(500).json({ error: 'Failed to verify activation codes.' });
  }
});

const PASSWORD_RESET_OTP_EXPIRES_MINUTES = 15;
const PASSWORD_RESET_OTP_COOLDOWN_SECONDS = 60;
const PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5;

function hashPasswordResetOtp(otp: string, salt: string): string {
  return crypto.scryptSync(otp, salt, 32).toString('hex');
}

function verifyPasswordResetOtpHash(otp: string, salt: string, expectedHashHex: string): boolean {
  if (!salt || !expectedHashHex) return false;
  const actualBuf = Buffer.from(hashPasswordResetOtp(otp, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

apiRouter.post('/auth/forgot-password', passwordResetRequestLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);

    if (!email || !isValidEmailSyntax(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address.' });
      return;
    }

    const smtpReady = isSmtpConfigured();
    if (!smtpReady) {
      console.warn('[PasswordResetOTP] SMTP is not configured; skipping outbound OTP dispatch while returning uniform response.');
    }

    const uniformMessage =
      'If your email matches an approved member account, a 6-digit verification code (OTP) has been sent to your inbox. Please check your inbox and spam folder.';

    let dispatchTarget: {
      userId: string;
      email: string;
      name: string;
      memberCode: string;
      otp: string;
      fundName: string;
    } | null = null;
    let shouldSend = false;

    await updateDatabaseState((draft) => {
      if (!smtpReady) return draft;
      const target = draft.users.find((u) => u.email.toLowerCase() === email);
      if (!target || target.status !== 'active') return draft;

      const nowMs = Date.now();
      const existing = target.passwordResetOtp;
      if (existing?.issuedAt) {
        const issuedMs = Date.parse(existing.issuedAt);
        if (
          Number.isFinite(issuedMs) &&
          nowMs - issuedMs < PASSWORD_RESET_OTP_COOLDOWN_SECONDS * 1000
        ) {
          return draft;
        }
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = hashPasswordResetOtp(otp, salt);
      const issuedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(
        nowMs + PASSWORD_RESET_OTP_EXPIRES_MINUTES * 60 * 1000
      ).toISOString();

      target.passwordResetOtp = {
        otpHash,
        salt,
        issuedAt,
        expiresAt,
        failedAttempts: 0,
      };

      shouldSend = true;
      dispatchTarget = {
        userId: target.id,
        email: target.email,
        name: target.name,
        memberCode: target.memberCode,
        otp,
        fundName: draft.fundConfig.fundName,
      };
      return draft;
    });

    if (shouldSend && dispatchTarget) {
      const info = dispatchTarget as {
        userId: string;
        email: string;
        name: string;
        memberCode: string;
        otp: string;
        fundName: string;
      };
      const emailResult = await sendPasswordResetOtpEmail({
        to: info.email,
        memberName: info.name,
        memberCode: info.memberCode,
        otp: info.otp,
        expiresMinutes: PASSWORD_RESET_OTP_EXPIRES_MINUTES,
        fundName: info.fundName,
      });

      if (!emailResult.sent) {
        await updateDatabaseState((draft) => {
          const target = draft.users.find((u) => u.id === info.userId);
          if (target) {
            delete target.passwordResetOtp;
          }
          return draft;
        });
        console.warn('[PasswordResetOTP] Instant email dispatch failed:', emailResult.reason);
      } else {

        await updateDatabaseState((draft) => {
          const target = draft.users.find((u) => u.id === info.userId);
          if (!target) return draft;
          appendAuditLog(draft, {
            actor: sanitizeUser(target),
            action: 'PASSWORD_RESET_OTP_SENT',
            resourceType: 'auth',
            resourceId: target.id,
            summary: `Instant password-reset OTP emailed to ${target.name} (${target.memberCode})`,
            payload: {
              email: target.email,
              expiresMinutes: PASSWORD_RESET_OTP_EXPIRES_MINUTES,
            },
          });
          return draft;
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'PASSWORD_RESET_OTP_SENT',
          resourceType: 'auth',
          resourceId: info.userId,
        });
      }
    }

    res.json({
      ok: true,
      step: 'otp_sent',
      message: uniformMessage,
      expiresMinutes: PASSWORD_RESET_OTP_EXPIRES_MINUTES,
      cooldownSeconds: PASSWORD_RESET_OTP_COOLDOWN_SECONDS,
    });
  } catch (err) {
    console.error('Forgot password OTP request error:', err);
    res.status(500).json({ error: 'Failed to send password reset OTP.' });
  }
});

apiRouter.post('/auth/reset-password-otp', passwordResetVerifyLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp || '').replace(/\D/g, '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !isValidEmailSyntax(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address.' });
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Please enter the 6-digit verification code sent to your email.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }

    let failureStatus: number | null = null;
    let failureMessage: string | null = null;
    let resetUserSummary: {
      id: string;
      email: string;
      name: string;
      memberCode: string;
      fundName: string;
    } | null = null;

    await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.email.toLowerCase() === email);
      if (!target || target.status !== 'active' || !target.passwordResetOtp) {
        failureStatus = 400;
        failureMessage = 'Invalid or expired verification code. Please request a new OTP.';
        return draft;
      }

      const challenge = target.passwordResetOtp;
      const nowMs = Date.now();
      const expiresMs = Date.parse(challenge.expiresAt);
      if (!Number.isFinite(expiresMs) || nowMs > expiresMs) {
        delete target.passwordResetOtp;
        failureStatus = 400;
        failureMessage = 'Invalid or expired verification code. Please request a new OTP.';
        return draft;
      }

      if (challenge.failedAttempts >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
        delete target.passwordResetOtp;
        failureStatus = 429;
        failureMessage = 'Too many incorrect OTP attempts. Please request a new code.';
        return draft;
      }

      const matches = verifyPasswordResetOtpHash(otp, challenge.salt, challenge.otpHash);
      if (!matches) {
        challenge.failedAttempts = (challenge.failedAttempts || 0) + 1;
        challenge.lastFailedAt = new Date(nowMs).toISOString();
        if (challenge.failedAttempts >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
          delete target.passwordResetOtp;
          failureStatus = 429;
          failureMessage = 'Too many incorrect OTP attempts. Please request a new code.';
        } else {
          failureStatus = 400;
          failureMessage = 'Invalid or expired verification code. Please check the 6-digit code and try again.';
        }
        return draft;
      }

      target.passwordHash = bcrypt.hashSync(newPassword, 10);
      target.authProvider =
        target.authProvider === 'google' || target.authProvider === 'both' ? 'both' : 'password';
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      delete target.passwordResetOtp;
      delete target.mustChangePassword;

      const nowIso = new Date(nowMs).toISOString();
      draft.passwordResetRequests = Array.isArray(draft.passwordResetRequests)
        ? draft.passwordResetRequests
        : [];
      draft.passwordResetRequests.forEach((r) => {
        if (r.userId === target.id && r.status === 'pending') {
          r.status = 'completed';
          r.resolvedAt = nowIso;
          r.resolvedByName = 'Self-Service Email OTP';
          r.emailSent = true;
        }
      });

      queueEmailNotification(draft, {
        type: 'cooperative_notice',
        recipientEmail: target.email,
        recipientName: target.name,
        recipientUserId: target.id,
        subject: `Password Updated (${target.memberCode})`,
        body: 'Your account password was successfully reset via email OTP verification. All previous active sessions were signed out for your security. If you did not perform this change, please contact an administrator immediately.',
        relatedId: target.id,
      });

      appendAuditLog(draft, {
        actor: sanitizeUser(target),
        action: 'PASSWORD_RESET_OTP_COMPLETED',
        resourceType: 'auth',
        resourceId: target.id,
        summary: `${target.name} (${target.memberCode}) reset password via self-service email OTP`,
        payload: {
          email: target.email,
          method: 'self_service_email_otp',
        },
      });

      resetUserSummary = {
        id: target.id,
        email: target.email,
        name: target.name,
        memberCode: target.memberCode,
        fundName: draft.fundConfig.fundName,
      };
      return draft;
    });

    if (failureStatus && failureMessage) {
      res.status(failureStatus).json({ error: failureMessage });
      return;
    }

    if (resetUserSummary) {
      const info = resetUserSummary as {
        id: string;
        email: string;
        name: string;
        memberCode: string;
        fundName: string;
      };
      broadcastRealtimeEvent('members:updated', { userId: info.id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'PASSWORD_RESET_OTP_COMPLETED',
        resourceType: 'auth',
        resourceId: info.id,
      });
      void sendEmail({
        to: info.email,
        subject: `[${info.fundName}] Password Changed Successfully`,
        text: `Assalamu Alaikum ${info.name},\n\nYour password for account (${info.memberCode}) was successfully updated using email OTP verification. Previous sessions have been signed out for security.\n\nIf you did not perform this action, please contact an administrator immediately.`,
        category: 'password_reset',
      }).catch((err) => {
        console.warn('[EmailService] Password change confirmation email error:', err);
      });
    }

    res.json({
      ok: true,
      message: 'Your password has been updated. You can now sign in with your new password.',
    });
  } catch (err) {
    console.error('Reset password OTP error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});

const UPLOADS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'amanah-data', 'uploads')
  : path.resolve(process.cwd(), 'data', 'uploads');

const ALLOWED_LOCAL_UPLOAD_TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

apiRouter.get('/uploads/:filename', (req, res) => {
  try {
    const safeName = path.basename(String(req.params.filename || ''));
    if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid file name.' });
      return;
    }

    const ext = path.extname(safeName).toLowerCase();
    const expectedContentType = ALLOWED_LOCAL_UPLOAD_TYPES[ext];
    if (!expectedContentType) {
      res.status(400).json({ error: 'Unsupported uploaded file extension.' });
      return;
    }

    const uploadsRoot = path.resolve(UPLOADS_DIR);
    const filePath = path.resolve(uploadsRoot, safeName);
    if (!filePath.startsWith(uploadsRoot + path.sep)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }

    if (fs.existsSync(filePath)) {
      const isSensitiveDoc =
        /^(member-nid-|member-kyc-|member-signature-|member-signed-agreement-|nominee-identity-|nominee-kyc-|contribution-receipt-|loan-repayment-slip-)/i.test(
          safeName
        );
      res.setHeader('Content-Type', expectedContentType);
      res.setHeader('Content-Disposition', buildContentDispositionHeader('inline', safeName));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Download-Options', 'noopen');
      if (isSensitiveDoc) {
        res.setHeader('Cache-Control', 'private, max-age=300, must-revalidate');
        res.setHeader('Vary', 'Cookie');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
      }
      res.send(fs.readFileSync(filePath));
      return;
    }

    res.status(404).json({ error: 'Uploaded file not found.' });
  } catch (err) {
    console.error('Upload fetch error:', err);
    res.status(502).json({ error: 'Failed to retrieve file from storage.' });
  }
});

const ALLOWED_UPLOAD_CATEGORIES = new Set<UploadDocumentCategory>([
  'cooperative-constitution',
  'member-kyc-photo',
  'member-nid-front',
  'member-nid-back',
  'member-signature',
  'member-signed-agreement',
  'nominee-kyc-photo',
  'nominee-identity-front',
  'nominee-identity-back',
  'contribution-receipt',
  'loan-repayment-slip',
  'meeting-agenda',
  'document',
]);

const PUBLIC_SIGNUP_UPLOAD_CATEGORIES = new Set<UploadDocumentCategory>([
  'member-kyc-photo',
  'member-nid-front',
  'member-nid-back',
  'member-signature',
  'member-signed-agreement',
  'nominee-kyc-photo',
  'nominee-identity-front',
  'nominee-identity-back',
]);

function normalizeMediaUrlKey(raw?: string | null): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.startsWith('/api/uploads/')) return val.split('?')[0];
  try {
    const parsed = new URL(val);
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return val.split('?')[0];
  }
}

function collectRegistrationMediaUrls(
  reg?: Partial<UserRegistrationDetails> | null,
  extraPhotoUrl?: string
): string[] {
  const urls: string[] = [];
  const push = (val?: string | null) => {
    const trimmed = String(val || '').trim();
    if (trimmed) urls.push(trimmed);
  };
  push(extraPhotoUrl);
  if (reg) {
    push(reg.photoUrl);
    push(reg.nidFrontUrl);
    push(reg.nidBackUrl);
    push(reg.signatureUrl);
    push(reg.agreementPhotoUrl);
    if (Array.isArray(reg.nominees)) {
      for (const n of reg.nominees) {
        push(n?.photoUrl);
        push(n?.identityFrontUrl);
        push(n?.identityBackUrl);
      }
    }
  }
  return Array.from(new Set(urls));
}

function collectProfileChangeMediaUrls(ch?: ProfileChangePayload | null): string[] {
  if (!ch) return [];
  const urls: string[] = [];
  const push = (val?: string | null) => {
    const trimmed = String(val || '').trim();
    if (trimmed) urls.push(trimmed);
  };
  push(ch.photoUrl);
  push(ch.nidFrontUrl);
  push(ch.nidBackUrl);
  push(ch.signatureUrl);
  if (Array.isArray(ch.nominees)) {
    for (const n of ch.nominees) {
      push(n?.photoUrl);
      push(n?.identityFrontUrl);
      push(n?.identityBackUrl);
    }
  }
  return Array.from(new Set(urls));
}

function collectVaultMediaUrls(state: DatabaseState): {
  rawUrls: string[];
  normalizedKeys: Set<string>;
} {
  const rawSet = new Set<string>();
  const keySet = new Set<string>();
  const add = (val?: string | null) => {
    const trimmed = String(val || '').trim();
    if (!trimmed) return;
    rawSet.add(trimmed);
    const key = normalizeMediaUrlKey(trimmed);
    if (key) keySet.add(key);
  };

  add(state.fundConfig?.constitutionPdfUrl);

  for (const u of state.users || []) {
    add(u.photoUrl);
    if (u.encryptedRegistrationDetails) {
      try {
        const reg = decryptSensitiveObject<UserRegistrationDetails>(u.encryptedRegistrationDetails);
        for (const url of collectRegistrationMediaUrls(reg)) {
          add(url);
        }
      } catch {
        // skip corrupted envelope
      }
    }
  }

  for (const reqItem of state.profileChangeRequests || []) {
    if (reqItem.status === 'pending') {
      for (const url of collectProfileChangeMediaUrls(reqItem.requestedChanges)) {
        add(url);
      }
    }
  }

  for (const c of state.contributions || []) {
    add(c.receiptPhotoUrl);
  }

  for (const l of state.loans || []) {
    add(l.accountsDisbursement?.receiptPhotoUrl);
    for (const inst of l.installments || []) {
      add(inst.receiptPhotoUrl);
    }
  }

  for (const m of state.meetings || []) {
    add(m.agendaPdfUrl);
  }

  return { rawUrls: Array.from(rawSet), normalizedKeys: keySet };
}

function summarizeVaultMediaUrls(state: DatabaseState, configuredEndpoint?: string) {
  const { rawUrls } = collectVaultMediaUrls(state);
  let imagekitCount = 0;
  let localVaultCount = 0;
  let imgbbCount = 0;

  for (const url of rawUrls) {
    if (url.startsWith('/api/uploads/')) {
      localVaultCount += 1;
    } else if (isImageKitUrl(url, configuredEndpoint)) {
      imagekitCount += 1;
    } else if (url.includes('ibb.co')) {
      imgbbCount += 1;
    }
  }

  return {
    totalReferences: rawUrls.length,
    imagekitCount,
    localVaultCount,
    imgbbCount,
  };
}

async function cleanupOrphanedMediaAssets(
  candidates: Array<{ url?: string | null; fileId?: string | null }>,
  latestState: DatabaseState
): Promise<void> {
  if (candidates.length === 0) return;
  const { normalizedKeys } = collectVaultMediaUrls(latestState);
  const cfg = getImageKitConfig();

  const seen = new Set<string>();
  const tasks: Array<Promise<unknown>> = [];

  for (const item of candidates) {
    const rawUrl = String(item.url || '').trim();
    const rawFileId = String(item.fileId || '').trim();
    if (!rawUrl && !rawFileId) continue;

    const key = normalizeMediaUrlKey(rawUrl);
    if (key && normalizedKeys.has(key)) continue;

    const dedupeKey = `${rawFileId}|${key}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    if (rawUrl.startsWith('/api/uploads/')) {
      const safeName = path.basename(rawUrl);
      if (safeName && /^[a-zA-Z0-9._-]+$/.test(safeName)) {
        const uploadsRoot = path.resolve(UPLOADS_DIR);
        const filePath = path.resolve(uploadsRoot, safeName);
        if (filePath.startsWith(uploadsRoot + path.sep) && fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
          } catch {
            // ignore local disk cleanup failure
          }
        }
      }
      continue;
    }

    if (cfg && (rawFileId || isImageKitUrl(rawUrl, cfg.urlEndpoint))) {
      tasks.push(
        deleteImageKitFile({
          fileId: rawFileId || undefined,
          url: rawUrl || undefined,
          config: cfg,
        }).catch((err) => {
          console.warn('[ImageKit] Best-effort media cleanup failed:', err);
        })
      );
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

async function handleFileUpload(req: AuthenticatedRequest, res: Response) {
  try {
    const rawData = String(req.body?.fileBase64 || req.body?.imageBase64 || '').trim();
    const rawName = String(req.body?.name || 'member-upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    const fallbackMimeType = String(req.body?.mimeType || '').trim() || undefined;
    const rawCategory = String(req.body?.category || '').trim() as UploadDocumentCategory;
    const category: UploadDocumentCategory | undefined = ALLOWED_UPLOAD_CATEGORIES.has(rawCategory)
      ? rawCategory
      : undefined;

    const optionalUser = await resolveOptionalAuthUser(req);
    if (category === 'cooperative-constitution' && optionalUser?.role !== 'admin') {
      res.status(403).json({
        error: 'Only administrators can upload the official cooperative constitution PDF.',
      });
      return;
    }

    if (category === 'meeting-agenda') {
      if (!optionalUser) {
        res.status(401).json({
          error: 'Authentication required to upload a meeting agenda PDF.',
        });
        return;
      }
      const stateForUpload = await loadDatabaseState();
      if (!hasGovernanceCommitteeAccess(stateForUpload, optionalUser)) {
        res.status(403).json({
          error:
            'Only admin, Shura members, and Accounts Committee members can upload a meeting agenda PDF.',
        });
        return;
      }
    }

    const effectiveCategory: UploadDocumentCategory = category || 'document';
    if (!optionalUser && !PUBLIC_SIGNUP_UPLOAD_CATEGORIES.has(effectiveCategory)) {
      res.status(401).json({
        error: 'Authentication required to upload this document category.',
      });
      return;
    }

    const explicitSubject = String(req.body?.subject || '').trim();
    const subject =
      explicitSubject ||
      (optionalUser ? `${optionalUser.memberCode}-${optionalUser.name}` : undefined);

    let decoded: ReturnType<typeof validateAndDecodeUpload>;
    try {
      decoded = validateAndDecodeUpload({
        rawData,
        rawName,
        category,
        subject,
        fallbackMimeType,
      });
    } catch (validationErr) {
      res.status(400).json({
        error: validationErr instanceof Error ? validationErr.message : 'Invalid upload payload.',
      });
      return;
    }

    if (category === 'meeting-agenda' && !decoded.isPdf) {
      res.status(400).json({
        error: 'Meeting agenda attachment must be a valid PDF document (max 10 MB).',
      });
      return;
    }

    // 1. Primary provider: ImageKit.io Media Storage (supports both PDFs & photos)
    const imagekitConfig = getImageKitConfig();
    if (imagekitConfig) {
      const uploaded = await uploadToImageKit({
        fileName: decoded.filename,
        base64Payload: decoded.base64Payload,
        mimeType: decoded.mimeType,
        category: decoded.category,
        config: imagekitConfig,
      });
      res.json({
        url: uploaded.url,
        provider: uploaded.provider,
        fileId: uploaded.fileId,
        mimeType: decoded.mimeType,
        filename: decoded.filename,
        originalName: rawName,
        category: decoded.category,
        sizeBytes: decoded.buffer.length,
      });
      return;
    }

    // 2. Legacy image-only provider fallback if IMGBB_API_KEY is explicitly configured
    const imgbbApiKey = process.env.IMGBB_API_KEY?.trim();
    if (imgbbApiKey && !decoded.isPdf) {
      try {
        const formBody = new URLSearchParams();
        formBody.set('key', imgbbApiKey);
        formBody.set('image', decoded.base64Payload);
        formBody.set('name', decoded.filename);

        const imgbbRes = await fetch('https://api.imgbb.com/1/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: formBody.toString(),
        });

        const imgbbJson = (await imgbbRes.json()) as {
          success?: boolean;
          data?: { url?: string; display_url?: string };
          error?: { message?: string };
        };

        if (imgbbRes.ok && imgbbJson.success && imgbbJson.data) {
          res.json({
            url: imgbbJson.data.display_url || imgbbJson.data.url,
            provider: 'imgbb',
            mimeType: decoded.mimeType,
            filename: decoded.filename,
            originalName: rawName,
            category: decoded.category,
            sizeBytes: decoded.buffer.length,
          });
          return;
        }
        console.warn(
          '[Upload] Legacy ImgBB fallback rejected upload, falling back to local vault:',
          imgbbJson.error?.message || imgbbRes.status
        );
      } catch (imgbbErr) {
        console.warn('[Upload] Legacy ImgBB fallback error, falling back to local vault:', imgbbErr);
      }
    }

    // 3. Graceful local vault disk fallback for both PDFs & photos when ImageKit credentials are omitted
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    fs.writeFileSync(path.join(UPLOADS_DIR, decoded.filename), decoded.buffer);

    res.json({
      url: `/api/uploads/${decoded.filename}`,
      provider: 'local_vault',
      mimeType: decoded.mimeType,
      filename: decoded.filename,
      originalName: rawName,
      category: decoded.category,
      sizeBytes: decoded.buffer.length,
    });
  } catch (err) {
    console.error('File upload error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to process file upload.',
    });
  }
}

apiRouter.post('/upload/imagekit-auth', uploadRateLimiter, async (req: AuthenticatedRequest, res) => {
  try {
    const rawCategory = String(req.body?.category || '').trim() as UploadDocumentCategory;
    const category: UploadDocumentCategory = ALLOWED_UPLOAD_CATEGORIES.has(rawCategory)
      ? rawCategory
      : 'document';

    const optionalUser = await resolveOptionalAuthUser(req);
    if (category === 'cooperative-constitution' && optionalUser?.role !== 'admin') {
      res.status(403).json({
        error: 'Only administrators can upload the official cooperative constitution PDF.',
      });
      return;
    }
    if (category === 'meeting-agenda') {
      if (!optionalUser) {
        res.status(401).json({
          error: 'Authentication required to upload a meeting agenda PDF.',
        });
        return;
      }
      const stateForUpload = await loadDatabaseState();
      if (!hasGovernanceCommitteeAccess(stateForUpload, optionalUser)) {
        res.status(403).json({
          error:
            'Only admin, Shura members, and Accounts Committee members can upload a meeting agenda PDF.',
        });
        return;
      }
    }
    if (!optionalUser && !PUBLIC_SIGNUP_UPLOAD_CATEGORIES.has(category)) {
      res.status(401).json({
        error: 'Authentication required to upload this document category.',
      });
      return;
    }

    const cfg = getImageKitConfig();
    if (!cfg || !cfg.publicKey) {
      res.json({ available: false });
      return;
    }

    const rawMime = String(req.body?.mimeType || '').trim().toLowerCase();
    const rawName = String(req.body?.name || 'member-upload').replace(/[^a-zA-Z0-9._-]/g, '_');
    const explicitSubject = String(req.body?.subject || '').trim();
    const subject =
      explicitSubject ||
      (optionalUser ? `${optionalUser.memberCode}-${optionalUser.name}` : undefined);

    const extFromMime: Record<string, string> = {
      'application/pdf': 'pdf',
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/webp': 'webp',
      'image/gif': 'gif',
    };
    const ext =
      extFromMime[rawMime] ||
      (/\.pdf$/i.test(rawName)
        ? 'pdf'
        : /\.png$/i.test(rawName)
          ? 'png'
          : /\.webp$/i.test(rawName)
            ? 'webp'
            : /\.gif$/i.test(rawName)
              ? 'gif'
              : 'jpg');
    const isPdf = ext === 'pdf';

    if (category === 'meeting-agenda' && !isPdf) {
      res.status(400).json({
        error: 'Meeting agenda attachment must be a valid PDF document (max 10 MB).',
      });
      return;
    }

    if (IDENTITY_DOC_CATEGORIES.has(category) && !['png', 'jpg', 'webp'].includes(ext)) {
      res.status(400).json({
        error: 'Identity documents must be uploaded as PNG, JPG, or WEBP images (max 2 MB).',
      });
      return;
    }

    const auth = createImageKitClientUploadAuth({
      category,
      subject,
      rawName,
      ext,
      isPdf,
      config: cfg,
    });

    res.json({
      available: true,
      ...auth,
      category,
    });
  } catch (err) {
    console.error('ImageKit auth signature error:', err);
    res.status(500).json({ error: 'Failed to prepare ImageKit.io upload authorization.' });
  }
});

apiRouter.post('/upload', uploadRateLimiter, handleFileUpload);
apiRouter.post('/upload/imgbb', uploadRateLimiter, handleFileUpload);

apiRouter.get('/constitution', async (_req, res) => {
  try {
    const cfg = await loadFundConfigOnly();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      constitutionPdfUrl: cfg.constitutionPdfUrl || null,
      constitutionPdfName: cfg.constitutionPdfName || null,
      constitutionUploadedAt: cfg.constitutionUploadedAt || null,
      constitutionUploadedBy: cfg.constitutionUploadedBy || null,
      fundName: cfg.fundName,
    });
  } catch (err) {
    console.error('Constitution fetch error:', err);
    res.status(500).json({ error: 'Failed to load constitution document details.' });
  }
});

apiRouter.get('/public/verify-agreement/:token', publicVerifyRateLimiter, async (req, res) => {
  try {
    const rawToken = typeof req.params.token === 'string' ? req.params.token.trim() : '';
    if (!rawToken || rawToken.length > 128) {
      res.status(400).json({
        found: false,
        error: 'A valid Agreement ID or Member ID is required.',
      });
      return;
    }

    const state = await loadDatabaseState();
    const verification = verifyDigitalAgreementByToken(state, rawToken);
    if (!verification) {
      res.status(404).json({
        found: false,
        projectHeading: state.fundConfig?.fundName?.trim() || 'Amanah Cooperative',
        error: 'No digital membership agreement record matched this verification code.',
      });
      return;
    }

    res.json({
      found: true,
      verification,
    });
  } catch (err) {
    console.error('Public agreement verify error:', err);
    res.status(500).json({
      found: false,
      error: 'Unable to verify digital agreement record at this moment.',
    });
  }
});

apiRouter.get('/auth/bootstrap-status', async (_req, res) => {
  try {
    const summary = await loadUserBootstrapSummary();
    const diag = getStorageDiagnostic();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      hasMembers: summary.hasMembers,
      activeMembersCount: summary.activeMembersCount,
      storageEngine: diag.storageEngine,
    });
  } catch (err) {
    console.error('Bootstrap status error:', err);
    res.status(500).json({ error: 'Failed to inspect cooperative setup status.' });
  }
});

apiRouter.get('/auth/references', async (_req, res) => {
  try {
    const summary = await loadUserBootstrapSummary();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
      members: summary.activeReferences,
      hasMembers: summary.hasMembers,
    });
  } catch (err) {
    console.error('Reference list error:', err);
    res.status(500).json({ error: 'Failed to load reference members.' });
  }
});

apiRouter.post('/auth/check-preapproved-mobile', authRateLimiter, async (req, res) => {
  try {
    const rawMobile = typeof req.body?.mobile === 'string' ? req.body.mobile : '';
    const normalizedMobile = normalizeBdMobile(rawMobile);
    if (!normalizedMobile) {
      res.json({
        validFormat: false,
        normalizedMobile: null,
        listed: false,
      });
      return;
    }

    const state = await loadDatabaseState();
    const phones = state.preApprovedPhones || [];
    const listed = phones.some(
      (entry) => normalizeBdMobile(entry.phone) === normalizedMobile
    );
    const alreadyRegistered = isCanonicalMobileAlreadyRegistered(
      state.users || [],
      phones,
      normalizedMobile
    );
    res.json({
      validFormat: true,
      normalizedMobile,
      listed,
      ...(alreadyRegistered ? { alreadyRegistered: true } : {}),
    });
  } catch (err) {
    console.error('Check pre-approved mobile error:', err);
    res.status(500).json({ error: 'Failed to verify mobile number status.' });
  }
});

apiRouter.post('/auth/register', authRateLimiter, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const nameBn = String(req.body?.nameBn || '').trim() || undefined;
    const email = normalizeEmail(req.body?.email);
    const rawSecondaryEmail = req.body?.secondaryEmail;
    const password = String(req.body?.password || '');
    const fatherName = String(req.body?.fatherName || '').trim();
    const fatherNameBn = String(req.body?.fatherNameBn || '').trim() || undefined;
    const motherName = String(req.body?.motherName || '').trim();
    const motherNameBn = String(req.body?.motherNameBn || '').trim() || undefined;
    const rawGender = String(req.body?.gender || '').trim().toLowerCase();
    const gender: MemberGender | '' =
      rawGender === 'male' || rawGender === 'female' || rawGender === 'other'
        ? rawGender
        : '';
    const rawMaritalStatus = String(req.body?.maritalStatus || '').trim().toLowerCase();
    const maritalStatus: MaritalStatus | '' =
      rawMaritalStatus === 'single' ||
      rawMaritalStatus === 'married' ||
      rawMaritalStatus === 'widowed' ||
      rawMaritalStatus === 'divorced'
        ? rawMaritalStatus
        : '';
    const rawSpouseName = String(req.body?.spouseName || '').trim();
    const spouseName = maritalStatus === 'single' ? undefined : rawSpouseName || undefined;
    const rawSpouseNameBn = String(req.body?.spouseNameBn || '').trim();
    const spouseNameBn = maritalStatus === 'single' ? undefined : rawSpouseNameBn || undefined;
    const dateOfBirth = String(req.body?.dateOfBirth || '').trim();
    const rawReferenceMemberName = String(req.body?.referenceMemberName || '').trim();
    const currentVaultSnapshot = await loadDatabaseState();
    const isFirstAccountBootstrap = currentVaultSnapshot.users.length === 0;
    let referenceMemberName =
      rawReferenceMemberName || (isFirstAccountBootstrap ? 'Founding Administrator (Self)' : '');
    const mobile = String(req.body?.mobile || '').trim();
    const occupation = String(req.body?.occupation || '').trim();
    const companyOrganization = String(req.body?.companyOrganization || '').trim();
    const nid = String(req.body?.nid || '').trim();
    const normalizeStructuredAddress = (raw: unknown): StructuredBdAddress | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const cleaned: StructuredBdAddress = {
        careOf: String(obj.careOf || '').trim(),
        villageRoadHouse: String(obj.villageRoadHouse || '').trim(),
        division: String(obj.division || '').trim(),
        district: String(obj.district || '').trim(),
        upazila: String(obj.upazila || '').trim(),
        postOffice: String(obj.postOffice || '').trim(),
        postCode: String(obj.postCode || '').trim(),
      };
      const hasAny = Object.values(cleaned).some(Boolean);
      return hasAny ? cleaned : undefined;
    };

    const normalizeSocialMedia = (raw: unknown): MemberSocialMedia | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const whatsapp = String(obj.whatsapp || '').trim() || undefined;
      const facebook = normalizeSafeHttpUrl(obj.facebook);
      const linkedin = normalizeSafeHttpUrl(obj.linkedin);
      if (!whatsapp && !facebook && !linkedin) return undefined;
      return { whatsapp, facebook, linkedin };
    };

    const normalizePrimaryBankInfo = (raw: unknown): MemberPrimaryBankInfo | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const bankName = String(obj.bankName || '').trim();
      const branchName = String(obj.branchName || '').trim();
      const accountName = String(obj.accountName || '').trim();
      const accountNo = String(obj.accountNo || '').trim();
      if (!bankName && !branchName && !accountName && !accountNo) return undefined;
      return { bankName, branchName, accountName, accountNo };
    };

    const presentAddressDetails = normalizeStructuredAddress(req.body?.presentAddressDetails);
    const permanentAddressDetails = normalizeStructuredAddress(req.body?.permanentAddressDetails);
    const presentAddress =
      String(req.body?.presentAddress || '').trim() ||
      (presentAddressDetails ? formatBdAddress(presentAddressDetails) : '');
    const permanentAddress =
      String(req.body?.permanentAddress || '').trim() ||
      (permanentAddressDetails ? formatBdAddress(permanentAddressDetails) : '');
    const socialMedia = normalizeSocialMedia(req.body?.socialMedia);
    const primaryBankInfo = normalizePrimaryBankInfo(req.body?.primaryBankInfo);
    const photoUrl = gender === 'female' ? '' : String(req.body?.photoUrl || '').trim();
    const nidFrontUrl = String(req.body?.nidFrontUrl || '').trim();
    const nidBackUrl = String(req.body?.nidBackUrl || '').trim();
    const signatureUrl = String(req.body?.signatureUrl || '').trim();
    const agreementPhotoUrl = String(req.body?.agreementPhotoUrl || '').trim();

    const passwordError = validateStrongPassword(password);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }

    if (
      !name ||
      !email ||
      !fatherName ||
      !motherName ||
      !gender ||
      !maritalStatus ||
      !dateOfBirth ||
      (!isFirstAccountBootstrap && !referenceMemberName) ||
      !mobile ||
      !occupation ||
      !companyOrganization ||
      !nid ||
      !presentAddress ||
      !permanentAddress ||
      (gender !== 'female' && !photoUrl)
    ) {
      res.status(400).json({
        error:
          'All required registration fields (including photo unless female, father/mother name, gender, marital status, NID, DOB, reference member, mobile, occupation, organization, and addresses) must be completed.',
      });
      return;
    }

    if (
      !primaryBankInfo ||
      !primaryBankInfo.bankName ||
      !primaryBankInfo.branchName ||
      !primaryBankInfo.accountName ||
      !primaryBankInfo.accountNo
    ) {
      res.status(400).json({
        error:
          'Primary Transaction Bank Info (Bank Name, Branch Name, Account Name, and Account No) is required.',
      });
      return;
    }

    if (!isStrictGmailAddress(email)) {
      res.status(400).json({
        error:
          'Primary Email must be a valid @gmail.com address. Use Secondary Email (Optional) for other email providers.',
      });
      return;
    }

    const secondaryEmailCheck = validateOptionalSecondaryEmail(rawSecondaryEmail, email);
    if (!secondaryEmailCheck.valid) {
      res.status(400).json({
        error:
          secondaryEmailCheck.reason === 'bangla'
            ? 'Secondary Email must be entered in English only.'
            : secondaryEmailCheck.reason === 'same_as_primary'
              ? 'Secondary Email must be different from your Primary Gmail address.'
              : 'Please provide a valid Secondary Email address.',
      });
      return;
    }
    const secondaryEmail = secondaryEmailCheck.normalized;

    if (!nidFrontUrl || !nidBackUrl) {
      res.status(400).json({
        error: 'Both front and back scans of your National ID (NID) (max 2 MB each) are required.',
      });
      return;
    }
    if (!isSafeUploadedUrl(nidFrontUrl) || !isSafeUploadedUrl(nidBackUrl)) {
      res.status(400).json({
        error: 'Invalid National ID (NID) document attachment URL.',
      });
      return;
    }
    if (
      (photoUrl && !isSafeUploadedUrl(photoUrl)) ||
      (signatureUrl && !isSafeUploadedUrl(signatureUrl)) ||
      (agreementPhotoUrl && !isSafeUploadedUrl(agreementPhotoUrl))
    ) {
      res.status(400).json({
        error: 'Invalid uploaded KYC document or portrait URL.',
      });
      return;
    }

    if (maritalStatus === 'married' && !spouseName) {
      res.status(400).json({
        error: 'Spouse name is required when marital status is Married.',
      });
      return;
    }

    const englishOnlyChecks: Array<{ label: string; value?: string }> = [
      { label: 'Full Name (English)', value: name },
      { label: 'Email', value: email },
      { label: 'Secondary Email', value: secondaryEmail },
      { label: "Father's Name (English)", value: fatherName },
      { label: "Mother's Name (English)", value: motherName },
      { label: 'Spouse Name (English)', value: spouseName },
      { label: 'Reference Member', value: referenceMemberName },
      { label: 'Mobile Number', value: mobile },
      { label: 'Occupation', value: occupation },
      { label: 'Company / Organization', value: companyOrganization },
      { label: 'National ID (NID)', value: nid },
      { label: 'Present Address', value: presentAddress },
      { label: 'Permanent Address', value: permanentAddress },
      { label: 'WhatsApp Number', value: socialMedia?.whatsapp },
      { label: 'Facebook Profile', value: socialMedia?.facebook },
      { label: 'LinkedIn Profile', value: socialMedia?.linkedin },
      { label: 'Bank Name', value: primaryBankInfo.bankName },
      { label: 'Branch Name', value: primaryBankInfo.branchName },
      { label: 'Account Name', value: primaryBankInfo.accountName },
      { label: 'Account No', value: primaryBankInfo.accountNo },
    ];
    for (const check of englishOnlyChecks) {
      if (check.value && containsBanglaScript(check.value)) {
        res.status(400).json({
          error: `${check.label} must be entered in English only.`,
        });
        return;
      }
    }

    const banglaNameChecks: Array<{ label: string; value?: string }> = [
      { label: 'Full Name (Bangla)', value: nameBn },
      { label: "Father's Name (Bangla)", value: fatherNameBn },
      { label: "Mother's Name (Bangla)", value: motherNameBn },
      { label: 'Spouse Name (Bangla)', value: spouseNameBn },
    ];
    for (const check of banglaNameChecks) {
      if (check.value && !isValidBanglaName(check.value)) {
        res.status(400).json({
          error: `${check.label} must be entered in Bangla script.`,
        });
        return;
      }
    }

    const nomineeValidation = validateAndNormalizeNominees(req.body?.nominees, {
      requireIdentityDocs: true,
      maxCount: 1,
    });
    if ('error' in nomineeValidation) {
      res.status(400).json({ error: nomineeValidation.error });
      return;
    }

    const normalizedSubmittedMobile = normalizeBdMobile(mobile);
    if (!normalizedSubmittedMobile) {
      res.status(400).json({
        error: 'Mobile number must be a valid 11-digit number starting with 01 (e.g. 01751479474).',
      });
      return;
    }
    const canonicalMobile = normalizedSubmittedMobile;

    const registrationDetails: UserRegistrationDetails = {
      nameBn,
      fatherName,
      fatherNameBn,
      motherName,
      motherNameBn,
      gender,
      maritalStatus,
      spouseName,
      spouseNameBn,
      dateOfBirth,
      referenceMemberName,
      ...(secondaryEmail ? { secondaryEmail } : {}),
      mobile: canonicalMobile,
      occupation,
      companyOrganization,
      nid,
      presentAddress,
      permanentAddress,
      presentAddressDetails,
      permanentAddressDetails,
      socialMedia,
      primaryBankInfo,
      photoUrl,
      nidFrontUrl,
      nidBackUrl,
      signatureUrl: signatureUrl || undefined,
      agreementPhotoUrl: agreementPhotoUrl || undefined,
      nominees: nomineeValidation.nominees,
    };

    const passwordHash = bcrypt.hashSync(password, 10);
    const authProvider: StoredUser['authProvider'] = 'password';
    let createdUser!: StoredUser;
    let sanitized!: ReturnType<typeof sanitizeUser>;

    let adminEmailsForAlert: string[] = [];
    let fundNameForAlert = 'Amanah Cooperative Treasury';
    let savedDigitalAgreement: UserRegistrationDetails['digitalAgreement'];
    let autoIssuedInfo: {
      otp: string;
      memberCode: string;
      issuedAt: string;
      email: string;
      name: string;
    } | null = null;

    let matchedPreApprovedPhoneId: string | null = null;
    let nextRegisterState = await updateDatabaseState((draft) => {
      if (draft.users.some((u) => u.email.toLowerCase() === email)) {
        throw new Error('EMAIL_IN_USE');
      }
      if (isCanonicalMobileAlreadyRegistered(draft.users, draft.preApprovedPhones, canonicalMobile)) {
        throw new Error('MOBILE_ALREADY_REGISTERED');
      }

      // First account on an empty cooperative becomes the bootstrap administrator.
      const isBootstrapAdmin = draft.users.length === 0;
      if (!isBootstrapAdmin && !rawReferenceMemberName) {
        throw new Error('REFERENCE_REQUIRED');
      }
      referenceMemberName =
        rawReferenceMemberName || (isBootstrapAdmin ? 'Founding Administrator (Self)' : '');
      registrationDetails.referenceMemberName = referenceMemberName;
      const matchedPreApproved = !isBootstrapAdmin
        ? (draft.preApprovedPhones || []).find(
            (entry) => normalizeBdMobile(entry.phone) === canonicalMobile
          )
        : undefined;
      const isPreApprovedPhone = Boolean(matchedPreApproved);
      fundNameForAlert = draft.fundConfig.fundName;
      const joinedAtIso = new Date().toISOString();

      savedDigitalAgreement = buildDigitalAgreementRecord({
        applicantName: name,
        email,
        fundName: fundNameForAlert,
        registrationDetails,
        signedAt: joinedAtIso,
        activatedAt: isBootstrapAdmin ? joinedAtIso : undefined,
      });
      registrationDetails.digitalAgreement = savedDigitalAgreement;

      createdUser = {
        id: `usr-${isBootstrapAdmin ? 'adm' : 'mem'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        email,
        passwordHash,
        authProvider,
        role: isBootstrapAdmin ? 'admin' : 'member',
        roles: [isBootstrapAdmin ? 'admin' : 'member'],
        memberCode: generateNextAmanahMemberId(draft.users),
        status: isBootstrapAdmin ? 'active' : 'pending_approval',
        joinedAt: joinedAtIso,
        phoneMasked: maskReference(canonicalMobile),
        ...(photoUrl ? { photoUrl } : {}),
        encryptedRegistrationDetails: encryptSensitiveObject(registrationDetails),
      };

      sanitized = sanitizeUser(createdUser);
      draft.users.push(createdUser);

      if (isPreApprovedPhone && matchedPreApproved) {
        const autoActor = {
          id: 'system-preapproved-registry',
          name: 'Pre-Approved Number Registry',
          email: 'system@amanah.coop',
          role: 'admin' as const,
          memberCode: 'SYSTEM',
          status: 'active' as const,
          joinedAt: joinedAtIso,
        };
        const issued = issueMemberActivationInState(draft, {
          targetUserId: createdUser.id,
          admin: autoActor,
          nowIso: joinedAtIso,
          preApprovedAuto: true,
        });
        matchedPreApproved.joinedUserId = createdUser.id;
        matchedPreApproved.joinedMemberName = createdUser.name;
        matchedPreApproved.joinedMemberCode = issued.memberCode;
        matchedPreApproved.joinedAt = joinedAtIso;
        matchedPreApprovedPhoneId = matchedPreApproved.id;
        autoIssuedInfo = {
          otp: issued.otp,
          memberCode: issued.memberCode,
          issuedAt: issued.issuedAt,
          email: createdUser.email,
          name: createdUser.name,
        };
        sanitized = sanitizeUser(createdUser);
      } else if (!isBootstrapAdmin) {
        const activeAdmins = draft.users.filter(
          (u) => userHasRole(u, 'admin') && u.status === 'active'
        );
        adminEmailsForAlert = activeAdmins.map((a) => a.email).filter(Boolean);
        activeAdmins.forEach((admin) => {
          queueEmailNotification(draft, {
            type: 'signup_pending_admin',
            recipientEmail: admin.email,
            recipientName: admin.name,
            recipientUserId: admin.id,
            subject: `New Member Signup Pending Approval: ${name} (${createdUser.memberCode})`,
            body: `${name} (${email}${secondaryEmail ? `, Secondary Email: ${secondaryEmail}` : ''}, Mobile: ${canonicalMobile}, Ref: ${referenceMemberName}) submitted a cooperative membership application (${createdUser.memberCode}). Inspect their registration details and approve in Admin & Reports before they can sign in.`,
            relatedId: createdUser.id,
          });
        });

        appendAuditLog(draft, {
          actor: sanitized,
          action: 'MEMBER_SIGNUP_REQUESTED',
          resourceType: 'auth',
          resourceId: createdUser.id,
          summary: `New registration from ${name} (${createdUser.memberCode}) queued for administrator approval`,
          payload: {
            email: createdUser.email,
            memberCode: createdUser.memberCode,
            referenceMemberName,
            authProvider,
            status: createdUser.status,
            role: createdUser.role,
            bootstrap: false,
          },
        });
      }

      if (isBootstrapAdmin) {
        appendAuditLog(draft, {
          actor: sanitized,
          action: 'BOOTSTRAP_ADMIN_CREATED',
          resourceType: 'auth',
          resourceId: createdUser.id,
          summary: `Bootstrap administrator ${name} (${createdUser.memberCode}) created — empty cooperative initialized`,
          payload: {
            email: createdUser.email,
            memberCode: createdUser.memberCode,
            referenceMemberName,
            authProvider,
            status: createdUser.status,
            role: createdUser.role,
            bootstrap: true,
          },
        });
      }
      return draft;
    });

    let autoEmailSent = false;
    let autoEmailReason: string | undefined;
    if (autoIssuedInfo) {
      const issuedMeta: {
        otp: string;
        memberCode: string;
        issuedAt: string;
        email: string;
        name: string;
      } = autoIssuedInfo;
      try {
        const emailRes = await Promise.race([
          sendMemberActivationCodesEmail({
            to: issuedMeta.email,
            memberName: issuedMeta.name,
            memberCode: issuedMeta.memberCode,
            otp: issuedMeta.otp,
            adminName: 'Pre-Approved Number Registry',
            fundName: nextRegisterState.fundConfig?.fundName || fundNameForAlert,
            templateOverrides: nextRegisterState.fundConfig?.emailTemplates,
          }),
          new Promise<{ sent: false; reason: string }>((resolve) =>
            setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
          ),
        ]);
        autoEmailSent = emailRes.sent;
        autoEmailReason = emailRes.reason;
      } catch (emailErr) {
        autoEmailSent = false;
        autoEmailReason = emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
        console.warn('[EmailService] Pre-approved auto activation email failed safely:', autoEmailReason);
      }

      nextRegisterState = await updateDatabaseState((draft) => {
        const target = draft.users.find((u) => u.id === createdUser.id);
        if (target?.activationMeta) {
          target.activationMeta.emailSent = autoEmailSent;
          target.activationMeta.emailSentAt = autoEmailSent ? new Date().toISOString() : undefined;
          target.activationMeta.emailError = autoEmailSent ? undefined : autoEmailReason;
        }
        return draft;
      });
    } else if (createdUser.status === 'pending_approval' && adminEmailsForAlert.length > 0) {
      void sendRegistrationPendingAdminEmail({
        adminEmails: adminEmailsForAlert,
        applicantName: createdUser.name,
        applicantCode: createdUser.memberCode,
        applicantEmail: createdUser.email,
        mobile: canonicalMobile,
        referenceMemberName,
        fundName: nextRegisterState.fundConfig?.fundName || fundNameForAlert,
        templateOverrides: nextRegisterState.fundConfig?.emailTemplates,
      }).catch((err) => {
        console.warn('[EmailService] Admin registration alert dispatch failed:', err);
      });
    }

    broadcastRealtimeEvent('members:updated', { userId: createdUser.id });
    if (matchedPreApprovedPhoneId) {
      broadcastRealtimeEvent('preapproved-phones:updated', {
        id: matchedPreApprovedPhoneId,
        joinedUserId: createdUser.id,
      });
    }
    if (createdUser.status === 'pending_approval') {
      broadcastRealtimeEvent('notification:created', { type: 'signup_pending_admin' });
    } else if (autoIssuedInfo) {
      broadcastRealtimeEvent('notification:created', { type: 'signup_activation_issued' });
    }
    broadcastRealtimeEvent('audit:updated', {
      action:
        createdUser.role === 'admin'
          ? 'BOOTSTRAP_ADMIN_CREATED'
          : autoIssuedInfo
            ? 'MEMBER_ACTIVATION_AUTO_ISSUED_PREAPPROVED_PHONE'
            : 'MEMBER_SIGNUP_REQUESTED',
      resourceType: 'auth',
      resourceId: createdUser.id,
    });

    const isBootstrapAdmin = createdUser.role === 'admin' && createdUser.status === 'active';
    let sessionToken: string | undefined;
    if (isBootstrapAdmin) {
      sessionToken = signAuthToken(createdUser);
      setAuthCookie(req, res, sessionToken);
    }

    const issuedForResponse = autoIssuedInfo as
      | { otp: string; memberCode: string; issuedAt: string; email: string; name: string }
      | null;
    const activationToken = issuedForResponse
      ? signActivationChallengeToken(createdUser)
      : undefined;
    const resolvedFundName = nextRegisterState.fundConfig?.fundName || fundNameForAlert;

    res.status(201).json({
      pendingApproval: createdUser.status === 'pending_approval',
      pendingActivation: createdUser.status === 'pending_activation',
      preApprovedPhone: Boolean(issuedForResponse),
      ...(issuedForResponse
        ? {
            emailSent: autoEmailSent,
            emailReason: autoEmailReason,
            activationToken,
            fundName: resolvedFundName,
          }
        : {}),
      bootstrapAdmin: isBootstrapAdmin,
      user: sanitized,
      digitalAgreement: savedDigitalAgreement,
      ...(sessionToken ? { sessionToken } : {}),
      message: isBootstrapAdmin
        ? 'You are the first member of this cooperative. Your account is the bootstrap administrator and is active immediately.'
        : issuedForResponse
          ? autoEmailSent
            ? `Your mobile number is listed in our pre-approved database! No manual admin approval was needed — your official Member ID (${issuedForResponse.memberCode}) and 6-digit Activation OTP have been sent to ${issuedForResponse.email}. Enter them now to activate immediately, or sign in later to activate.`
            : `Your mobile number is listed in our pre-approved database! No manual admin approval was needed — your official Member ID (${issuedForResponse.memberCode}) and 6-digit Activation OTP have been generated (awaiting activation), though email delivery could not complete right now${autoEmailReason ? ` (${autoEmailReason})` : ''}.`
          : 'Membership application & Digital Agreement saved. After administrator review, your official Member ID and unique 6-digit Activation OTP will be sent to your email so you can sign in and complete activation.',
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    if (err instanceof Error && err.message === 'MOBILE_ALREADY_REGISTERED') {
      res.status(409).json({
        error:
          'This mobile number is already registered with an existing member. Duplicate joining with the same mobile number is not permitted.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'REFERENCE_REQUIRED') {
      res.status(400).json({ error: 'A reference cooperative member name is required.' });
      return;
    }
    if (err instanceof Error && err.message === 'SELF_REG_MEMBER_CODE_EXHAUSTED') {
      res.status(409).json({
        error:
          'All self-registration Member IDs (AC001–AC025) are currently allocated. Contact a cooperative administrator.',
      });
      return;
    }
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

apiRouter.post('/auth/logout', async (req, res) => {
  try {
    const bodyToken =
      typeof req.body?.sessionToken === 'string' ? req.body.sessionToken.trim() : '';
    await revokeRequestSessions(req, bodyToken ? [bodyToken] : []);
  } catch (err) {
    console.warn('[Auth] Failed to persist revoked session token during logout:', err);
  }
  clearAuthCookie(req, res);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const state = await loadDatabaseState();
    const dbUser = state.users.find((u) => u.id === req.authUser!.id && u.status === 'active');
    if (dbUser) {
      const enriched = sanitizeUserWithSessionRoles(state, dbUser, {
        activeBaseRole: req.authUser!.role,
        activeSessionRole: req.authUser!.activeSessionRole,
        sessionRoleLocked: req.authUser!.sessionRoleLocked,
      });
      res.json({ user: enriched });
      return;
    }
  } catch {
    // Fallback to verified session user if vault lookup fails
  }
  res.json({ user: req.authUser });
});

apiRouter.post(
  '/auth/switch-role',
  requireAuth,
  roleSwitchRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const requestedRole = req.body?.role;
      if (!isSessionRole(requestedRole)) {
        res.status(400).json({
          error:
            'Select a valid cooperative role (admin, shura_member, accounts_committee, bank_holder, or member).',
        });
        return;
      }

      const state = await loadDatabaseState();
      const dbUser = state.users.find((u) => u.id === viewer.id && u.status === 'active');
      if (!dbUser) {
        res.status(401).json({ error: 'Account is inactive or not found.' });
        return;
      }

      const rawAccess = getMemberCommitteeAccess(state, dbUser.id);
      const availableSessionRoles = resolveAvailableSessionRoles(dbUser, rawAccess);
      if (!availableSessionRoles.includes(requestedRole)) {
        res.status(403).json({
          error: `Your account does not hold the "${requestedRole}" role.`,
        });
        return;
      }

      const nextBaseRole = sessionRoleToBaseRole(requestedRole);
      const sanitized = sanitizeUserWithSessionRoles(state, dbUser, {
        activeBaseRole: nextBaseRole,
        activeSessionRole: requestedRole,
        sessionRoleLocked: true,
      });

      const previousSessionRole = viewer.activeSessionRole || viewer.role;
      const isRoleChanged =
        previousSessionRole !== requestedRole || viewer.role !== nextBaseRole;

      // Idempotent no-op: keep existing valid session(s) unrevoked and return a fresh valid token for the same role.
      if (!isRoleChanged) {
        const activeToken = signAuthToken(dbUser, nextBaseRole, requestedRole);
        setAuthCookie(req, res, activeToken);
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.json({ user: sanitized, sessionToken: activeToken });
        return;
      }

      // Sign the replacement token BEFORE revoking prior tokens so a signing failure can never leave the user logged out.
      const token = signAuthToken(dbUser, nextBaseRole, requestedRole);

      // Persist audit log non-fatally with a timeout guard so transient DB latency cannot fail a valid role switch.
      try {
        let auditTimedOut = false;
        await Promise.race([
          updateDatabaseState((draft) => {
            appendAuditLog(draft, {
              actor: sanitized,
              action: 'AUTH_ROLE_SWITCHED',
              resourceType: 'auth',
              resourceId: sanitized.id,
              summary: `${sanitized.name} (${sanitized.memberCode}) switched session role from ${previousSessionRole} to ${requestedRole}`,
              payload: {
                previousRole: previousSessionRole,
                activeRole: requestedRole,
                baseRole: nextBaseRole,
                availableSessionRoles,
              },
            });
            return draft;
          }),
          new Promise<void>((resolve) => {
            const timer = setTimeout(() => {
              auditTimedOut = true;
              resolve();
            }, 8_000);
            if (typeof timer.unref === 'function') timer.unref();
          }),
        ]);
        if (auditTimedOut) {
          console.warn('[Auth] Role switch audit log write exceeded 8s; continuing switch safely.');
        } else {
          broadcastRealtimeEvent('audit:updated', {
            action: 'AUTH_ROLE_SWITCHED',
            resourceType: 'auth',
            resourceId: sanitized.id,
          });
        }
      } catch (auditErr) {
        console.warn('[Auth] Failed to persist role switch audit log (continuing switch):', auditErr);
      }

      // Revoke the prior session token(s) (e.g., an admin token) so switching away ends prior-role access immediately.
      try {
        await revokeRequestSessions(req);
      } catch (revokeErr) {
        console.warn('[Auth] Failed to persist prior token revocation during role switch:', revokeErr);
      }

      setAuthCookie(req, res, token);

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.json({ user: sanitized, sessionToken: token });
    } catch (err) {
      console.error('Switch session role error:', err);
      res.status(500).json({ error: 'Failed to switch session role.' });
    }
  }
);

apiRouter.post('/auth/2fa/setup', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const secret = generateTotpSecret(20);
    const otpAuthUri = buildOtpAuthUri({
      secret,
      accountEmail: viewer.email,
      issuer: 'Amanah',
    });
    const qrDataUrl = await QRCode.toDataURL(otpAuthUri, { width: 220, margin: 1 });

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user) {
        throw new Error('USER_NOT_FOUND');
      }
      if (user.totpEnabled && user.encryptedTotpSecret) {
        throw new Error('TWO_FACTOR_ALREADY_ENABLED');
      }
      user.encryptedTotpSecret = encryptSensitiveObject({ secret });
      user.totpEnabled = false;
      return draft;
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({ secret, otpAuthUri, qrDataUrl });
  } catch (err) {
    if (err instanceof Error && err.message === 'TWO_FACTOR_ALREADY_ENABLED') {
      res.status(409).json({
        error:
          'Two-factor authentication is already active. Disable your current 2FA using your authenticator code before setting up a new secret.',
      });
      return;
    }
    console.error('2FA setup error:', err);
    res.status(500).json({ error: 'Failed to initialize two-factor authentication.' });
  }
});

apiRouter.post('/auth/2fa/enable', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const code = String(req.body?.code || '').trim();
    if (!code) {
      res.status(400).json({ error: 'Enter the 6-digit authenticator verification code.' });
      return;
    }

    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;
    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user || !user.encryptedTotpSecret) {
        throw new Error('NO_SETUP');
      }
      const { secret } = decryptSensitiveObject<{ secret: string }>(user.encryptedTotpSecret);
      if (!verifyTotpCode(secret, code)) {
        throw new Error('INVALID_CODE');
      }
      user.totpEnabled = true;
      updatedUser = sanitizeUserWithSessionRoles(draft, user, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'TOTP_2FA_ENABLED',
        resourceType: 'auth',
        resourceId: viewer.id,
        summary: `${viewer.name} enabled TOTP two-factor step-up protection`,
        payload: { userId: viewer.id },
      });
      return draft;
    });

    broadcastRealtimeEvent('audit:updated', {
      action: 'TOTP_2FA_ENABLED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({ user: updatedUser });
  } catch (err) {
    if (err instanceof Error && err.message === 'NO_SETUP') {
      res.status(400).json({ error: 'Run 2FA setup first before verifying a code.' });
      return;
    }
    if (err instanceof Error && err.message === 'INVALID_CODE') {
      res.status(400).json({ error: 'Invalid 6-digit verification code. Check device clock and try again.' });
      return;
    }
    console.error('2FA enable error:', err);
    res.status(500).json({ error: 'Failed to enable two-factor authentication.' });
  }
});

apiRouter.post('/auth/2fa/disable', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const code = String(req.body?.code || '').trim();
    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user) return draft;
      if (user.totpEnabled && user.encryptedTotpSecret) {
        const { secret } = decryptSensitiveObject<{ secret: string }>(user.encryptedTotpSecret);
        if (!verifyTotpCode(secret, code)) {
          throw new Error('INVALID_CODE');
        }
      }
      user.totpEnabled = false;
      user.encryptedTotpSecret = undefined;
      updatedUser = sanitizeUserWithSessionRoles(draft, user, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'TOTP_2FA_DISABLED',
        resourceType: 'auth',
        resourceId: viewer.id,
        summary: `${viewer.name} disabled TOTP two-factor protection`,
        payload: { userId: viewer.id },
      });
      return draft;
    });

    broadcastRealtimeEvent('audit:updated', {
      action: 'TOTP_2FA_DISABLED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({ user: updatedUser });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CODE') {
      res.status(403).json({ error: 'Valid current 6-digit 2FA code required to disable 2FA.' });
      return;
    }
    console.error('2FA disable error:', err);
    res.status(500).json({ error: 'Failed to disable two-factor authentication.' });
  }
});

apiRouter.post(
  '/auth/devices/register',
  requireAuth,
  authRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const pin = String(req.body?.pin || '').trim();
      const deviceName = String(req.body?.deviceName || '').trim();
      const existingDeviceId = req.body?.existingDeviceId
        ? String(req.body.existingDeviceId).trim()
        : undefined;

      if (!isValidFourDigitPin(pin)) {
        res.status(400).json({ error: 'PIN must be exactly 4 numeric digits (e.g. 1234).' });
        return;
      }

      let registeredDevice: RegisteredDeviceSummary | null = null;
      let issuedSecret = '';
      let isUpdate = false;
      let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

      await updateDatabaseState((draft) => {
        const user = draft.users.find((u) => u.id === viewer.id);
        if (!user || user.status !== 'active') {
          throw new Error('USER_NOT_ACTIVE');
        }
        const result = registerDeviceOnUser(user, { pin, deviceName, existingDeviceId });
        registeredDevice = result.device;
        issuedSecret = result.deviceSecret;
        isUpdate = result.isUpdate;
        updatedUser = sanitizeUserWithSessionRoles(draft, user, {
          activeBaseRole: viewer.role,
          activeSessionRole: viewer.activeSessionRole,
          sessionRoleLocked: viewer.sessionRoleLocked,
        });

        appendAuditLog(draft, {
          actor: updatedUser,
          action: isUpdate ? 'MOBILE_DEVICE_PIN_UPDATED' : 'MOBILE_DEVICE_REGISTERED',
          resourceType: 'auth',
          resourceId: result.device.deviceId,
          summary: `${viewer.name} (${viewer.memberCode}) ${
            isUpdate ? 'updated 4-digit PIN for' : 'registered'
          } mobile device "${result.device.deviceName}"`,
          payload: {
            deviceId: result.device.deviceId,
            deviceName: result.device.deviceName,
            isUpdate,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('audit:updated', {
        action: isUpdate ? 'MOBILE_DEVICE_PIN_UPDATED' : 'MOBILE_DEVICE_REGISTERED',
        resourceType: 'auth',
        resourceId: registeredDevice!.deviceId,
      });

      res.json({
        device: registeredDevice,
        deviceSecret: issuedSecret,
        user: updatedUser,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_PIN_FORMAT') {
        res.status(400).json({ error: 'PIN must be exactly 4 numeric digits.' });
        return;
      }
      if (err instanceof Error && err.message === 'USER_NOT_ACTIVE') {
        res.status(403).json({ error: 'Only active members can register mobile devices.' });
        return;
      }
      console.error('Register mobile device error:', err);
      res.status(500).json({ error: 'Failed to register mobile device.' });
    }
  }
);

apiRouter.delete('/auth/devices/:deviceId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      res.status(400).json({ error: 'Device ID is required.' });
      return;
    }

    let removedName = '';
    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user) return draft;
      const removed = revokeDeviceOnUser(user, deviceId);
      if (!removed) {
        throw new Error('DEVICE_NOT_FOUND');
      }
      removedName = removed.deviceName;
      updatedUser = sanitizeUserWithSessionRoles(draft, user, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'MOBILE_DEVICE_REVOKED',
        resourceType: 'auth',
        resourceId: deviceId,
        summary: `${viewer.name} (${viewer.memberCode}) removed registered mobile device "${removedName}"`,
        payload: { deviceId, deviceName: removedName },
      });
      return draft;
    });

    broadcastRealtimeEvent('audit:updated', {
      action: 'MOBILE_DEVICE_REVOKED',
      resourceType: 'auth',
      resourceId: deviceId,
    });
    res.json({ ok: true, user: updatedUser });
  } catch (err) {
    if (err instanceof Error && err.message === 'DEVICE_NOT_FOUND') {
      res.status(404).json({ error: 'Registered mobile device not found.' });
      return;
    }
    console.error('Revoke mobile device error:', err);
    res.status(500).json({ error: 'Failed to remove registered mobile device.' });
  }
});

apiRouter.post('/auth/pin-login', authRateLimiter, async (req, res) => {
  try {
    const userId = String(req.body?.userId || '').trim();
    const deviceId = String(req.body?.deviceId || '').trim();
    const deviceSecret = String(req.body?.deviceSecret || '').trim();
    const pin = String(req.body?.pin || '').trim();

    if (!userId || !deviceId || !deviceSecret) {
      res.status(400).json({
        code: 'DEVICE_NOT_REGISTERED',
        error: 'Registered mobile device credentials are required.',
      });
      return;
    }
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({
        code: 'INVALID_PIN_FORMAT',
        error: 'Enter a valid 4-digit numeric PIN.',
      });
      return;
    }

    let failureResult: {
      status: number;
      code: string;
      message: string;
      remainingAttempts?: number;
      lockedMinutes?: number;
    } | null = null;
    let sanitized: ReturnType<typeof sanitizeUser> | null = null;
    let signedToken = '';
    let matchedDeviceName = '';

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === userId);
      const verification = verifyRegisteredDevicePinLogin(user, { deviceId, deviceSecret, pin });
      if ('code' in verification) {
        const status =
          verification.code === 'ACCOUNT_PENDING' || verification.code === 'ACCOUNT_SUSPENDED'
            ? 403
            : verification.code === 'PIN_LOCKED'
              ? 429
              : 401;
        failureResult = {
          status,
          code: verification.code,
          message: verification.message,
          remainingAttempts: verification.remainingAttempts,
          lockedMinutes: verification.lockedMinutes,
        };
        return draft;
      }

      const verifiedUser = user!;
      if (verifiedUser.mustChangePassword) {
        failureResult = {
          status: 403,
          code: 'PASSWORD_CHANGE_REQUIRED',
          message:
            'Your password was reset by an administrator. Please sign in with your email and temporary password to set a new personal password.',
        };
        return draft;
      }
      matchedDeviceName = verification.device.deviceName;
      const initialSanitized = sanitizeUserWithSessionRoles(draft, verifiedUser);
      const initialSessionRole = initialSanitized.activeSessionRole || 'member';
      const initialBaseRole = sessionRoleToBaseRole(initialSessionRole);
      sanitized = sanitizeUserWithSessionRoles(draft, verifiedUser, {
        activeBaseRole: initialBaseRole,
        activeSessionRole: initialSessionRole,
        sessionRoleLocked: true,
      });
      signedToken = signAuthToken(verifiedUser, initialBaseRole, initialSessionRole);

      appendAuditLog(draft, {
        actor: sanitized,
        action: 'AUTH_PIN_LOGIN',
        resourceType: 'auth',
        resourceId: sanitized.id,
        summary: `${sanitized.name} (${sanitized.role}) signed in via 4-digit PIN on "${matchedDeviceName}"`,
        payload: {
          email: sanitized.email,
          role: sanitized.role,
          deviceId,
          deviceName: matchedDeviceName,
        },
      });
      return draft;
    });

    if (failureResult) {
      const fail = failureResult as {
        status: number;
        code: string;
        message: string;
        remainingAttempts?: number;
        lockedMinutes?: number;
      };
      res.status(fail.status).json({
        error: fail.message,
        code: fail.code,
        remainingAttempts: fail.remainingAttempts,
        lockedMinutes: fail.lockedMinutes,
      });
      return;
    }

    setAuthCookie(req, res, signedToken);
    broadcastRealtimeEvent('audit:updated', {
      action: 'AUTH_PIN_LOGIN',
      resourceType: 'auth',
      resourceId: sanitized!.id,
    });
    res.json({ user: sanitized, sessionToken: signedToken });
  } catch (err) {
    console.error('PIN login error:', err);
    res.status(500).json({ error: 'PIN authentication failed.' });
  }
});

apiRouter.patch('/profile/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const body = (req.body || {}) as Partial<NotificationPreferences> & {
      mobileOverviewIcons?: MobileMemberOverviewIconsConfig | null;
      themePreference?: 'light' | 'dark' | 'classic';
    };

    const hasThemeField = Object.prototype.hasOwnProperty.call(body, 'themePreference');
    let parsedThemePreference: 'light' | 'dark' | 'classic' | undefined;
    if (hasThemeField) {
      if (
        body.themePreference !== 'light' &&
        body.themePreference !== 'dark' &&
        body.themePreference !== 'classic'
      ) {
        res.status(400).json({ error: 'Invalid theme preference.' });
        return;
      }
      parsedThemePreference = body.themePreference;
    }

    const hasMobileIconsField = Object.prototype.hasOwnProperty.call(
      body,
      'mobileOverviewIcons'
    );
    let parsedMobileIcons: MobileMemberOverviewIconsConfig | null | undefined;
    if (hasMobileIconsField) {
      if (body.mobileOverviewIcons === null) {
        parsedMobileIcons = null;
      } else {
        const currentState = await loadDatabaseState();
        const effectiveAccess = getEffectiveMemberCommitteeAccess(currentState, viewer);
        const canUseGovernanceTiles =
          hasGovernanceCommitteeAccess(currentState, viewer) ||
          effectiveAccess.isBankHolderMember ||
          effectiveAccess.isSmsReceiver;
        const cleanIcons = sanitizeMobileMemberOverviewIcons(body.mobileOverviewIcons, {
          allowManagerTiles: canUseGovernanceTiles,
          allowAdminTiles: viewer.role === 'admin',
        });
        if (!cleanIcons) {
          res.status(400).json({ error: 'Invalid mobile dashboard icon selection.' });
          return;
        }
        parsedMobileIcons = cleanIcons;
      }
    }

    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

    await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.id === viewer.id);
      if (!target) return draft;
      target.notificationPreferences = {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        ...(target.notificationPreferences || {}),
        ...(typeof body.inAppAlerts === 'boolean' ? { inAppAlerts: body.inAppAlerts } : {}),
        ...(typeof body.emailBallots === 'boolean' ? { emailBallots: body.emailBallots } : {}),
        ...(typeof body.emailRepayments === 'boolean'
          ? { emailRepayments: body.emailRepayments }
          : {}),
        ...(typeof body.soundEnabled === 'boolean' ? { soundEnabled: body.soundEnabled } : {}),
        ...(typeof body.pushAlerts === 'boolean' ? { pushAlerts: body.pushAlerts } : {}),
      };
      if (hasMobileIconsField) {
        if (parsedMobileIcons === null) {
          delete target.mobileOverviewIcons;
        } else if (parsedMobileIcons) {
          target.mobileOverviewIcons = parsedMobileIcons;
        }
      }
      if (parsedThemePreference) {
        target.themePreference = parsedThemePreference;
      }
      updatedUser = sanitizeUserWithSessionRoles(draft, target, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      return draft;
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }
    res.json({ user: updatedUser });
  } catch (err) {
    console.error('Update preferences error:', err);
    res.status(500).json({ error: 'Failed to save user preferences.' });
  }
});

apiRouter.get('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const storedUser = state.users.find((u) => u.id === req.authUser!.id);
    if (!storedUser) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }

    let registrationDetails: UserRegistrationDetails | undefined;
    if (storedUser.encryptedRegistrationDetails) {
      try {
        registrationDetails = decryptSensitiveObject<UserRegistrationDetails>(
          storedUser.encryptedRegistrationDetails
        );
      } catch {
        registrationDetails = undefined;
      }
    }

    res.json({
      user: {
        ...sanitizeUserWithSessionRoles(state, storedUser, {
          activeBaseRole: req.authUser!.role,
          activeSessionRole: req.authUser!.activeSessionRole,
          sessionRoleLocked: req.authUser!.sessionRoleLocked,
        }),
        registrationDetails,
      },
    });
  } catch (err) {
    console.error('Profile load error:', err);
    res.status(500).json({ error: 'Failed to load member profile.' });
  }
});

apiRouter.post('/profile/password', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    const viewer = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }
    if (Buffer.byteLength(newPassword, 'utf8') > 72) {
      res.status(400).json({ error: 'New password must be 72 characters or fewer.' });
      return;
    }

    const hashedNew = await bcrypt.hash(newPassword, 10);
    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;
    let rotatedSessionToken: string | undefined;
    await updateDatabaseState(async (draft) => {
      const target = draft.users.find((u) => u.id === viewer.id);
      if (!target) return draft;

      const wasForcedChange = Boolean(target.mustChangePassword);
      if (wasForcedChange && newPassword.length < 8) {
        throw new Error('FORCED_PASSWORD_TOO_SHORT');
      }

      if (target.passwordHash) {
        const matchesCurrent = currentPassword
          ? await bcrypt.compare(currentPassword, target.passwordHash)
          : false;
        if (!matchesCurrent) {
          throw new Error('INVALID_CURRENT_PASSWORD');
        }
        if (wasForcedChange && (await bcrypt.compare(newPassword, target.passwordHash))) {
          throw new Error('SAME_AS_TEMP_PASSWORD');
        }
      }

      target.passwordHash = hashedNew;
      target.tokenVersion = (target.tokenVersion ?? 0) + 1;
      delete target.mustChangePassword;
      if (target.authProvider === 'google') {
        target.authProvider = 'both';
      }
      rotatedSessionToken = signAuthToken(
        target,
        viewer.role,
        viewer.sessionRoleLocked ? viewer.activeSessionRole : undefined
      );
      updatedUser = sanitizeUserWithSessionRoles(draft, target, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });

      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'MEMBER_PASSWORD_CHANGED',
        resourceType: 'auth',
        resourceId: target.id,
        summary: wasForcedChange
          ? `${target.name} (${target.memberCode}) replaced their temporary password on first sign-in`
          : `${target.name} (${target.memberCode}) changed their account password directly`,
        payload: {
          userId: target.id,
          forcedFirstLoginChange: wasForcedChange,
        },
      });

      return draft;
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Member account not found.' });
      return;
    }

    if (rotatedSessionToken) {
      setAuthCookie(req, res, rotatedSessionToken);
    }

    broadcastRealtimeEvent('audit:updated', {
      action: 'MEMBER_PASSWORD_CHANGED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({
      ok: true,
      user: updatedUser,
      ...(rotatedSessionToken ? { sessionToken: rotatedSessionToken } : {}),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CURRENT_PASSWORD') {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (err instanceof Error && err.message === 'FORCED_PASSWORD_TOO_SHORT') {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    if (err instanceof Error && err.message === 'SAME_AS_TEMP_PASSWORD') {
      res.status(400).json({
        error: 'Please choose a new password that is different from your temporary password.',
      });
      return;
    }
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

apiRouter.get('/profile/change-requests', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const list = hydrateProfileChangeRequestsForViewer(state, viewer);
    res.json({ requests: list });
  } catch (err) {
    console.error('Profile change requests load error:', err);
    res.status(500).json({ error: 'Failed to load profile update requests.' });
  }
});

apiRouter.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;

    const normalizeStructuredAddress = (raw: unknown): StructuredBdAddress | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const cleaned: StructuredBdAddress = {
        careOf: String(obj.careOf || '').trim(),
        villageRoadHouse: String(obj.villageRoadHouse || '').trim(),
        division: String(obj.division || '').trim(),
        district: String(obj.district || '').trim(),
        upazila: String(obj.upazila || '').trim(),
        postOffice: String(obj.postOffice || '').trim(),
        postCode: String(obj.postCode || '').trim(),
      };
      return Object.values(cleaned).some(Boolean) ? cleaned : undefined;
    };

    const normalizeSocialMedia = (raw: unknown): MemberSocialMedia | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const whatsapp = String(obj.whatsapp || '').trim() || undefined;
      const facebook = normalizeSafeHttpUrl(obj.facebook);
      const linkedin = normalizeSafeHttpUrl(obj.linkedin);
      if (!whatsapp && !facebook && !linkedin) return undefined;
      return { whatsapp, facebook, linkedin };
    };

    const normalizePrimaryBankInfo = (raw: unknown): MemberPrimaryBankInfo | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const bankName = String(obj.bankName || '').trim();
      const branchName = String(obj.branchName || '').trim();
      const accountName = String(obj.accountName || '').trim();
      const accountNo = String(obj.accountNo || '').trim();
      if (!bankName && !branchName && !accountName && !accountNo) return undefined;
      return { bankName, branchName, accountName, accountNo };
    };

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
    const hasNameBn = req.body?.nameBn !== undefined;
    const nameBn = hasNameBn ? String(req.body.nameBn || '').trim() : undefined;
    const email =
      req.body?.email !== undefined ? normalizeEmail(req.body.email) : undefined;
    const hasSecondaryEmail = req.body?.secondaryEmail !== undefined;
    const rawSecondaryEmail = hasSecondaryEmail ? req.body.secondaryEmail : undefined;
    const hasFatherName = req.body?.fatherName !== undefined;
    const fatherName = hasFatherName ? String(req.body.fatherName || '').trim() : undefined;
    const hasFatherNameBn = req.body?.fatherNameBn !== undefined;
    const fatherNameBn = hasFatherNameBn ? String(req.body.fatherNameBn || '').trim() : undefined;
    const hasMotherName = req.body?.motherName !== undefined;
    const motherName = hasMotherName ? String(req.body.motherName || '').trim() : undefined;
    const hasMotherNameBn = req.body?.motherNameBn !== undefined;
    const motherNameBn = hasMotherNameBn ? String(req.body.motherNameBn || '').trim() : undefined;

    const rawGender =
      req.body?.gender !== undefined ? String(req.body.gender || '').trim().toLowerCase() : undefined;
    const gender: MemberGender | undefined =
      rawGender === 'male' || rawGender === 'female' || rawGender === 'other'
        ? rawGender
        : undefined;
    if (rawGender !== undefined && rawGender !== '' && !gender) {
      res.status(400).json({ error: 'Gender must be Male, Female, or Other.' });
      return;
    }

    const rawMaritalStatus =
      req.body?.maritalStatus !== undefined
        ? String(req.body.maritalStatus || '').trim().toLowerCase()
        : undefined;
    const maritalStatus: MaritalStatus | undefined =
      rawMaritalStatus === 'single' ||
      rawMaritalStatus === 'married' ||
      rawMaritalStatus === 'widowed' ||
      rawMaritalStatus === 'divorced'
        ? rawMaritalStatus
        : undefined;
    if (rawMaritalStatus !== undefined && rawMaritalStatus !== '' && !maritalStatus) {
      res.status(400).json({ error: 'Invalid marital status selected.' });
      return;
    }

    const hasSpouseName = req.body?.spouseName !== undefined;
    const rawSpouseName = hasSpouseName ? String(req.body.spouseName || '').trim() : undefined;
    const spouseName =
      maritalStatus === 'single' ? '' : rawSpouseName;
    const hasSpouseNameBn = req.body?.spouseNameBn !== undefined;
    const rawSpouseNameBn = hasSpouseNameBn ? String(req.body.spouseNameBn || '').trim() : undefined;
    const spouseNameBn =
      maritalStatus === 'single' ? '' : rawSpouseNameBn;

    const hasDateOfBirth = req.body?.dateOfBirth !== undefined;
    const dateOfBirth = hasDateOfBirth ? String(req.body.dateOfBirth || '').trim() : undefined;
    const hasReference = req.body?.referenceMemberName !== undefined;
    const referenceMemberName = hasReference
      ? String(req.body.referenceMemberName || '').trim()
      : undefined;
    const mobile = String(req.body?.mobile || '').trim();
    const occupation =
      req.body?.occupation !== undefined ? String(req.body.occupation).trim() : undefined;
    const companyOrganization =
      req.body?.companyOrganization !== undefined
        ? String(req.body.companyOrganization).trim()
        : undefined;
    const hasNid = req.body?.nid !== undefined;
    const nid = hasNid ? String(req.body.nid || '').trim() : undefined;

    const presentAddressDetails = normalizeStructuredAddress(req.body?.presentAddressDetails);
    const permanentAddressDetails = normalizeStructuredAddress(req.body?.permanentAddressDetails);
    const presentAddress =
      String(req.body?.presentAddress || '').trim() ||
      (presentAddressDetails ? formatBdAddress(presentAddressDetails) : '');
    const permanentAddress =
      String(req.body?.permanentAddress || '').trim() ||
      (permanentAddressDetails ? formatBdAddress(permanentAddressDetails) : '');

    const hasSocialMedia = req.body?.socialMedia !== undefined;
    const socialMedia = hasSocialMedia ? normalizeSocialMedia(req.body?.socialMedia) : undefined;
    const hasPrimaryBankInfo = req.body?.primaryBankInfo !== undefined;
    const primaryBankInfo = hasPrimaryBankInfo
      ? normalizePrimaryBankInfo(req.body?.primaryBankInfo)
      : undefined;
    const hasPhotoUrl = req.body?.photoUrl !== undefined;
    const photoUrl = hasPhotoUrl ? String(req.body.photoUrl || '').trim() : undefined;
    const hasNidFrontUrl = req.body?.nidFrontUrl !== undefined;
    const nidFrontUrl = hasNidFrontUrl ? String(req.body.nidFrontUrl || '').trim() : undefined;
    const hasNidBackUrl = req.body?.nidBackUrl !== undefined;
    const nidBackUrl = hasNidBackUrl ? String(req.body.nidBackUrl || '').trim() : undefined;
    const hasSignatureUrl = req.body?.signatureUrl !== undefined;
    const signatureUrl = hasSignatureUrl ? String(req.body.signatureUrl || '').trim() : undefined;

    if ((nidFrontUrl && !isSafeUploadedUrl(nidFrontUrl)) || (nidBackUrl && !isSafeUploadedUrl(nidBackUrl))) {
      res.status(400).json({ error: 'Invalid National ID (NID) document attachment URL.' });
      return;
    }
    if ((photoUrl && !isSafeUploadedUrl(photoUrl)) || (signatureUrl && !isSafeUploadedUrl(signatureUrl))) {
      res.status(400).json({ error: 'Invalid uploaded profile photo or signature URL.' });
      return;
    }

    if (!mobile || !presentAddress || !permanentAddress) {
      res.status(400).json({
        error: 'Mobile number, present address, and permanent address are required.',
      });
      return;
    }

    if (name !== undefined && name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    if (email !== undefined && !isValidEmailSyntax(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    let secondaryEmail: string | undefined;
    if (hasSecondaryEmail) {
      const secondaryCheck = validateOptionalSecondaryEmail(
        rawSecondaryEmail,
        email !== undefined ? email : viewer.email
      );
      if (!secondaryCheck.valid) {
        res.status(400).json({
          error:
            secondaryCheck.reason === 'bangla'
              ? 'Secondary Email must be entered in English only.'
              : secondaryCheck.reason === 'same_as_primary'
                ? 'Secondary Email must be different from your Primary Email address.'
                : 'Please provide a valid Secondary Email address.',
        });
        return;
      }
      secondaryEmail = secondaryCheck.normalized;
    }

    if (maritalStatus === 'married' && !spouseName) {
      res.status(400).json({ error: 'Spouse name is required when marital status is Married.' });
      return;
    }

    if (
      primaryBankInfo &&
      (!primaryBankInfo.bankName ||
        !primaryBankInfo.branchName ||
        !primaryBankInfo.accountName ||
        !primaryBankInfo.accountNo)
    ) {
      res.status(400).json({
        error:
          'All Primary Transaction Bank Info fields (Bank Name, Branch Name, Account Name, and Account No) must be completed together.',
      });
      return;
    }

    const englishOnlyChecks: Array<{ label: string; value?: string }> = [
      { label: 'Full Name (English)', value: name },
      { label: 'Email', value: email },
      { label: 'Secondary Email', value: secondaryEmail },
      { label: "Father's Name (English)", value: fatherName },
      { label: "Mother's Name (English)", value: motherName },
      { label: 'Spouse Name (English)', value: spouseName },
      { label: 'Reference Member', value: referenceMemberName },
      { label: 'Mobile Number', value: mobile },
      { label: 'Occupation', value: occupation },
      { label: 'Company / Organization', value: companyOrganization },
      { label: 'National ID (NID)', value: nid },
      { label: 'Present Address', value: presentAddress },
      { label: 'Permanent Address', value: permanentAddress },
      { label: 'WhatsApp Number', value: socialMedia?.whatsapp },
      { label: 'Facebook Profile', value: socialMedia?.facebook },
      { label: 'LinkedIn Profile', value: socialMedia?.linkedin },
      { label: 'Bank Name', value: primaryBankInfo?.bankName },
      { label: 'Branch Name', value: primaryBankInfo?.branchName },
      { label: 'Account Name', value: primaryBankInfo?.accountName },
      { label: 'Account No', value: primaryBankInfo?.accountNo },
    ];
    for (const check of englishOnlyChecks) {
      if (check.value && containsBanglaScript(check.value)) {
        res.status(400).json({
          error: `${check.label} must be entered in English only.`,
        });
        return;
      }
    }

    const banglaNameChecks: Array<{ label: string; value?: string }> = [
      { label: 'Full Name (Bangla)', value: nameBn },
      { label: "Father's Name (Bangla)", value: fatherNameBn },
      { label: "Mother's Name (Bangla)", value: motherNameBn },
      { label: 'Spouse Name (Bangla)', value: spouseNameBn },
    ];
    for (const check of banglaNameChecks) {
      if (check.value && !isValidBanglaName(check.value)) {
        res.status(400).json({
          error: `${check.label} must be entered in Bangla script.`,
        });
        return;
      }
    }

    const hasNominees = req.body?.nominees !== undefined;
    let validatedNominees: UserRegistrationDetails['nominees'] | undefined;
    if (hasNominees) {
      const hasAnyNomineeIdentityFields =
        Array.isArray(req.body.nominees) &&
        req.body.nominees.some(
          (n: Record<string, unknown>) =>
            Boolean(n?.identityDocType || n?.identityFrontUrl || n?.identityBackUrl)
        );
      const nomineeValidation = validateAndNormalizeNominees(req.body.nominees, {
        requireIdentityDocs: hasAnyNomineeIdentityFields,
        maxCount: 1,
      });
      if ('error' in nomineeValidation) {
        res.status(400).json({ error: nomineeValidation.error });
        return;
      }
      validatedNominees = nomineeValidation.nominees;
    }

    // All non-admin member & manager credential updates (everything except password) require Admin approval
    if (viewer.role !== 'admin') {
      let createdReq!: ProfileChangeRequest;
      let currentProfileUser: (ReturnType<typeof sanitizeUser> & {
        registrationDetails?: UserRegistrationDetails;
      }) | null = null;
      const supersededPendingUrls: string[] = [];

      const nextPendingState = await updateDatabaseState((draft) => {
        const target = draft.users.find((u) => u.id === viewer.id);
        if (!target) return draft;

        if (email && email !== target.email.toLowerCase()) {
          const duplicate = draft.users.some(
            (u) => u.id !== target.id && u.email.toLowerCase() === email
          );
          if (duplicate) {
            throw new Error('EMAIL_IN_USE');
          }
        }

        let regDetails: UserRegistrationDetails | undefined;
        if (target.encryptedRegistrationDetails) {
          try {
            regDetails = decryptSensitiveObject<UserRegistrationDetails>(
              target.encryptedRegistrationDetails
            );
          } catch {
            regDetails = undefined;
          }
        }

        const normStr = (v: unknown) => String(v || '').trim();
        const requestedChanges: ProfileChangePayload = {};

        if (name !== undefined && name !== target.name) {
          requestedChanges.name = name;
        }
        if (hasNameBn && normStr(nameBn) !== normStr(regDetails?.nameBn)) {
          requestedChanges.nameBn = nameBn;
        }
        if (email && email !== target.email.toLowerCase()) {
          requestedChanges.email = email;
        }
        if (hasSecondaryEmail && normStr(secondaryEmail) !== normStr(regDetails?.secondaryEmail)) {
          requestedChanges.secondaryEmail = secondaryEmail || '';
        }
        if (mobile !== normStr(regDetails?.mobile)) {
          requestedChanges.mobile = mobile;
        }
        if (hasFatherName && normStr(fatherName) !== normStr(regDetails?.fatherName)) {
          requestedChanges.fatherName = fatherName;
        }
        if (hasFatherNameBn && normStr(fatherNameBn) !== normStr(regDetails?.fatherNameBn)) {
          requestedChanges.fatherNameBn = fatherNameBn;
        }
        if (hasMotherName && normStr(motherName) !== normStr(regDetails?.motherName)) {
          requestedChanges.motherName = motherName;
        }
        if (hasMotherNameBn && normStr(motherNameBn) !== normStr(regDetails?.motherNameBn)) {
          requestedChanges.motherNameBn = motherNameBn;
        }
        if (gender && gender !== regDetails?.gender) {
          requestedChanges.gender = gender;
        }
        if (maritalStatus && maritalStatus !== regDetails?.maritalStatus) {
          requestedChanges.maritalStatus = maritalStatus;
        }
        if (
          (hasSpouseName || maritalStatus === 'single') &&
          normStr(spouseName) !== normStr(regDetails?.spouseName)
        ) {
          requestedChanges.spouseName = spouseName ?? '';
        }
        if (
          (hasSpouseNameBn || maritalStatus === 'single') &&
          normStr(spouseNameBn) !== normStr(regDetails?.spouseNameBn)
        ) {
          requestedChanges.spouseNameBn = spouseNameBn ?? '';
        }
        if (hasDateOfBirth && normStr(dateOfBirth) !== normStr(regDetails?.dateOfBirth)) {
          requestedChanges.dateOfBirth = dateOfBirth;
        }
        if (hasNid && normStr(nid) !== normStr(regDetails?.nid)) {
          requestedChanges.nid = nid;
        }
        if (
          hasReference &&
          normStr(referenceMemberName) !== normStr(regDetails?.referenceMemberName)
        ) {
          requestedChanges.referenceMemberName = referenceMemberName;
        }
        if (occupation !== undefined && normStr(occupation) !== normStr(regDetails?.occupation)) {
          requestedChanges.occupation = occupation;
        }
        if (
          companyOrganization !== undefined &&
          normStr(companyOrganization) !== normStr(regDetails?.companyOrganization)
        ) {
          requestedChanges.companyOrganization = companyOrganization;
        }

        const prevPresentAddrJson = JSON.stringify(regDetails?.presentAddressDetails || null);
        const nextPresentAddrJson = JSON.stringify(presentAddressDetails || null);
        if (
          presentAddress !== normStr(regDetails?.presentAddress) ||
          (presentAddressDetails && prevPresentAddrJson !== nextPresentAddrJson)
        ) {
          requestedChanges.presentAddress = presentAddress;
          if (presentAddressDetails) {
            requestedChanges.presentAddressDetails = presentAddressDetails;
          }
        }

        const prevPermAddrJson = JSON.stringify(regDetails?.permanentAddressDetails || null);
        const nextPermAddrJson = JSON.stringify(permanentAddressDetails || null);
        if (
          permanentAddress !== normStr(regDetails?.permanentAddress) ||
          (permanentAddressDetails && prevPermAddrJson !== nextPermAddrJson)
        ) {
          requestedChanges.permanentAddress = permanentAddress;
          if (permanentAddressDetails) {
            requestedChanges.permanentAddressDetails = permanentAddressDetails;
          }
        }

        if (hasSocialMedia) {
          const prevSocial = {
            whatsapp: normStr(regDetails?.socialMedia?.whatsapp),
            facebook: normStr(regDetails?.socialMedia?.facebook),
            linkedin: normStr(regDetails?.socialMedia?.linkedin),
          };
          const nextSocial = {
            whatsapp: normStr(socialMedia?.whatsapp),
            facebook: normStr(socialMedia?.facebook),
            linkedin: normStr(socialMedia?.linkedin),
          };
          if (JSON.stringify(prevSocial) !== JSON.stringify(nextSocial)) {
            requestedChanges.socialMedia = socialMedia || {};
          }
        }

        if (hasPrimaryBankInfo) {
          const prevBank = {
            bankName: normStr(regDetails?.primaryBankInfo?.bankName),
            branchName: normStr(regDetails?.primaryBankInfo?.branchName),
            accountName: normStr(regDetails?.primaryBankInfo?.accountName),
            accountNo: normStr(regDetails?.primaryBankInfo?.accountNo),
          };
          const nextBank = {
            bankName: normStr(primaryBankInfo?.bankName),
            branchName: normStr(primaryBankInfo?.branchName),
            accountName: normStr(primaryBankInfo?.accountName),
            accountNo: normStr(primaryBankInfo?.accountNo),
          };
          if (JSON.stringify(prevBank) !== JSON.stringify(nextBank)) {
            requestedChanges.primaryBankInfo = primaryBankInfo || {
              bankName: '',
              branchName: '',
              accountName: '',
              accountNo: '',
            };
          }
        }

        if (
          hasPhotoUrl &&
          normStr(photoUrl) !== normStr(regDetails?.photoUrl || target.photoUrl) &&
          (normStr(photoUrl) !== '' || (gender ?? regDetails?.gender) === 'female')
        ) {
          requestedChanges.photoUrl = photoUrl || '';
        }

        if (hasNidFrontUrl && normStr(nidFrontUrl) !== normStr(regDetails?.nidFrontUrl)) {
          requestedChanges.nidFrontUrl = nidFrontUrl || '';
        }

        if (hasNidBackUrl && normStr(nidBackUrl) !== normStr(regDetails?.nidBackUrl)) {
          requestedChanges.nidBackUrl = nidBackUrl || '';
        }

        if (
          hasSignatureUrl &&
          normStr(signatureUrl) !== normStr(regDetails?.signatureUrl)
        ) {
          requestedChanges.signatureUrl = signatureUrl;
        }

        if (hasNominees && validatedNominees) {
          const prevNomJson = JSON.stringify(regDetails?.nominees || []);
          const nextNomJson = JSON.stringify(validatedNominees);
          if (prevNomJson !== nextNomJson) {
            requestedChanges.nominees = validatedNominees;
          }
        }

        if (Object.keys(requestedChanges).length === 0) {
          throw new Error('NO_CHANGES');
        }

        draft.profileChangeRequests = Array.isArray(draft.profileChangeRequests)
          ? draft.profileChangeRequests
          : [];

        // Replace any older pending request from the same user so queue stays tidy
        for (const oldReq of draft.profileChangeRequests) {
          if (oldReq.userId === target.id && oldReq.status === 'pending') {
            supersededPendingUrls.push(...collectProfileChangeMediaUrls(oldReq.requestedChanges));
          }
        }
        draft.profileChangeRequests = draft.profileChangeRequests.filter(
          (r) => !(r.userId === target.id && r.status === 'pending')
        );

        createdReq = {
          id: `profreq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: target.id,
          memberName: target.name,
          memberCode: target.memberCode,
          memberRole: target.role,
          requestedChanges,
          previousValues: extractPreviousProfileValues(requestedChanges, target, regDetails),
          status: 'pending',
          requestedAt: new Date().toISOString(),
        };
        draft.profileChangeRequests.unshift(createdReq);

        const approvers = draft.users.filter(
          (u) => u.status === 'active' && u.id !== target.id && userHasRole(u, 'admin')
        );
        approvers.forEach((adminUser) => {
          queueEmailNotification(draft, {
            type: 'profile_update_requested',
            recipientEmail: adminUser.email,
            recipientName: adminUser.name,
            recipientUserId: adminUser.id,
            subject: `Member Credential Update Approval Needed: ${target.name} (${target.memberCode})`,
            body: `${target.name} (${target.memberCode}) requested updates to their member credentials (${Object.keys(requestedChanges).join(', ')}). Please approve or decline in Member Registry / Admin Desk.`,
            relatedId: createdReq.id,
          });
        });

        const sanitized = sanitizeUserWithSessionRoles(draft, target, {
          activeBaseRole: viewer.role,
          activeSessionRole: viewer.activeSessionRole,
          sessionRoleLocked: viewer.sessionRoleLocked,
        });
        currentProfileUser = { ...sanitized, registrationDetails: regDetails };

        appendAuditLog(draft, {
          actor: sanitized,
          action: 'MEMBER_PROFILE_CHANGE_REQUESTED',
          resourceType: 'auth',
          resourceId: createdReq.id,
          summary: `${target.name} (${target.memberCode}) submitted member credential update request for Administrator approval`,
          payload: { requestId: createdReq.id, fields: Object.keys(requestedChanges) },
        });
        return draft;
      });

      if (!currentProfileUser) {
        res.status(404).json({ error: 'Member profile not found.' });
        return;
      }

      if (supersededPendingUrls.length > 0) {
        void cleanupOrphanedMediaAssets(
          supersededPendingUrls.map((url) => ({ url })),
          nextPendingState
        );
      }

      broadcastRealtimeEvent('profile:updated', { requestId: createdReq.id });
      broadcastRealtimeEvent('notification:created', { type: 'profile_update_requested' });
      res.status(202).json({
        pendingApproval: true,
        user: currentProfileUser,
        request: createdReq,
        message: 'Credential update request submitted for Administrator approval.',
      });
      return;
    }

    let updatedPublicUser: (ReturnType<typeof sanitizeUser> & {
      registrationDetails?: UserRegistrationDetails;
    }) | null = null;
    let rotatedSessionToken: string | undefined;
    const replacedAdminUrls: string[] = [];

    const nextDirectState = await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.id === viewer.id);
      if (!target) return draft;

      const prevTopPhoto = target.photoUrl;
      let emailChanged = false;

      if (email && email !== target.email.toLowerCase()) {
        const duplicate = draft.users.some(
          (u) => u.id !== target.id && u.email.toLowerCase() === email
        );
        if (duplicate) {
          throw new Error('EMAIL_IN_USE');
        }
        target.email = email;
        target.tokenVersion = (target.tokenVersion ?? 0) + 1;
        emailChanged = true;
      }

      if (name) {
        target.name = name;
      }

      target.phoneMasked = maskReference(mobile);
      if (photoUrl) {
        target.photoUrl = photoUrl;
      }

      let existingDetails: UserRegistrationDetails = {
        dateOfBirth: '',
        referenceMemberName: 'Amanah Administrator',
        mobile,
        occupation: occupation || '',
        companyOrganization: companyOrganization || '',
        nid: '',
        presentAddress,
        permanentAddress,
        photoUrl: target.photoUrl || '',
      };

      if (target.encryptedRegistrationDetails) {
        try {
          existingDetails = decryptSensitiveObject<UserRegistrationDetails>(
            target.encryptedRegistrationDetails
          );
        } catch {
          // fallback to baseline object if decryption fails
        }
      }
      replacedAdminUrls.push(...collectRegistrationMediaUrls(existingDetails, prevTopPhoto));

      if (hasPhotoUrl && !photoUrl && (gender ?? existingDetails.gender) === 'female') {
        target.photoUrl = undefined;
      }

      const nextMaritalStatus = maritalStatus ?? existingDetails.maritalStatus;
      const nextDetails: UserRegistrationDetails = {
        ...existingDetails,
        nameBn: hasNameBn ? nameBn || undefined : existingDetails.nameBn,
        fatherName: hasFatherName ? fatherName || existingDetails.fatherName : existingDetails.fatherName,
        fatherNameBn: hasFatherNameBn ? fatherNameBn || undefined : existingDetails.fatherNameBn,
        motherName: hasMotherName ? motherName || existingDetails.motherName : existingDetails.motherName,
        motherNameBn: hasMotherNameBn ? motherNameBn || undefined : existingDetails.motherNameBn,
        gender: gender ?? existingDetails.gender,
        maritalStatus: nextMaritalStatus,
        spouseName:
          nextMaritalStatus === 'single'
            ? undefined
            : hasSpouseName
              ? spouseName || undefined
              : existingDetails.spouseName,
        spouseNameBn:
          nextMaritalStatus === 'single'
            ? undefined
            : hasSpouseNameBn
              ? spouseNameBn || undefined
              : existingDetails.spouseNameBn,
        dateOfBirth: hasDateOfBirth ? dateOfBirth || existingDetails.dateOfBirth : existingDetails.dateOfBirth,
        referenceMemberName: hasReference
          ? referenceMemberName || existingDetails.referenceMemberName
          : existingDetails.referenceMemberName,
        secondaryEmail: hasSecondaryEmail
          ? secondaryEmail || undefined
          : existingDetails.secondaryEmail,
        mobile,
        occupation: occupation !== undefined ? occupation : existingDetails.occupation,
        companyOrganization:
          companyOrganization !== undefined
            ? companyOrganization
            : existingDetails.companyOrganization,
        nid: hasNid ? nid || existingDetails.nid : existingDetails.nid,
        presentAddress,
        permanentAddress,
        presentAddressDetails: presentAddressDetails ?? existingDetails.presentAddressDetails,
        permanentAddressDetails: permanentAddressDetails ?? existingDetails.permanentAddressDetails,
        socialMedia: hasSocialMedia ? socialMedia : existingDetails.socialMedia,
        primaryBankInfo: hasPrimaryBankInfo ? primaryBankInfo : existingDetails.primaryBankInfo,
        photoUrl:
          (gender ?? existingDetails.gender) === 'female' && hasPhotoUrl && !photoUrl
            ? ''
            : photoUrl || existingDetails.photoUrl,
        nidFrontUrl: hasNidFrontUrl ? nidFrontUrl || undefined : existingDetails.nidFrontUrl,
        nidBackUrl: hasNidBackUrl ? nidBackUrl || undefined : existingDetails.nidBackUrl,
        signatureUrl: hasSignatureUrl ? signatureUrl || undefined : existingDetails.signatureUrl,
        nominees: hasNominees && validatedNominees ? validatedNominees : existingDetails.nominees,
      };

      target.encryptedRegistrationDetails = encryptSensitiveObject(nextDetails);

      const sanitized = sanitizeUserWithSessionRoles(draft, target, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      if (emailChanged) {
        rotatedSessionToken = signAuthToken(
          target,
          viewer.role,
          viewer.sessionRoleLocked ? viewer.activeSessionRole : undefined
        );
      }
      updatedPublicUser = {
        ...sanitized,
        registrationDetails: nextDetails,
      };

      appendAuditLog(draft, {
        actor: sanitized,
        action: 'MEMBER_PROFILE_UPDATED',
        resourceType: 'auth',
        resourceId: target.id,
        summary: `${target.name} (${target.memberCode}) updated encrypted member credentials`,
        payload: {
          userId: target.id,
          email: target.email,
          phoneMasked: target.phoneMasked,
        },
      });

      return draft;
    });

    if (!updatedPublicUser) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }

    if (replacedAdminUrls.length > 0) {
      void cleanupOrphanedMediaAssets(
        replacedAdminUrls.map((url) => ({ url })),
        nextDirectState
      );
    }

    if (rotatedSessionToken) {
      setAuthCookie(req, res, rotatedSessionToken);
    }

    broadcastRealtimeEvent('members:updated', { userId: viewer.id });
    broadcastRealtimeEvent('audit:updated', {
      action: 'MEMBER_PROFILE_UPDATED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({
      pendingApproval: false,
      user: updatedPublicUser,
      ...(rotatedSessionToken ? { sessionToken: rotatedSessionToken } : {}),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
      res.status(409).json({ error: 'Another member account already uses that email address.' });
      return;
    }
    if (err instanceof Error && err.message === 'NO_CHANGES') {
      res.status(400).json({ error: 'No changes detected compared to your saved credentials.' });
      return;
    }
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update member profile.' });
  }
});

apiRouter.patch(
  '/profile/change-requests/:id/review',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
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
        res.status(400).json({ error: 'Provide a note explaining why the profile update was declined.' });
        return;
      }

      let reviewedReq: ProfileChangeRequest | null = null;
      const orphanCandidateUrls: string[] = [];
      const nextReviewState = await updateDatabaseState((draft) => {
        draft.profileChangeRequests = Array.isArray(draft.profileChangeRequests)
          ? draft.profileChangeRequests
          : [];
        const targetReq = draft.profileChangeRequests.find((r) => r.id === id);
        if (!targetReq) return draft;
        if (targetReq.status !== 'pending') {
          throw new Error('ALREADY_REVIEWED');
        }

        const member = draft.users.find((u) => u.id === targetReq.userId);
        if (!member) {
          throw new Error('USER_NOT_FOUND');
        }

        const reviewedAt = new Date().toISOString();
        targetReq.status = decision;
        targetReq.reviewedBy = viewer.id;
        targetReq.reviewerName = viewer.name;
        targetReq.reviewedAt = reviewedAt;
        targetReq.reviewNote = reviewNote || undefined;

        if (decision === 'rejected') {
          orphanCandidateUrls.push(...collectProfileChangeMediaUrls(targetReq.requestedChanges));
        }

        if (decision === 'approved') {
          const prevMemberPhoto = member.photoUrl;
          const ch = targetReq.requestedChanges;
          if (ch.email && ch.email !== member.email.toLowerCase()) {
            const duplicate = draft.users.some(
              (u) => u.id !== member.id && u.email.toLowerCase() === ch.email
            );
            if (duplicate) {
              throw new Error('EMAIL_IN_USE');
            }
            member.email = ch.email;
            member.tokenVersion = (member.tokenVersion ?? 0) + 1;
          }
          if (ch.name) {
            member.name = ch.name;
          }
          if (ch.mobile) {
            member.phoneMasked = maskReference(ch.mobile);
          }
          if (ch.photoUrl) {
            member.photoUrl = ch.photoUrl;
          }

          let existingDetails: UserRegistrationDetails = {
            dateOfBirth: '',
            referenceMemberName: 'Amanah Administrator',
            mobile: ch.mobile || '',
            occupation: ch.occupation || '',
            companyOrganization: ch.companyOrganization || '',
            nid: '',
            presentAddress: ch.presentAddress || '',
            permanentAddress: ch.permanentAddress || '',
            photoUrl: member.photoUrl || '',
          };
          if (member.encryptedRegistrationDetails) {
            try {
              existingDetails = decryptSensitiveObject<UserRegistrationDetails>(
                member.encryptedRegistrationDetails
              );
            } catch {
              // ignore
            }
          }
          orphanCandidateUrls.push(
            ...collectRegistrationMediaUrls(existingDetails, prevMemberPhoto)
          );

          if (ch.photoUrl === '' && (ch.gender ?? existingDetails.gender) === 'female') {
            member.photoUrl = undefined;
          }

          if (!targetReq.previousValues) {
            targetReq.previousValues = extractPreviousProfileValues(
              targetReq.requestedChanges,
              member,
              existingDetails
            );
          }

          const nextMaritalStatus = ch.maritalStatus ?? existingDetails.maritalStatus;
          const nextSocial =
            ch.socialMedia !== undefined
              ? ch.socialMedia.whatsapp || ch.socialMedia.facebook || ch.socialMedia.linkedin
                ? ch.socialMedia
                : undefined
              : existingDetails.socialMedia;
          const nextBank =
            ch.primaryBankInfo !== undefined
              ? ch.primaryBankInfo.bankName ||
                ch.primaryBankInfo.branchName ||
                ch.primaryBankInfo.accountName ||
                ch.primaryBankInfo.accountNo
                ? ch.primaryBankInfo
                : undefined
              : existingDetails.primaryBankInfo;

          const nextDetails: UserRegistrationDetails = {
            ...existingDetails,
            nameBn: ch.nameBn !== undefined ? ch.nameBn || undefined : existingDetails.nameBn,
            fatherName:
              ch.fatherName !== undefined
                ? ch.fatherName || existingDetails.fatherName
                : existingDetails.fatherName,
            fatherNameBn:
              ch.fatherNameBn !== undefined
                ? ch.fatherNameBn || undefined
                : existingDetails.fatherNameBn,
            motherName:
              ch.motherName !== undefined
                ? ch.motherName || existingDetails.motherName
                : existingDetails.motherName,
            motherNameBn:
              ch.motherNameBn !== undefined
                ? ch.motherNameBn || undefined
                : existingDetails.motherNameBn,
            gender: ch.gender ?? existingDetails.gender,
            maritalStatus: nextMaritalStatus,
            spouseName:
              nextMaritalStatus === 'single'
                ? undefined
                : ch.spouseName !== undefined
                  ? ch.spouseName || undefined
                  : existingDetails.spouseName,
            spouseNameBn:
              nextMaritalStatus === 'single'
                ? undefined
                : ch.spouseNameBn !== undefined
                  ? ch.spouseNameBn || undefined
                  : existingDetails.spouseNameBn,
            dateOfBirth:
              ch.dateOfBirth !== undefined
                ? ch.dateOfBirth || existingDetails.dateOfBirth
                : existingDetails.dateOfBirth,
            referenceMemberName:
              ch.referenceMemberName !== undefined
                ? ch.referenceMemberName || existingDetails.referenceMemberName
                : existingDetails.referenceMemberName,
            secondaryEmail:
              ch.secondaryEmail !== undefined
                ? ch.secondaryEmail || undefined
                : existingDetails.secondaryEmail,
            mobile: ch.mobile ?? existingDetails.mobile,
            occupation: ch.occupation !== undefined ? ch.occupation : existingDetails.occupation,
            companyOrganization:
              ch.companyOrganization !== undefined
                ? ch.companyOrganization
                : existingDetails.companyOrganization,
            nid: ch.nid !== undefined ? ch.nid || existingDetails.nid : existingDetails.nid,
            presentAddress: ch.presentAddress ?? existingDetails.presentAddress,
            permanentAddress: ch.permanentAddress ?? existingDetails.permanentAddress,
            presentAddressDetails:
              ch.presentAddressDetails ?? existingDetails.presentAddressDetails,
            permanentAddressDetails:
              ch.permanentAddressDetails ?? existingDetails.permanentAddressDetails,
            socialMedia: nextSocial,
            primaryBankInfo: nextBank,
            photoUrl:
              ch.photoUrl !== undefined ? ch.photoUrl : existingDetails.photoUrl,
            nidFrontUrl:
              ch.nidFrontUrl !== undefined
                ? ch.nidFrontUrl || undefined
                : existingDetails.nidFrontUrl,
            nidBackUrl:
              ch.nidBackUrl !== undefined
                ? ch.nidBackUrl || undefined
                : existingDetails.nidBackUrl,
            signatureUrl:
              ch.signatureUrl !== undefined
                ? ch.signatureUrl || undefined
                : existingDetails.signatureUrl,
            nominees: ch.nominees !== undefined ? ch.nominees : existingDetails.nominees,
          };
          member.encryptedRegistrationDetails = encryptSensitiveObject(nextDetails);
        }

        reviewedReq = targetReq;

        queueEmailNotification(draft, {
          type: 'profile_update_reviewed',
          recipientEmail: member.email,
          recipientName: member.name,
          recipientUserId: member.id,
          subject:
            decision === 'approved'
              ? 'Member Credentials Update Approved'
              : 'Member Credentials Update Declined — Please Review Note',
          body:
            decision === 'approved'
              ? `Assalamu Alaikum ${member.name}, your requested member credential updates have been approved by Administrator ${viewer.name}.`
              : `Assalamu Alaikum ${member.name}, your member credential update request was declined by Administrator ${viewer.name}. Note: ${reviewNote}`,
          relatedId: targetReq.id,
        });

        appendAuditLog(draft, {
          actor: viewer,
          action: decision === 'approved' ? 'PROFILE_CHANGE_APPROVED' : 'PROFILE_CHANGE_REJECTED',
          resourceType: 'auth',
          resourceId: targetReq.id,
          summary: `${viewer.name} ${decision} member credential update request for ${member.name} (${member.memberCode})`,
          payload: {
            requestId: targetReq.id,
            targetUserId: member.id,
            decision,
            reviewNote: reviewNote || undefined,
          },
        });
        return draft;
      });

      if (!reviewedReq) {
        res.status(404).json({ error: 'Profile update request not found.' });
        return;
      }

      if (orphanCandidateUrls.length > 0) {
        void cleanupOrphanedMediaAssets(
          orphanCandidateUrls.map((url) => ({ url })),
          nextReviewState
        );
      }

      broadcastRealtimeEvent('profile:updated', { requestId: id, decision });
      broadcastRealtimeEvent('members:updated', { userId: (reviewedReq as ProfileChangeRequest).userId });
      broadcastRealtimeEvent('notification:created', { type: 'profile_update_reviewed' });
      res.json({ request: reviewedReq });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_REVIEWED') {
        res.status(409).json({ error: 'This profile update request has already been reviewed.' });
        return;
      }
      if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
        res.status(409).json({ error: 'Requested email address is already used by another user.' });
        return;
      }
      console.error('Review profile change request error:', err);
      res.status(500).json({ error: 'Failed to review profile change request.' });
    }
  }
);

// ---------------------------------------------------------------------------
// 2. Real-time Dashboard Overview & Gemini Slip Verification
// ---------------------------------------------------------------------------

apiRouter.post(
  ['/receipts/verify', '/gemini/verify-receipt'],
  requireAuth,
  geminiRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const imageBase64 = String(req.body?.imageBase64 || '').trim();
      if (!imageBase64) {
        res.status(400).json({ error: 'Receipt image payload is required.' });
        return;
      }
      const state = await loadDatabaseState();
      const result = await verifyPaymentReceiptImage({
        imageBase64,
        currency: state.fundConfig.currency,
      });
      res.json({ extraction: result });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to analyze payment receipt with Gemini AI.';
      const status = message.startsWith('INVALID_RECEIPT_PAYLOAD:')
        ? 400
        : message.includes('GEMINI_API_KEY')
          ? 503
          : 500;
      res.status(status).json({
        error: message.replace(/^INVALID_RECEIPT_PAYLOAD:\s*/, ''),
      });
    }
  }
);

const ALLOWED_AI_REWRITE_CONTEXTS = new Set<AiRewriteContext>([
  'meeting_schedule',
  'notice',
  'loan_purpose',
  'poll',
  'investment_thesis',
  'faq',
  'general',
]);

apiRouter.post(
  ['/assistant/rewrite', '/ai/rewrite'],
  requireAuth,
  groqAiRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const rawContext = String(req.body?.context || 'general').trim() as AiRewriteContext;
      const context: AiRewriteContext = ALLOWED_AI_REWRITE_CONTEXTS.has(rawContext)
        ? rawContext
        : 'general';

      if (
        context === 'meeting_schedule' ||
        context === 'notice' ||
        context === 'poll'
      ) {
        const currentState = await loadDatabaseState();
        if (!hasGovernanceCommitteeAccess(currentState, viewer)) {
          res.status(403).json({
            error:
              'Only administrators or seated committee members can rewrite governance communications.',
          });
          return;
        }
      }

      if (
        (context === 'investment_thesis' || context === 'faq') &&
        viewer.role !== 'admin'
      ) {
        res.status(403).json({
          error: 'Only administrators can rewrite site settings or FAQ entries.',
        });
        return;
      }

      const text = String(req.body?.text || '').trim();
      const title =
        req.body?.title !== undefined ? String(req.body.title || '').trim() : undefined;
      const toneRaw = String(req.body?.tone || 'clear').trim();
      const tone: AiRewriteTone =
        toneRaw === 'concise' || toneRaw === 'formal' ? toneRaw : 'clear';

      if (!text && !title) {
        res.status(400).json({ error: 'Enter text or a headline before requesting an AI rewrite.' });
        return;
      }
      if (text.length > 6000 || (title && title.length > 400)) {
        res.status(400).json({ error: 'Input exceeds maximum rewrite length.' });
        return;
      }

      const result = await rewriteCooperativeText({
        text,
        title,
        context,
        tone,
      });

      res.json({ result });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to rewrite text with Groq AI.';
      const status = message.includes('GROQ_API_KEY') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  }
);

apiRouter.get('/dashboard', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadAndSyncOverdueState();
    const overview = buildDashboardOverview(state, req.authUser!);
    res.json(overview);
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load treasury overview.' });
  }
});

// ---------------------------------------------------------------------------
// 3. Monthly Contributions (Bank / MFS -> Manager Approval)
// ---------------------------------------------------------------------------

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
        body: `Assalamu Alaikum ${payer.name}, Accounts Committee (${viewer.name}) assigned you to send ${totalAssignedNow} ${draft.fundConfig.currency} (${breakdownLabel}) via P2P (${payout.provider}${payout.accountMasked ? ` · ${payout.accountMasked}` : ''}) directly to ${targetLoan.borrowerName} (${targetLoan.borrowerCode}) for ${targetLoan.applicationId || targetLoan.id}.${note ? ` Note from Accounts Committee: "${note}"` : ''} Open your dashboard to view full account details and submit the transfer reference.`,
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
                ? `P2P Reassignment Required: ${viewer.name} (${viewer.memberCode}) → ${primary.recipientName} (${appId})`
                : `P2P Assignment Update: ${viewer.name} (${viewer.memberCode}) → ${primary.recipientName} (${appId})`,
              body: needsReassignment
                ? `${viewer.name} (${viewer.memberCode}) reported an inability to complete the assigned payment of ${totalAmount} ${currency} (${breakdownLabel}) for ${primary.recipientName} (${appId}). Member statement: "${finalMessage}". Please review Accounts Desk → P2P Routing to cancel this assignment and designate another member promptly.`
                : `${viewer.name} (${viewer.memberCode}) shared an update regarding the assigned payment of ${totalAmount} ${currency} (${breakdownLabel}) for ${primary.recipientName} (${appId}): "${finalMessage}".`,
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
              `Sender Account: ${storedPaymentDetails.senderAccount}`,
              ...(storedPaymentDetails.referenceId
                ? [`Reference: ${storedPaymentDetails.referenceId}`]
                : []),
              ...(storedPaymentDetails.plannedDate
                ? [`Expected Date: ${storedPaymentDetails.plannedDate}`]
                : []),
              ...(storedPaymentDetails.note ? [`Note: ${storedPaymentDetails.note}`] : []),
            ];
            queueEmailNotification(draft, {
              type: 'p2p_assignment_payment_details',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `P2P Payment Details Submitted by ${viewer.name} (${viewer.memberCode}) · ${totalAmount} ${currency} (${appId})`,
              body: `Assalamu Alaikum ${borrower.name}, ${viewer.name} (${viewer.memberCode}) has responded regarding your Qard Hasan application ${appId} (${breakdownLabel} = ${totalAmount} ${currency}). Member statement: "${finalMessage}". Payment details: ${detailsParts.join(' · ')}. Please visit your Qard Hasan desk to monitor incoming funds.`,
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
    if (viewer.role === 'admin') {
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
            subject: `P2P Transfer Sent — Please Acknowledge Receipt (${amount} ${draft.fundConfig.currency})`,
            body: `Assalamu Alaikum ${recipientUser.name}, ${viewer.name} (${viewer.memberCode}) sent a P2P monthly savings deposit of ${amount} ${draft.fundConfig.currency} directly to your account via ${providerName} (Ref ${maskReference(referenceId)}) for your Qard Hasan (${targetLoan.applicationId || targetLoan.id}). Confirm receipt in the app to record this transaction in the cooperative ledger.`,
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
                ? `Central Account Deposit Batch (${count} months): ${viewer.name}`
                : `Central Account Savings Verification: ${viewer.name} (${monthsLabel})`,
            body: `${viewer.name} (${viewer.memberCode}) submitted ${count > 1 ? `a consolidated ${count}-month savings deposit totaling` : 'a monthly savings deposit of'} ${amount} ${draft.fundConfig.currency} to the Central Account via ${channel.toUpperCase()} (${providerName}, Ref ${maskReference(referenceId)}) for ${monthsLabel}. Please confirm bank SMS receipt in Verification Desk.`,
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
                ? `Assalamu Alaikum ${payer.name}, ${viewer.name} acknowledged receipt of your P2P contribution (${totalBatchAmount} ${draft.fundConfig.currency} for ${monthsLabel}). It is now officially recorded in the cooperative ledger.`
                : `Assalamu Alaikum ${payer.name}, ${viewer.name} disputed your P2P transfer (${totalBatchAmount} ${draft.fundConfig.currency} for ${monthsLabel}). Note: "${note}".`,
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
              body: `Assalamu Alaikum ${member.name}, your Central Account savings of ${target.amount} ${draft.fundConfig.currency} via ${target.providerName} (${target.billingMonth}) has been confirmed by ${verifierRoleLabel} (${viewer.name}) and added to the cooperative fund balance.`,
              relatedId: target.id,
            });
          } else {
            queueEmailNotification(draft, {
              type: 'contribution_rejected',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Savings Denied — Action Needed (${target.billingMonth})`,
              body: `Assalamu Alaikum ${member.name}, your savings submission (${target.amount} ${draft.fundConfig.currency} for ${target.billingMonth}) was denied by ${viewer.name}. Correction Note: "${target.reviewNote}". Please correct your transaction details and resubmit in Monthly Savings.`,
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

// ---------------------------------------------------------------------------
// 4. Qard Hasan Loans, Eligibility, Member Voting, Disbursement & Repayments
// ---------------------------------------------------------------------------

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
    if (viewer.role === 'admin') {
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

      if (viewer.role === 'admin') {
        throw new Error('ADMIN_CANNOT_SHURA_SIGN');
      }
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
            subject: `Shura Committee Declined Application (${appId})`,
            body: `Assalamu Alaikum ${borrower.name}, your Qard Hasan application (${appId}) was declined by the Shura Committee with reason: "${reason}". It has NOT been forwarded to the Accounts Committee. From your Qard Hasan dashboard you may either Acknowledge & Dismiss it, or Appeal / Resend it for reconsideration.`,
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

          // Push notification BEFORE forwarding to Accounts Committee
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_shura_all_signed',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `All ${approveCount} Shura Signatures Verified (${appId})`,
              body: `Assalamu Alaikum ${borrower.name}, all ${approveCount} Shura Committee members have signed your Qard Hasan application (${appId}). Preparing transfer to the Accounts Committee.`,
              relatedId: loan.id,
            });
          }

          loan.status = 'approved_pending_disbursement';
          loan.approvedAt = reviewedAt;
          loan.shuraCompletedAt = reviewedAt;
          loan.shuraDeclineSummary = undefined;
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso: reviewedAt,
          });

          // Push notification AFTER forwarding to Accounts Committee
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_accounts_handover',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Forwarded to Accounts Committee (${appId})`,
              body: `Assalamu Alaikum ${borrower.name}, your signed Qard Hasan application (${appId}) for ${loan.amount} ${currency} has now been forwarded to the Accounts Committee for Bank/MFS disbursement.`,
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
              body: `All ${approveCount} Shura Committee members signed ${loan.borrowerName}'s Qard Hasan application (${appId}) for ${loan.amount} ${currency}. Please disburse via Bank or MFS in Qard Hasan → Accounts Committee Disbursement.`,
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
    if (viewer.role === 'admin') {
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
              ? `Assalamu Alaikum ${borrower.name}, ${viewer.name} revealed the Qard Hasan vote result for ${loan.applicationId || loan.id} (${approveCount} approve vs ${rejectCount} reject). Your request is approved and awaiting Accounts Committee disbursement confirmation (fund balance will deduct upon confirmation).`
              : `Assalamu Alaikum ${borrower.name}, ${viewer.name} revealed the vote result for ${loan.applicationId || loan.id} (${approveCount} approve vs ${rejectCount} reject; ${loan.requiredApprovals} required). The request was not approved.`,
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
                ? `Assalamu Alaikum ${borrower.name}, your Qard Hasan request (${loan.applicationId || loan.id}) for ${loan.amount} ${draft.fundConfig.currency} has been approved during administrative review by ${viewer.name} and queued for treasury disbursement.${reviewNote ? ` Note: ${reviewNote}` : ''}`
                : `Assalamu Alaikum ${borrower.name}, your Qard Hasan request (${loan.applicationId || loan.id}) for ${loan.amount} ${draft.fundConfig.currency} was declined during administrative review by ${viewer.name}.${reviewNote ? ` Reason: ${reviewNote}` : ''}`,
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
              body: `Assalamu Alaikum ${borrower.name}, due to ${plan.monthKey} monthly collection capacity and urgent application priority order, Accounts Committee scheduled your Qard Hasan (${loan.applicationId || loan.id}, ${loan.amount} ${draft.fundConfig.currency}) for priority review in ${nextMonthKey}.`,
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
            body: `Assalamu Alaikum ${shuraUser.name}, Accounts Committee member ${viewer.name} returned ${returnedLoans.length} approved Qard Hasan application(s) (${appIds}) for priority re-ordering. Total demand: ${totalDemand} ${draft.fundConfig.currency} vs. ${monthKey} collection goal: ${collectionGoal} ${draft.fundConfig.currency}. Reason: "${reason}". Please waitlist next-month applications or mark eligible ones for central fund cheque disbursement.`,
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
              body: `Assalamu Alaikum ${borrower.name}, following priority review against this month's collection goal, Shura Committee placed your Qard Hasan application (${appId}, ${loan.amount} ${draft.fundConfig.currency}) on the waiting list for ${nextMonthKey}.`,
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
              body: `Assalamu Alaikum ${holder.name}, Shura Committee member ${viewer.name} marked Qard Hasan application ${appId} for ${loan.borrowerName} (${loan.amount} ${draft.fundConfig.currency}) to be disbursed from the central fund by cheque. Any Bank Account Holder can enter the cheque transaction in Bank Desk to initiate this Qard Hasan.`,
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
              body: `Assalamu Alaikum ${borrower.name}, Shura Committee marked your Qard Hasan application (${appId}, ${loan.amount} ${draft.fundConfig.currency}) for disbursement from the central fund by cheque. Once a Bank Account Holder records the cheque transaction, your Qard Hasan will become active.`,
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
            subject: `Qard Hasan Disbursed by Cheque & Active: ${appId}`,
            body: `Assalamu Alaikum ${borrower.name}, Bank Account Holder ${viewer.name} recorded central fund cheque #${chequeNumber} (${finalBankName}) for ${loan.amount} ${draft.fundConfig.currency} (${appId}). Your Qard Hasan is now active and your 1st installment due date is ${firstDueDate}.`,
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

apiRouter.post(
  '/loans/:id/accounts-decision',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const rawAction = String(req.body?.action || '').trim();
      const action =
        rawAction === 'approve_allocate' ||
        rawAction === 'defer_next_month' ||
        rawAction === 'reactivate_deferred'
          ? rawAction
          : null;
      if (!action) {
        res.status(400).json({
          error:
            'Action must be "approve_allocate", "defer_next_month", or "reactivate_deferred".',
        });
        return;
      }

      const settlementChannel: SettlementChannel =
        req.body?.settlementChannel === 'p2p' ? 'p2p' : 'central_account';
      const note = String(req.body?.note || '').trim();
      const requestedDeferMonth = String(req.body?.deferToMonth || '').trim();

      let updatedLoan: LoanRequest | null = null;

      const latestState = await updateDatabaseState((draft) => {
        if (!hasAccountsCommitteeAccess(draft, viewer)) {
          throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
        }

        const loan = draft.loans.find((l) => l.id === id);
        if (!loan) return draft;

        if (loan.borrowerId === viewer.id) {
          throw new Error('CANNOT_SELF_REVIEW');
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const { monthKey: currentMonthKey } = getDhakaCurrentYearMonth(now);
        const nextMonthKey =
          requestedDeferMonth && /^\d{4}-\d{2}$/.test(requestedDeferMonth)
            ? requestedDeferMonth
            : shiftYearMonth(currentMonthKey, 1);

        if (action === 'reactivate_deferred') {
          if (loan.status !== 'deferred_next_month') {
            throw new Error('NOT_DEFERRED');
          }
          loan.status = 'approved_pending_disbursement';
          loan.deferralReason = undefined;
          loan.deferredAt = undefined;
          loan.deferredBy = undefined;
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso,
          });
          updatedLoan = loan;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_REACTIVATED_FROM_DEFERRAL',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Accounts) reactivated deferred loan ${loan.applicationId || loan.id} for current cycle`,
            payload: { loanId: loan.id, note: note || undefined },
          });
          return draft;
        }

        if (
          loan.status !== 'approved_pending_disbursement' &&
          loan.status !== 'pending_accounts_decision' &&
          loan.status !== 'deferred_next_month'
        ) {
          throw new Error('NOT_READY_FOR_ACCOUNTS_DECISION');
        }
        if (loan.shuraDeclineSummary) {
          throw new Error('NOT_READY_FOR_ACCOUNTS_DECISION');
        }
        if (Array.isArray(loan.shuraReviews) && loan.shuraReviews.length > 0) {
          const { approveCount, hasDecline } = countShuraApprovalsInRound(loan);
          if (hasDecline || approveCount < SHURA_REQUIRED_SIGNATURES) {
            throw new Error('NOT_READY_FOR_ACCOUNTS_DECISION');
          }
        }

        const breakdownRes = normalizeFundingBreakdown({
          loanAmount: loan.amount,
          requestedSource: req.body?.fundingSource,
          requestedBreakdown: req.body?.fundingBreakdown,
        });
        if (!breakdownRes.ok && 'error' in breakdownRes) {
          throw new Error(`INVALID_BREAKDOWN:${breakdownRes.error}`);
        }
        const { fundingSource, fundingBreakdown } = breakdownRes;

        if (action === 'defer_next_month') {
          loan.status = 'deferred_next_month';
          loan.deferredFromMonth = currentMonthKey;
          loan.deferredToMonth = nextMonthKey;
          loan.deferralReason =
            note || `Deferred to ${nextMonthKey} by Accounts Committee priority review.`;
          loan.deferredAt = nowIso;
          loan.deferredBy = viewer.name;
          loan.accountsDecision = {
            decidedById: viewer.id,
            decidedByName: viewer.name,
            decidedByCode: viewer.memberCode,
            decidedAt: nowIso,
            action: 'defer_next_month',
            settlementChannel,
            fundingSource,
            fundingBreakdown,
            scheduledForMonth: nextMonthKey,
            note: loan.deferralReason,
            signatureHash: computeSha256Hash({
              kind: 'accounts_decision',
              loanId: loan.id,
              action: 'defer_next_month',
              decidedBy: viewer.id,
              decidedAt: nowIso,
            }),
          };
          loan.signedApplicationJson = buildSignedLoanApplicationJson({
            state: draft,
            loan,
            nowIso,
          });
          updatedLoan = loan;

          const borrower = draft.users.find((u) => u.id === loan.borrowerId);
          if (borrower) {
            queueEmailNotification(draft, {
              type: 'loan_deferred_next_month',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Qard Hasan Deferred to ${nextMonthKey} (${loan.applicationId || loan.id})`,
              body: `Assalamu Alaikum ${borrower.name}, Accounts Committee reviewed ${loan.applicationId || loan.id} (${loan.amount} ${draft.fundConfig.currency}) and scheduled disbursement for ${nextMonthKey}. Note: ${loan.deferralReason}`,
              relatedId: loan.id,
            });
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: 'LOAN_DEFERRED_NEXT_MONTH',
            resourceType: 'loan',
            resourceId: loan.id,
            summary: `${viewer.name} (Accounts) deferred ${loan.applicationId || loan.id} to ${nextMonthKey}`,
            payload: {
              loanId: loan.id,
              deferredFromMonth: currentMonthKey,
              deferredToMonth: nextMonthKey,
              reason: loan.deferralReason,
            },
          });
          return draft;
        }

        // approve_allocate
        if (settlementChannel === 'central_account') {
          const pools = computeSeparatedFundPools(draft);
          if (
            fundingBreakdown.fromMonthlyContributions > 0 &&
            fundingBreakdown.fromMonthlyContributions > pools.monthlyContributionsAvailable + 0.05
          ) {
            throw new Error(
              `POOL_SHORTFALL:Monthly Savings (${pools.monthlyContributionsAvailable})`
            );
          }
          if (
            fundingBreakdown.fromInstallmentRefunds > 0 &&
            fundingBreakdown.fromInstallmentRefunds > pools.installmentRefundsAvailable + 0.05
          ) {
            throw new Error(
              `POOL_SHORTFALL:Installment Refunds (${pools.installmentRefundsAvailable})`
            );
          }
          if (loan.amount > pools.centralAccountCashBalance + 0.05) {
            throw new Error('INSUFFICIENT_CENTRAL_CASH');
          }
        }

        const decisionRecord: AccountsCommitteeDecision = {
          decidedById: viewer.id,
          decidedByName: viewer.name,
          decidedByCode: viewer.memberCode,
          decidedAt: nowIso,
          action: 'approve_allocate',
          settlementChannel,
          fundingSource,
          fundingBreakdown,
          scheduledForMonth: currentMonthKey,
          ...(note ? { note } : {}),
          signatureHash: computeSha256Hash({
            kind: 'accounts_decision',
            loanId: loan.id,
            action: 'approve_allocate',
            settlementChannel,
            fundingSource,
            fundingBreakdown,
            decidedBy: viewer.id,
            decidedAt: nowIso,
          }),
        };

        loan.status = 'approved_pending_disbursement';
        loan.accountsDecision = decisionRecord;
        loan.deferralReason = undefined;
        loan.deferredAt = undefined;
        loan.deferredBy = undefined;
        loan.signedApplicationJson = buildSignedLoanApplicationJson({
          state: draft,
          loan,
          nowIso,
        });
        updatedLoan = loan;

        const borrower = draft.users.find((u) => u.id === loan.borrowerId);
        if (borrower) {
          queueEmailNotification(draft, {
            type: 'loan_accounts_handover',
            recipientEmail: borrower.email,
            recipientName: borrower.name,
            recipientUserId: borrower.id,
            subject: `Funding Plan Decided (${settlementChannel === 'p2p' ? 'P2P Direct' : 'Central Account'}): ${loan.applicationId || loan.id}`,
            body: `Assalamu Alaikum ${borrower.name}, Accounts Committee assigned ${loan.applicationId || loan.id} (${loan.amount} ${draft.fundConfig.currency}) to ${settlementChannel === 'p2p' ? 'P2P Direct member transfers (acknowledge receipt as members send funds)' : 'Central Account Bank/MFS disbursement'} from ${fundingSource.replace(/_/g, ' ')}.`,
            relatedId: loan.id,
          });
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: 'ACCOUNTS_FUNDING_DECIDED',
          resourceType: 'loan',
          resourceId: loan.id,
          summary: `${viewer.name} (Accounts) allocated ${loan.applicationId || loan.id} via ${settlementChannel} from ${fundingSource}`,
          payload: {
            loanId: loan.id,
            settlementChannel,
            fundingSource,
            fundingBreakdown,
          },
        });

        return draft;
      });

      if (!updatedLoan) {
        res.status(404).json({ error: 'Loan request not found.' });
        return;
      }

      broadcastRealtimeEvent('loan:reviewed', {
        loanId: id,
        decision: action,
        status: (updatedLoan as LoanRequest).status,
      });
      broadcastRealtimeEvent('notification:created', {
        type:
          action === 'defer_next_month'
            ? 'loan_deferred_next_month'
            : 'loan_accounts_handover',
      });
      broadcastRealtimeEvent('audit:updated', {
        action:
          action === 'defer_next_month' ? 'LOAN_DEFERRED_NEXT_MONTH' : 'ACCOUNTS_FUNDING_DECIDED',
        resourceType: 'loan',
        resourceId: id,
      });

      res.json({ loan: hydrateLoanForViewer(updatedLoan, viewer, latestState) });
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
        res.status(403).json({
          error: 'Only active Accounts Committee members can decide Qard Hasan funding or deferrals.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
        res.status(403).json({
          error: 'Governance rule: Committee members cannot decide funding for their own loan.',
        });
        return;
      }
      if (err instanceof Error && err.message.startsWith('INVALID_BREAKDOWN:')) {
        res.status(400).json({ error: err.message.slice('INVALID_BREAKDOWN:'.length) });
        return;
      }
      if (err instanceof Error && err.message.startsWith('POOL_SHORTFALL:')) {
        res.status(400).json({
          error: `Selected fund pool lacks sufficient available liquidity: ${err.message.slice('POOL_SHORTFALL:'.length)}.`,
        });
        return;
      }
      if (err instanceof Error && err.message === 'INSUFFICIENT_CENTRAL_CASH') {
        res.status(400).json({
          error: 'Insufficient Central Account cash liquidity. Switch to P2P Direct or defer to next month.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_DEFERRED') {
        res.status(409).json({ error: 'Only deferred loans can be reactivated.' });
        return;
      }
      if (err instanceof Error && err.message === 'NOT_READY_FOR_ACCOUNTS_DECISION') {
        res.status(409).json({
          error: 'Application must complete Shura verification before Accounts Committee decision.',
        });
        return;
      }
      console.error('Accounts decision error:', err);
      res.status(500).json({ error: 'Failed to save Accounts Committee decision.' });
    }
  }
);

async function handleLoanDisbursementRequest(req: AuthenticatedRequest, res: Response, requireTransactionNumber: boolean) {
  try {
    if (!(await assertStepUpTotp(req, res))) return;
    const { id } = req.params;
    const viewer = req.authUser!;
    const transactionNumber = String(req.body?.transactionNumber || '').trim();
    const channelRaw = req.body?.channel;
    const overrideChannel = channelRaw === 'bank' || channelRaw === 'mfs' ? channelRaw : undefined;
    const overrideProvider = String(req.body?.provider || '').trim();
    const receiptPhotoUrl = String(req.body?.receiptPhotoUrl || '').trim();
    const notes = String(req.body?.notes || '').trim();
    const requestedSettlementChannel: SettlementChannel | undefined =
      req.body?.settlementChannel === 'p2p'
        ? 'p2p'
        : req.body?.settlementChannel === 'central_account'
          ? 'central_account'
          : undefined;
    const requestedFundingSource = req.body?.fundingSource as FundSourceKey | undefined;
    const requestedFundingBreakdown = req.body?.fundingBreakdown as
      | Partial<FundSourceAllocationBreakdown>
      | undefined;

    if (
      requireTransactionNumber &&
      requestedSettlementChannel !== 'p2p' &&
      transactionNumber.length < 3
    ) {
      res.status(400).json({
        error: 'A valid Bank/MFS Transaction Number or Reference is required to confirm disbursement.',
      });
      return;
    }

    if (receiptPhotoUrl && !isSafeUploadedUrl(receiptPhotoUrl)) {
      res.status(400).json({ error: 'Invalid receipt attachment URL.' });
      return;
    }

    let updatedLoan: LoanRequest | null = null;

    const latestState = await updateDatabaseState((draft) => {
      const loan = draft.loans.find((l) => l.id === id);
      if (!loan) return draft;

      if (!hasAccountsCommitteeAccess(draft, viewer)) {
        throw new Error('NOT_ACCOUNTS_COMMITTEE_MEMBER');
      }

      if (loan.borrowerId === viewer.id) {
        throw new Error('CANNOT_SELF_REVIEW');
      }
      if (
        loan.status !== 'approved_pending_disbursement' &&
        loan.status !== 'pending_accounts_decision'
      ) {
        throw new Error('NOT_READY_FOR_DISBURSEMENT');
      }
      if (loan.shuraDeclineSummary) {
        throw new Error('NOT_READY_FOR_DISBURSEMENT');
      }
      if (Array.isArray(loan.shuraReviews) && loan.shuraReviews.length > 0) {
        const { approveCount, hasDecline } = countShuraApprovalsInRound(loan);
        if (hasDecline || approveCount < SHURA_REQUIRED_SIGNATURES) {
          throw new Error('NOT_READY_FOR_DISBURSEMENT');
        }
      }

      const finalSettlementChannel: SettlementChannel =
        requestedSettlementChannel || loan.accountsDecision?.settlementChannel || 'central_account';

      if (
        finalSettlementChannel === 'p2p' &&
        (loan.p2pFundedAmount || 0) <= 0 &&
        transactionNumber.length < 3
      ) {
        // Still require either acknowledged P2P transfers or an explicit settlement reference when activating directly
        throw new Error('P2P_FUNDING_OR_REF_REQUIRED');
      }

      const breakdownRes = normalizeFundingBreakdown({
        loanAmount: loan.amount,
        requestedSource: requestedFundingSource || loan.accountsDecision?.fundingSource,
        requestedBreakdown: requestedFundingBreakdown || loan.accountsDecision?.fundingBreakdown,
      });
      if (!breakdownRes.ok && 'error' in breakdownRes) {
        throw new Error(`INVALID_BREAKDOWN:${breakdownRes.error}`);
      }
      const { fundingSource, fundingBreakdown } = breakdownRes;

      const overview = buildDashboardOverview(draft, viewer);
      if (loan.amount > overview.treasury.availableLiquidity) {
        throw new Error('INSUFFICIENT_LIQUIDITY');
      }

      let existingSensitive: {
        emergencyContext?: string;
        disbursementAccount?: string;
        channel?: 'bank' | 'mfs';
        provider?: string;
      } = {};
      try {
        existingSensitive = decryptSensitiveObject(loan.encryptedSensitiveNotes);
      } catch {
        existingSensitive = {};
      }

      const finalChannel = overrideChannel || existingSensitive.channel || 'bank';
      const finalProvider = overrideProvider || existingSensitive.provider || 'Bank / MFS Transfer';
      const signedAt = new Date().toISOString();
      const signatureHash = computeSha256Hash({
        disburse: loan.id,
        applicationId: loan.applicationId || loan.id,
        amount: loan.amount,
        signedBy: viewer.id,
        signedAt,
        settlementChannel: finalSettlementChannel,
        fundingSource,
        fundingBreakdown,
        channel: finalChannel,
        provider: finalProvider,
        transactionNumber: transactionNumber || undefined,
      });

      loan.status = 'active';
      loan.disbursedAt = signedAt;
      loan.disbursementSignature = {
        signedById: viewer.id,
        signedByName: viewer.name,
        signedByRole: viewer.role,
        signedAt,
        signatureHash,
        ...(transactionNumber ? { transactionNumber } : {}),
      };

      const accountsDisbursement: AccountsDisbursementRecord = {
        disbursedById: viewer.id,
        disbursedByName: viewer.name,
        disbursedByCode: viewer.memberCode,
        disbursedByRole: viewer.role,
        disbursedAt: signedAt,
        channel: finalChannel,
        provider: finalProvider,
        transactionNumber: transactionNumber || (finalSettlementChannel === 'p2p' ? 'P2P-ACK-SETTLED' : loan.id),
        ...(receiptPhotoUrl ? { receiptPhotoUrl } : {}),
        ...(notes ? { notes } : {}),
        signatureHash,
        settlementChannel: finalSettlementChannel,
        fundingSource,
        fundingBreakdown,
      };
      loan.accountsDisbursement = accountsDisbursement;

      const dueDay = draft.fundConfig.monthlyDueDay ?? 10;
      loan.installments = loan.installments.map((inst, idx) => ({
        ...inst,
        dueDate: computeInstallmentDueDate(signedAt, idx + 1, dueDay),
      }));

      loan.signedApplicationJson = buildSignedLoanApplicationJson({
        state: draft,
        loan,
        sensitiveNotes: {
          emergencyContext: existingSensitive.emergencyContext || loan.purpose,
          disbursementAccount: existingSensitive.disbursementAccount || '',
          channel: finalChannel,
          provider: finalProvider,
        },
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
          subject: `Qard Hasan Disbursed & Active: ${appId}`,
          body: `Assalamu Alaikum ${borrower.name}, Accounts Committee member ${viewer.name} finalized ${finalSettlementChannel === 'p2p' ? 'P2P Direct' : finalChannel.toUpperCase()} (${finalProvider}) disbursement of ${loan.amount} ${draft.fundConfig.currency} for ${appId} from ${fundingSource.replace(/_/g, ' ')}.${transactionNumber ? ` TrxID: ${transactionNumber}.` : ''} Your Qard Hasan is now active and your 1st installment due date is ${firstDueDate}.`,
          relatedId: loan.id,
        });
      }

      updatedLoan = loan;

      appendAuditLog(draft, {
        actor: viewer,
        action: 'LOAN_DISBURSED',
        resourceType: 'loan',
        resourceId: loan.id,
        summary: `${viewer.name} disbursed ${loan.amount} via ${finalSettlementChannel} / ${finalChannel.toUpperCase()} (${finalProvider}) from ${fundingSource} to ${loan.borrowerName} (${appId})${transactionNumber ? ` [Trx #${transactionNumber}]` : ''} — 1st installment ${firstDueDate}`,
        payload: {
          loanId: loan.id,
          applicationId: appId,
          borrowerId: loan.borrowerId,
          amount: loan.amount,
          settlementChannel: finalSettlementChannel,
          fundingSource,
          fundingBreakdown,
          channel: finalChannel,
          provider: finalProvider,
          transactionNumber: transactionNumber || undefined,
          firstInstallmentDueDate: firstDueDate,
          signatureHash,
        },
      });

      return draft;
    });

    if (!updatedLoan) {
      res.status(404).json({ error: 'Loan request not found.' });
      return;
    }

    const finalLoan = updatedLoan as LoanRequest;
    {
      const borrower = latestState.users.find((u) => u.id === finalLoan.borrowerId);
      if (borrower?.email) {
        const firstDue = finalLoan.installments[0]?.dueDate || '';
        dispatchTransactionEmails([
          {
            to: borrower.email,
            recipientName: borrower.name,
            fundName: latestState.fundConfig.fundName,
            currency: latestState.fundConfig.currency,
            eventTitle: 'Qard Hasan Disbursed & Active',
            transactionType: 'Loan Disbursement (0% Qard Hasan)',
            referenceId: finalLoan.applicationId || finalLoan.id,
            amount: finalLoan.amount,
            statusLabel: 'Active — Disbursed',
            summaryText: `${viewer.name} (Accounts Committee) completed treasury disbursement for your Qard Hasan loan (${finalLoan.applicationId || finalLoan.id}). Your ${finalLoan.installmentMonths}-month repayment schedule is now active.`,
            details: [
              ...(transactionNumber
                ? [{ label: 'Transaction Number', value: transactionNumber }]
                : []),
              {
                label: 'Fund Source',
                value: (finalLoan.accountsDisbursement?.fundingSource || 'monthly_contributions').replace(/_/g, ' '),
              },
              { label: 'First Installment Date', value: firstDue || '10th of next month' },
              {
                label: 'Monthly Installment',
                value: `${finalLoan.monthlyInstallment} ${latestState.fundConfig.currency}`,
              },
              { label: 'Disbursed By', value: viewer.name },
            ],
            timestampIso: finalLoan.disbursedAt,
          },
        ]);
      }
    }

    broadcastRealtimeEvent('loan:reviewed', {
      loanId: id,
      applicationId: finalLoan.applicationId,
      borrowerId: finalLoan.borrowerId,
      decision: 'disbursed',
    });
    broadcastRealtimeEvent('notification:created', {
      type: 'loan_disbursed_active',
      recipientUserId: finalLoan.borrowerId,
    });
    broadcastRealtimeEvent('audit:updated', {
      action: 'LOAN_DISBURSED',
      resourceType: 'loan',
      resourceId: id,
    });

    res.json({ loan: hydrateLoanForViewer(finalLoan, viewer, latestState) });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_ACCOUNTS_COMMITTEE_MEMBER') {
      res.status(403).json({
        error: 'Only active Accounts Committee members can execute Bank/MFS disbursement.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'CANNOT_SELF_REVIEW') {
      res.status(403).json({
        error: 'Governance rule: Committee members cannot execute disbursement on their own loan.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'NOT_READY_FOR_DISBURSEMENT') {
      res.status(409).json({
        error: 'Application must receive all required Shura Committee signatures before disbursement.',
      });
      return;
    }
    if (err instanceof Error && err.message.startsWith('INVALID_BREAKDOWN:')) {
      res.status(400).json({ error: err.message.slice('INVALID_BREAKDOWN:'.length) });
      return;
    }
    if (err instanceof Error && err.message === 'P2P_FUNDING_OR_REF_REQUIRED') {
      res.status(400).json({
        error: 'Confirm either borrower P2P transfer acknowledgement(s) or a valid Transaction Number before activating.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'INSUFFICIENT_LIQUIDITY') {
      res.status(400).json({
        error: 'Insufficient available cooperative liquidity for disbursement.',
      });
      return;
    }
    console.error('Disbursement error:', err);
    res.status(500).json({ error: 'Failed to disburse loan.' });
  }
}

apiRouter.post(
  '/loans/:id/accounts-disburse',
  requireAuth,
  async (req: AuthenticatedRequest, res) => handleLoanDisbursementRequest(req, res, true)
);

apiRouter.post(
  '/loans/:id/disburse',
  requireAuth,
  async (req: AuthenticatedRequest, res) => handleLoanDisbursementRequest(req, res, false)
);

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
              subject: `P2P Installment Transfer Sent (${coveredNumsLabel}) — Please Acknowledge (${submittedTotalAmount} ${draft.fundConfig.currency})`,
              body: `Assalamu Alaikum ${recipientUser.name}, ${viewer.name} sent consolidated Qard Hasan installment (${coveredNumsLabel}, totaling ${submittedTotalAmount} ${draft.fundConfig.currency}) via P2P (${providerName}, Ref ${maskedRef}) directly to your personal account for ${targetLoan.applicationId || targetLoan.id}. Please acknowledge receipt in the app to post this transaction.`,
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
              subject: `Central Account Consolidated Installment Verification: ${loan.applicationId || loan.id} (${coveredNumsLabel})`,
              body: `${viewer.name} submitted consolidated installment (${coveredNumsLabel}) totaling ${submittedTotalAmount} ${draft.fundConfig.currency} for ${loan.applicationId || loan.id} to Central Account via ${providerName} (${maskedRef}). Please confirm bank SMS receipt to credit the Installment Refund pool.`,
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
              subject: `P2P Installment Transfer Sent — Please Acknowledge Receipt (${resolvedAmount} ${draft.fundConfig.currency})`,
              body: `Assalamu Alaikum ${recipientUser.name}, ${viewer.name} sent Qard Hasan installment #${num} (${resolvedAmount} ${draft.fundConfig.currency}) via P2P (${providerName}, Ref ${maskedRef}) directly to your personal account for ${targetLoan.applicationId || targetLoan.id}. Please acknowledge receipt in the app to post this transaction.`,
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
              subject: `Central Account Installment Verification: ${loan.applicationId || loan.id} Installment #${num}`,
              body: `${viewer.name} submitted installment #${num} (${resolvedAmount} ${draft.fundConfig.currency}) for ${loan.applicationId || loan.id} to Central Account via ${providerName} (${maskedRef}). Please confirm bank SMS receipt to credit the Installment Refund pool.`,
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
                ? `Assalamu Alaikum ${payerBorrower.name}, ${viewer.name} confirmed receipt of your P2P installment ${kistiNumsLabel} (${ackAmount} ${draft.fundConfig.currency}) for ${loan.applicationId || loan.id}. Your remaining balance is now ${loan.remainingBalance} ${draft.fundConfig.currency}.`
                : `Assalamu Alaikum ${payerBorrower.name}, ${viewer.name} disputed receipt of P2P installment ${kistiNumsLabel} for ${loan.applicationId || loan.id}. Reason: "${note}".`,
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
              body: `Assalamu Alaikum ${borrower.name}, installment ${kistiNumsLabel} (${verifiedAmount} ${draft.fundConfig.currency}) for ${loan.applicationId || loan.id} has been verified by ${verifierRoleLabel} (${viewer.name}) and added back to the Installment Refund pool. Remaining balance: ${loan.remainingBalance} ${draft.fundConfig.currency}.`,
              relatedId: `${loan.id}#${num}`,
            });
          } else {
            queueEmailNotification(draft, {
              type: 'loan_repayment_rejected',
              recipientEmail: borrower.email,
              recipientName: borrower.name,
              recipientUserId: borrower.id,
              subject: `Installment ${kistiNumsLabel} Repayment Denied — Action Needed (${loan.applicationId || loan.id})`,
              body: `Assalamu Alaikum ${borrower.name}, your repayment submission for installment ${kistiNumsLabel} (${loan.applicationId || loan.id}) was denied by ${viewer.name}. Correction Note: "${reviewNote}". Please verify your TrxID/account and resubmit.`,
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
                ? `Assalamu Alaikum ${borrower.name}, ${viewer.name} approved rescheduling ${loan.applicationId || loan.id} across ${loan.rescheduleRequest.requestedMonths} remaining monthly installments.`
                : `Assalamu Alaikum ${borrower.name}, ${viewer.name} declined the reschedule request for ${loan.applicationId || loan.id}.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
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

// ---------------------------------------------------------------------------
// 5. Halal Investment Projects (Post-Maturity Deployment)
// ---------------------------------------------------------------------------

apiRouter.get('/halal-projects', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    res.json({
      projects: state.halalProjects.map((project) => hydrateHalalProjectForViewer(project, viewer)),
    });
  } catch (err) {
    console.error('Halal projects error:', err);
    res.status(500).json({ error: 'Failed to load Halal projects.' });
  }
});

apiRouter.post(
  '/halal-projects',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const title = String(req.body?.title || '').trim();
      const sector = String(req.body?.sector || '').trim();
      const shariahStructure = req.body?.shariahStructure as HalalProject['shariahStructure'];
      const targetAllocation = Number(req.body?.targetAllocation);
      const projectedAnnualReturn = String(req.body?.projectedAnnualReturn || '').trim();
      const riskTier = (req.body?.riskTier as HalalProject['riskTier']) || 'Balanced';
      const shariahScholarNote = String(req.body?.shariahScholarNote || '').trim();

      if (!title || !sector || !['Mudarabah', 'Musharakah', 'Murabahah'].includes(shariahStructure)) {
        res.status(400).json({ error: 'Valid project title, sector, and Shariah structure are required.' });
        return;
      }
      if (!Number.isFinite(targetAllocation) || targetAllocation <= 0) {
        res.status(400).json({ error: 'Target allocation must be greater than zero.' });
        return;
      }

      const viewer = req.authUser!;
      let project!: HalalProject;

      await updateDatabaseState((draft) => {
        const { activeVoters, requiredApprovals } = computeRequiredApprovals(draft);
        project = {
          id: `halal-proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          title,
          sector,
          shariahStructure,
          targetAllocation,
          projectedAnnualReturn: projectedAnnualReturn || '10% – 13% p.a.',
          riskTier,
          status: 'proposed',
          shariahScholarNote: shariahScholarNote || 'Submitted for 75% member placement vote.',
          createdAt: new Date().toISOString(),
          votingStatus: 'open',
          votes: [],
          requiredApprovals,
          totalEligibleVoters: activeVoters,
          voteResultRevealed: false,
          proposedBy: viewer.name,
        };

        draft.halalProjects.unshift(project);
        appendAuditLog(draft, {
          actor: viewer,
          action: 'HALAL_PROJECT_PROPOSED',
          resourceType: 'halal_project',
          resourceId: project.id,
          summary: `${viewer.name} proposed investment placement "${title}" (${shariahStructure}) for secret member ballot`,
          payload: {
            projectId: project.id,
            shariahStructure,
            targetAllocation,
            requiredApprovals,
            totalEligibleVoters: activeVoters,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('investment:created', { projectId: project.id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'HALAL_PROJECT_CREATED',
        resourceType: 'investment',
        resourceId: project.id,
      });
      res.status(201).json({ project: hydrateHalalProjectForViewer(project, viewer) });
    } catch (err) {
      console.error('Create Halal project error:', err);
      res.status(500).json({ error: 'Failed to create Halal project.' });
    }
  }
);

apiRouter.post('/halal-projects/:id/vote', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const rawDecision = String(req.body?.decision || '').toLowerCase();
    const decision = rawDecision === 'yes' ? 'yes' : rawDecision === 'no' ? 'no' : null;
    const comment = String(req.body?.comment || '').trim();

    if (!decision) {
      res.status(400).json({ error: 'Vote decision must be "yes" or "no".' });
      return;
    }

    const viewer = req.authUser!;
    if (viewer.role === 'admin') {
      res.status(403).json({
        error: 'Administrator accounts inspect audit ballots only and do not cast member votes.',
      });
      return;
    }
    let updatedProject: HalalProject | null = null;

    await updateDatabaseState((draft) => {
      const project = draft.halalProjects.find((p) => p.id === id);
      if (!project) return draft;

      if (project.votingStatus !== 'open' || project.voteResultRevealed) {
        throw new Error('PLACEMENT_VOTING_CLOSED');
      }
      if (project.votes.some((v) => v.voterId === viewer.id)) {
        throw new Error('PLACEMENT_ALREADY_VOTED');
      }

      const { activeVoters, requiredApprovals } = computeRequiredApprovals(draft);
      project.totalEligibleVoters = activeVoters;
      project.requiredApprovals = requiredApprovals;

      const castAt = new Date().toISOString();
      project.votes.push({
        voterId: viewer.id,
        voterName: viewer.name,
        voterRole: viewer.role,
        decision,
        comment: comment || undefined,
        castAt,
        signatureHash: computeSha256Hash({
          projectId: project.id,
          voterId: viewer.id,
          decision,
          castAt,
        }),
      });
      project.voteResultRevealed = false;
      updatedProject = project;

      appendAuditLog(draft, {
        actor: viewer,
        action: 'INVESTMENT_VOTE_CAST',
        resourceType: 'vote',
        resourceId: project.id,
        summary: `An anonymized verified ballot was recorded on Halal project "${project.title}" (${project.votes.length} total ballots)`,
        payload: {
          projectId: project.id,
          decision,
          totalVotesCast: project.votes.length,
        },
      });

      return draft;
    });

    if (!updatedProject) {
      res.status(404).json({ error: 'Investment placement proposal not found.' });
      return;
    }

    broadcastRealtimeEvent('investment:voted', { projectId: id });
    broadcastRealtimeEvent('audit:updated', {
      action: 'INVESTMENT_VOTE_CAST',
      resourceType: 'vote',
      resourceId: id,
    });
    res.json({ project: hydrateHalalProjectForViewer(updatedProject, viewer) });
  } catch (err) {
    if (err instanceof Error && err.message === 'PLACEMENT_VOTING_CLOSED') {
      res.status(409).json({ error: 'Voting has already closed for this investment placement.' });
      return;
    }
    if (err instanceof Error && err.message === 'PLACEMENT_ALREADY_VOTED') {
      res.status(409).json({ error: 'You have already voted on this investment placement.' });
      return;
    }
    console.error('Placement vote error:', err);
    res.status(500).json({ error: 'Failed to record placement vote.' });
  }
});

apiRouter.post(
  '/halal-projects/:id/reveal',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      let updatedProject: HalalProject | null = null;

      await updateDatabaseState((draft) => {
        const project = draft.halalProjects.find((p) => p.id === id);
        if (!project) return draft;
        if (project.votingStatus !== 'open') {
          throw new Error('PLACEMENT_VOTING_CLOSED');
        }

        const now = new Date().toISOString();
        const yesCount = project.votes.filter((v) => v.decision === 'yes').length;
        const noCount = project.votes.filter((v) => v.decision === 'no').length;
        const passed = yesCount >= project.requiredApprovals;

        project.voteResultRevealed = true;
        project.revealedAt = now;
        project.revealedBy = viewer.name;
        if (passed) {
          project.votingStatus = 'approved';
          project.status = 'vetted';
          project.approvedAt = now;
        } else {
          project.votingStatus = 'rejected';
        }
        updatedProject = project;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'HALAL_PROJECT_VOTE_REVEALED',
          resourceType: 'halal_project',
          resourceId: project.id,
          summary: `${viewer.name} stopped voting and revealed results for "${project.title}": ${yesCount} yes, ${noCount} no -> ${project.votingStatus}`,
          payload: {
            projectId: project.id,
            yesCount,
            noCount,
            votingStatus: project.votingStatus,
          },
        });
        return draft;
      });

      if (!updatedProject) {
        res.status(404).json({ error: 'Halal investment project not found.' });
        return;
      }

      broadcastRealtimeEvent('investment:voted', { projectId: id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'HALAL_PROJECT_VOTE_REVEALED',
        resourceType: 'halal_project',
        resourceId: id,
      });
      res.json({ project: hydrateHalalProjectForViewer(updatedProject, viewer) });
    } catch (err) {
      if (err instanceof Error && err.message === 'PLACEMENT_VOTING_CLOSED') {
        res.status(409).json({ error: 'Voting is already closed on this Halal project.' });
        return;
      }
      console.error('Reveal halal vote error:', err);
      res.status(500).json({ error: 'Failed to reveal Halal project vote results.' });
    }
  }
);

apiRouter.post(
  '/halal-projects/:id/distribute',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const periodLabel = String(req.body?.periodLabel || '').trim();
      const realizedProfit = Number(req.body?.realizedProfit);
      const coopSharePct = Number(req.body?.coopSharePct ?? 70);

      if (!periodLabel || periodLabel.length < 2) {
        res.status(400).json({ error: 'Provide a distribution period label (e.g. Q1 2029).' });
        return;
      }
      if (!Number.isFinite(realizedProfit) || realizedProfit <= 0) {
        res.status(400).json({ error: 'Realized profit must be greater than zero.' });
        return;
      }
      if (!Number.isFinite(coopSharePct) || coopSharePct <= 0 || coopSharePct > 100) {
        res.status(400).json({ error: 'Cooperative share percentage must be between 1 and 100.' });
        return;
      }

      let updatedProject: HalalProject | null = null;
      await updateDatabaseState((draft) => {
        const project = draft.halalProjects.find((p) => p.id === id);
        if (!project) return draft;
        if (project.votingStatus !== 'approved' && project.status === 'proposed') {
          throw new Error('PROJECT_NOT_VETTED');
        }

        const projectStartDate = resolveProjectStartDate(draft.fundConfig);
        const activeUsers = draft.users.filter(
          (u) => u.status === 'active' && !isAdminOnlyUser(u)
        );
        const approvedContribs = draft.contributions.filter(
          (c) =>
            c.status === 'approved' && isContributionOnOrAfterProjectStart(c, projectStartDate)
        );
        const userTotals = activeUsers.map((u) => ({
          user: u,
          contributed: round2(
            approvedContribs
              .filter((c) => c.userId === u.id)
              .reduce((sum, c) => sum + c.amount, 0)
          ),
        }));

        const totalCapitalWeight = round2(userTotals.reduce((s, item) => s + item.contributed, 0));
        const distributablePool = round2(realizedProfit * (coopSharePct / 100));

        let allocations: ProfitDistributionAllocation[] = [];
        if (totalCapitalWeight > 0) {
          allocations = userTotals
            .filter((item) => item.contributed > 0)
            .map((item) => {
              const weight = item.contributed / totalCapitalWeight;
              return {
                userId: item.user.id,
                memberName: item.user.name,
                memberCode: item.user.memberCode,
                contributionWeightPct: Math.round(weight * 10000) / 100,
                payoutAmount: round2(distributablePool * weight),
              };
            })
            .sort((a, b) => b.payoutAmount - a.payoutAmount);
        } else if (activeUsers.length > 0) {
          const equalWeight = 1 / activeUsers.length;
          allocations = activeUsers.map((u) => ({
            userId: u.id,
            memberName: u.name,
            memberCode: u.memberCode,
            contributionWeightPct: Math.round(equalWeight * 10000) / 100,
            payoutAmount: round2(distributablePool * equalWeight),
          }));
        }

        // Reconcile rounding remainder on top recipient
        if (allocations.length > 0) {
          const allocatedSum = round2(allocations.reduce((s, a) => s + a.payoutAmount, 0));
          const diff = round2(distributablePool - allocatedSum);
          allocations[0].payoutAmount = round2(allocations[0].payoutAmount + diff);
        }

        const record: ProfitDistributionRecord = {
          id: `dist-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          periodLabel,
          realizedProfit,
          coopSharePct,
          distributablePool,
          distributedAt: new Date().toISOString(),
          distributedBy: viewer.name,
          allocations,
        };

        project.distributions = Array.isArray(project.distributions) ? project.distributions : [];
        project.distributions.unshift(record);
        project.realizedProfitTotal =
          Math.round(((project.realizedProfitTotal || 0) + distributablePool) * 100) / 100;
        project.status = 'active_post_maturity';
        updatedProject = project;

        allocations.forEach((alloc) => {
          const member = draft.users.find((u) => u.id === alloc.userId);
          if (member) {
            queueEmailNotification(draft, {
              type: 'profit_distribution_notice',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Halal Profit Distribution (${periodLabel}): ${alloc.payoutAmount} ${draft.fundConfig.currency}`,
              body: `Assalamu Alaikum ${member.name}, your cooperative dividend share of ${alloc.payoutAmount} ${draft.fundConfig.currency} (${alloc.contributionWeightPct}% weight) from "${project.title}" (${periodLabel}) has been recorded.`,
              relatedId: project.id,
            });
          }
        });

        appendAuditLog(draft, {
          actor: viewer,
          action: 'HALAL_PROFIT_DISTRIBUTED',
          resourceType: 'halal_project',
          resourceId: project.id,
          summary: `${viewer.name} distributed ${distributablePool} ${draft.fundConfig.currency} (${periodLabel}) from "${project.title}" across ${allocations.length} member(s)`,
          payload: {
            projectId: project.id,
            periodLabel,
            realizedProfit,
            coopSharePct,
            distributablePool,
            recipientsCount: allocations.length,
          },
        });
        return draft;
      });

      if (!updatedProject) {
        res.status(404).json({ error: 'Halal investment project not found.' });
        return;
      }

      {
        const finalProj = updatedProject as HalalProject;
        const latestDist = finalProj.distributions?.[0];
        if (latestDist) {
          const st = await loadDatabaseState();
          const txEmails: TransactionEmailSummaryInput[] = [];
          latestDist.allocations.forEach((alloc) => {
            const m = st.users.find((u) => u.id === alloc.userId);
            if (m?.email) {
              txEmails.push({
                to: m.email,
                recipientName: m.name,
                fundName: st.fundConfig.fundName,
                currency: st.fundConfig.currency,
                eventTitle: `Halal Profit Distribution (${latestDist.periodLabel})`,
                transactionType: 'Mudarabah Dividend Payout',
                referenceId: latestDist.id,
                amount: alloc.payoutAmount,
                statusLabel: 'Recorded',
                summaryText: `Your dividend share (${alloc.contributionWeightPct}% savings weight) from "${finalProj.title}" (${latestDist.periodLabel}) has been recorded.`,
                details: [
                  { label: 'Project', value: finalProj.title },
                  { label: 'Share Weight', value: `${alloc.contributionWeightPct}%` },
                ],
                timestampIso: latestDist.distributedAt,
              });
            }
          });
          dispatchTransactionEmails(txEmails);
        }
      }

      broadcastRealtimeEvent('investment:voted', { projectId: id });
      broadcastRealtimeEvent('notification:created', { type: 'profit_distribution_notice' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'HALAL_PROFIT_DISTRIBUTED',
        resourceType: 'halal_project',
        resourceId: id,
      });
      res.json({ project: hydrateHalalProjectForViewer(updatedProject, viewer) });
    } catch (err) {
      if (err instanceof Error && err.message === 'PROJECT_NOT_VETTED') {
        res.status(409).json({
          error: 'Halal investment placement must pass member voting approval before distributing profit.',
        });
        return;
      }
      console.error('Profit distribution error:', err);
      res.status(500).json({ error: 'Failed to distribute Halal project profits.' });
    }
  }
);

// ---------------------------------------------------------------------------
// 6. Admin Governance, RBAC, Fund Settings, Audit Logs & Automated Reports
// ---------------------------------------------------------------------------

apiRouter.get('/members/active', requireAuth, async (_req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const summaries = buildMemberSummaries(state, true);
    const activeMembers = summaries
      .filter((m) => m.status === 'active')
      .map((m) => ({
        id: m.id,
        name: m.name,
        email: m.email,
        role: m.role,
        roles: m.roles,
        memberCode: m.memberCode,
        status: m.status,
        joinedAt: m.joinedAt,
        photoUrl: m.registrationDetails?.photoUrl || m.photoUrl,
        mobile: m.registrationDetails?.mobile || m.phoneMasked || 'Not provided',
        occupation: m.registrationDetails?.occupation || undefined,
        companyOrganization: m.registrationDetails?.companyOrganization || undefined,
        presentDistrict: extractBdDistrict(
          m.registrationDetails?.presentAddressDetails,
          m.registrationDetails?.presentAddress
        ),
        totalContributed: m.totalContributed,
        approvedContributionsCount: m.approvedContributionsCount,
        monthlyTarget: resolveMonthlyContributionTarget(state.fundConfig),
      }))
      .sort((a, b) => a.memberCode.localeCompare(b.memberCode));

    res.json({ members: activeMembers });
  } catch (err) {
    console.error('Active members directory error:', err);
    res.status(500).json({ error: 'Failed to load active members directory.' });
  }
});

apiRouter.get('/members/:id/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const memberId = String(req.params.id || '').trim();
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }

    const state = await loadDatabaseState();
    const profile = buildMemberPublicProfile(state, memberId, req.authUser!);
    if (!profile) {
      res.status(404).json({ error: 'Verified member profile not found.' });
      return;
    }

    res.json({ profile });
  } catch (err) {
    console.error('Member public profile error:', err);
    res.status(500).json({ error: 'Failed to load member profile.' });
  }
});

apiRouter.get('/members/:id/kyc', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const memberId = String(req.params.id || '').trim();
    if (!memberId) {
      res.status(400).json({ error: 'Member ID is required.' });
      return;
    }

    const state = await loadDatabaseState();
    const target = state.users.find((u) => u.id === memberId);
    if (!target || (target.status !== 'active' && req.authUser?.role !== 'admin')) {
      res.status(404).json({ error: 'Verified member KYC record not found.' });
      return;
    }

    let registrationDetails: UserRegistrationDetails | null = null;
    if (target.encryptedRegistrationDetails) {
      try {
        registrationDetails = decryptSensitiveObject<UserRegistrationDetails>(
          target.encryptedRegistrationDetails
        );
      } catch {
        registrationDetails = null;
      }
    }

    res.json({
      kyc: {
        memberId: target.id,
        applicantName: target.name,
        email: target.email,
        memberCode: target.memberCode,
        status: target.status,
        submittedAt: target.joinedAt,
        fundName: 'Amanah Cooperative',
        registrationDetails,
      },
    });
  } catch (err) {
    console.error('Member KYC preview error:', err);
    res.status(500).json({ error: 'Failed to load member KYC dossier.' });
  }
});

apiRouter.get('/committees', requireAuth, async (_req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const committees = buildCommitteesOverview(state);
    res.json({ committees });
  } catch (err) {
    console.error('Committees overview error:', err);
    res.status(500).json({ error: 'Failed to load organizational committees.' });
  }
});

apiRouter.post(
  '/admin/committees',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const body = (req.body || {}) as {
        title?: string;
        startDate?: string;
        endDate?: string;
        endDateMode?: 'auto' | 'custom';
        notes?: string;
        shuraMemberIds?: string[];
        accountsMemberIds?: string[];
        bankHolderMemberIds?: string[];
        smsReceiverMemberId?: string | null;
        smsReceiverMemberIds?: unknown;
        archivePrevious?: boolean;
      };
      const viewer = req.authUser!;
      let createdId = '';

      const nextState = await updateDatabaseState((draft) => {
        const created = createCommitteeTermInState(draft, viewer, body);
        createdId = created.id;
        return draft;
      });

      broadcastRealtimeEvent('committee:updated', { termId: createdId, action: 'created' });
      broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_TERM_CREATED' });
      res.status(201).json({ committees: buildCommitteesOverview(nextState) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to create committee term.';
      const status =
        /already exists/i.test(message)
          ? 409
          : /limit|duplicate|general member|format|earlier|invalid|active account|sms receiver|bank account holder|1 person|only 1|end date mode|custom end date|filled|effective period/i.test(
                message
              )
            ? 400
            : 500;
      res.status(status).json({ error: message });
    }
  }
);

apiRouter.patch(
  '/admin/committees/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || '');
      const body = (req.body || {}) as {
        title?: string;
        startDate?: string;
        endDate?: string;
        endDateMode?: 'auto' | 'custom';
        notes?: string;
        shuraMemberIds?: string[];
        accountsMemberIds?: string[];
        bankHolderMemberIds?: string[];
        smsReceiverMemberId?: string | null;
        smsReceiverMemberIds?: unknown;
      };
      const viewer = req.authUser!;

      const nextState = await updateDatabaseState((draft) => {
        updateCommitteeTermInState(draft, viewer, id, body);
        return draft;
      });

      broadcastRealtimeEvent('committee:updated', { termId: id, action: 'updated' });
      broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_TERM_UPDATED' });
      res.json({ committees: buildCommitteesOverview(nextState) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update committee term.';
      const status = /not found/i.test(message)
        ? 404
        : /archived|limit|duplicate|general member|format|earlier|invalid|active account|sms receiver|bank account holder|1 person|only 1|end date mode|custom end date|filled|effective period/i.test(
              message
            )
          ? 400
          : 500;
      res.status(status).json({ error: message });
    }
  }
);

apiRouter.delete(
  '/admin/committees/:id/:committeeKey/members/:memberId',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || '');
      const rawKey = String(req.params.committeeKey || '').trim();
      const memberId = String(req.params.memberId || '').trim();
      const validKeys: CommitteeKey[] = ['shura', 'accounts', 'bank_holders'];
      if (!validKeys.includes(rawKey as CommitteeKey)) {
        res.status(400).json({ error: 'Invalid committee key.' });
        return;
      }
      const committeeKey = rawKey as CommitteeKey;
      const viewer = req.authUser!;

      const nextState = await updateDatabaseState((draft) => {
        removeCommitteeMemberInState(draft, viewer, id, committeeKey, memberId);
        return draft;
      });

      broadcastRealtimeEvent('committee:updated', {
        termId: id,
        committeeKey,
        removedMemberId: memberId,
        action: 'member_removed',
      });
      broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_MEMBER_REMOVED' });
      res.json({ committees: buildCommitteesOverview(nextState) });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to remove member from committee.';
      const status = /not found|not currently assigned/i.test(message)
        ? 404
        : /archived|invalid/i.test(message)
          ? 400
          : 500;
      res.status(status).json({ error: message });
    }
  }
);

apiRouter.post(
  '/admin/committees/:id/renew',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || '');
      const body = (req.body || {}) as {
        title?: string;
        startDate?: string;
        endDate?: string;
        endDateMode?: 'auto' | 'custom';
        notes?: string;
        shuraMemberIds?: string[];
        accountsMemberIds?: string[];
        bankHolderMemberIds?: string[];
        smsReceiverMemberId?: string | null;
        smsReceiverMemberIds?: unknown;
      };
      const viewer = req.authUser!;
      let newTermId = '';

      const nextState = await updateDatabaseState((draft) => {
        const result = archiveAndRenewCommitteeTermInState(draft, viewer, id, body);
        newTermId = result.newTerm.id;
        return draft;
      });

      broadcastRealtimeEvent('committee:updated', {
        archivedTermId: id,
        newTermId,
        action: 'renewed',
      });
      broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_TERM_RENEWED' });
      res.status(201).json({ committees: buildCommitteesOverview(nextState) });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to renew 1-year committee.';
      const status = /not found/i.test(message)
        ? 404
        : /active|limit|duplicate|general member|format|earlier|invalid|active account|sms receiver|bank account holder|1 person|only 1|end date mode|custom end date|filled|effective period/i.test(
              message
            )
          ? 400
          : 500;
      res.status(status).json({ error: message });
    }
  }
);

apiRouter.get(
  '/admin/registrations/pending',
  requireAuth,
  requireRole(['admin']),
  async (_req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const registrations = buildMemberSummaries(state, true)
        .filter((m) => m.status === 'pending_approval' || m.status === 'pending_activation')
        .sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'pending_approval' ? -1 : 1;
          }
          return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
        });
      let suggestedNextMemberCode: string | undefined;
      try {
        suggestedNextMemberCode = generateNextAmanahMemberId(state.users);
      } catch {
        suggestedNextMemberCode = undefined;
      }
      res.json({ registrations, suggestedNextMemberCode });
    } catch (err) {
      console.error('Pending registrations load error:', err);
      res.status(500).json({ error: 'Failed to load pending user registrations.' });
    }
  }
);

apiRouter.post(
  '/admin/members/:id/issue-activation',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const id = String(req.params.id || '');
      const customMemberCode =
        typeof req.body?.memberCode === 'string' && req.body.memberCode.trim()
          ? req.body.memberCode.trim()
          : undefined;
      const viewer = req.authUser!;

      let issuedInfo: {
        email: string;
        name: string;
        memberCode: string;
        otp: string;
        issuedAt: string;
      } | null = null;

      let nextState = await updateDatabaseState((draft) => {
        const issued = issueMemberActivationInState(draft, {
          targetUserId: id,
          admin: viewer,
          customMemberCode,
        });
        for (const entry of draft.preApprovedPhones || []) {
          if (entry.joinedUserId === issued.user.id) {
            entry.joinedMemberCode = issued.memberCode;
            entry.joinedMemberName = issued.user.name;
          }
        }
        issuedInfo = {
          email: issued.user.email,
          name: issued.user.name,
          memberCode: issued.memberCode,
          otp: issued.otp,
          issuedAt: issued.issuedAt,
        };
        return draft;
      });

      if (!issuedInfo) {
        res.status(404).json({ error: 'Applicant account not found.' });
        return;
      }

      const info = issuedInfo as {
        email: string;
        name: string;
        memberCode: string;
        otp: string;
        issuedAt: string;
      };

      let emailSent = false;
      let emailReason: string | undefined;
      try {
        const emailRes = await Promise.race([
          sendMemberActivationCodesEmail({
            to: info.email,
            memberName: info.name,
            memberCode: info.memberCode,
            otp: info.otp,
            adminName: viewer.name,
            fundName: nextState.fundConfig.fundName,
            templateOverrides: nextState.fundConfig.emailTemplates,
          }),
          new Promise<{ sent: false; reason: string }>((resolve) =>
            setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
          ),
        ]);
        emailSent = emailRes.sent;
        emailReason = emailRes.reason;
      } catch (emailErr) {
        emailSent = false;
        emailReason = emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
        console.warn('[EmailService] Activation codes email failed safely:', emailReason);
      }

      nextState = await updateDatabaseState((draft) => {
        const target = draft.users.find((u) => u.id === id);
        if (target?.activationMeta) {
          target.activationMeta.emailSent = emailSent;
          target.activationMeta.emailSentAt = emailSent ? new Date().toISOString() : undefined;
          target.activationMeta.emailError = emailSent ? undefined : emailReason;
        }
        return draft;
      });

      const allMembers = buildMemberSummaries(nextState, true);
      const registrations = allMembers
        .filter((m) => m.status === 'pending_approval' || m.status === 'pending_activation')
        .sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'pending_approval' ? -1 : 1;
          }
          return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
        });

      broadcastRealtimeEvent('members:updated', { userId: id });
      broadcastRealtimeEvent('notification:created', { type: 'signup_activation_issued' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'MEMBER_ACTIVATION_CODES_ISSUED',
        resourceType: 'auth',
        resourceId: id,
      });

      let suggestedNextMemberCode: string | undefined;
      try {
        suggestedNextMemberCode = generateNextAmanahMemberId(nextState.users);
      } catch {
        suggestedNextMemberCode = undefined;
      }

      res.json({
        members: allMembers,
        registrations,
        suggestedNextMemberCode,
        memberCode: info.memberCode,
        issuedAt: info.issuedAt,
        emailSent,
        emailReason,
      });
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'USER_NOT_FOUND') {
          res.status(404).json({ error: 'Applicant account not found.' });
          return;
        }
        if (err.message === 'USER_ALREADY_ACTIVE') {
          res.status(400).json({ error: 'This member account is already active.' });
          return;
        }
        if (err.message === 'USER_SUSPENDED') {
          res.status(400).json({ error: 'Cannot issue activation codes for a suspended account.' });
          return;
        }
        if (err.message === 'INVALID_MEMBER_CODE') {
          res.status(400).json({
            error: 'Invalid Member ID format. Use letters, numbers, and hyphens (e.g. AC001, AC002).',
          });
          return;
        }
        if (err.message === 'MEMBER_CODE_IN_USE') {
          res.status(409).json({
            error: 'That Member ID is already assigned to another member. Choose a unique Member ID.',
          });
          return;
        }
        if (err.message === 'SELF_REG_MEMBER_CODE_EXHAUSTED') {
          res.status(409).json({
            error:
              'All self-registration Member IDs (AC001–AC025) are already allocated. Specify a custom Member ID to issue activation.',
          });
          return;
        }
      }
      console.error('Issue member activation error:', err);
      res.status(500).json({ error: 'Failed to generate activation codes.' });
    }
  }
);

apiRouter.post(
  '/admin/members/:id/resend-activation-email',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const id = String(req.params.id || '');
      const viewer = req.authUser!;
      const state = await loadDatabaseState();
      const target = state.users.find((u) => u.id === id);

      if (!target) {
        res.status(404).json({ error: 'Member account not found.' });
        return;
      }
      if (target.status !== 'pending_activation') {
        res.status(400).json({
          error: 'Activation emails can only be resent for accounts awaiting activation.',
        });
        return;
      }

      const creds = decryptAdminActivationView(target);
      const serverOtp = decryptActivationOtpForEmailDelivery(target);
      if (!creds || !serverOtp) {
        res.status(400).json({
          error: 'No active 6-digit OTP is stored for this member. Re-issue activation codes instead.',
        });
        return;
      }

      let emailSent = false;
      let emailReason: string | undefined;
      try {
        const emailRes = await Promise.race([
          sendMemberActivationCodesEmail({
            to: target.email,
            memberName: target.name,
            memberCode: creds.memberCode,
            otp: serverOtp,
            adminName: viewer.name,
            fundName: state.fundConfig.fundName,
            templateOverrides: state.fundConfig.emailTemplates,
          }),
          new Promise<{ sent: false; reason: string }>((resolve) =>
            setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
          ),
        ]);
        emailSent = emailRes.sent;
        emailReason = emailRes.reason;
      } catch (emailErr) {
        emailSent = false;
        emailReason = emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
      }

      const nextState = await updateDatabaseState((draft) => {
        const userInDraft = draft.users.find((u) => u.id === id);
        if (userInDraft?.activationMeta) {
          userInDraft.activationMeta.emailSent = emailSent;
          userInDraft.activationMeta.emailSentAt = emailSent
            ? new Date().toISOString()
            : userInDraft.activationMeta.emailSentAt;
          userInDraft.activationMeta.emailError = emailSent ? undefined : emailReason;
        }
        appendAuditLog(draft, {
          actor: viewer,
          action: 'MEMBER_ACTIVATION_EMAIL_RESENT',
          resourceType: 'auth',
          resourceId: id,
          summary: `${viewer.name} resent Member ID (${creds.memberCode}) & activation OTP email to ${target.name} (${emailSent ? 'sent' : emailReason || 'failed'})`,
          payload: {
            targetUserId: id,
            memberCode: creds.memberCode,
            emailSent,
            emailReason,
          },
        });
        return draft;
      });

      const allMembers = buildMemberSummaries(nextState, true);
      const registrations = allMembers
        .filter((m) => m.status === 'pending_approval' || m.status === 'pending_activation')
        .sort((a, b) => {
          if (a.status !== b.status) {
            return a.status === 'pending_approval' ? -1 : 1;
          }
          return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
        });

      broadcastRealtimeEvent('members:updated', { userId: id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'MEMBER_ACTIVATION_EMAIL_RESENT',
        resourceType: 'auth',
        resourceId: id,
      });

      res.json({
        emailSent,
        emailReason,
        memberCode: creds.memberCode,
        members: allMembers,
        registrations,
      });
    } catch (err) {
      console.error('Resend activation email error:', err);
      res.status(500).json({ error: 'Failed to resend activation email.' });
    }
  }
);

apiRouter.get(
  ['/admin/pre-approved-phones', '/admin/preapproved-phones'],
  requireAuth,
  requireRole(['admin']),
  async (_req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const phones = resolvePreApprovedPhonesWithJoinStatus(
        state.preApprovedPhones,
        state.users
      );
      res.json({ phones });
    } catch (err) {
      console.error('List pre-approved phones error:', err);
      res.status(500).json({ error: 'Failed to load pre-approved phone numbers.' });
    }
  }
);

apiRouter.post(
  ['/admin/pre-approved-phones', '/admin/preapproved-phones'],
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const rawInput =
        typeof req.body?.phones === 'string'
          ? req.body.phones
          : typeof req.body?.phone === 'string'
            ? req.body.phone
            : '';
      const label =
        typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 80) : '';

      const { valid, invalid } = parseMultipleBdMobiles(rawInput);
      if (valid.length === 0) {
        res.status(400).json({
          error:
            invalid.length > 0
              ? `Invalid Bangladeshi mobile number format: ${invalid.slice(0, 3).join(', ')}. Expected 11 digits (01XXXXXXXXX).`
              : 'Enter a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX).',
        });
        return;
      }

      const added: string[] = [];
      const duplicates: string[] = [];

      const nextState = await updateDatabaseState((draft) => {
        draft.preApprovedPhones = Array.isArray(draft.preApprovedPhones)
          ? draft.preApprovedPhones
          : [];
        const existingSet = new Set(
          draft.preApprovedPhones.map((item) => normalizeBdMobile(item.phone) || item.phone)
        );
        const existingUserByMobile = new Map<string, StoredUser>();
        for (const u of draft.users || []) {
          const m = extractUserCanonicalMobile(u);
          if (m && !existingUserByMobile.has(m)) {
            existingUserByMobile.set(m, u);
          }
        }
        const nowIso = new Date().toISOString();
        const newRecords: PreApprovedPhoneRecord[] = [];

        for (const phone of valid) {
          if (existingSet.has(phone)) {
            duplicates.push(phone);
            continue;
          }
          existingSet.add(phone);
          added.push(phone);
          const alreadyJoinedUser = existingUserByMobile.get(phone);
          newRecords.push({
            id: `prephone-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            phone,
            ...(label ? { label } : {}),
            addedById: viewer.id,
            addedByName: viewer.name,
            addedAt: nowIso,
            ...(alreadyJoinedUser
              ? {
                  joinedUserId: alreadyJoinedUser.id,
                  joinedMemberName: alreadyJoinedUser.name,
                  joinedMemberCode: alreadyJoinedUser.memberCode,
                  joinedAt: alreadyJoinedUser.joinedAt,
                }
              : {}),
          });
        }

        if (newRecords.length > 0) {
          draft.preApprovedPhones = [...newRecords, ...draft.preApprovedPhones];
          appendAuditLog(draft, {
            actor: viewer,
            action: 'PREAPPROVED_PHONES_ADDED',
            resourceType: 'auth',
            resourceId: newRecords.map((r) => r.id).join(','),
            summary: `${viewer.name} added ${newRecords.length} pre-approved mobile number(s) for automatic OTP issuance`,
            payload: {
              added,
              duplicates,
              invalid,
              ...(label ? { label } : {}),
            },
          });
        }
        return draft;
      });

      if (added.length > 0) {
        broadcastRealtimeEvent('preapproved-phones:updated', { added });
        broadcastRealtimeEvent('audit:updated', {
          action: 'PREAPPROVED_PHONES_ADDED',
          resourceType: 'auth',
        });
      }

      res.status(added.length > 0 ? 201 : 200).json({
        phones: resolvePreApprovedPhonesWithJoinStatus(
          nextState.preApprovedPhones,
          nextState.users
        ),
        added,
        duplicates,
        invalid,
      });
    } catch (err) {
      console.error('Add pre-approved phone error:', err);
      res.status(500).json({ error: 'Failed to add pre-approved phone number(s).' });
    }
  }
);

apiRouter.delete(
  ['/admin/pre-approved-phones/:id', '/admin/preapproved-phones/:id'],
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Phone record ID is required.' });
        return;
      }

      let removedRecord: PreApprovedPhoneRecord | null = null;
      const nextState = await updateDatabaseState((draft) => {
        draft.preApprovedPhones = Array.isArray(draft.preApprovedPhones)
          ? draft.preApprovedPhones
          : [];
        const index = draft.preApprovedPhones.findIndex((item) => item.id === id);
        if (index === -1) {
          throw new Error('PREAPPROVED_PHONE_NOT_FOUND');
        }
        removedRecord = draft.preApprovedPhones[index];
        draft.preApprovedPhones.splice(index, 1);

        appendAuditLog(draft, {
          actor: viewer,
          action: 'PREAPPROVED_PHONE_REMOVED',
          resourceType: 'auth',
          resourceId: removedRecord.id,
          summary: `${viewer.name} removed pre-approved mobile number ${removedRecord.phone}`,
          payload: {
            id: removedRecord.id,
            phone: removedRecord.phone,
            label: removedRecord.label,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('preapproved-phones:updated', { removedId: id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'PREAPPROVED_PHONE_REMOVED',
        resourceType: 'auth',
        resourceId: id,
      });

      res.json({
        ok: true,
        id,
        phones: resolvePreApprovedPhonesWithJoinStatus(
          nextState.preApprovedPhones,
          nextState.users
        ),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'PREAPPROVED_PHONE_NOT_FOUND') {
        res.status(404).json({ error: 'Pre-approved phone entry not found.' });
        return;
      }
      console.error('Remove pre-approved phone error:', err);
      res.status(500).json({ error: 'Failed to remove pre-approved phone number.' });
    }
  }
);

apiRouter.get(
  '/admin/members',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const includeDetails = req.authUser?.role === 'admin';
      res.json({ members: buildMemberSummaries(state, includeDetails) });
    } catch (err) {
      console.error('Members error:', err);
      res.status(500).json({ error: 'Failed to load members.' });
    }
  }
);

apiRouter.post(
  '/admin/members',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const name = String(req.body?.name || '').trim();
      const email = normalizeEmail(req.body?.email);
      const hasSecondaryEmail = req.body?.secondaryEmail !== undefined;
      const rawSecondaryEmail = req.body?.secondaryEmail;
      const password = String(req.body?.password || '');
      const hasRolesArray = req.body?.roles !== undefined;
      const requestedRoles = sanitizeRoleArray(req.body?.roles);
      if (hasRolesArray && requestedRoles.length === 0) {
        res.status(400).json({ error: 'Select at least one cooperative role for this user.' });
        return;
      }
      const fallbackRole = (isUserRole(req.body?.role) ? req.body.role : 'member') as UserRole;
      const assignedRoles =
        requestedRoles.length > 0 ? requestedRoles : normalizeUserRoles(fallbackRole);
      const role = assignedRoles.includes(fallbackRole) ? fallbackRole : assignedRoles[0];
      const status = (
        ['active', 'pending_approval', 'pending_activation', 'suspended'].includes(
          String(req.body?.status)
        )
          ? req.body.status
          : 'active'
      ) as UserStatus;

      const mobile = String(req.body?.mobile || '').trim();
      const occupation = String(req.body?.occupation || '').trim();
      const companyOrganization = String(req.body?.companyOrganization || '').trim();
      const presentAddress = String(req.body?.presentAddress || '').trim();
      const permanentAddress = String(req.body?.permanentAddress || '').trim();
      const nid = String(req.body?.nid || '').trim();
      const dateOfBirth = String(req.body?.dateOfBirth || '').trim();

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
        return;
      }
      if (!isValidEmailSyntax(email)) {
        res.status(400).json({ error: 'A valid email address is required.' });
        return;
      }
      const secondaryCheck = validateOptionalSecondaryEmail(rawSecondaryEmail, email);
      if (hasSecondaryEmail && !secondaryCheck.valid) {
        res.status(400).json({
          error:
            secondaryCheck.reason === 'same_as_primary'
              ? 'Secondary Email must be different from Primary Email.'
              : 'Please provide a valid Secondary Email address.',
        });
        return;
      }
      const secondaryEmail = secondaryCheck.normalized;
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }

      const hasDetails = Boolean(
        secondaryEmail || mobile || occupation || companyOrganization || presentAddress || permanentAddress || nid || dateOfBirth
      );
      const regDetails: UserRegistrationDetails | undefined = hasDetails
        ? {
            dateOfBirth: dateOfBirth || '',
            referenceMemberName: viewer.name,
            ...(secondaryEmail ? { secondaryEmail } : {}),
            mobile: mobile || '',
            occupation: occupation || '',
            companyOrganization: companyOrganization || '',
            nid: nid || '',
            presentAddress: presentAddress || '',
            permanentAddress: permanentAddress || '',
            photoUrl: '',
          }
        : undefined;

      const passwordHash = bcrypt.hashSync(password, 10);
      let newUser!: StoredUser;

      const nextState = await updateDatabaseState((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === email)) {
          throw new Error('EMAIL_IN_USE');
        }

        newUser = {
          id: `usr-${role === 'admin' ? 'adm' : 'mem'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          email,
          passwordHash,
          role,
          roles: assignedRoles,
          memberCode: generateNextAdminCreatedMemberId(draft.users),
          status,
          joinedAt: new Date().toISOString(),
          phoneMasked: mobile ? maskReference(mobile) : undefined,
          encryptedRegistrationDetails: regDetails ? encryptSensitiveObject(regDetails) : undefined,
        };

        draft.users.push(newUser);
        if (status === 'active') {
          queueEmailNotification(draft, {
            type: 'signup_approved',
            recipientEmail: newUser.email,
            recipientName: newUser.name,
            recipientUserId: newUser.id,
            subject: `Welcome to ${draft.fundConfig.fundName} — Account Provisioned`,
            body: `Assalamu Alaikum ${newUser.name}, administrator ${viewer.name} created your cooperative account (${newUser.memberCode}) with role(s): "${assignedRoles.join(', ')}". You can sign in immediately.`,
            relatedId: newUser.id,
          });
        }
        appendAuditLog(draft, {
          actor: viewer,
          action: 'MEMBER_CREATED_BY_ADMIN',
          resourceType: 'auth',
          resourceId: newUser.id,
          summary: `${viewer.name} created user ${newUser.name} (${newUser.memberCode}, roles: ${assignedRoles.join(', ')}, status: ${status})`,
          payload: {
            targetUserId: newUser.id,
            memberCode: newUser.memberCode,
            email: newUser.email,
            role,
            roles: assignedRoles,
            status,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('members:updated', { userId: newUser.id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'MEMBER_CREATED_BY_ADMIN',
        resourceType: 'auth',
        resourceId: newUser.id,
      });
      res.status(201).json({
        members: buildMemberSummaries(nextState, true),
        createdMemberCode: newUser.memberCode,
        createdUser: {
          id: newUser.id,
          memberCode: newUser.memberCode,
        },
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
        res.status(409).json({ error: 'A user with this email already exists.' });
        return;
      }
      if (err instanceof Error && err.message === 'ADMIN_MEMBER_CODE_EXHAUSTED') {
        res.status(409).json({
          error: 'All admin-created Member IDs (AC050–AC100) are already allocated.',
        });
        return;
      }
      console.error('Admin create member error:', err);
      res.status(500).json({ error: 'Failed to create user account.' });
    }
  }
);

apiRouter.patch(
  '/admin/members/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const { id } = req.params;
      const role = req.body?.role as UserRole | undefined;
      const hasRolesArray = req.body?.roles !== undefined;
      const parsedRoles = hasRolesArray ? sanitizeRoleArray(req.body.roles) : undefined;
      const status = req.body?.status as UserStatus | undefined;
      const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
      const hasMemberCode = req.body?.memberCode !== undefined;
      const normalizedMemberCode = hasMemberCode
        ? normalizeMemberIdInput(String(req.body.memberCode || ''))
        : undefined;
      const email =
        req.body?.email !== undefined ? normalizeEmail(req.body.email) : undefined;
      const hasSecondaryEmail = req.body?.secondaryEmail !== undefined;
      const rawSecondaryEmail = hasSecondaryEmail ? req.body.secondaryEmail : undefined;
      const newPassword =
        req.body?.password !== undefined ? String(req.body.password) : undefined;
      const mobile = req.body?.mobile !== undefined ? String(req.body.mobile).trim() : undefined;
      const occupation =
        req.body?.occupation !== undefined ? String(req.body.occupation).trim() : undefined;
      const companyOrganization =
        req.body?.companyOrganization !== undefined
          ? String(req.body.companyOrganization).trim()
          : undefined;
      const presentAddress =
        req.body?.presentAddress !== undefined
          ? String(req.body.presentAddress).trim()
          : undefined;
      const permanentAddress =
        req.body?.permanentAddress !== undefined
          ? String(req.body.permanentAddress).trim()
          : undefined;
      const viewer = req.authUser!;

      if (hasRolesArray && (!parsedRoles || parsedRoles.length === 0)) {
        res.status(400).json({ error: 'Select at least one cooperative role for this user.' });
        return;
      }

      if (id === viewer.id && status && status !== 'active') {
        res.status(400).json({ error: 'Administrators cannot suspend or lock their own account.' });
        return;
      }
      if (
        id === viewer.id &&
        ((parsedRoles && !parsedRoles.includes('admin')) ||
          (!parsedRoles && role && isUserRole(role) && role !== 'admin' && isAdminOnlyUser(viewer)))
      ) {
        res.status(400).json({
          error: 'Administrators cannot remove their own Administrator role.',
        });
        return;
      }

      if (name !== undefined && name.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (
        normalizedMemberCode !== undefined &&
        (!/^[A-Z0-9-]{3,32}$/.test(normalizedMemberCode) || normalizedMemberCode === 'PENDING')
      ) {
        res.status(400).json({
          error:
            'Invalid Member Account ID. Use 3–32 letters, numbers, or hyphens (e.g. AC002), and not PENDING.',
        });
        return;
      }
      if (email !== undefined && !isValidEmailSyntax(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (hasSecondaryEmail) {
        const preCheck = validateOptionalSecondaryEmail(rawSecondaryEmail, email || '');
        if (!preCheck.valid && preCheck.reason !== 'same_as_primary') {
          res.status(400).json({ error: 'Please provide a valid Secondary Email address.' });
          return;
        }
      }
      if (newPassword !== undefined && newPassword.length > 0 && newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      let found = false;
      let approvedNow = false;
      let approvedTarget: { email: string; name: string; memberCode: string } | null = null;
      let memberCodeChangedMeta: {
        email: string;
        name: string;
        previousCode: string;
        newCode: string;
      } | null = null;
      let preApprovedPhoneSynced = false;
      let rotatedSelfSessionToken: string | undefined;
      const nextState = await updateDatabaseState((draft) => {
        const user = draft.users.find((u) => u.id === id);
        if (!user) return draft;
        found = true;

        const prevName = user.name;
        const prevEmail = user.email;
        const prevMemberCode = user.memberCode;
        const prevStatus = user.status;
        const prevRole = user.role;
        const prevRoles = normalizeUserRoles(user.role, user.roles);
        const changes: Record<string, { from: unknown; to: unknown }> = {};

        const targetPrimaryEmail = email || user.email.toLowerCase();
        const secondaryCheck = hasSecondaryEmail
          ? validateOptionalSecondaryEmail(rawSecondaryEmail, targetPrimaryEmail)
          : null;
        if (secondaryCheck && !secondaryCheck.valid) {
          throw new Error('INVALID_SECONDARY_EMAIL');
        }

        let shouldInvalidateSessions = false;
        if (
          normalizedMemberCode !== undefined &&
          normalizedMemberCode !== normalizeMemberIdInput(prevMemberCode || '')
        ) {
          const codeInUse = draft.users.some((u) => {
            if (u.id === id) return false;
            const candidates = [u.memberCode, u.activationMeta?.memberCode].filter(
              Boolean
            ) as string[];
            return candidates.some((c) => normalizeMemberIdInput(c) === normalizedMemberCode);
          });
          if (codeInUse) {
            throw new Error('MEMBER_CODE_IN_USE');
          }
          changes.memberCode = { from: prevMemberCode, to: normalizedMemberCode };
          user.memberCode = normalizedMemberCode;
          if (user.activationMeta) {
            user.activationMeta.memberCode = normalizedMemberCode;
          }
          for (const rec of draft.usedActivationOtps || []) {
            if (rec.userId === id) {
              rec.memberCode = normalizedMemberCode;
            }
          }
          for (const contrib of draft.contributions || []) {
            if (contrib.userId === id) {
              contrib.memberCode = normalizedMemberCode;
            }
            if (contrib.p2pRecipientUserId === id) {
              contrib.p2pRecipientCode = normalizedMemberCode;
            }
          }
          for (const loan of draft.loans || []) {
            if (loan.borrowerId === id) {
              loan.borrowerCode = normalizedMemberCode;
            }
            if (loan.applicantSignature?.signedById === id) {
              loan.applicantSignature.signedByCode = normalizedMemberCode;
            }
            for (const assigned of loan.shuraAssignedMembers || []) {
              if (assigned.memberId === id) {
                assigned.memberCode = normalizedMemberCode;
              }
            }
            for (const review of loan.shuraReviews || []) {
              if (review.memberId === id) {
                review.memberCode = normalizedMemberCode;
              }
            }
            for (const hist of loan.shuraReviewHistory || []) {
              if (hist.memberId === id) {
                hist.memberCode = normalizedMemberCode;
              }
            }
            if (loan.shuraDeclineSummary?.declinedById === id) {
              loan.shuraDeclineSummary.declinedByCode = normalizedMemberCode;
            }
            if (loan.accountsDecision?.decidedById === id) {
              loan.accountsDecision.decidedByCode = normalizedMemberCode;
            }
            if (loan.accountsDisbursement?.disbursedById === id) {
              loan.accountsDisbursement.disbursedByCode = normalizedMemberCode;
            }
            for (const inst of loan.installments || []) {
              if (inst.p2pRecipientUserId === id) {
                inst.p2pRecipientCode = normalizedMemberCode;
              }
              for (const sub of inst.partialSubmissions || []) {
                if (sub.p2pRecipientUserId === id) {
                  sub.p2pRecipientCode = normalizedMemberCode;
                }
              }
            }
          }
          for (const proj of draft.halalProjects || []) {
            for (const dist of proj.distributions || []) {
              for (const alloc of dist.allocations || []) {
                if (alloc.userId === id) {
                  alloc.memberCode = normalizedMemberCode;
                }
              }
            }
          }
          for (const meeting of draft.meetings || []) {
            for (const rsvp of meeting.rsvps || []) {
              if (rsvp.memberId === id) {
                rsvp.memberCode = normalizedMemberCode;
              }
            }
          }
          for (const notice of draft.notices || []) {
            if (notice.authorId === id) {
              notice.authorCode = normalizedMemberCode;
            }
          }
          for (const reqItem of draft.profileChangeRequests || []) {
            if (reqItem.userId === id) {
              reqItem.memberCode = normalizedMemberCode;
            }
          }
          for (const resetReq of draft.passwordResetRequests || []) {
            if (resetReq.userId === id) {
              resetReq.memberCode = normalizedMemberCode;
            }
          }
          for (const term of draft.committeeTerms || []) {
            for (const seat of term.shuraMembers || []) {
              if (seat.memberId === id) seat.memberCode = normalizedMemberCode;
            }
            for (const seat of term.accountsMembers || []) {
              if (seat.memberId === id) seat.memberCode = normalizedMemberCode;
            }
            for (const seat of term.bankHolderMembers || []) {
              if (seat.memberId === id) seat.memberCode = normalizedMemberCode;
            }
          }
          for (const assignment of draft.p2pAssignments || []) {
            if (assignment.payerUserId === id) {
              assignment.payerCode = normalizedMemberCode;
            }
            if (assignment.recipientUserId === id) {
              assignment.recipientCode = normalizedMemberCode;
            }
            if (assignment.assignedById === id) {
              assignment.assignedByCode = normalizedMemberCode;
            }
          }
          for (const phoneEntry of draft.preApprovedPhones || []) {
            if (phoneEntry.joinedUserId === id) {
              phoneEntry.joinedMemberCode = normalizedMemberCode;
              preApprovedPhoneSynced = true;
            }
          }
          memberCodeChangedMeta = {
            email: email || user.email,
            name: name || user.name,
            previousCode: prevMemberCode,
            newCode: normalizedMemberCode,
          };
        }
        if (email && email !== user.email.toLowerCase()) {
          if (draft.users.some((u) => u.id !== id && u.email.toLowerCase() === email)) {
            throw new Error('EMAIL_IN_USE');
          }
          changes.email = { from: prevEmail, to: email };
          user.email = email;
          shouldInvalidateSessions = true;
        }
        if (name && name !== prevName) {
          changes.name = { from: prevName, to: name };
          user.name = name;
          for (const phoneEntry of draft.preApprovedPhones || []) {
            if (phoneEntry.joinedUserId === id) {
              phoneEntry.joinedMemberName = name;
              preApprovedPhoneSynced = true;
            }
          }
        }
        if (newPassword && newPassword.length >= 6) {
          user.passwordHash = bcrypt.hashSync(newPassword, 10);
          user.authProvider =
            user.authProvider === 'google' || user.authProvider === 'both' ? 'both' : 'password';
          delete user.passwordResetOtp;
          changes.password = { from: '[redacted]', to: '[updated]' };
          shouldInvalidateSessions = true;
        }

        if (parsedRoles && parsedRoles.length > 0) {
          const nextPrimaryRole =
            role && parsedRoles.includes(role)
              ? role
              : parsedRoles.includes(user.role)
                ? user.role
                : parsedRoles[0];
          if (JSON.stringify(parsedRoles) !== JSON.stringify(prevRoles)) {
            changes.roles = { from: prevRoles, to: parsedRoles };
            if (prevRoles.some((r) => !parsedRoles.includes(r))) {
              shouldInvalidateSessions = true;
            }
          }
          if (nextPrimaryRole !== prevRole) {
            changes.role = { from: prevRole, to: nextPrimaryRole };
          }
          user.roles = parsedRoles;
          user.role = nextPrimaryRole;
        } else if (role && isUserRole(role)) {
          const nextRoles =
            prevRoles.length > 1
              ? normalizeUserRoles(role, [...prevRoles, role])
              : [role];
          if (JSON.stringify(nextRoles) !== JSON.stringify(prevRoles)) {
            changes.roles = { from: prevRoles, to: nextRoles };
            if (prevRoles.some((r) => !nextRoles.includes(r))) {
              shouldInvalidateSessions = true;
            }
          }
          if (role !== prevRole) {
            changes.role = { from: prevRole, to: role };
          }
          user.role = role;
          user.roles = nextRoles;
        }
        if (
          status &&
          ['pending_approval', 'pending_activation', 'active', 'suspended'].includes(status) &&
          status !== prevStatus
        ) {
          changes.status = { from: prevStatus, to: status };
          user.status = status;
          if (status !== 'active') {
            shouldInvalidateSessions = true;
          }
        }
        if (shouldInvalidateSessions) {
          user.tokenVersion = (user.tokenVersion ?? 0) + 1;
          if (user.id === viewer.id && user.status === 'active') {
            const updatedGrantedRoles = normalizeUserRoles(user.role, user.roles);
            const nextSelfBaseRole = updatedGrantedRoles.includes(viewer.role)
              ? viewer.role
              : user.role;
            const selfAccess = getMemberCommitteeAccess(draft, user.id);
            const selfAvailableRoles = resolveAvailableSessionRoles(user, selfAccess);
            const nextSelfSessionRole =
              viewer.activeSessionRole && selfAvailableRoles.includes(viewer.activeSessionRole)
                ? viewer.activeSessionRole
                : undefined;
            rotatedSelfSessionToken = signAuthToken(user, nextSelfBaseRole, nextSelfSessionRole);
          }
        }

        if (
          hasSecondaryEmail ||
          mobile !== undefined ||
          occupation !== undefined ||
          companyOrganization !== undefined ||
          presentAddress !== undefined ||
          permanentAddress !== undefined
        ) {
          let details: UserRegistrationDetails = {
            dateOfBirth: '',
            referenceMemberName: viewer.name,
            mobile: '',
            occupation: '',
            companyOrganization: '',
            nid: '',
            presentAddress: '',
            permanentAddress: '',
            photoUrl: user.photoUrl || '',
          };
          if (user.encryptedRegistrationDetails) {
            try {
              details = decryptSensitiveObject<UserRegistrationDetails>(
                user.encryptedRegistrationDetails
              );
            } catch {
              // ignore corrupted envelope
            }
          }
          if (hasSecondaryEmail) {
            const nextSecondary = secondaryCheck?.normalized;
            if ((nextSecondary || '') !== (details.secondaryEmail || '')) {
              changes.secondaryEmail = {
                from: details.secondaryEmail || '',
                to: nextSecondary || '',
              };
              details.secondaryEmail = nextSecondary;
            }
          }
          if (mobile !== undefined && mobile !== details.mobile) {
            changes.mobile = {
              from: maskReference(details.mobile || ''),
              to: maskReference(mobile),
            };
            details.mobile = mobile;
            user.phoneMasked = mobile ? maskReference(mobile) : undefined;
          }
          if (occupation !== undefined && occupation !== details.occupation) {
            changes.occupation = { from: details.occupation, to: occupation };
            details.occupation = occupation;
          }
          if (
            companyOrganization !== undefined &&
            companyOrganization !== details.companyOrganization
          ) {
            changes.companyOrganization = {
              from: details.companyOrganization,
              to: companyOrganization,
            };
            details.companyOrganization = companyOrganization;
          }
          if (presentAddress !== undefined && presentAddress !== details.presentAddress) {
            changes.presentAddress = { from: '[updated]', to: presentAddress };
            details.presentAddress = presentAddress;
          }
          if (permanentAddress !== undefined && permanentAddress !== details.permanentAddress) {
            changes.permanentAddress = { from: '[updated]', to: permanentAddress };
            details.permanentAddress = permanentAddress;
          }
          user.encryptedRegistrationDetails = encryptSensitiveObject(details);
        }

        if (memberCodeChangedMeta) {
          memberCodeChangedMeta = {
            ...memberCodeChangedMeta,
            email: user.email,
            name: user.name,
          };
          queueEmailNotification(draft, {
            type: 'member_code_updated',
            recipientEmail: user.email,
            recipientName: user.name,
            recipientUserId: user.id,
            subject: `Member Account ID Updated: ${memberCodeChangedMeta.previousCode} → ${memberCodeChangedMeta.newCode}`,
            body: `Assalamu Alaikum ${user.name}, administrator ${viewer.name} updated your official cooperative Member Account ID from ${memberCodeChangedMeta.previousCode} to ${memberCodeChangedMeta.newCode}. Please use ${memberCodeChangedMeta.newCode} going forward for your member records and account verification.`,
            relatedId: user.id,
          });
        }

        if (prevStatus === 'pending_approval' && user.status === 'active') {
          approvedNow = true;
          approvedTarget = { email: user.email, name: user.name, memberCode: user.memberCode };
          queueEmailNotification(draft, {
            type: 'signup_approved',
            recipientEmail: user.email,
            recipientName: user.name,
            recipientUserId: user.id,
            subject: `Welcome to ${draft.fundConfig.fundName} — Account Approved`,
            body: `Assalamu Alaikum ${user.name}, your cooperative membership (${user.memberCode}) has been approved by administrator ${viewer.name}. You may now sign in to submit monthly savings and participate in governance voting.`,
            relatedId: user.id,
          });
        }

        const memberAuditAction = approvedNow
          ? 'MEMBER_SIGNUP_APPROVED'
          : prevStatus !== 'suspended' && user.status === 'suspended'
            ? 'MEMBER_SUSPENDED'
            : prevStatus === 'suspended' && user.status === 'active'
              ? 'MEMBER_REACTIVATED'
              : 'MEMBER_RBAC_UPDATED';

        appendAuditLog(draft, {
          actor: viewer,
          action: memberAuditAction,
          resourceType: 'auth',
          resourceId: user.id,
          summary: `${viewer.name} updated ${user.name} (${user.memberCode}) -> roles: ${normalizeUserRoles(user.role, user.roles).join(', ')}, status: ${user.status}`,
          payload: {
            targetUserId: user.id,
            targetMemberCode: user.memberCode,
            targetName: user.name,
            previousRole: prevRole,
            role: user.role,
            roles: normalizeUserRoles(user.role, user.roles),
            previousStatus: prevStatus,
            status: user.status,
            ...(Object.keys(changes).length > 0 ? { changes } : {}),
          },
        });

        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Member not found.' });
        return;
      }

      let emailSent = false;
      let emailReason: string | undefined;
      if (approvedNow && approvedTarget) {
        try {
          const targetInfo = approvedTarget as {
            email: string;
            name: string;
            memberCode: string;
          };
          const emailRes = await Promise.race([
            sendRegistrationApprovedEmail({
              to: targetInfo.email,
              memberName: targetInfo.name,
              memberCode: targetInfo.memberCode,
              adminName: viewer.name,
              fundName: nextState.fundConfig.fundName,
              templateOverrides: nextState.fundConfig.emailTemplates,
            }),
            new Promise<{ sent: false; reason: string }>((resolve) =>
              setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
            ),
          ]);
          emailSent = emailRes.sent;
          emailReason = emailRes.reason;
        } catch (emailErr) {
          emailSent = false;
          emailReason =
            emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
          console.warn('[EmailService] Registration approval email failed safely:', emailReason);
        }
      }

      let memberCodeEmailSent = false;
      let memberCodeEmailReason: string | undefined;
      const changedIdMeta = memberCodeChangedMeta as {
        email: string;
        name: string;
        previousCode: string;
        newCode: string;
      } | null;
      if (changedIdMeta) {
        try {
          const idEmailRes = await Promise.race([
            sendMemberCodeUpdatedEmail({
              to: changedIdMeta.email,
              memberName: changedIdMeta.name,
              previousMemberCode: changedIdMeta.previousCode,
              newMemberCode: changedIdMeta.newCode,
              adminName: viewer.name,
              fundName: nextState.fundConfig.fundName,
            }),
            new Promise<{ sent: false; reason: string }>((resolve) =>
              setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
            ),
          ]);
          memberCodeEmailSent = idEmailRes.sent;
          memberCodeEmailReason = idEmailRes.reason;
        } catch (idEmailErr) {
          memberCodeEmailSent = false;
          memberCodeEmailReason =
            idEmailErr instanceof Error ? idEmailErr.message : 'SMTP delivery failed';
          console.warn('[EmailService] Member code updated email failed safely:', memberCodeEmailReason);
        }
      }

      broadcastRealtimeEvent('members:updated', { userId: id });
      if (preApprovedPhoneSynced) {
        broadcastRealtimeEvent('preapproved-phones:updated', { userId: id });
      }
      if (approvedNow) {
        broadcastRealtimeEvent('notification:created', { type: 'signup_approved' });
      }
      if (changedIdMeta) {
        broadcastRealtimeEvent('notification:created', {
          type: 'member_code_updated',
          userId: id,
        });
      }
      broadcastRealtimeEvent('audit:updated', {
        action: approvedNow ? 'MEMBER_SIGNUP_APPROVED' : 'MEMBER_RBAC_UPDATED',
        resourceType: 'auth',
        resourceId: id,
      });
      if (rotatedSelfSessionToken) {
        setAuthCookie(req, res, rotatedSelfSessionToken);
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      }
      res.json({
        members: buildMemberSummaries(nextState, true),
        approvedNow,
        emailSent,
        emailReason,
        ...(rotatedSelfSessionToken ? { sessionToken: rotatedSelfSessionToken } : {}),
        ...(changedIdMeta
          ? {
              memberCodeChanged: true,
              memberCodeEmailSent,
              memberCodeEmailReason,
            }
          : {}),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_SECONDARY_EMAIL') {
        res.status(400).json({ error: 'Secondary Email must be valid and different from Primary Email.' });
        return;
      }
      if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
        res.status(409).json({ error: 'Another user account already uses that email address.' });
        return;
      }
      if (err instanceof Error && err.message === 'MEMBER_CODE_IN_USE') {
        res.status(409).json({
          error: 'That Member Account ID is already assigned to another member. Choose a unique ID.',
        });
        return;
      }
      console.error('Update member error:', err);
      res.status(500).json({ error: 'Failed to update member.' });
    }
  }
);

apiRouter.delete(
  '/admin/members/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const id = String(req.params.id || '');
      const viewer = req.authUser!;
      if (id === viewer.id) {
        res.status(400).json({ error: 'Administrators cannot delete their own active account.' });
        return;
      }

      let removedName = '';
      let wasPending = false;
      let clearedPreApproved = false;
      const removedMediaUrls: string[] = [];
      const nextState = await updateDatabaseState((draft) => {
        const idx = draft.users.findIndex((u) => u.id === id);
        if (idx === -1) return draft;
        const target = draft.users[idx];

        const hasActiveLoan = draft.loans.some(
          (l) =>
            l.borrowerId === target.id &&
            (l.status === 'active' || l.status === 'approved_pending_disbursement')
        );
        if (hasActiveLoan) {
          throw new Error('USER_HAS_ACTIVE_LOAN');
        }

        if (target.encryptedRegistrationDetails) {
          try {
            const reg = decryptSensitiveObject<UserRegistrationDetails>(
              target.encryptedRegistrationDetails
            );
            removedMediaUrls.push(...collectRegistrationMediaUrls(reg, target.photoUrl));
          } catch {
            if (target.photoUrl) removedMediaUrls.push(target.photoUrl);
          }
        } else if (target.photoUrl) {
          removedMediaUrls.push(target.photoUrl);
        }

        if (Array.isArray(draft.profileChangeRequests)) {
          for (const reqItem of draft.profileChangeRequests) {
            if (reqItem.userId === target.id) {
              removedMediaUrls.push(...collectProfileChangeMediaUrls(reqItem.requestedChanges));
            }
          }
          draft.profileChangeRequests = draft.profileChangeRequests.filter(
            (r) => r.userId !== target.id
          );
        }

        for (const phoneEntry of draft.preApprovedPhones || []) {
          if (phoneEntry.joinedUserId === target.id) {
            delete phoneEntry.joinedUserId;
            delete phoneEntry.joinedMemberName;
            delete phoneEntry.joinedMemberCode;
            delete phoneEntry.joinedAt;
            clearedPreApproved = true;
          }
        }

        wasPending = target.status === 'pending_approval' || target.status === 'pending_activation';
        removedName = `${target.name} (${target.memberCode})`;
        draft.users.splice(idx, 1);
        appendAuditLog(draft, {
          actor: viewer,
          action: wasPending ? 'MEMBER_SIGNUP_REJECTED' : 'MEMBER_REMOVED_BY_ADMIN',
          resourceType: 'auth',
          resourceId: id,
          summary: wasPending
            ? `${viewer.name} declined pending registration for ${removedName}`
            : `${viewer.name} removed user account ${removedName}`,
          payload: { targetUserId: id, email: target.email },
        });
        return draft;
      });

      if (!removedName) {
        res.status(404).json({ error: 'User account not found.' });
        return;
      }

      if (removedMediaUrls.length > 0) {
        void cleanupOrphanedMediaAssets(
          removedMediaUrls.map((url) => ({ url })),
          nextState
        );
      }

      broadcastRealtimeEvent('members:updated', { userId: id });
      if (clearedPreApproved) {
        broadcastRealtimeEvent('preapproved-phones:updated', { clearedUserId: id });
      }
      broadcastRealtimeEvent('audit:updated', {
        action: wasPending ? 'MEMBER_SIGNUP_REJECTED' : 'MEMBER_REMOVED_BY_ADMIN',
        resourceType: 'auth',
        resourceId: id,
      });
      res.json({ members: buildMemberSummaries(nextState, true) });
    } catch (err) {
      if (err instanceof Error && err.message === 'USER_HAS_ACTIVE_LOAN') {
        res.status(400).json({
          error: 'Cannot delete a user who has an active or disbursement-approved Qard Hasan loan. Suspend the account instead.',
        });
        return;
      }
      console.error('Delete member error:', err);
      res.status(500).json({ error: 'Failed to remove user account.' });
    }
  }
);

apiRouter.get(
  '/admin/password-reset-requests',
  requireAuth,
  requireRole(['admin']),
  async (_req, res) => {
    try {
      const state = await loadDatabaseState();
      const requests = (state.passwordResetRequests || []).slice().sort((a, b) =>
        b.requestedAt.localeCompare(a.requestedAt)
      );
      res.json({ requests, smtpConfigured: isSmtpConfigured() });
    } catch (err) {
      console.error('Load password reset requests error:', err);
      res.status(500).json({ error: 'Failed to load password reset requests.' });
    }
  }
);

apiRouter.patch(
  '/admin/password-reset-requests/:id/decline',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const { id } = req.params;
      const resolutionNote = String(req.body?.note || '').trim().slice(0, 300);
      let found = false;

      const nextState = await updateDatabaseState((draft) => {
        draft.passwordResetRequests = Array.isArray(draft.passwordResetRequests)
          ? draft.passwordResetRequests
          : [];
        const target = draft.passwordResetRequests.find((r) => r.id === id);
        if (!target) return draft;
        found = true;
        target.status = 'declined';
        target.resolvedAt = new Date().toISOString();
        target.resolvedById = viewer.id;
        target.resolvedByName = viewer.name;
        if (resolutionNote) target.resolutionNote = resolutionNote;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'PASSWORD_RESET_DECLINED',
          resourceType: 'auth',
          resourceId: target.userId,
          summary: `${viewer.name} declined password reset request for ${target.memberName} (${target.memberCode})`,
          payload: { requestId: target.id, note: resolutionNote || undefined },
        });
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Password reset request not found.' });
        return;
      }

      broadcastRealtimeEvent('members:updated', {});
      broadcastRealtimeEvent('audit:updated', { action: 'PASSWORD_RESET_DECLINED' });
      res.json({ requests: nextState.passwordResetRequests || [] });
    } catch (err) {
      console.error('Decline password reset error:', err);
      res.status(500).json({ error: 'Failed to decline password reset request.' });
    }
  }
);

const ADMIN_TEMP_PW_EMAIL_TIMEOUT_MS = 6_000;

function generateStrongTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%*?';
  const all = upper + lower + digits + symbols;
  const pick = (charset: string) => charset[crypto.randomInt(0, charset.length)];
  const chars = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(symbols),
    pick(all),
    pick(all),
    pick(all),
    pick(all),
  ];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return `Amn-${chars.join('')}`;
}

apiRouter.post(
  '/admin/members/:id/reset-password',
  requireAuth,
  requireRole(['admin']),
  adminPasswordResetLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const targetId = String(req.params.id || '');
      const customTemp = String(req.body?.tempPassword || '').trim();
      if (customTemp && customTemp.length < 6) {
        res.status(400).json({ error: 'Temporary password must be at least 6 characters.' });
        return;
      }
      if (customTemp && Buffer.byteLength(customTemp, 'utf8') > 72) {
        res.status(400).json({ error: 'Temporary password must be 72 characters or fewer.' });
        return;
      }

      const generatedTemp = customTemp || generateStrongTempPassword();
      const hashed = await bcrypt.hash(generatedTemp, 10);

      let targetUser: StoredUser | null = null;
      let fundName = 'Amanah Cooperative Treasury';
      let emailTemplates: EmailTemplateCollection | undefined;
      let resolvedRequestIds: string[] = [];
      let createdNotificationId = '';

      const committedState = await updateDatabaseState((draft) => {
        draft.passwordResetRequests = Array.isArray(draft.passwordResetRequests)
          ? draft.passwordResetRequests
          : [];
        fundName = draft.fundConfig.fundName;
        emailTemplates = draft.fundConfig.emailTemplates;
        const user = draft.users.find((u) => u.id === targetId);
        if (!user) return draft;
        targetUser = user;
        user.passwordHash = hashed;
        user.authProvider =
          user.authProvider === 'google' || user.authProvider === 'both' ? 'both' : 'password';
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;
        user.mustChangePassword = true;
        delete user.passwordResetOtp;

        const now = new Date().toISOString();
        resolvedRequestIds = [];
        draft.passwordResetRequests.forEach((r) => {
          if (r.userId === user.id && r.status === 'pending') {
            r.status = 'completed';
            r.resolvedAt = now;
            r.resolvedById = viewer.id;
            r.resolvedByName = viewer.name;
            r.emailSent = false;
            resolvedRequestIds.push(r.id);
          }
        });

        const notif = queueEmailNotification(draft, {
          type: 'cooperative_notice',
          recipientEmail: user.email,
          recipientName: user.name,
          recipientUserId: user.id,
          subject: `Temporary Password Issued (${user.memberCode})`,
          body: `Administrator ${viewer.name} reset your password and issued a temporary password. Please check your email or contact administration if you have not received it.`,
          relatedId: user.id,
        });
        createdNotificationId = notif.id;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'ADMIN_TEMP_PASSWORD_RESET',
          resourceType: 'auth',
          resourceId: user.id,
          summary: `${viewer.name} reset password for ${user.name} (${user.memberCode}) — temporary credential issued`,
          payload: {
            targetUserId: user.id,
            email: user.email,
            resolvedRequestCount: resolvedRequestIds.length,
          },
        });
        return draft;
      });

      if (!targetUser) {
        res.status(404).json({ error: 'Member account not found.' });
        return;
      }

      const resolvedUser = targetUser as StoredUser;
      let emailTimeoutId: ReturnType<typeof setTimeout> | undefined;
      let emailResult: { sent: boolean; messageId?: string; reason?: string };
      try {
        emailResult = await Promise.race([
          sendTempPasswordEmail({
            to: resolvedUser.email,
            memberName: resolvedUser.name,
            memberCode: resolvedUser.memberCode,
            tempPassword: generatedTemp,
            adminName: viewer.name,
            fundName,
            templateOverrides: emailTemplates,
          }),
          new Promise<{ sent: boolean; reason: string }>((resolve) => {
            emailTimeoutId = setTimeout(
              () => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }),
              ADMIN_TEMP_PW_EMAIL_TIMEOUT_MS
            );
          }),
        ]);
      } catch (err) {
        emailResult = {
          sent: false,
          reason: err instanceof Error ? err.message : 'SMTP_SEND_FAILED',
        };
      } finally {
        if (emailTimeoutId) clearTimeout(emailTimeoutId);
      }

      const responseRequests = (committedState.passwordResetRequests || []).map((r) =>
        resolvedRequestIds.includes(r.id) ? { ...r, emailSent: emailResult.sent } : r
      );

      if (emailResult.sent && (resolvedRequestIds.length > 0 || createdNotificationId)) {
        const idsToMarkSent = new Set(resolvedRequestIds);
        void updateDatabaseState((draft) => {
          if (Array.isArray(draft.passwordResetRequests) && idsToMarkSent.size > 0) {
            draft.passwordResetRequests.forEach((r) => {
              if (idsToMarkSent.has(r.id)) {
                r.emailSent = true;
              }
            });
          }
          if (createdNotificationId) {
            const existingNotif = (draft.emailNotifications || []).find(
              (n) => n.id === createdNotificationId
            );
            if (existingNotif) {
              existingNotif.body = `Administrator ${viewer.name} issued a temporary password for your account and dispatched it via email to ${resolvedUser.email}.`;
            }
          }
          return draft;
        }).catch((err) => {
          console.warn('Background password reset delivery status update failed:', err);
        });
      }

      broadcastRealtimeEvent('members:updated', { userId: resolvedUser.id });
      broadcastRealtimeEvent('notification:created', { type: 'cooperative_notice' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'ADMIN_TEMP_PASSWORD_RESET',
        resourceType: 'auth',
        resourceId: resolvedUser.id,
      });

      res.json({
        ok: true,
        emailSent: emailResult.sent,
        emailProvider: 'smtp',
        emailReason: emailResult.reason,
        emailError: emailResult.reason,
        recipientEmail: resolvedUser.email,
        memberName: resolvedUser.name,
        memberCode: resolvedUser.memberCode,
        tempPassword: emailResult.sent ? undefined : generatedTemp,
        requests: responseRequests,
      });
    } catch (err) {
      console.error('Admin temp password reset error:', err);
      res.status(500).json({ error: 'Failed to reset member password.' });
    }
  }
);

apiRouter.patch(
  ['/admin/fund-config', '/admin/config'],
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const body = req.body as Partial<
        Omit<FundConfig, 'mobileMemberOverviewIcons' | 'centralAccount'>
      > & {
        mobileMemberOverviewIcons?: MobileMemberOverviewIconsConfig | null;
        centralAccount?: CentralAccountConfig | null;
        monthlyContributionNote?: string;
      };

      const hasCentralAccountField = Object.prototype.hasOwnProperty.call(
        body,
        'centralAccount'
      );
      let validatedCentralAccount: CentralAccountConfig | null | undefined;
      if (hasCentralAccountField) {
        if (body.centralAccount !== null && typeof body.centralAccount !== 'object') {
          res.status(400).json({ error: 'Invalid central account configuration.' });
          return;
        }
        validatedCentralAccount = sanitizeCentralAccountConfig(body.centralAccount);
      }

      const hasMobileMemberIconsField = Object.prototype.hasOwnProperty.call(
        body,
        'mobileMemberOverviewIcons'
      );
      let validatedMobileMemberIcons: MobileMemberOverviewIconsConfig | null | undefined;
      if (hasMobileMemberIconsField) {
        if (body.mobileMemberOverviewIcons === null) {
          validatedMobileMemberIcons = null;
        } else {
          const cleanMemberIcons = sanitizeMobileMemberOverviewIcons(
            body.mobileMemberOverviewIcons,
            { allowManagerTiles: false }
          );
          if (!cleanMemberIcons) {
            res
              .status(400)
              .json({ error: 'Invalid mobile member overview icon configuration.' });
            return;
          }
          validatedMobileMemberIcons = cleanMemberIcons;
        }
      }

      const monthlyContributionAmount = Number(body.monthlyContributionAmount);
      const maxLoanAmount = Number(body.maxLoanAmount);
      const maxInstallmentMonths = Number(body.maxInstallmentMonths);
      const voteThresholdNumerator = Number(body.voteThresholdNumerator);
      const voteThresholdDenominator = Number(body.voteThresholdDenominator);

      if (
        body.monthlyContributionAmount !== undefined &&
        (!Number.isFinite(monthlyContributionAmount) || monthlyContributionAmount <= 0)
      ) {
        res.status(400).json({ error: 'Monthly savings amount must be greater than zero.' });
        return;
      }
      if (
        body.monthlyContributionEffectiveMonth !== undefined &&
        body.monthlyContributionEffectiveMonth !== '' &&
        !isValidYearMonth(body.monthlyContributionEffectiveMonth)
      ) {
        res.status(400).json({
          error: 'Monthly savings effective month must be a valid YYYY-MM month.',
        });
        return;
      }
      if (body.monthlyContributionSchedule !== undefined) {
        if (!Array.isArray(body.monthlyContributionSchedule)) {
          res.status(400).json({
            error: 'Monthly savings schedule must be an array.',
          });
          return;
        }
        for (const entry of body.monthlyContributionSchedule) {
          const entryAmt = Number(entry?.amount);
          if (
            !entry ||
            !isValidYearMonth(entry.effectiveFromMonth) ||
            !Number.isFinite(entryAmt) ||
            entryAmt <= 0
          ) {
            res.status(400).json({
              error: 'Each monthly savings schedule entry must include a valid YYYY-MM month and positive amount.',
            });
            return;
          }
        }
      }
      if (body.contributionReviewIntervalMonths !== undefined) {
        const interval = Number(body.contributionReviewIntervalMonths);
        if (!Number.isInteger(interval) || interval < 1 || interval > 24) {
          res.status(400).json({
            error: 'Savings review interval must be an integer between 1 and 24 months.',
          });
          return;
        }
      }
      if (
        body.maxLoanAmount !== undefined &&
        (!Number.isFinite(maxLoanAmount) || maxLoanAmount <= 0)
      ) {
        res.status(400).json({ error: 'Maximum loan amount must be greater than zero.' });
        return;
      }
      if (
        body.maxInstallmentMonths !== undefined &&
        (!Number.isInteger(maxInstallmentMonths) ||
          maxInstallmentMonths < 1 ||
          maxInstallmentMonths > 36)
      ) {
        res
          .status(400)
          .json({ error: 'Maximum installment months must be an integer between 1 and 36.' });
        return;
      }
      if (
        body.currency !== undefined &&
        !['BDT', 'USD', 'MYR', 'GBP'].includes(body.currency)
      ) {
        res.status(400).json({ error: 'Unsupported currency code.' });
        return;
      }
      if (body.projectStartDate !== undefined && !isValidIsoDateYmd(body.projectStartDate)) {
        res.status(400).json({ error: 'Project start date must be a valid YYYY-MM-DD date.' });
        return;
      }
      if (body.maturityDate !== undefined && !isValidIsoDateYmd(body.maturityDate)) {
        res.status(400).json({ error: 'Maturity date must be a valid YYYY-MM-DD date.' });
        return;
      }
      if (body.projectStartDate !== undefined || body.maturityDate !== undefined) {
        const currentCfg = await loadFundConfigOnly();
        const nextProjectStart = body.projectStartDate ?? (currentCfg.projectStartDate || DEFAULT_PROJECT_START_DATE);
        const nextMaturity = body.maturityDate ?? currentCfg.maturityDate;
        if (isValidIsoDateYmd(nextProjectStart) && isValidIsoDateYmd(nextMaturity) && nextProjectStart > nextMaturity) {
          res.status(400).json({
            error: 'Project start date cannot be later than the Halal maturity date.',
          });
          return;
        }
      }
      if (body.membershipIntakeDeadline !== undefined) {
        const parsedIntake = Date.parse(`${body.membershipIntakeDeadline}T00:00:00Z`);
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(body.membershipIntakeDeadline) ||
          Number.isNaN(parsedIntake)
        ) {
          res
            .status(400)
            .json({ error: 'Membership intake deadline must be a valid YYYY-MM-DD date.' });
          return;
        }
      }
      if (
        body.voteThresholdNumerator !== undefined &&
        (!Number.isInteger(voteThresholdNumerator) ||
          voteThresholdNumerator < 1 ||
          voteThresholdNumerator > 10)
      ) {
        res
          .status(400)
          .json({ error: 'Vote quorum numerator must be an integer between 1 and 10.' });
        return;
      }
      if (
        body.voteThresholdDenominator !== undefined &&
        (!Number.isInteger(voteThresholdDenominator) ||
          voteThresholdDenominator < 1 ||
          voteThresholdDenominator > 10)
      ) {
        res
          .status(400)
          .json({ error: 'Vote quorum denominator must be an integer between 1 and 10.' });
        return;
      }
      if (
        body.voteThresholdNumerator !== undefined ||
        body.voteThresholdDenominator !== undefined
      ) {
        const currentCfg = await loadFundConfigOnly();
        const effectiveNumerator =
          body.voteThresholdNumerator !== undefined
            ? voteThresholdNumerator
            : currentCfg.voteThresholdNumerator;
        const effectiveDenominator =
          body.voteThresholdDenominator !== undefined
            ? voteThresholdDenominator
            : currentCfg.voteThresholdDenominator;
        if (effectiveNumerator > effectiveDenominator) {
          res
            .status(400)
            .json({ error: 'Vote quorum numerator cannot exceed the denominator.' });
          return;
        }
      }

      const nextState = await updateDatabaseState((draft) => {
        const cfg = draft.fundConfig;
        const changes: Record<string, { from: unknown; to: unknown }> = {};

        if (typeof body.fundName === 'string' && body.fundName.trim()) {
          const nextName = body.fundName.trim();
          if (nextName !== cfg.fundName) {
            changes.fundName = { from: cfg.fundName, to: nextName };
            cfg.fundName = nextName;
          }
        }
        if (body.currency && body.currency !== cfg.currency) {
          changes.currency = { from: cfg.currency, to: body.currency };
          cfg.currency = body.currency;
        }
        const currentMonthYm = getDhakaCurrentYearMonth().monthKey;
        const prevSchedule = normalizeContributionScheduleEntries(cfg.monthlyContributionSchedule);
        const prevEffectiveRate = resolveMonthlyContributionTarget(cfg, currentMonthYm);
        const prevEffectiveMonth = cfg.monthlyContributionEffectiveMonth;

        if (Array.isArray(body.monthlyContributionSchedule)) {
          const incomingSchedule = normalizeContributionScheduleEntries(
            body.monthlyContributionSchedule
          );
          if (JSON.stringify(prevSchedule) !== JSON.stringify(incomingSchedule)) {
            changes.monthlyContributionSchedule = {
              from: prevSchedule,
              to: incomingSchedule,
            };
          }
          if (incomingSchedule.length > 0) {
            cfg.monthlyContributionSchedule = incomingSchedule;
          } else {
            delete cfg.monthlyContributionSchedule;
          }
        }

        if (body.monthlyContributionAmount !== undefined) {
          const requestedEffectiveMonth = isValidYearMonth(body.monthlyContributionEffectiveMonth)
            ? body.monthlyContributionEffectiveMonth.trim()
            : currentMonthYm;
          const targetBeforeForRequestedMonth = resolveMonthlyContributionTarget(
            cfg,
            requestedEffectiveMonth
          );
          const hasExplicitEffectiveMonth = isValidYearMonth(
            body.monthlyContributionEffectiveMonth
          );
          const rateChanged =
            monthlyContributionAmount !== targetBeforeForRequestedMonth ||
            monthlyContributionAmount !== cfg.monthlyContributionAmount ||
            (hasExplicitEffectiveMonth &&
              requestedEffectiveMonth !== cfg.monthlyContributionEffectiveMonth &&
              monthlyContributionAmount !== targetBeforeForRequestedMonth);

          if (rateChanged || (hasExplicitEffectiveMonth && prevSchedule.length === 0 && monthlyContributionAmount !== cfg.monthlyContributionAmount)) {
            const projectStartYm = (
              isValidIsoDateYmd(body.projectStartDate)
                ? body.projectStartDate
                : cfg.projectStartDate || DEFAULT_PROJECT_START_DATE
            ).slice(0, 7);
            const earliestContribYm = draft.contributions
              .map((c) => c.billingMonth)
              .filter((ym) => isValidYearMonth(ym) && ym >= projectStartYm)
              .sort((a, b) => a.localeCompare(b))[0];
            const applied = applyMonthlyContributionRateChange(cfg, {
              amount: monthlyContributionAmount,
              effectiveFromMonth: requestedEffectiveMonth,
              actorName: viewer.name,
              earliestAnchorMonth: earliestContribYm,
              note:
                typeof body.monthlyContributionNote === 'string'
                  ? body.monthlyContributionNote
                  : undefined,
            });
            cfg.monthlyContributionSchedule = applied.schedule;
            cfg.monthlyContributionEffectiveMonth = applied.effectiveFromMonth;
            cfg.monthlyContributionAmount = applied.activeAmount;
            changes.monthlyContributionAmount = {
              from: prevEffectiveRate,
              to: applied.activeAmount,
            };
            changes.monthlyContributionEffectiveMonth = {
              from: prevEffectiveMonth,
              to: applied.effectiveFromMonth,
            };
            changes.monthlyContributionSchedule = {
              from: prevSchedule,
              to: applied.schedule,
            };
          } else if (Array.isArray(body.monthlyContributionSchedule)) {
            const resolvedActive = resolveMonthlyContributionTarget(cfg, currentMonthYm);
            if (resolvedActive !== cfg.monthlyContributionAmount) {
              changes.monthlyContributionAmount = {
                from: cfg.monthlyContributionAmount,
                to: resolvedActive,
              };
              cfg.monthlyContributionAmount = resolvedActive;
            }
          }
        } else if (Array.isArray(body.monthlyContributionSchedule)) {
          const resolvedActive = resolveMonthlyContributionTarget(cfg, currentMonthYm);
          if (resolvedActive !== cfg.monthlyContributionAmount) {
            changes.monthlyContributionAmount = {
              from: cfg.monthlyContributionAmount,
              to: resolvedActive,
            };
            cfg.monthlyContributionAmount = resolvedActive;
          }
        }
        if (body.contributionReviewIntervalMonths !== undefined) {
          const nextInterval = Number(body.contributionReviewIntervalMonths);
          const prevInterval = resolveContributionReviewIntervalMonths(cfg);
          if (nextInterval !== prevInterval) {
            changes.contributionReviewIntervalMonths = {
              from: prevInterval,
              to: nextInterval,
            };
          }
          cfg.contributionReviewIntervalMonths = nextInterval;
        }
        if (body.maxLoanAmount !== undefined && maxLoanAmount !== cfg.maxLoanAmount) {
          changes.maxLoanAmount = { from: cfg.maxLoanAmount, to: maxLoanAmount };
          cfg.maxLoanAmount = maxLoanAmount;
        }
        if (
          body.maxInstallmentMonths !== undefined &&
          maxInstallmentMonths !== cfg.maxInstallmentMonths
        ) {
          changes.maxInstallmentMonths = {
            from: cfg.maxInstallmentMonths,
            to: maxInstallmentMonths,
          };
          cfg.maxInstallmentMonths = maxInstallmentMonths;
        }
        if (
          body.projectStartDate !== undefined &&
          body.projectStartDate !== cfg.projectStartDate
        ) {
          changes.projectStartDate = {
            from: cfg.projectStartDate ?? DEFAULT_PROJECT_START_DATE,
            to: body.projectStartDate,
          };
          cfg.projectStartDate = body.projectStartDate;
        }
        if (body.maturityDate !== undefined && body.maturityDate !== cfg.maturityDate) {
          changes.maturityDate = { from: cfg.maturityDate, to: body.maturityDate };
          cfg.maturityDate = body.maturityDate;
        }
        if (typeof body.halalInvestmentThesis === 'string' && body.halalInvestmentThesis.trim()) {
          const nextThesis = body.halalInvestmentThesis.trim();
          if (nextThesis !== cfg.halalInvestmentThesis) {
            changes.halalInvestmentThesis = {
              from: cfg.halalInvestmentThesis,
              to: nextThesis,
            };
            cfg.halalInvestmentThesis = nextThesis;
          }
        }
        if (typeof body.autoSyncSheet === 'boolean' && body.autoSyncSheet !== cfg.autoSyncSheet) {
          changes.autoSyncSheet = { from: Boolean(cfg.autoSyncSheet), to: body.autoSyncSheet };
          cfg.autoSyncSheet = body.autoSyncSheet;
        }
        if (
          body.maxMembersCap !== undefined &&
          Number.isInteger(Number(body.maxMembersCap)) &&
          Number(body.maxMembersCap) >= 1 &&
          Number(body.maxMembersCap) <= 500
        ) {
          const nextVal = Number(body.maxMembersCap);
          if (nextVal !== cfg.maxMembersCap) {
            changes.maxMembersCap = { from: cfg.maxMembersCap ?? 20, to: nextVal };
            cfg.maxMembersCap = nextVal;
          }
        }
        if (
          body.loanSavingsCapPct !== undefined &&
          Number.isFinite(Number(body.loanSavingsCapPct)) &&
          Number(body.loanSavingsCapPct) >= 0 &&
          Number(body.loanSavingsCapPct) <= 100
        ) {
          const nextVal = Number(body.loanSavingsCapPct);
          if (nextVal !== cfg.loanSavingsCapPct) {
            changes.loanSavingsCapPct = { from: cfg.loanSavingsCapPct ?? 75, to: nextVal };
            cfg.loanSavingsCapPct = nextVal;
          }
        }
        if (
          body.monthlyDueDay !== undefined &&
          Number.isInteger(Number(body.monthlyDueDay)) &&
          Number(body.monthlyDueDay) >= 1 &&
          Number(body.monthlyDueDay) <= 28
        ) {
          const nextVal = Number(body.monthlyDueDay);
          if (nextVal !== cfg.monthlyDueDay) {
            changes.monthlyDueDay = { from: cfg.monthlyDueDay ?? 10, to: nextVal };
            cfg.monthlyDueDay = nextVal;
          }
        }
        if (
          body.registrationFeeAmount !== undefined &&
          Number.isFinite(Number(body.registrationFeeAmount)) &&
          Number(body.registrationFeeAmount) >= 0
        ) {
          const nextVal = Number(body.registrationFeeAmount);
          if (nextVal !== cfg.registrationFeeAmount) {
            changes.registrationFeeAmount = { from: cfg.registrationFeeAmount ?? 200, to: nextVal };
            cfg.registrationFeeAmount = nextVal;
          }
        }
        if (typeof body.membershipIntakeDeadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.membershipIntakeDeadline)) {
          if (body.membershipIntakeDeadline !== cfg.membershipIntakeDeadline) {
            changes.membershipIntakeDeadline = {
              from: cfg.membershipIntakeDeadline ?? '2027-07-31',
              to: body.membershipIntakeDeadline,
            };
            cfg.membershipIntakeDeadline = body.membershipIntakeDeadline;
          }
        }
        if (
          body.voteThresholdNumerator !== undefined ||
          body.voteThresholdDenominator !== undefined
        ) {
          const resolvedNum =
            body.voteThresholdNumerator !== undefined
              ? voteThresholdNumerator
              : cfg.voteThresholdNumerator;
          const resolvedDen =
            body.voteThresholdDenominator !== undefined
              ? voteThresholdDenominator
              : cfg.voteThresholdDenominator;
          if (resolvedNum <= resolvedDen) {
            if (resolvedNum !== cfg.voteThresholdNumerator) {
              changes.voteThresholdNumerator = {
                from: cfg.voteThresholdNumerator,
                to: resolvedNum,
              };
              cfg.voteThresholdNumerator = resolvedNum;
            }
            if (resolvedDen !== cfg.voteThresholdDenominator) {
              changes.voteThresholdDenominator = {
                from: cfg.voteThresholdDenominator,
                to: resolvedDen,
              };
              cfg.voteThresholdDenominator = resolvedDen;
            }
          }
        }
        if (typeof body.googleSheetId === 'string') {
          const trimmedId = body.googleSheetId.trim();
          if ((trimmedId || undefined) !== cfg.googleSheetId) {
            changes.googleSheetId = { from: cfg.googleSheetId || null, to: trimmedId || null };
          }
          cfg.googleSheetId = trimmedId || undefined;
          if (!trimmedId) {
            cfg.googleSheetUrl = undefined;
            cfg.googleSheetTitle = undefined;
          }
        }
        if (typeof body.monthlyReportAutoEmail === 'boolean') {
          if (body.monthlyReportAutoEmail !== (cfg.monthlyReportAutoEmail ?? true)) {
            changes.monthlyReportAutoEmail = {
              from: cfg.monthlyReportAutoEmail ?? true,
              to: body.monthlyReportAutoEmail,
            };
          }
          cfg.monthlyReportAutoEmail = body.monthlyReportAutoEmail;
        }
        if (body.emailTemplates !== undefined) {
          const prevJson = JSON.stringify(cfg.emailTemplates || {});
          const mergedTemplates = mergeEmailTemplateCollections(
            cfg.emailTemplates,
            body.emailTemplates
          );
          const nextJson = JSON.stringify(mergedTemplates || {});
          if (prevJson !== nextJson) {
            changes.emailTemplates = {
              from: Object.keys(cfg.emailTemplates || {}),
              to: Object.keys(mergedTemplates || {}),
            };
          }
          cfg.emailTemplates = mergedTemplates;
        }
        if (hasMobileMemberIconsField) {
          const prevJson = JSON.stringify(cfg.mobileMemberOverviewIcons || null);
          const nextJson = JSON.stringify(validatedMobileMemberIcons || null);
          if (prevJson !== nextJson) {
            changes.mobileMemberOverviewIcons = {
              from: cfg.mobileMemberOverviewIcons || null,
              to: validatedMobileMemberIcons || null,
            };
          }
          if (validatedMobileMemberIcons === null) {
            delete cfg.mobileMemberOverviewIcons;
          } else if (validatedMobileMemberIcons) {
            cfg.mobileMemberOverviewIcons = validatedMobileMemberIcons;
          }
        }
        if (hasCentralAccountField) {
          const prevCentral = cfg.centralAccount || null;
          const nextCentral = validatedCentralAccount || null;
          if (JSON.stringify(prevCentral) !== JSON.stringify(nextCentral)) {
            changes.centralAccount = { from: prevCentral, to: nextCentral };
          }
          if (nextCentral === null) {
            delete cfg.centralAccount;
          } else {
            cfg.centralAccount = nextCentral;
          }
        }
        cfg.updatedAt = new Date().toISOString();
        cfg.updatedBy = viewer.name;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'FUND_POLICY_UPDATED',
          resourceType: 'config',
          resourceId: cfg.id,
          summary: `${viewer.name} updated cooperative policy (start ${cfg.projectStartDate ?? DEFAULT_PROJECT_START_DATE}, maturity ${cfg.maturityDate}, quorum ${cfg.voteThresholdNumerator}/${cfg.voteThresholdDenominator})`,
          payload: {
            projectStartDate: cfg.projectStartDate ?? DEFAULT_PROJECT_START_DATE,
            maturityDate: cfg.maturityDate,
            voteThresholdNumerator: cfg.voteThresholdNumerator,
            voteThresholdDenominator: cfg.voteThresholdDenominator,
            monthlyContributionAmount: cfg.monthlyContributionAmount,
            monthlyContributionEffectiveMonth: cfg.monthlyContributionEffectiveMonth,
            monthlyContributionSchedule: cfg.monthlyContributionSchedule,
            maxLoanAmount: cfg.maxLoanAmount,
            currency: cfg.currency,
            autoSyncSheet: cfg.autoSyncSheet,
            ...(Object.keys(changes).length > 0 ? { changes } : {}),
          },
        });

        return draft;
      });

      broadcastRealtimeEvent('config:updated', {
        projectStartDate: nextState.fundConfig.projectStartDate,
        maturityDate: nextState.fundConfig.maturityDate,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'FUND_POLICY_UPDATED',
        resourceType: 'config',
        resourceId: nextState.fundConfig.id,
      });
      res.json({ config: nextState.fundConfig });
    } catch (err) {
      console.error('Update config error:', err);
      res.status(500).json({ error: 'Failed to update fund configuration.' });
    }
  }
);

apiRouter.post(
  '/admin/contribution-review',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const body = (req.body || {}) as {
        decision?: unknown;
        cycleMonth?: unknown;
        newAmount?: unknown;
        effectiveFromMonth?: unknown;
        note?: unknown;
        notifyMembers?: unknown;
      };

      const rawDecision = String(body.decision || '').trim();
      if (rawDecision !== 'kept' && rawDecision !== 'changed') {
        res.status(400).json({ error: 'Decision must be either "kept" or "changed".' });
        return;
      }
      const decision: ContributionRateReviewDecision = rawDecision;

      if (body.cycleMonth !== undefined && body.cycleMonth !== '' && !isValidYearMonth(body.cycleMonth)) {
        res.status(400).json({ error: 'Review cycle month must use YYYY-MM format.' });
        return;
      }
      if (
        body.effectiveFromMonth !== undefined &&
        body.effectiveFromMonth !== '' &&
        !isValidYearMonth(body.effectiveFromMonth)
      ) {
        res.status(400).json({ error: 'Effective month must use YYYY-MM format.' });
        return;
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const currentMonthYm = getDhakaCurrentYearMonth(now).monthKey;
      const cleanNote =
        typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : undefined;
      const notifyMembers = Boolean(body.notifyMembers);

      const currentCfg = await loadFundConfigOnly();
      const reviewStatus = computeContributionRateReviewStatus(currentCfg, now);
      const cycleMonth = isValidYearMonth(body.cycleMonth)
        ? body.cycleMonth.trim()
        : reviewStatus.activeCycleMonth;
      const effectiveFromMonth = isValidYearMonth(body.effectiveFromMonth)
        ? body.effectiveFromMonth.trim()
        : currentMonthYm;

      const previousAmount = resolveMonthlyContributionTarget(currentCfg, currentMonthYm, now);
      let validatedNewAmount = previousAmount;

      if (decision === 'changed') {
        const parsedAmount = round2(Number(body.newAmount));
        if (!Number.isFinite(parsedAmount) || parsedAmount < 100 || parsedAmount > 10_000_000) {
          res.status(400).json({
            error: 'New monthly savings amount must be between 100 and 10,000,000.',
          });
          return;
        }
        const baselineAtEffective = resolveMonthlyContributionTarget(
          currentCfg,
          effectiveFromMonth,
          now
        );
        if (parsedAmount === baselineAtEffective) {
          res.status(400).json({
            error:
              'New rate matches the existing rate for that month. Choose "Keep Unchanged" or enter a different amount.',
          });
          return;
        }
        validatedNewAmount = parsedAmount;
      }

      let recordedReview: ContributionRateReviewRecord | null = null;

      const nextState = await updateDatabaseState((draft) => {
        const cfg = draft.fundConfig;
        const intervalMonths = resolveContributionReviewIntervalMonths(cfg);
        const periodStartMonth = shiftYearMonth(cycleMonth, -(intervalMonths - 1));
        const periodEndMonth = cycleMonth;
        const prevRateForMonth = resolveMonthlyContributionTarget(cfg, currentMonthYm, now);

        if (decision === 'changed') {
          const projectStartYm = (cfg.projectStartDate || DEFAULT_PROJECT_START_DATE).slice(0, 7);
          const earliestContribYm = draft.contributions
            .map((c) => c.billingMonth)
            .filter((ym) => isValidYearMonth(ym) && ym >= projectStartYm)
            .sort((a, b) => a.localeCompare(b))[0];
          const applied = applyMonthlyContributionRateChange(cfg, {
            amount: validatedNewAmount,
            effectiveFromMonth,
            actorName: viewer.name,
            earliestAnchorMonth: earliestContribYm,
            referenceDate: now,
            note: cleanNote || `${intervalMonths}-month savings rate review`,
          });
          cfg.monthlyContributionSchedule = applied.schedule;
          cfg.monthlyContributionEffectiveMonth = applied.effectiveFromMonth;
          cfg.monthlyContributionAmount = applied.activeAmount;
        }

        const reviewEntry: ContributionRateReviewRecord = {
          id: `rate-rev-${cycleMonth}-${Date.now()}`,
          cycleMonth,
          periodStartMonth,
          periodEndMonth,
          decision,
          previousAmount: prevRateForMonth,
          newAmount: decision === 'kept' ? prevRateForMonth : validatedNewAmount,
          effectiveFromMonth: decision === 'kept' ? cycleMonth : effectiveFromMonth,
          reviewedAt: nowIso,
          reviewedById: viewer.id,
          reviewedByName: viewer.name,
          ...(cleanNote ? { note: cleanNote } : {}),
        };

        const existingReviews = normalizeContributionRateReviews(cfg.contributionRateReviews).filter(
          (r) => r.cycleMonth !== cycleMonth
        );
        cfg.contributionRateReviews = normalizeContributionRateReviews([
          ...existingReviews,
          reviewEntry,
        ]);
        cfg.lastContributionRateReviewAt = nowIso;
        cfg.lastContributionRateReviewMonth = cycleMonth;
        cfg.lastContributionRateReviewOutcome = decision;
        cfg.updatedAt = nowIso;
        cfg.updatedBy = viewer.name;
        recordedReview = reviewEntry;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'CONTRIBUTION_RATE_REVIEWED',
          resourceType: 'config',
          resourceId: cfg.id,
          summary:
            decision === 'kept'
              ? `${viewer.name} completed ${intervalMonths}-month contribution review (${cycleMonth}): kept monthly rate unchanged at ${prevRateForMonth} ${cfg.currency}`
              : `${viewer.name} completed ${intervalMonths}-month contribution review (${cycleMonth}): updated monthly rate from ${prevRateForMonth} to ${validatedNewAmount} ${cfg.currency} effective ${effectiveFromMonth}`,
          payload: {
            review: reviewEntry,
            intervalMonths,
            notifyMembers,
          },
        });

        if (notifyMembers) {
          const cycleLabel = formatBillingMonth(cycleMonth);
          const effLabel = formatBillingMonth(effectiveFromMonth);
          const subject =
            decision === 'kept'
              ? `${intervalMonths}-Month Contribution Review (${cycleLabel}): Rate Unchanged`
              : `${intervalMonths}-Month Contribution Review (${cycleLabel}): Rate Updated from ${effLabel}`;
          const body =
            decision === 'kept'
              ? `Assalamu Alaikum, following the ${intervalMonths}-month contribution review for ${cycleLabel}, the monthly savings rate remains unchanged at ${prevRateForMonth} ${cfg.currency}.${cleanNote ? ` Note: ${cleanNote}` : ''}`
              : `Assalamu Alaikum, following the ${intervalMonths}-month contribution review for ${cycleLabel}, the monthly savings target has been updated from ${prevRateForMonth} to ${validatedNewAmount} ${cfg.currency} starting ${effLabel}. Months before ${effLabel} remain unchanged at their prior rate.${cleanNote ? ` Note: ${cleanNote}` : ''}`;

          draft.users
            .filter((u) => u.status === 'active' && !isAdminOnlyUser(u))
            .forEach((member) => {
              queueEmailNotification(draft, {
                type: 'cooperative_notice',
                recipientEmail: member.email,
                recipientName: member.name,
                recipientUserId: member.id,
                subject,
                body,
                relatedId: reviewEntry.id,
              });
            });
        }

        return draft;
      });

      broadcastRealtimeEvent('config:updated', {
        monthlyContributionAmount: nextState.fundConfig.monthlyContributionAmount,
        lastContributionRateReviewMonth: cycleMonth,
        lastContributionRateReviewOutcome: decision,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'CONTRIBUTION_RATE_REVIEWED',
        resourceType: 'config',
        resourceId: nextState.fundConfig.id,
      });
      if (notifyMembers) {
        broadcastRealtimeEvent('notification:created', { type: 'cooperative_notice' });
      }

      res.json({
        config: nextState.fundConfig,
        review: recordedReview,
      });
    } catch (err) {
      console.error('Contribution rate review error:', err);
      res.status(500).json({ error: 'Failed to record monthly savings review.' });
    }
  }
);

apiRouter.get(
  '/admin/system-status',
  requireAuth,
  requireRole(['admin']),
  async (_req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const smtpSummary = getSmtpStatusSummary();
      const queueStats = computeEmailQueueStats(state.emailQueue || []);
      const imageKitCfg = getImageKitConfig();
      const imageKitDiag = getImageKitEnvDiagnostics();
      const imageKitHealth = await checkImageKitHealth({ config: imageKitCfg });
      const hasImgbb = Boolean(process.env.IMGBB_API_KEY?.trim());
      const diag = getStorageDiagnostic();
      const mediaAudit = summarizeVaultMediaUrls(state, imageKitCfg?.urlEndpoint);

      res.json({
        storageEngine: diag.storageEngine,
        storageReason: diag.storageReason,
        connectionErrorCode: diag.connectionErrorCode,
        encryption: getEncryptionKeyStatus(),
        smtp: {
          ...smtpSummary,
          queueStats,
        },
        mediaStorage: {
          provider: imageKitCfg ? 'imagekit' : hasImgbb ? 'imgbb' : 'local_vault',
          folder: imageKitCfg?.folder || imageKitDiag.folder || null,
          urlEndpointConfigured: Boolean(imageKitCfg?.urlEndpoint || imageKitDiag.hasUrlEndpoint),
          urlEndpoint: imageKitCfg?.urlEndpoint || imageKitDiag.urlEndpoint || null,
          publicKeyConfigured: Boolean(imageKitCfg?.publicKey || imageKitDiag.hasPublicKey),
          imageKitStatus: imageKitHealth.status,
          imageKitError: imageKitHealth.error || null,
          endpointMismatch: Boolean(imageKitHealth.endpointMismatch),
          detectedEndpointOrigin: imageKitHealth.detectedEndpointOrigin || null,
          mediaAudit,
        },
        geminiAi: {
          configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          model: 'gemini-4-hydrogen',
        },
        groqAi: {
          configured: isGroqConfigured(),
          model: getGroqModel(),
          features: [
            'Meeting Agenda Rewrite',
          ],
        },
        fcmPush: {
          configuredServer: isPushServerConfigured(),
          vapidConfigured: Boolean(getFirebaseVapidPublicKey()),
          registeredDevicesCount: (state.fcmTokens || []).length,
          subscribedMembersCount: new Set((state.fcmTokens || []).map((t) => t.userId)).size,
        },
        totals: {
          activeMembers: state.users.filter((u) => u.status === 'active').length,
          pendingMembers: state.users.filter(
            (u) => u.status === 'pending_approval' || u.status === 'pending_activation'
          ).length,
          contributionsCount: state.contributions.length,
          loansCount: state.loans.length,
          halalProjectsCount: state.halalProjects.length,
          auditLogsCount: state.auditLogs.length,
        },
        runtime: {
          nodeVersion: process.version,
          uptimeSeconds: Math.floor(process.uptime()),
        },
      });
    } catch (err) {
      console.error('Admin system status error:', err);
      res.status(500).json({ error: 'Failed to load system diagnostics.' });
    }
  }
);

apiRouter.post(
  '/admin/email-templates/test',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const rawKey = String(req.body?.templateKey || '').trim();
      if (!isValidEmailTemplateKey(rawKey)) {
        res.status(400).json({ error: 'Invalid email template key.' });
        return;
      }

      const recipientEmail = stripCrlf(
        req.body?.recipientEmail || viewer.email || '',
        254
      ).toLowerCase();
      if (!recipientEmail || !isValidEmailSyntax(recipientEmail)) {
        res.status(400).json({ error: 'Please provide a valid recipient email address.' });
        return;
      }

      const state = await loadDatabaseState();
      const overrides = req.body?.template
        ? mergeEmailTemplateCollections(state.fundConfig.emailTemplates, {
            [rawKey]: req.body.template,
          })
        : state.fundConfig.emailTemplates;

      const preview = buildEmailTemplatePreview({
        key: rawKey,
        templateOverrides: overrides,
        fundName: state.fundConfig.fundName,
        currency: state.fundConfig.currency,
      });

      const testSubject = `[TEST] ${preview.subject}`;
      const result = await sendEmail({
        to: recipientEmail,
        subject: testSubject,
        text: preview.text,
        html: preview.html,
        category: 'template_test',
        skipQueue: !Boolean(req.body?.queueOnFailure),
        bypassAuthCooldown: true,
      });

      res.json({
        ok: true,
        sent: result.sent,
        smtpConfigured: isSmtpConfigured(),
        recipientEmail,
        subject: testSubject,
        reason: result.reason,
        queuedId: result.queuedId,
      });
    } catch (err) {
      console.error('Test email template dispatch error:', err);
      res.status(500).json({ error: 'Failed to dispatch test email.' });
    }
  }
);

apiRouter.get(
  '/admin/email-queue',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const allItems = state.emailQueue || [];
      const stats = computeEmailQueueStats(allItems);
      const statusFilter = String(req.query?.status || 'all').trim().toLowerCase();

      const filtered = allItems
        .filter((item) => {
          if (statusFilter === 'attention') {
            return (
              item.status === 'failed' ||
              item.status === 'retrying' ||
              item.status === 'pending'
            );
          }
          if (
            statusFilter === 'pending' ||
            statusFilter === 'retrying' ||
            statusFilter === 'failed' ||
            statusFilter === 'sent'
          ) {
            return item.status === statusFilter;
          }
          return true;
        })
        .map(sanitizeQueueItemForMonitor);

      res.json({
        items: filtered,
        stats,
        smtpConfigured: isSmtpConfigured(),
      });
    } catch (err) {
      console.error('Load email queue error:', err);
      res.status(500).json({ error: 'Failed to load email retry queue.' });
    }
  }
);

apiRouter.post(
  '/admin/email-queue/process',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const result = await processDueEmailQueue({
        forceAllPending: req.body?.forceAllPending !== false,
        limit: 50,
      });

      if (result.processed > 0) {
        await updateDatabaseState((draft) => {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'EMAIL_QUEUE_PROCESSED',
            resourceType: 'notification',
            resourceId: 'email-queue',
            summary: `${viewer.name} processed ${result.processed} queued email(s): ${result.sent} sent, ${result.failed} failed`,
            payload: result,
          });
          return draft;
        });
        broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_PROCESSED' });
      }

      const nextState = await loadDatabaseState();
      res.json({
        ok: true,
        ...result,
        stats: computeEmailQueueStats(nextState.emailQueue || []),
        smtpConfigured: isSmtpConfigured(),
      });
    } catch (err) {
      console.error('Process email queue error:', err);
      res.status(500).json({ error: 'Failed to process email queue.' });
    }
  }
);

apiRouter.post(
  '/admin/email-queue/retry-all',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const result = await retryAllFailedEmailQueueItems();

      if (result.queuedCount > 0) {
        await updateDatabaseState((draft) => {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'EMAIL_QUEUE_RETRY_ALL',
            resourceType: 'notification',
            resourceId: 'email-queue',
            summary: `${viewer.name} retried ${result.queuedCount} queued/failed email(s): ${result.sent} sent, ${result.failed} still failed`,
            payload: result,
          });
          return draft;
        });
        broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_RETRY_ALL' });
      }

      const nextState = await loadDatabaseState();
      res.json({
        ok: true,
        ...result,
        stats: computeEmailQueueStats(nextState.emailQueue || []),
        smtpConfigured: isSmtpConfigured(),
      });
    } catch (err) {
      console.error('Retry all email queue error:', err);
      res.status(500).json({ error: 'Failed to retry failed emails.' });
    }
  }
);

apiRouter.post(
  '/admin/email-queue/:id/retry',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const id = String(req.params.id || '');
      const result = await retryEmailQueueItemNow(id);
      if (!result.found) {
        res.status(404).json({ error: 'Email queue entry not found.' });
        return;
      }

      await updateDatabaseState((draft) => {
        appendAuditLog(draft, {
          actor: viewer,
          action: 'EMAIL_QUEUE_ITEM_RETRIED',
          resourceType: 'notification',
          resourceId: id,
          summary: `${viewer.name} manually retried queued email ${id} (${result.sent ? 'delivered' : 'failed'})`,
          payload: { id, sent: result.sent, reason: result.reason },
        });
        return draft;
      });
      broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_ITEM_RETRIED' });

      const nextState = await loadDatabaseState();
      res.json({
        ok: true,
        sent: result.sent,
        reason: result.reason,
        item: result.item ? sanitizeQueueItemForMonitor(result.item) : undefined,
        stats: computeEmailQueueStats(nextState.emailQueue || []),
        smtpConfigured: isSmtpConfigured(),
      });
    } catch (err) {
      console.error('Retry single email queue item error:', err);
      res.status(500).json({ error: 'Failed to retry email delivery.' });
    }
  }
);

apiRouter.delete(
  '/admin/email-queue/sent',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      let removedCount = 0;
      const nextState = await updateDatabaseState((draft) => {
        const before = (draft.emailQueue || []).length;
        draft.emailQueue = (draft.emailQueue || []).filter((item) => item.status !== 'sent');
        removedCount = before - draft.emailQueue.length;
        if (removedCount > 0) {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'EMAIL_QUEUE_CLEARED_SENT',
            resourceType: 'notification',
            resourceId: 'email-queue',
            summary: `${viewer.name} cleared ${removedCount} delivered email log(s) from the queue`,
            payload: { removedCount },
          });
        }
        return draft;
      });

      broadcastRealtimeEvent('email-queue:updated', { action: 'cleared_sent', removedCount });
      res.json({
        ok: true,
        removedCount,
        stats: computeEmailQueueStats(nextState.emailQueue || []),
      });
    } catch (err) {
      console.error('Clear sent email queue error:', err);
      res.status(500).json({ error: 'Failed to clear delivered email queue items.' });
    }
  }
);

apiRouter.delete(
  '/admin/email-queue/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const id = String(req.params.id || '');
      let removedSubject = '';

      const nextState = await updateDatabaseState((draft) => {
        const idx = (draft.emailQueue || []).findIndex((q) => q.id === id);
        if (idx === -1) return draft;
        const [removed] = draft.emailQueue!.splice(idx, 1);
        removedSubject = removed.subject;
        appendAuditLog(draft, {
          actor: viewer,
          action: 'EMAIL_QUEUE_ITEM_DELETED',
          resourceType: 'notification',
          resourceId: id,
          summary: `${viewer.name} discarded queued email "${removed.subject}"`,
          payload: { id, to: removed.to, status: removed.status },
        });
        return draft;
      });

      if (!removedSubject) {
        res.status(404).json({ error: 'Email queue entry not found.' });
        return;
      }

      broadcastRealtimeEvent('email-queue:updated', { action: 'deleted', id });
      broadcastRealtimeEvent('audit:updated', { action: 'EMAIL_QUEUE_ITEM_DELETED' });
      res.json({
        ok: true,
        id,
        stats: computeEmailQueueStats(nextState.emailQueue || []),
      });
    } catch (err) {
      console.error('Delete email queue item error:', err);
      res.status(500).json({ error: 'Failed to delete email queue item.' });
    }
  }
);

apiRouter.post(
  '/admin/constitution',
  requireAuth,
  requireRole(['admin']),
  uploadRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const rawData = String(req.body?.fileBase64 || req.body?.pdfBase64 || '').trim();
      const preUploadedUrl = String(req.body?.constitutionPdfUrl || '').trim();
      const preUploadedName = String(req.body?.constitutionPdfName || req.body?.name || '').trim();
      const preUploadedFileId = String(req.body?.constitutionPdfFileId || '').trim();
      const rawTitle = String(
        req.body?.title || req.body?.name || 'cooperative-constitution'
      ).trim();

      const currentState = await loadDatabaseState();
      const imagekitConfig = getImageKitConfig();

      let storedUrl = '';
      let storedFilename = '';
      let storedFileId = '';
      let sizeBytes = 0;
      let provider: 'imagekit' | 'local_vault' = 'local_vault';

      if (preUploadedUrl && !rawData) {
        if (!imagekitConfig || !isImageKitUrl(preUploadedUrl, imagekitConfig.urlEndpoint)) {
          res.status(400).json({
            error: 'Direct constitution PDF URL must come from the configured ImageKit.io CDN.',
          });
          return;
        }
        const safeName = path.basename(preUploadedName || preUploadedUrl.split('?')[0]);
        if (!/\.pdf$/i.test(safeName)) {
          res.status(400).json({
            error: 'Official Cooperative Constitution must be uploaded as a valid PDF document.',
          });
          return;
        }
        storedUrl = preUploadedUrl;
        storedFilename = safeName;
        storedFileId = preUploadedFileId;
        provider = 'imagekit';
      } else {
        let decoded: ReturnType<typeof validateAndDecodeUpload>;
        try {
          decoded = validateAndDecodeUpload({
            rawData,
            rawName: rawTitle,
            category: 'cooperative-constitution',
            subject:
              rawTitle !== 'cooperative-constitution'
                ? rawTitle
                : currentState.fundConfig.fundName,
            fallbackMimeType: 'application/pdf',
          });
        } catch (validationErr) {
          res.status(400).json({
            error:
              validationErr instanceof Error
                ? validationErr.message
                : 'Invalid Constitution PDF payload.',
          });
          return;
        }

        if (!decoded.isPdf) {
          res.status(400).json({
            error: 'Official Cooperative Constitution must be uploaded as a valid PDF document.',
          });
          return;
        }

        storedFilename = decoded.filename;
        sizeBytes = decoded.buffer.length;

        if (imagekitConfig) {
          const uploaded = await uploadToImageKit({
            fileName: decoded.filename,
            base64Payload: decoded.base64Payload,
            mimeType: decoded.mimeType,
            category: 'cooperative-constitution',
            config: imagekitConfig,
          });
          storedUrl = uploaded.url;
          storedFileId = uploaded.fileId;
          provider = uploaded.provider;
        } else {
          if (!fs.existsSync(UPLOADS_DIR)) {
            fs.mkdirSync(UPLOADS_DIR, { recursive: true });
          }
          fs.writeFileSync(path.join(UPLOADS_DIR, decoded.filename), decoded.buffer);
          storedUrl = `/api/uploads/${decoded.filename}`;
        }
      }

      const uploadedAt = new Date().toISOString();
      let previousUrl: string | undefined;
      let previousFileId: string | undefined;
      const nextState = await updateDatabaseState((draft) => {
        const cfg = draft.fundConfig;
        const previousName = cfg.constitutionPdfName || null;
        previousUrl = cfg.constitutionPdfUrl;
        previousFileId = cfg.constitutionPdfFileId;
        cfg.constitutionPdfUrl = storedUrl;
        cfg.constitutionPdfName = storedFilename;
        cfg.constitutionPdfFileId = storedFileId || undefined;
        cfg.constitutionUploadedAt = uploadedAt;
        cfg.constitutionUploadedBy = viewer.name;
        cfg.updatedAt = uploadedAt;
        cfg.updatedBy = viewer.name;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'CONSTITUTION_PDF_UPDATED',
          resourceType: 'config',
          resourceId: cfg.id,
          summary: `${viewer.name} uploaded cooperative Constitution PDF (${storedFilename})`,
          payload: {
            constitutionPdfName: storedFilename,
            constitutionPdfUrl: storedUrl,
            constitutionPdfFileId: storedFileId || undefined,
            provider,
            sizeBytes,
            previousConstitutionPdfName: previousName,
          },
        });
        return draft;
      });

      if (previousUrl || previousFileId) {
        void cleanupOrphanedMediaAssets(
          [{ url: previousUrl, fileId: previousFileId }],
          nextState
        );
      }

      broadcastRealtimeEvent('config:updated', {
        constitutionPdfUrl: storedUrl,
        constitutionPdfName: storedFilename,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'CONSTITUTION_PDF_UPDATED',
        resourceType: 'config',
        resourceId: nextState.fundConfig.id,
      });

      res.json({
        config: nextState.fundConfig,
        constitutionPdfUrl: storedUrl,
        constitutionPdfName: storedFilename,
        provider,
      });
    } catch (err) {
      console.error('Constitution upload error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to upload Constitution PDF.',
      });
    }
  }
);

apiRouter.delete(
  '/admin/constitution',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      if (!(await assertStepUpTotp(req, res))) return;
      const viewer = req.authUser!;
      const now = new Date().toISOString();
      let removedUrl: string | undefined;
      let removedFileId: string | undefined;

      const nextState = await updateDatabaseState((draft) => {
        const cfg = draft.fundConfig;
        const previousName = cfg.constitutionPdfName || null;
        removedUrl = cfg.constitutionPdfUrl;
        removedFileId = cfg.constitutionPdfFileId;
        cfg.constitutionPdfUrl = undefined;
        cfg.constitutionPdfName = undefined;
        cfg.constitutionPdfFileId = undefined;
        cfg.constitutionUploadedAt = undefined;
        cfg.constitutionUploadedBy = undefined;
        cfg.updatedAt = now;
        cfg.updatedBy = viewer.name;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'CONSTITUTION_PDF_REMOVED',
          resourceType: 'config',
          resourceId: cfg.id,
          summary: `${viewer.name} removed the cooperative Constitution PDF (${previousName || 'unlisted'})`,
          payload: { previousConstitutionPdfName: previousName },
        });
        return draft;
      });

      if (removedUrl || removedFileId) {
        void cleanupOrphanedMediaAssets(
          [{ url: removedUrl, fileId: removedFileId }],
          nextState
        );
      }

      broadcastRealtimeEvent('config:updated', {
        constitutionPdfUrl: null,
        constitutionPdfName: null,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'CONSTITUTION_PDF_REMOVED',
        resourceType: 'config',
        resourceId: nextState.fundConfig.id,
      });

      res.json({ config: nextState.fundConfig });
    } catch (err) {
      console.error('Constitution delete error:', err);
      res.status(500).json({ error: 'Failed to remove Constitution PDF.' });
    }
  }
);

apiRouter.post(
  '/admin/media/sync',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const purgeOrphans = Boolean(req.body?.purgeOrphans);
      if (purgeOrphans && !(await assertStepUpTotp(req, res))) return;

      const cfg = getImageKitConfig();
      const health = await checkImageKitHealth({ config: cfg });
      let state = await loadDatabaseState();

      let migratedLocalCount = 0;
      let missingLocalCount = 0;
      let repairedPhotoDriftCount = 0;
      let purgedOrphansCount = 0;

      const localMigratedMap = new Map<string, { url: string; fileId: string }>();

      // 1. If ImageKit is reachable, migrate any existing local_vault /api/uploads/* files on disk to ImageKit.io
      if (cfg && health.status === 'connected') {
        const { rawUrls } = collectVaultMediaUrls(state);
        const localUrls = rawUrls.filter((u) => u.startsWith('/api/uploads/'));
        const uploadsRoot = path.resolve(UPLOADS_DIR);

        for (const localUrl of localUrls) {
          const safeName = path.basename(localUrl);
          if (!safeName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) continue;
          const filePath = path.resolve(uploadsRoot, safeName);
          if (!filePath.startsWith(uploadsRoot + path.sep) || !fs.existsSync(filePath)) {
            missingLocalCount += 1;
            continue;
          }
          const ext = path.extname(safeName).toLowerCase();
          const mimeType = ALLOWED_LOCAL_UPLOAD_TYPES[ext];
          if (!mimeType) continue;

          const category: UploadDocumentCategory = safeName.startsWith('cooperative-constitution')
            ? 'cooperative-constitution'
            : safeName.startsWith('member-kyc-photo')
              ? 'member-kyc-photo'
              : safeName.startsWith('member-nid-front')
                ? 'member-nid-front'
                : safeName.startsWith('member-nid-back')
                  ? 'member-nid-back'
                  : safeName.startsWith('member-signature')
                    ? 'member-signature'
                    : safeName.startsWith('member-signed-agreement')
                      ? 'member-signed-agreement'
                      : safeName.startsWith('nominee-kyc-photo')
                        ? 'nominee-kyc-photo'
                        : safeName.startsWith('nominee-identity-front')
                          ? 'nominee-identity-front'
                          : safeName.startsWith('nominee-identity-back')
                            ? 'nominee-identity-back'
                            : safeName.startsWith('contribution-receipt')
                              ? 'contribution-receipt'
                              : safeName.startsWith('loan-repayment-slip')
                                ? 'loan-repayment-slip'
                                : 'document';
          try {
            const buf = fs.readFileSync(filePath);
            const uploaded = await uploadToImageKit({
              fileName: safeName,
              base64Payload: buf.toString('base64'),
              mimeType,
              category,
              config: cfg,
            });
            localMigratedMap.set(localUrl, { url: uploaded.url, fileId: uploaded.fileId });
          } catch (uploadErr) {
            console.warn(`[ImageKit Sync] Failed to migrate local file ${safeName}:`, uploadErr);
          }
        }
      }

      // 2. Fetch ImageKit folder files (when connected) to reconcile fileIds & detect orphans
      const remoteFiles =
        cfg && health.status === 'connected'
          ? await listImageKitFilesInFolder({ folder: cfg.folder, config: cfg }).catch(() => [])
          : [];

      const remoteByCleanUrl = new Map<string, (typeof remoteFiles)[number]>();
      for (const file of remoteFiles) {
        const key = normalizeMediaUrlKey(file.url);
        if (key) remoteByCleanUrl.set(key, file);
      }

      const mapUrl = (val?: string | null): string | undefined => {
        if (!val) return val ?? undefined;
        return localMigratedMap.get(val)?.url || val;
      };

      // 3. Apply DB URL migrations, photoUrl drift repairs, and constitutionPdfFileId backfill atomically
      const constitutionFileMatch =
        state.fundConfig?.constitutionPdfUrl && !state.fundConfig?.constitutionPdfFileId
          ? remoteByCleanUrl.get(normalizeMediaUrlKey(state.fundConfig.constitutionPdfUrl))
          : undefined;

      let needsDbWrite = localMigratedMap.size > 0 || Boolean(constitutionFileMatch);
      if (!needsDbWrite) {
        for (const u of state.users || []) {
          if (u.encryptedRegistrationDetails) {
            try {
              const reg = decryptSensitiveObject<UserRegistrationDetails>(
                u.encryptedRegistrationDetails
              );
              const regPhoto = String(reg.photoUrl || '').trim();
              const topPhoto = String(u.photoUrl || '').trim();
              if (reg.gender !== 'female' && regPhoto && regPhoto !== topPhoto) {
                needsDbWrite = true;
                break;
              }
              if (reg.gender === 'female' && topPhoto) {
                needsDbWrite = true;
                break;
              }
            } catch {
              // ignore
            }
          }
        }
      }

      if (needsDbWrite) {
        state = await updateDatabaseState((draft) => {
          if (draft.fundConfig.constitutionPdfUrl) {
            const migrated = localMigratedMap.get(draft.fundConfig.constitutionPdfUrl);
            if (migrated) {
              draft.fundConfig.constitutionPdfUrl = migrated.url;
              draft.fundConfig.constitutionPdfFileId = migrated.fileId || undefined;
              migratedLocalCount += 1;
            } else if (constitutionFileMatch && !draft.fundConfig.constitutionPdfFileId) {
              draft.fundConfig.constitutionPdfFileId = constitutionFileMatch.fileId;
            }
          }

          for (const u of draft.users || []) {
            if (u.photoUrl && localMigratedMap.has(u.photoUrl)) {
              u.photoUrl = localMigratedMap.get(u.photoUrl)!.url;
              migratedLocalCount += 1;
            }
            if (u.encryptedRegistrationDetails) {
              try {
                const reg = decryptSensitiveObject<UserRegistrationDetails>(
                  u.encryptedRegistrationDetails
                );
                let regChanged = false;
                const checkReplace = (cur?: string) => {
                  const next = mapUrl(cur);
                  if (cur && next && next !== cur) {
                    migratedLocalCount += 1;
                    regChanged = true;
                    return next;
                  }
                  return cur;
                };
                reg.photoUrl = checkReplace(reg.photoUrl) || '';
                reg.nidFrontUrl = checkReplace(reg.nidFrontUrl);
                reg.nidBackUrl = checkReplace(reg.nidBackUrl);
                reg.signatureUrl = checkReplace(reg.signatureUrl);
                reg.agreementPhotoUrl = checkReplace(reg.agreementPhotoUrl);
                if (Array.isArray(reg.nominees)) {
                  reg.nominees = reg.nominees.map((nom) => ({
                    ...nom,
                    photoUrl: checkReplace(nom.photoUrl),
                    identityFrontUrl: checkReplace(nom.identityFrontUrl),
                    identityBackUrl: checkReplace(nom.identityBackUrl),
                  }));
                }

                // Repair top-level user.photoUrl <-> reg.photoUrl sync drift
                const expectedTopPhoto =
                  reg.gender === 'female' ? undefined : String(reg.photoUrl || '').trim() || undefined;
                if ((u.photoUrl || undefined) !== expectedTopPhoto) {
                  u.photoUrl = expectedTopPhoto;
                  repairedPhotoDriftCount += 1;
                }

                if (regChanged) {
                  u.encryptedRegistrationDetails = encryptSensitiveObject(reg);
                }
              } catch {
                // skip
              }
            }
          }

          for (const reqItem of draft.profileChangeRequests || []) {
            const ch = reqItem.requestedChanges;
            if (!ch) continue;
            if (ch.photoUrl && localMigratedMap.has(ch.photoUrl)) {
              ch.photoUrl = localMigratedMap.get(ch.photoUrl)!.url;
              migratedLocalCount += 1;
            }
            if (ch.nidFrontUrl && localMigratedMap.has(ch.nidFrontUrl)) {
              ch.nidFrontUrl = localMigratedMap.get(ch.nidFrontUrl)!.url;
              migratedLocalCount += 1;
            }
            if (ch.nidBackUrl && localMigratedMap.has(ch.nidBackUrl)) {
              ch.nidBackUrl = localMigratedMap.get(ch.nidBackUrl)!.url;
              migratedLocalCount += 1;
            }
            if (ch.signatureUrl && localMigratedMap.has(ch.signatureUrl)) {
              ch.signatureUrl = localMigratedMap.get(ch.signatureUrl)!.url;
              migratedLocalCount += 1;
            }
            if (Array.isArray(ch.nominees)) {
              ch.nominees = ch.nominees.map((nom) => {
                const p = nom.photoUrl ? mapUrl(nom.photoUrl) : nom.photoUrl;
                const f = nom.identityFrontUrl ? mapUrl(nom.identityFrontUrl) : nom.identityFrontUrl;
                const b = nom.identityBackUrl ? mapUrl(nom.identityBackUrl) : nom.identityBackUrl;
                return { ...nom, photoUrl: p, identityFrontUrl: f, identityBackUrl: b };
              });
            }
          }

          for (const c of draft.contributions || []) {
            if (c.receiptPhotoUrl && localMigratedMap.has(c.receiptPhotoUrl)) {
              c.receiptPhotoUrl = localMigratedMap.get(c.receiptPhotoUrl)!.url;
              migratedLocalCount += 1;
            }
          }

          for (const l of draft.loans || []) {
            if (
              l.accountsDisbursement?.receiptPhotoUrl &&
              localMigratedMap.has(l.accountsDisbursement.receiptPhotoUrl)
            ) {
              l.accountsDisbursement.receiptPhotoUrl = localMigratedMap.get(
                l.accountsDisbursement.receiptPhotoUrl
              )!.url;
              migratedLocalCount += 1;
            }
            for (const inst of l.installments || []) {
              if (inst.receiptPhotoUrl && localMigratedMap.has(inst.receiptPhotoUrl)) {
                inst.receiptPhotoUrl = localMigratedMap.get(inst.receiptPhotoUrl)!.url;
                migratedLocalCount += 1;
              }
            }
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: 'MEDIA_IMAGEKIT_SYNCED',
            resourceType: 'config',
            resourceId: draft.fundConfig.id,
            summary: `${viewer.name} synchronized ImageKit.io media (${migratedLocalCount} local file(s) migrated, ${repairedPhotoDriftCount} profile photo drift(s) repaired)`,
            payload: {
              migratedLocalCount,
              missingLocalCount,
              repairedPhotoDriftCount,
            },
          });

          return draft;
        });
      }

      // 4. Identify orphaned ImageKit files not referenced by any DB record
      const postSyncRefs = collectVaultMediaUrls(state);
      const orphanedFiles = remoteFiles.filter(
        (file) => !postSyncRefs.normalizedKeys.has(normalizeMediaUrlKey(file.url))
      );

      if (purgeOrphans && cfg && orphanedFiles.length > 0) {
        const batchResult = await deleteImageKitFilesBatch(
          orphanedFiles.map((f) => f.fileId),
          cfg
        );
        purgedOrphansCount = batchResult.deletedCount;
        if (purgedOrphansCount > 0) {
          await updateDatabaseState((draft) => {
            appendAuditLog(draft, {
              actor: viewer,
              action: 'MEDIA_IMAGEKIT_ORPHANS_PURGED',
              resourceType: 'config',
              resourceId: draft.fundConfig.id,
              summary: `${viewer.name} purged ${purgedOrphansCount} unreferenced orphaned file(s) from ImageKit.io`,
              payload: { purgedOrphansCount },
            });
            return draft;
          });
        }
      }

      if (migratedLocalCount > 0 || repairedPhotoDriftCount > 0) {
        broadcastRealtimeEvent('config:updated', {});
        broadcastRealtimeEvent('members:updated', {});
        broadcastRealtimeEvent('contributions:updated', {});
        broadcastRealtimeEvent('loan:reviewed', {});
      }

      const summaryAfter = summarizeVaultMediaUrls(state, cfg?.urlEndpoint);
      const report: MediaSyncReport = {
        checkedAt: new Date().toISOString(),
        imageKitStatus: health.status,
        imageKitError: health.error || null,
        folder: cfg?.folder || null,
        totalReferences: summaryAfter.totalReferences,
        imagekitReferences: summaryAfter.imagekitCount,
        localVaultReferences: summaryAfter.localVaultCount,
        imgbbReferences: summaryAfter.imgbbCount,
        migratedLocalCount,
        missingLocalCount,
        repairedPhotoDriftCount,
        imagekitFilesCount: remoteFiles.length,
        orphanedFilesCount: Math.max(0, orphanedFiles.length - purgedOrphansCount),
        purgedOrphansCount,
        orphanedSample:
          purgedOrphansCount > 0
            ? []
            : orphanedFiles.slice(0, 12).map((f) => ({
                fileId: f.fileId,
                name: f.name,
                filePath: f.filePath,
                url: f.url,
              })),
      };

      res.json(report);
    } catch (err) {
      console.error('Media sync error:', err);
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to synchronize ImageKit.io media.',
      });
    }
  }
);

// ---------------------------------------------------------------------------
// 7. Email Notifications & Automated Monthly/Repayment Reminders
// ---------------------------------------------------------------------------

apiRouter.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const notifications = filterNotificationsForViewer(state, viewer);

    res.json({ notifications });
  } catch (err) {
    console.error('Notifications load error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

apiRouter.patch('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    let found = false;

    await updateDatabaseState((draft) => {
      const isStaff = hasGovernanceCommitteeAccess(draft, viewer);
      const notif = draft.emailNotifications.find((n) => n.id === id);
      if (!notif) return draft;
      const isDirectRecipient =
        notif.recipientUserId === viewer.id ||
        (Boolean(notif.recipientEmail) &&
          Boolean(viewer.email) &&
          notif.recipientEmail.trim().toLowerCase() === viewer.email.trim().toLowerCase());
      const isUnaddressedForStaff =
        isStaff && !notif.recipientUserId && !notif.recipientEmail;
      if (!isDirectRecipient && !isUnaddressedForStaff) {
        throw new Error('FORBIDDEN');
      }
      notif.readByRecipient = true;
      found = true;
      return draft;
    });

    if (!found) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    res.json({ ok: true });
  } catch (err) {
    if (err instanceof Error && err.message === 'FORBIDDEN') {
      res.status(403).json({ error: 'Not authorized to mark this notification read.' });
      return;
    }
    console.error('Mark notification read error:', err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

apiRouter.post(
  '/notifications/reminders',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const rawBillingMonth = String(req.body?.billingMonth || '').trim();
      if (rawBillingMonth && !/^\d{4}-\d{2}$/.test(rawBillingMonth)) {
        res.status(400).json({ error: 'Billing month must use YYYY-MM format.' });
        return;
      }
      const billingMonth = rawBillingMonth || getDhakaCurrentYearMonth().monthKey;
      let createdCount = 0;

      const nextState = await updateDatabaseState((draft) => {
        const activeMembers = draft.users.filter((u) => u.status === 'active');

        // Monthly contribution reminders for active members without approved/pending contribution this month
        activeMembers.forEach((member) => {
          const alreadyPaidOrPending = draft.contributions.some(
            (c) =>
              c.userId === member.id &&
              c.billingMonth === billingMonth &&
              c.status !== 'rejected'
          );
          if (!alreadyPaidOrPending) {
            const targetAmountForMonth = resolveMonthlyContributionTarget(
              draft.fundConfig,
              billingMonth
            );
            queueEmailNotification(draft, {
              type: 'monthly_contribution_reminder',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Monthly Savings Reminder (${billingMonth}): ${targetAmountForMonth} ${draft.fundConfig.currency}`,
              body: `Assalamu Alaikum ${member.name}, your monthly cooperative savings of ${targetAmountForMonth} ${draft.fundConfig.currency} for ${billingMonth} is due. Please transfer via Bank or MFS and submit your TrxID in the Savings tab for Accounts Committee verification.`,
              relatedId: billingMonth,
            });
            createdCount += 1;
          }
        });

        // Loan repayment reminders for active borrowers with next scheduled installment
        draft.loans
          .filter((l) => l.status === 'active')
          .forEach((loan) => {
            const nextScheduled = loan.installments.find((i) => i.status === 'scheduled');
            const borrower = draft.users.find((u) => u.id === loan.borrowerId);
            if (nextScheduled && borrower) {
              queueEmailNotification(draft, {
                type: 'loan_repayment_notice',
                recipientEmail: borrower.email,
                recipientName: borrower.name,
                recipientUserId: borrower.id,
                subject: `Upcoming Loan Repayment Reminder: ${loan.applicationId || loan.id} Installment #${nextScheduled.installmentNumber}`,
                body: `Assalamu Alaikum ${borrower.name}, installment #${nextScheduled.installmentNumber} (${nextScheduled.amount} ${draft.fundConfig.currency}) for Qard Hasan loan ${loan.applicationId || loan.id} is scheduled for ${nextScheduled.dueDate}. Verified repayments restore the central fund balance.`,
                relatedId: `${loan.id}#${nextScheduled.installmentNumber}`,
              });
              createdCount += 1;
            }
          });

        appendAuditLog(draft, {
          actor: viewer,
          action: 'REMINDER_BATCH_GENERATED',
          resourceType: 'notification',
          resourceId: billingMonth,
          summary: `${viewer.name} generated ${createdCount} monthly savings and loan repayment reminders for ${billingMonth}`,
          payload: { billingMonth, createdCount },
        });

        return draft;
      });

      broadcastRealtimeEvent('notification:created', { type: 'monthly_contribution_reminder' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'REMINDER_BATCH_GENERATED',
        resourceType: 'notification',
        resourceId: billingMonth,
      });
      res.json({
        createdCount,
        notifications: filterNotificationsForViewer(nextState, viewer),
      });
    } catch (err) {
      console.error('Reminders error:', err);
      res.status(500).json({ error: 'Failed to generate monthly reminders.' });
    }
  }
);

apiRouter.get('/notifications/push/status', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const state = await loadDatabaseState();
    const storedUser = state.users.find((u) => u.id === viewer.id);
    const firebaseConfig = getPublicFirebaseWebConfig();
    const vapidPublicKey = getFirebaseVapidPublicKey();
    const userDevices = (state.fcmTokens || [])
      .filter((t) => t.userId === viewer.id)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((d) => ({
        id: d.id,
        platform: d.platform,
        userAgentLabel: d.userAgentLabel,
        updatedAt: d.updatedAt,
        lastSuccessAt: d.lastSuccessAt,
      }));

    res.json({
      configuredServer: isPushServerConfigured(),
      configuredClient: Boolean(firebaseConfig && vapidPublicKey),
      vapidPublicKey,
      firebaseConfig,
      devicesCount: userDevices.length,
      devices: userDevices,
      pushAlertsEnabled: storedUser?.notificationPreferences?.pushAlerts !== false,
    });
  } catch (err) {
    console.error('Push status error:', err);
    res.status(500).json({ error: 'Failed to load push notification status.' });
  }
});

apiRouter.post('/notifications/push/subscribe', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const platform = sanitizeFcmPlatform(req.body?.platform);
    const userAgentLabel =
      typeof req.body?.userAgentLabel === 'string' ? req.body.userAgentLabel.trim() : undefined;

    if (!token || token.length < 20 || token.length > 4096 || /\s/.test(token)) {
      res.status(400).json({ error: 'Valid FCM registration token is required.' });
      return;
    }

    let deviceId = '';
    let devicesCount = 0;
    await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.id === viewer.id && u.status === 'active');
      if (!target) {
        throw new Error('ACTIVE_USER_NOT_FOUND');
      }
      const { record } = upsertFcmDeviceTokenInState(draft, {
        userId: viewer.id,
        token,
        platform,
        userAgentLabel,
      });
      deviceId = record.id;
      devicesCount = (draft.fcmTokens || []).filter((t) => t.userId === viewer.id).length;
      return draft;
    });

    res.json({
      ok: true,
      deviceId,
      devicesCount,
      configuredServer: isPushServerConfigured(),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'ACTIVE_USER_NOT_FOUND') {
      res.status(403).json({ error: 'Only active cooperative members can subscribe to push notifications.' });
      return;
    }
    console.error('Push subscribe error:', err);
    res.status(500).json({ error: 'Failed to register push notification device.' });
  }
});

apiRouter.delete('/notifications/push/subscribe', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const rawToken =
      typeof req.body?.token === 'string'
        ? req.body.token.trim()
        : typeof req.query?.token === 'string'
          ? req.query.token.trim()
          : '';

    let removedCount = 0;
    let devicesCount = 0;
    await updateDatabaseState((draft) => {
      removedCount = removeFcmDeviceTokenInState(draft, viewer.id, rawToken || undefined);
      devicesCount = (draft.fcmTokens || []).filter((t) => t.userId === viewer.id).length;
      return draft;
    });

    res.json({ ok: true, removedCount, devicesCount });
  } catch (err) {
    console.error('Push unsubscribe error:', err);
    res.status(500).json({ error: 'Failed to remove push notification subscription.' });
  }
});

apiRouter.post('/notifications/push/test', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const state = await loadDatabaseState();
    const result = await sendTestPushToUser(state, viewer.id);
    res.json(result);
  } catch (err) {
    console.error('Push test error:', err);
    res.status(500).json({ error: 'Failed to send test push notification.' });
  }
});

// ---------------------------------------------------------------------------
// 8. Google Workspace Integration (Google Sheets Blueprint Auto-Sync & Gmail)
// ---------------------------------------------------------------------------

function escapeSheetTitleForA1(title: string): string {
  return title.replace(/'/g, "''");
}

function formatGoogleSheetsHttpError(status: number, errText: string, fallback: string): string {
  if (status === 401) {
    return 'Google authorization expired or is invalid. Please sign in with Google again.';
  }
  if (status === 403) {
    return 'Your connected Google account does not have permission for this Google Sheet. Make sure you own it or have Editor access and approved Google Sheets permission.';
  }
  if (status === 404) {
    return 'Google Sheet not found. Verify the Spreadsheet URL or ID and check that the file still exists.';
  }
  try {
    const parsed = JSON.parse(errText) as { error?: { message?: string } };
    if (parsed?.error?.message) {
      return `${fallback} (${status}): ${parsed.error.message}`;
    }
  } catch {
    // non-JSON response
  }
  return `${fallback} (${status}): ${errText.slice(0, 220)}`;
}

interface GoogleSheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

interface GoogleSpreadsheetMetaResponse {
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{
    properties?: {
      sheetId?: number;
      title?: string;
      index?: number;
      gridProperties?: {
        rowCount?: number;
        columnCount?: number;
      };
    };
  }>;
}

function normalizeSheetTabs(meta: GoogleSpreadsheetMetaResponse): GoogleSheetTabMeta[] {
  return (meta.sheets || [])
    .slice()
    .sort((a, b) => (a.properties?.index ?? 0) - (b.properties?.index ?? 0))
    .map((s) => ({
      sheetId: Number(s.properties?.sheetId ?? 0),
      title: String(s.properties?.title || '').trim(),
      rowCount: Number(s.properties?.gridProperties?.rowCount ?? 0),
      columnCount: Number(s.properties?.gridProperties?.columnCount ?? 0),
    }))
    .filter((s) => Boolean(s.title));
}

apiRouter.get(
  '/workspace/blueprint',
  requireAuth,
  requireGovernanceAccess,
  async (req, res) => {
    try {
      const requestedMonth =
        typeof req.query?.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
          ? req.query.month
          : undefined;
      const state = await loadDatabaseState();
      const tabs = buildGoogleSheetsBlueprint(state, requestedMonth);
      const resolvedMonth =
        requestedMonth || getDhakaCurrentYearMonth().monthKey;
      res.json({ tabs, config: state.fundConfig, month: resolvedMonth });
    } catch (err) {
      console.error('Blueprint error:', err);
      res.status(500).json({ error: 'Failed to generate spreadsheet blueprint.' });
    }
  }
);

apiRouter.post(
  '/workspace/sheets/inspect',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const googleToken = extractGoogleBearerToken(req);
      if (!googleToken) {
        res.status(401).json({
          error: 'Google Workspace OAuth access token required in Authorization Bearer header.',
        });
        return;
      }

      const rawTarget =
        typeof req.body?.spreadsheetIdOrUrl === 'string' ? req.body.spreadsheetIdOrUrl : '';
      const requestedSheetName =
        typeof req.body?.sheetName === 'string' ? req.body.sheetName.trim() : '';
      const maxRowsRaw = Number(req.body?.maxRows);
      const maxRows =
        Number.isFinite(maxRowsRaw) && maxRowsRaw >= 1 ? Math.min(50, Math.round(maxRowsRaw)) : 20;

      const state = await loadDatabaseState();
      const spreadsheetId = rawTarget
        ? extractGoogleSpreadsheetId(rawTarget)
        : state.fundConfig.googleSheetId || '';

      if (!spreadsheetId) {
        res.status(400).json({
          error:
            'Enter a valid Google Spreadsheet URL (docs.google.com/spreadsheets/d/...) or Spreadsheet ID.',
        });
        return;
      }

      const headers = {
        Authorization: `Bearer ${googleToken}`,
      };

      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,index,gridProperties)`,
        { headers }
      );

      if (!metaRes.ok) {
        const errText = await metaRes.text();
        res.status(metaRes.status).json({
          error: formatGoogleSheetsHttpError(
            metaRes.status,
            errText,
            'Could not inspect Google Sheet'
          ),
        });
        return;
      }

      const meta = (await metaRes.json()) as GoogleSpreadsheetMetaResponse;
      const sheets = normalizeSheetTabs(meta);
      const title = meta.properties?.title || 'Untitled Google Sheet';
      const spreadsheetUrl =
        normalizeSafeHttpUrl(meta.spreadsheetUrl) ||
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;

      const selectedTab =
        (requestedSheetName && sheets.find((s) => s.title === requestedSheetName)?.title) ||
        sheets[0]?.title ||
        '';

      let previewRows: string[][] = [];
      if (selectedTab) {
        const range = `'${escapeSheetTitleForA1(selectedTab)}'!A1:P${maxRows}`;
        const valuesRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}/values/${encodeURIComponent(range)}`,
          { headers }
        );
        if (valuesRes.ok) {
          const valuesData = (await valuesRes.json()) as { values?: unknown[][] };
          previewRows = (valuesData.values || []).map((row) =>
            (row || []).map((cell) => (cell === undefined || cell === null ? '' : String(cell)))
          );
        }
      }

      res.json({
        spreadsheetId: meta.spreadsheetId || spreadsheetId,
        spreadsheetUrl,
        title,
        sheets,
        previewTab: selectedTab,
        previewRows,
      });
    } catch (err) {
      console.error('Google Sheets inspect error:', err);
      res.status(500).json({ error: 'Failed to inspect Google Sheet.' });
    }
  }
);

apiRouter.post(
  '/workspace/sheets/connect',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const googleToken = extractGoogleBearerToken(req);
      if (!googleToken) {
        res.status(401).json({
          error: 'Google Workspace OAuth access token required in Authorization Bearer header.',
        });
        return;
      }

      const rawTarget =
        typeof req.body?.spreadsheetIdOrUrl === 'string' ? req.body.spreadsheetIdOrUrl : '';
      const spreadsheetId = extractGoogleSpreadsheetId(rawTarget);
      if (!spreadsheetId) {
        res.status(400).json({
          error:
            'Enter a valid Google Spreadsheet URL (docs.google.com/spreadsheets/d/...) or Spreadsheet ID.',
        });
        return;
      }

      const headers = {
        Authorization: `Bearer ${googleToken}`,
      };
      const metaRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title,index,gridProperties)`,
        { headers }
      );

      if (!metaRes.ok) {
        const errText = await metaRes.text();
        res.status(metaRes.status).json({
          error: formatGoogleSheetsHttpError(
            metaRes.status,
            errText,
            'Could not connect Google Sheet'
          ),
        });
        return;
      }

      const meta = (await metaRes.json()) as GoogleSpreadsheetMetaResponse;
      const resolvedId = meta.spreadsheetId || spreadsheetId;
      const spreadsheetUrl =
        normalizeSafeHttpUrl(meta.spreadsheetUrl) ||
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(resolvedId)}/edit`;
      const title = meta.properties?.title || 'Connected Google Sheet';
      const sheets = normalizeSheetTabs(meta);
      const viewer = req.authUser!;
      const nowIso = new Date().toISOString();

      const nextState = await updateDatabaseState((draft) => {
        draft.fundConfig.googleSheetId = resolvedId;
        draft.fundConfig.googleSheetUrl = spreadsheetUrl;
        draft.fundConfig.googleSheetTitle = title;
        draft.fundConfig.updatedAt = nowIso;
        draft.fundConfig.updatedBy = viewer.name;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'GOOGLE_SHEET_LINKED',
          resourceType: 'workspace_sync',
          resourceId: resolvedId,
          summary: `${viewer.name} connected Google Sheet "${title}" (${resolvedId})`,
          payload: {
            spreadsheetId: resolvedId,
            spreadsheetUrl,
            title,
            tabs: sheets.map((s) => s.title),
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('sheet:synced', { spreadsheetId: resolvedId, title });
      broadcastRealtimeEvent('audit:updated', {
        action: 'GOOGLE_SHEET_LINKED',
        resourceType: 'workspace_sync',
        resourceId: resolvedId,
      });

      res.json({
        spreadsheetId: resolvedId,
        spreadsheetUrl,
        title,
        sheets,
        config: nextState.fundConfig,
      });
    } catch (err) {
      console.error('Google Sheets connect error:', err);
      res.status(500).json({ error: 'Failed to connect Google Sheet.' });
    }
  }
);

apiRouter.post(
  '/workspace/sheets/disconnect',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const nowIso = new Date().toISOString();
      let previousSheetId = '';

      const nextState = await updateDatabaseState((draft) => {
        previousSheetId = draft.fundConfig.googleSheetId || '';
        draft.fundConfig.googleSheetId = undefined;
        draft.fundConfig.googleSheetUrl = undefined;
        draft.fundConfig.googleSheetTitle = undefined;
        draft.fundConfig.updatedAt = nowIso;
        draft.fundConfig.updatedBy = viewer.name;

        if (previousSheetId) {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'GOOGLE_SHEET_UNLINKED',
            resourceType: 'workspace_sync',
            resourceId: previousSheetId,
            summary: `${viewer.name} unlinked Google Sheet (${previousSheetId}) from cooperative settings`,
            payload: { previousSheetId },
          });
        }
        return draft;
      });

      broadcastRealtimeEvent('sheet:synced', { spreadsheetId: null });
      if (previousSheetId) {
        broadcastRealtimeEvent('audit:updated', {
          action: 'GOOGLE_SHEET_UNLINKED',
          resourceType: 'workspace_sync',
          resourceId: previousSheetId,
        });
      }

      res.json({ ok: true, config: nextState.fundConfig });
    } catch (err) {
      console.error('Google Sheets disconnect error:', err);
      res.status(500).json({ error: 'Failed to unlink Google Sheet.' });
    }
  }
);

apiRouter.post(
  '/workspace/sheets/sync',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const googleToken = extractGoogleBearerToken(req);
      if (!googleToken) {
        res.status(401).json({
          error: 'Google Workspace OAuth access token required in Authorization Bearer header.',
        });
        return;
      }

      const viewer = req.authUser!;
      const createNew = Boolean(req.body?.createNew);
      const requestedAutoSync =
        typeof req.body?.autoSyncSheet === 'boolean' ? req.body.autoSyncSheet : undefined;
      const requestedMonth =
        typeof req.body?.month === 'string' && /^\d{4}-\d{2}$/.test(req.body.month)
          ? req.body.month
          : undefined;
      const requestedTargetRaw =
        typeof req.body?.spreadsheetIdOrUrl === 'string' ? req.body.spreadsheetIdOrUrl.trim() : '';
      const requestedTargetId = requestedTargetRaw
        ? extractGoogleSpreadsheetId(requestedTargetRaw)
        : '';
      if (requestedTargetRaw && !requestedTargetId) {
        res.status(400).json({
          error: 'Invalid Google Spreadsheet URL or ID provided for synchronization.',
        });
        return;
      }

      const state = await loadDatabaseState();
      const blueprint = buildGoogleSheetsBlueprint(state, requestedMonth);
      let spreadsheetId = createNew
        ? ''
        : requestedTargetId || state.fundConfig.googleSheetId || '';
      let spreadsheetUrl = state.fundConfig.googleSheetUrl || '';
      let spreadsheetTitle = state.fundConfig.googleSheetTitle || '';

      const headers = {
        Authorization: `Bearer ${googleToken}`,
        'Content-Type': 'application/json',
      };

      if (!spreadsheetId) {
        const defaultTitle = `${state.fundConfig.fundName} — Balance Sheet & Treasury`;
        const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            properties: {
              title: defaultTitle,
            },
            sheets: blueprint.map((b) => ({
              properties: { title: b.sheetName },
            })),
          }),
        });

        if (!createRes.ok) {
          const errText = await createRes.text();
          res.status(createRes.status).json({
            error: formatGoogleSheetsHttpError(
              createRes.status,
              errText,
              'Google Sheets create failed'
            ),
          });
          return;
        }

        const created = (await createRes.json()) as {
          spreadsheetId: string;
          spreadsheetUrl: string;
          properties?: { title?: string };
        };
        spreadsheetId = created.spreadsheetId;
        spreadsheetUrl = created.spreadsheetUrl;
        spreadsheetTitle = created.properties?.title || defaultTitle;
      } else {
        const metaRes = await fetch(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
            spreadsheetId
          )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
          { headers }
        );

        if (!metaRes.ok) {
          const errText = await metaRes.text();
          res.status(metaRes.status).json({
            error: formatGoogleSheetsHttpError(
              metaRes.status,
              errText,
              'Could not access target Google Sheet'
            ),
          });
          return;
        }

        const meta = (await metaRes.json()) as GoogleSpreadsheetMetaResponse;
        spreadsheetUrl =
          normalizeSafeHttpUrl(meta.spreadsheetUrl) ||
          `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/edit`;
        spreadsheetTitle = meta.properties?.title || spreadsheetTitle || 'Connected Google Sheet';

        const existingTitles = new Set(
          (meta.sheets || []).map((s) => s.properties?.title).filter(Boolean)
        );
        const missingSheets = blueprint.filter((b) => !existingTitles.has(b.sheetName));
        if (missingSheets.length > 0) {
          const addRes = await fetch(
            `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
            {
              method: 'POST',
              headers,
              body: JSON.stringify({
                requests: missingSheets.map((b) => ({
                  addSheet: { properties: { title: b.sheetName } },
                })),
              }),
            }
          );
          if (!addRes.ok) {
            const errText = await addRes.text();
            res.status(addRes.status).json({
              error: formatGoogleSheetsHttpError(
                addRes.status,
                errText,
                'Failed creating tabs in Google Sheet'
              ),
            });
            return;
          }
        }
      }

      // Clear existing tab ranges first, then push fresh multi-tab values
      const clearRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            ranges: blueprint.map((b) => `'${escapeSheetTitleForA1(b.sheetName)}'!A1:Z2000`),
          }),
        }
      );
      if (!clearRes.ok) {
        const errText = await clearRes.text();
        res.status(clearRes.status).json({
          error: formatGoogleSheetsHttpError(
            clearRes.status,
            errText,
            'Failed clearing Google Sheet tabs'
          ),
        });
        return;
      }

      const writeRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: blueprint.map((b) => ({
              range: `'${escapeSheetTitleForA1(b.sheetName)}'!A1`,
              values: b.rows,
            })),
          }),
        }
      );

      if (!writeRes.ok) {
        const errText = await writeRes.text();
        res.status(writeRes.status).json({
          error: formatGoogleSheetsHttpError(
            writeRes.status,
            errText,
            'Failed writing rows to Google Sheet'
          ),
        });
        return;
      }

      const lastSheetSyncAt = new Date().toISOString();
      const resolvedMonth =
        requestedMonth || getDhakaCurrentYearMonth().monthKey;
      const nextState = await updateDatabaseState((draft) => {
        draft.fundConfig.googleSheetId = spreadsheetId;
        draft.fundConfig.googleSheetUrl = spreadsheetUrl;
        if (spreadsheetTitle) {
          draft.fundConfig.googleSheetTitle = spreadsheetTitle;
        }
        draft.fundConfig.lastSheetSyncAt = lastSheetSyncAt;
        if (requestedAutoSync !== undefined) {
          draft.fundConfig.autoSyncSheet = requestedAutoSync;
        }
        draft.fundConfig.updatedAt = lastSheetSyncAt;
        draft.fundConfig.updatedBy = viewer.name;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'GOOGLE_SHEET_SYNCED',
          resourceType: 'workspace_sync',
          resourceId: spreadsheetId,
          summary: `${viewer.name} synchronized ${blueprint.length}-tab Balance Sheet & treasury ledger (${resolvedMonth}) to Google Sheets`,
          payload: {
            spreadsheetId,
            spreadsheetTitle,
            month: resolvedMonth,
            tabs: blueprint.map((b) => b.sheetName),
            lastSheetSyncAt,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('sheet:synced', {
        spreadsheetId,
        spreadsheetTitle,
        lastSheetSyncAt,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: 'GOOGLE_SHEET_SYNCED',
        resourceType: 'workspace_sync',
        resourceId: spreadsheetId,
      });
      res.json({
        spreadsheetId,
        spreadsheetUrl,
        spreadsheetTitle,
        month: resolvedMonth,
        lastSheetSyncAt,
        autoSyncSheet: nextState.fundConfig.autoSyncSheet,
        syncedTabs: blueprint.length,
        config: nextState.fundConfig,
      });
    } catch (err) {
      console.error('Google Sheets sync error:', err);
      res.status(500).json({ error: 'Failed to sync blueprint to Google Sheets.' });
    }
  }
);

apiRouter.post(
  '/workspace/gmail/send',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const googleToken = extractGoogleBearerToken(req);
      if (!googleToken) {
        res.status(401).json({
          error: 'Google Workspace OAuth access token required in Authorization Bearer header.',
        });
        return;
      }

      const viewer = req.authUser!;
      const notificationIds = Array.isArray(req.body?.notificationIds)
        ? (req.body.notificationIds as string[])
        : null;

      const state = await loadDatabaseState();
      const visibleNotifications = filterNotificationsForViewer(state, viewer);
      const targets = visibleNotifications
        .filter((n) => {
          if (notificationIds && notificationIds.length > 0) {
            return notificationIds.includes(n.id);
          }
          return n.deliveryStatus === 'queued';
        })
        .slice(0, 15);

      if (targets.length === 0) {
        res.json({
          sentCount: 0,
          failedCount: 0,
          errors: [],
          notifications: visibleNotifications,
        });
        return;
      }

      const sentIds: string[] = [];
      const errors: string[] = [];

      for (const item of targets) {
        const safeRecipientEmail = stripCrlf(item.recipientEmail, 254).toLowerCase();
        if (!safeRecipientEmail || !isValidEmailSyntax(safeRecipientEmail) || /[<>]/.test(safeRecipientEmail)) {
          errors.push(`${safeRecipientEmail || item.id}: Invalid recipient email address.`);
          continue;
        }
        const safeRecipientName = stripCrlf(item.recipientName, 140).replace(/[<>"]/g, '');
        const safeSubject = stripCrlf(item.subject, 240) || 'Amanah Cooperative Notification';
        const toHeader = safeRecipientName
          ? `To: "${safeRecipientName}" <${safeRecipientEmail}>`
          : `To: ${safeRecipientEmail}`;
        const rawMessage = [
          toHeader,
          `Subject: ${safeSubject}`,
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset="UTF-8"',
          '',
          item.body,
          '',
          `— ${stripCrlf(state.fundConfig.fundName, 140)} Automated Treasury Notification`,
        ].join('\r\n');

        const sendRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${googleToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            raw: encodeBase64Url(rawMessage),
          }),
        });

        if (sendRes.ok) {
          sentIds.push(item.id);
        } else {
          const text = await sendRes.text();
          errors.push(`${item.recipientEmail}: HTTP ${sendRes.status} ${text.slice(0, 100)}`);
        }
      }

      const sentAt = new Date().toISOString();
      const nextState = await updateDatabaseState((draft) => {
        draft.emailNotifications.forEach((n) => {
          if (sentIds.includes(n.id)) {
            n.deliveryChannel = 'gmail_api';
            n.deliveryStatus = 'sent_via_gmail';
            n.sentAt = sentAt;
          }
        });

        if (sentIds.length > 0) {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'GMAIL_NOTIFICATIONS_DISPATCHED',
            resourceType: 'notification',
            resourceId: `${sentIds.length}-emails`,
            summary: `${viewer.name} dispatched ${sentIds.length} notification email(s) via Gmail API`,
            payload: { sentIds, failedCount: errors.length },
          });
        }
        return draft;
      });

      if (sentIds.length > 0) {
        broadcastRealtimeEvent('notification:created', { dispatched: sentIds.length });
        broadcastRealtimeEvent('audit:updated', {
          action: 'GMAIL_NOTIFICATIONS_DISPATCHED',
          resourceType: 'notification',
          resourceId: `${sentIds.length}-emails`,
        });
      }

      res.json({
        sentCount: sentIds.length,
        failedCount: errors.length,
        errors,
        notifications: filterNotificationsForViewer(nextState, viewer),
      });
    } catch (err) {
      console.error('Gmail dispatch error:', err);
      res.status(500).json({ error: 'Failed to dispatch emails via Gmail API.' });
    }
  }
);

apiRouter.get(
  '/audit-logs',
  requireAuth,
  requireGovernanceAccess,
  async (_req, res) => {
    try {
      const state = await loadDatabaseState();
      const rawLogs = state.auditLogs;
      const brokenLinks: string[] = [];

      const logs = rawLogs.map((entry, idx) => {
        let decryptedPayload: Record<string, unknown> | undefined;
        try {
          decryptedPayload = decryptSensitiveObject<Record<string, unknown>>(entry.encryptedPayload);
        } catch {
          decryptedPayload = undefined;
        }

        const expectedHash = decryptedPayload
          ? computeSha256Hash({
              id: entry.id,
              timestamp: entry.timestamp,
              actorId: entry.actorId,
              action: entry.action,
              resourceId: entry.resourceId,
              prevHash: entry.prevHash,
              payload: decryptedPayload,
            })
          : null;

        const hashVerified = Boolean(expectedHash && expectedHash === entry.entryHash);
        const chainLinkVerified =
          idx < rawLogs.length - 1
            ? entry.prevHash === rawLogs[idx + 1].entryHash
            : entry.prevHash === '0000000000000000000000000000000000000000000000000000000000000000' ||
              Boolean(entry.prevHash);

        if (!hashVerified || !chainLinkVerified) {
          brokenLinks.push(entry.id);
        }

        if (
          entry.action === 'LOAN_VOTE_CAST' ||
          entry.action === 'LOAN_VOTE_CHANGED' ||
          entry.action === 'LOAN_SHURA_SIGNED' ||
          entry.action === 'LOAN_SHURA_DECLINED' ||
          entry.action === 'INVESTMENT_VOTE_CAST' ||
          entry.action === 'DECISION_POLL_VOTE_CAST'
        ) {
          const isShuraAction =
            entry.action === 'LOAN_SHURA_SIGNED' || entry.action === 'LOAN_SHURA_DECLINED';
          return {
            ...entry,
            actorId: isShuraAction ? 'shura-confidential' : 'anon-ballot',
            actorName: isShuraAction ? 'Shura Committee (Confidential)' : 'Anonymized Verified Member',
            actorRole: 'member' as UserRole,
            summary:
              entry.action === 'LOAN_SHURA_DECLINED'
                ? `A Shura Committee member declined Qard Hasan application (${entry.resourceId})`
                : entry.action === 'LOAN_SHURA_SIGNED'
                  ? `A confidential Shura Committee signature was recorded (${entry.resourceId})`
                  : entry.summary.includes('anonymized')
                    ? entry.summary
                    : `Anonymized ballot recorded (${entry.resourceId})`,
            decryptedPayload: isShuraAction && decryptedPayload
              ? {
                  loanId: decryptedPayload.loanId,
                  applicationId: decryptedPayload.applicationId,
                  round: decryptedPayload.round,
                  approveCount: decryptedPayload.approveCount,
                  requiredSignatures: decryptedPayload.requiredSignatures,
                  ...(entry.action === 'LOAN_SHURA_DECLINED' ? { reason: decryptedPayload.reason } : {}),
                }
              : decryptedPayload,
            hashVerified,
            chainLinkVerified,
          };
        }
        return {
          ...entry,
          decryptedPayload,
          hashVerified,
          chainLinkVerified,
        };
      });

      const chainValid = brokenLinks.length === 0;
      const verifiedEntries = logs.filter((l) => l.hashVerified && l.chainLinkVerified).length;

      res.json({
        logs,
        chainValid,
        integrity: {
          totalEntries: logs.length,
          verifiedEntries,
          brokenLinks,
        },
      });
    } catch (err) {
      console.error('Audit logs error:', err);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  }
);

apiRouter.get(
  '/reports/export',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const rawType = String(req.query?.type || 'contributions').trim().toLowerCase();
      if (!['contributions', 'loans', 'members', 'audit'].includes(rawType)) {
        res.status(400).json({
          error: 'Invalid export type. Allowed types: contributions, loans, members, audit.',
        });
        return;
      }
      const type = rawType as 'contributions' | 'loans' | 'members' | 'audit';
      const state = await loadDatabaseState();
      const viewer = req.authUser!;

      let csv = '';
      let filename = `amanah-${type}-${new Date().toISOString().slice(0, 10)}.csv`;

      if (type === 'contributions') {
        const rows = [
          [
            'ID',
            'Member Code',
            'Member Name',
            'Billing Month',
            'Amount',
            'Channel',
            'Provider',
            'Transaction Number',
            'Masked Reference',
            'Status',
            'Submitted At',
            'Reviewed By',
            'Entry Hash',
          ],
          ...state.contributions.map((c) => {
            const hydrated = hydrateContributionForViewer(c, viewer, state);
            return [
              c.id,
              c.memberCode,
              c.memberName,
              c.billingMonth,
              c.amount,
              c.channel.toUpperCase(),
              c.providerName,
              hydrated.decryptedDetails?.referenceId || c.maskedReference,
              c.maskedReference,
              c.status,
              c.submittedAt,
              c.reviewerName || '',
              c.entryHash,
            ];
          }),
        ];
        csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
      } else if (type === 'loans') {
        const rows = [
          [
            'Loan ID',
            'Borrower Code',
            'Borrower Name',
            'Principal',
            'Interest Rate',
            'Installment Months',
            'Total Repaid',
            'Remaining Balance',
            'Approvals',
            'Required Quorum',
            'Status',
            'Disbursement Transaction Number',
            'Requested At',
            'Disbursed At',
          ],
          ...state.loans.map((l) => [
            l.id,
            l.borrowerCode,
            l.borrowerName,
            l.amount,
            '0% (Qard Hasan)',
            l.installmentMonths,
            l.totalRepaid,
            l.remainingBalance,
            l.votes.filter((v) => v.decision === 'approve').length,
            l.requiredApprovals,
            l.status,
            l.disbursementSignature?.transactionNumber || '',
            l.requestedAt,
            l.disbursedAt || '',
          ]),
        ];
        csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
      } else if (type === 'members') {
        const summaries = buildMemberSummaries(state);
        const rows = [
          [
            'Member Code',
            'Name',
            'Email',
            'Role',
            'Status',
            'Total Contributed',
            'Active Loan Balance',
            'Joined At',
          ],
          ...summaries.map((m) => [
            m.memberCode,
            m.name,
            m.email,
            normalizeUserRoles(m.role, m.roles).join(' + '),
            m.status,
            m.totalContributed,
            m.activeLoanBalance,
            m.joinedAt,
          ]),
        ];
        csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
      } else {
        const scope = String(req.query?.scope || 'all');
        const adminOnlyActions = new Set([
          'FUND_CONFIG_INITIALIZED',
          'FUND_POLICY_UPDATED',
          'MEMBER_SIGNUP_APPROVED',
          'MEMBER_SIGNUP_REJECTED',
          'MEMBER_CREATED_BY_ADMIN',
          'MEMBER_SUSPENDED',
          'MEMBER_REACTIVATED',
          'MEMBER_REMOVED_BY_ADMIN',
          'MEMBER_RBAC_UPDATED',
          'CONTRIBUTION_APPROVED',
          'CONTRIBUTION_REJECTED',
          'LOAN_ADMIN_APPROVED',
          'LOAN_ADMIN_REJECTED',
          'LOAN_DISBURSED',
          'LOAN_RESCHEDULE_APPROVED',
          'LOAN_RESCHEDULE_REJECTED',
          'REPAYMENT_VERIFIED',
          'REPAYMENT_REJECTED',
          'HALAL_PROJECT_PROPOSED',
          'HALAL_PROJECT_CREATED',
          'HALAL_PROFIT_DISTRIBUTED',
          'GOOGLE_SHEET_SYNCED',
          'GMAIL_NOTIFICATIONS_DISPATCHED',
          'REMINDER_BATCH_GENERATED',
          'REPORT_EXPORTED',
        ]);
        const targetLogs =
          scope === 'admin'
            ? state.auditLogs.filter(
                (a) =>
                  a.actorRole === 'admin' ||
                  adminOnlyActions.has(a.action)
              )
            : state.auditLogs;
        const rows = [
          [
            'Audit ID',
            'Timestamp',
            'Actor',
            'Role',
            'Action',
            'Resource Type',
            'Resource ID',
            'Summary',
            'Previous Hash',
            'Entry SHA-256 Hash',
          ],
          ...targetLogs.map((a) => {
            const isVote =
              a.action === 'LOAN_VOTE_CAST' ||
              a.action === 'INVESTMENT_VOTE_CAST' ||
              a.action === 'DECISION_POLL_VOTE_CAST';
            return [
              a.id,
              a.timestamp,
              isVote ? 'Anonymized Verified Member' : a.actorName,
              isVote ? 'member' : a.actorRole,
              a.action,
              a.resourceType,
              a.resourceId,
              isVote && !a.summary.includes('anonymized')
                ? `Anonymized ballot recorded (${a.resourceId})`
                : a.summary,
              a.prevHash,
              a.entryHash,
            ];
          }),
        ];
        csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
        filename =
          scope === 'admin'
            ? `amanah-system-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`
            : `amanah-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
      }

      await updateDatabaseState((draft) => {
        appendAuditLog(draft, {
          actor: viewer,
          action: 'REPORT_EXPORTED',
          resourceType: 'report',
          resourceId: type,
          summary: `${viewer.name} generated automated CSV compliance report (${type})`,
          payload: { reportType: type, filename },
        });
        return draft;
      });

      broadcastRealtimeEvent('audit:updated', {
        action: 'REPORT_EXPORTED',
        resourceType: 'report',
        resourceId: type,
      });

      const safeFilename = filename.replace(/[^a-zA-Z0-9._-]/g, '-');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', buildContentDispositionHeader('attachment', safeFilename));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(csv);
    } catch (err) {
      console.error('Report export error:', err);
      res.status(500).json({ error: 'Failed to export automated report.' });
    }
  }
);

// ---------------------------------------------------------------------------
// 9. Decision Opinion Polls & Cooperative Meetings (Manager / Admin Governance)
// ---------------------------------------------------------------------------

apiRouter.get('/polls', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const polls = (state.decisionPolls || [])
      .filter((p) => canUserViewPoll(p, state, viewer))
      .map((p) => hydrateDecisionPollForViewer(p, viewer, state));
    res.json({ polls });
  } catch (err) {
    console.error('Load decision polls error:', err);
    res.status(500).json({ error: 'Failed to load decision polls.' });
  }
});

apiRouter.post(
  '/polls',
  requireAuth,
  requireShuraAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const title = String(req.body?.title || '').trim().slice(0, 180);
      const description = String(req.body?.description || '').trim().slice(0, 4000);
      const rawCat = String(req.body?.category || 'general');
      const category = (
        ['policy', 'project', 'qard_hasan', 'general'].includes(rawCat) ? rawCat : 'general'
      ) as DecisionPoll['category'];
      const rawOptions = Array.isArray(req.body?.options)
        ? (req.body.options as unknown[])
            .map((o) => String(o || '').trim().slice(0, 160))
            .filter(Boolean)
        : ['Approve', 'Decline'];
      const closesAt = req.body?.closesAt ? String(req.body.closesAt).trim() : undefined;

      const rawBallotMode = String(req.body?.ballotMode || 'secret').trim();
      const ballotMode: PollBallotMode = rawBallotMode === 'open' ? 'open' : 'secret';

      const allowedAudiences: PollAudience[] = [
        'all_members',
        'shura_committee',
        'accounts_committee',
        'selected_members',
      ];
      const rawVisibilityAudience = String(req.body?.visibilityAudience || 'all_members').trim();
      const visibilityAudience: PollAudience = allowedAudiences.includes(
        rawVisibilityAudience as PollAudience
      )
        ? (rawVisibilityAudience as PollAudience)
        : 'all_members';

      const rawVoterAudience =
        req.body?.voterAudience !== undefined && req.body?.voterAudience !== null
          ? String(req.body.voterAudience).trim()
          : visibilityAudience;
      const voterAudience: PollAudience = allowedAudiences.includes(
        rawVoterAudience as PollAudience
      )
        ? (rawVoterAudience as PollAudience)
        : visibilityAudience;

      const sanitizeIdList = (input: unknown): string[] =>
        Array.isArray(input)
          ? Array.from(
              new Set<string>(
                input
                  .map((item) => (typeof item === 'string' ? item.trim() : ''))
                  .filter(Boolean)
              )
            ).slice(0, 200)
          : [];

      const rawVisibilityIds = sanitizeIdList(req.body?.visibilityMemberIds);
      const rawVoterIds =
        req.body?.voterMemberIds !== undefined
          ? sanitizeIdList(req.body?.voterMemberIds)
          : voterAudience === 'selected_members' && visibilityAudience === 'selected_members'
            ? rawVisibilityIds
            : [];

      if (!title || title.length < 3) {
        res.status(400).json({ error: 'Poll title must be at least 3 characters.' });
        return;
      }
      if (rawOptions.length < 2 || rawOptions.length > 6) {
        res.status(400).json({ error: 'Provide between 2 and 6 voting options.' });
        return;
      }
      if (closesAt && Number.isNaN(Date.parse(closesAt))) {
        res.status(400).json({ error: 'Invalid closing date/time.' });
        return;
      }
      if (visibilityAudience === 'selected_members' && rawVisibilityIds.length === 0) {
        res.status(400).json({
          error: 'Select at least one member who can see this poll.',
        });
        return;
      }
      if (voterAudience === 'selected_members' && rawVoterIds.length === 0) {
        res.status(400).json({
          error: 'Select at least one member who can vote on this poll.',
        });
        return;
      }

      const now = new Date().toISOString();
      const poll: DecisionPoll = {
        id: `poll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        description: description || 'Member decision poll opened for cooperative consensus.',
        category,
        options: rawOptions.map((label, idx) => ({
          id: `opt-${idx + 1}`,
          label,
        })),
        status: 'open',
        ballotMode,
        visibilityAudience,
        voterAudience,
        voteResultRevealed: false,
        createdById: viewer.id,
        createdByName: viewer.name,
        createdAt: now,
        closesAt: closesAt || undefined,
        votes: [],
      };

      let latestState: DatabaseState | null = null;
      await updateDatabaseState((draft) => {
        const activeUserIds = new Set(
          (draft.users || []).filter((u) => u.status === 'active').map((u) => u.id)
        );
        if (visibilityAudience === 'selected_members') {
          const validVisIds = rawVisibilityIds.filter((uid) => activeUserIds.has(uid));
          if (validVisIds.length === 0) {
            throw new Error('INVALID_VISIBILITY_MEMBERS');
          }
          poll.visibilityMemberIds = validVisIds;
        }
        if (voterAudience === 'selected_members') {
          const validVoterIds = rawVoterIds.filter((uid) => activeUserIds.has(uid));
          if (validVoterIds.length === 0) {
            throw new Error('INVALID_VOTER_MEMBERS');
          }
          poll.voterMemberIds = validVoterIds;
        }

        draft.decisionPolls = Array.isArray(draft.decisionPolls) ? draft.decisionPolls : [];
        draft.decisionPolls.unshift(poll);

        const modeNotice =
          ballotMode === 'open'
            ? 'This is an open poll: voter choices and live tallies are visible to permitted viewers.'
            : 'Cast your secret ballot in the Opinion Ballot tab. Results remain hidden until officially revealed.';

        draft.users
          .filter(
            (u) =>
              u.status === 'active' &&
              !isAdminOnlyUser(u) &&
              shouldNotifyMemberForPoll(poll, draft, u)
          )
          .forEach((member) => {
            queueEmailNotification(draft, {
              type: 'decision_vote_requested',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `${ballotMode === 'open' ? 'Open Poll' : 'Opinion Ballot'} Open: ${title}`,
              body: `${viewer.name} initiated a cooperative decision poll: "${title}". ${modeNotice}`,
              relatedId: poll.id,
            });
          });

        appendAuditLog(draft, {
          actor: viewer,
          action: 'DECISION_POLL_CREATED',
          resourceType: 'vote',
          resourceId: poll.id,
          summary: `${viewer.name} initiated ${ballotMode} decision poll "${title}" with ${poll.options.length} options`,
          payload: {
            pollId: poll.id,
            category,
            ballotMode,
            visibilityAudience,
            voterAudience,
            options: rawOptions,
          },
        });
        latestState = draft;
        return draft;
      });

      broadcastRealtimeEvent('poll:updated', { pollId: poll.id });
      broadcastRealtimeEvent('notification:created', { type: 'decision_vote_requested' });
      broadcastRealtimeEvent('audit:updated', {
        action: 'DECISION_POLL_CREATED',
        resourceType: 'vote',
        resourceId: poll.id,
      });

      res
        .status(201)
        .json({ poll: hydrateDecisionPollForViewer(poll, viewer, latestState ?? undefined) });
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_VISIBILITY_MEMBERS') {
        res.status(400).json({ error: 'Selected viewers must be active cooperative members.' });
        return;
      }
      if (err instanceof Error && err.message === 'INVALID_VOTER_MEMBERS') {
        res.status(400).json({ error: 'Selected voters must be active cooperative members.' });
        return;
      }
      console.error('Create poll error:', err);
      res.status(500).json({ error: 'Failed to create decision poll.' });
    }
  }
);

apiRouter.post('/polls/:id/vote', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    if (viewer.role === 'admin') {
      res.status(403).json({
        error: 'Administrator accounts inspect audit ballots only and do not cast member votes.',
      });
      return;
    }

    const optionId = String(req.body?.optionId || '').trim();
    const comment = String(req.body?.comment || '').trim().slice(0, 500);
    if (!optionId) {
      res.status(400).json({ error: 'Select a valid voting option.' });
      return;
    }

    let updatedPoll: DecisionPoll | null = null;
    let latestState: DatabaseState | null = null;
    await updateDatabaseState((draft) => {
      draft.decisionPolls = Array.isArray(draft.decisionPolls) ? draft.decisionPolls : [];
      const poll = draft.decisionPolls.find((p) => p.id === id);
      if (!poll) return draft;
      if (!canUserViewPoll(poll, draft, viewer)) {
        return draft;
      }
      if (!canUserVoteOnPoll(poll, draft, viewer)) {
        throw new Error('NOT_ELIGIBLE_TO_VOTE');
      }
      if (poll.status !== 'open' || poll.voteResultRevealed) {
        throw new Error('POLL_CLOSED');
      }
      if (!poll.options.some((o) => o.id === optionId)) {
        throw new Error('INVALID_OPTION');
      }
      if (poll.votes.some((v) => v.voterId === viewer.id)) {
        throw new Error('ALREADY_VOTED');
      }

      const castAt = new Date().toISOString();
      poll.votes.push({
        voterId: viewer.id,
        voterName: viewer.name,
        voterRole: viewer.role,
        optionId,
        comment: comment || undefined,
        castAt,
        signatureHash: computeSha256Hash({
          pollId: poll.id,
          voterId: viewer.id,
          optionId,
          castAt,
        }),
      });
      updatedPoll = poll;
      latestState = draft;

      const isOpenBallot = poll.ballotMode === 'open';
      appendAuditLog(draft, {
        actor: viewer,
        action: 'DECISION_POLL_VOTE_CAST',
        resourceType: 'vote',
        resourceId: poll.id,
        summary: isOpenBallot
          ? `${viewer.name} cast an open ballot on decision poll "${poll.title}" (${poll.votes.length} total ballots)`
          : `An anonymized verified ballot was cast on decision poll "${poll.title}" (${poll.votes.length} total ballots)`,
        payload: {
          pollId: poll.id,
          ballotMode: isOpenBallot ? 'open' : 'secret',
          optionId,
          totalVotesCast: poll.votes.length,
        },
      });
      return draft;
    });

    if (!updatedPoll) {
      res.status(404).json({ error: 'Decision poll not found.' });
      return;
    }

    broadcastRealtimeEvent('poll:updated', { pollId: id });
    broadcastRealtimeEvent('audit:updated', {
      action: 'DECISION_POLL_VOTE_CAST',
      resourceType: 'vote',
      resourceId: id,
    });
    res.json({
      poll: hydrateDecisionPollForViewer(updatedPoll, viewer, latestState ?? undefined),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'NOT_ELIGIBLE_TO_VOTE') {
      res.status(403).json({
        error: 'You are not eligible to vote on this poll.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'POLL_CLOSED') {
      res.status(409).json({ error: 'Voting has closed for this decision poll.' });
      return;
    }
    if (err instanceof Error && err.message === 'INVALID_OPTION') {
      res.status(400).json({ error: 'Selected option does not exist in this poll.' });
      return;
    }
    if (err instanceof Error && err.message === 'ALREADY_VOTED') {
      res.status(409).json({ error: 'You have already cast your ballot on this poll.' });
      return;
    }
    console.error('Cast decision vote error:', err);
    res.status(500).json({ error: 'Failed to cast vote.' });
  }
});

apiRouter.post(
  '/polls/:id/reveal',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      let updatedPoll: DecisionPoll | null = null;
      let latestState: DatabaseState | null = null;

      await updateDatabaseState((draft) => {
        draft.decisionPolls = Array.isArray(draft.decisionPolls) ? draft.decisionPolls : [];
        const poll = draft.decisionPolls.find((p) => p.id === id);
        if (!poll) return draft;
        if (!canUserViewPoll(poll, draft, viewer)) {
          return draft;
        }
        if (poll.voteResultRevealed) {
          throw new Error('ALREADY_REVEALED');
        }

        const now = new Date().toISOString();
        poll.status = 'closed';
        poll.voteResultRevealed = true;
        poll.revealedAt = now;
        poll.revealedByName = viewer.name;
        updatedPoll = poll;
        latestState = draft;

        const summaryLines = poll.options
          .map((o) => `${o.label}: ${poll.votes.filter((v) => v.optionId === o.id).length}`)
          .join(' · ');

        draft.users
          .filter(
            (u) =>
              u.status === 'active' &&
              !isAdminOnlyUser(u) &&
              shouldNotifyMemberForPoll(poll, draft, u)
          )
          .forEach((member) => {
            queueEmailNotification(draft, {
              type: 'decision_vote_requested',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Poll Results Revealed: ${poll.title}`,
              body: `${viewer.name} closed voting and revealed the outcome of "${poll.title}": ${summaryLines}. Open Opinion Ballot to inspect results.`,
              relatedId: poll.id,
            });
          });

        appendAuditLog(draft, {
          actor: viewer,
          action: 'DECISION_POLL_REVEALED',
          resourceType: 'vote',
          resourceId: poll.id,
          summary: `${viewer.name} closed and revealed decision poll "${poll.title}" (${poll.votes.length} ballots)`,
          payload: { pollId: poll.id, totalVotesCast: poll.votes.length },
        });
        return draft;
      });

      if (!updatedPoll) {
        res.status(404).json({ error: 'Decision poll not found.' });
        return;
      }

      broadcastRealtimeEvent('poll:updated', { pollId: id });
      broadcastRealtimeEvent('notification:created', { type: 'decision_vote_requested' });
      res.json({
        poll: hydrateDecisionPollForViewer(updatedPoll, viewer, latestState ?? undefined),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_REVEALED') {
        res.status(409).json({ error: 'Results have already been revealed for this poll.' });
        return;
      }
      console.error('Reveal poll error:', err);
      res.status(500).json({ error: 'Failed to reveal poll results.' });
    }
  }
);

apiRouter.get('/meetings', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    maybeTriggerMeetingReminderSweep(state);
    const viewer = req.authUser!;
    const access = getMemberCommitteeAccess(state, viewer.id);
    const viewFlags = {
      isAdmin: viewer.role === 'admin',
      isShuraMember: access.isShuraMember,
      isAccountsMember: access.isAccountsMember,
    };
    const toSortKey = (val: unknown): number => {
      if (val instanceof Date && Number.isFinite(val.getTime())) return val.getTime();
      const parsed = Date.parse(String(val ?? ''));
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const meetings = [...(state.meetings || [])]
      .filter((m) => canUserViewMeeting(m, viewer.id, viewFlags))
      .sort((a, b) => {
        const diff = toSortKey(b.scheduledFor) - toSortKey(a.scheduledFor);
        if (diff !== 0) return diff;
        return String(b.scheduledFor || '').localeCompare(String(a.scheduledFor || ''));
      });
    res.json({ meetings });
  } catch (err) {
    console.error('Load meetings error:', err);
    res.status(500).json({ error: 'Failed to load scheduled meetings.' });
  }
});

apiRouter.post(
  '/meetings',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const title = String(req.body?.title || '').trim().slice(0, 160);
      const agenda = String(req.body?.agenda || '').trim().slice(0, 4000);
      const scheduledFor = String(req.body?.scheduledFor || '').trim();
      const platform = stripCrlf(req.body?.platform, 80);
      const platformLink = stripCrlf(req.body?.platformLink || req.body?.locationOrLink, 480);
      const locationOrLink = platformLink || stripCrlf(req.body?.locationOrLink, 480);

      const stateForAuth = await loadDatabaseState();
      const effectiveAccess = getEffectiveMemberCommitteeAccess(stateForAuth, viewer);
      const roleFlags = {
        isAdmin: viewer.role === 'admin',
        isShuraMember: effectiveAccess.isShuraMember,
        isAccountsMember: effectiveAccess.isAccountsMember,
      };
      const allowedAudiences = getAllowedMeetingAudiences(roleFlags);
      if (allowedAudiences.length === 0) {
        res.status(403).json({
          error: 'Only admin, Shura members, and Accounts Committee members can schedule meetings.',
        });
        return;
      }

      const rawAudience =
        typeof req.body?.audience === 'string' && req.body.audience.trim()
          ? req.body.audience.trim()
          : getDefaultMeetingAudience(roleFlags);
      if (rawAudience === 'selected_members') {
        res.status(400).json({
          error: 'Custom member selection is not allowed when scheduling meetings.',
        });
        return;
      }
      if (Array.isArray(req.body?.audienceMemberIds) && req.body.audienceMemberIds.length > 0) {
        res.status(400).json({
          error: 'Custom member selection is not allowed when scheduling meetings.',
        });
        return;
      }
      const validAudiences: readonly MeetingAudience[] = [
        'all_members',
        'shura_committee',
        'accounts_committee',
        'accounts_and_shura',
      ];
      if (!validAudiences.includes(rawAudience as MeetingAudience)) {
        res.status(400).json({ error: 'Invalid meeting audience.' });
        return;
      }
      const audience = rawAudience as MeetingAudience;
      if (!isMeetingAudienceAllowed(audience, roleFlags)) {
        const message =
          roleFlags.isAccountsMember && !roleFlags.isShuraMember
            ? 'Accounts Committee can only mention Accounts Committee or Accounts & Shura.'
            : roleFlags.isShuraMember && !roleFlags.isAccountsMember
              ? 'Shura members can only mention All Members, Shura Committee, or Shura & Accounts.'
              : 'You do not have permission to mention this meeting audience.';
        res.status(403).json({ error: message });
        return;
      }

      if (/^(javascript|data|vbscript|file):/i.test(locationOrLink)) {
        res.status(400).json({ error: 'Meeting link uses an unsupported URL scheme.' });
        return;
      }
      if (!title || !scheduledFor || !locationOrLink) {
        res.status(400).json({
          error:
            'Meeting title, date/time, and platform link (or location) are required.',
        });
        return;
      }
      const parsedScheduledMs = Date.parse(scheduledFor);
      if (Number.isNaN(parsedScheduledMs)) {
        res.status(400).json({ error: 'Meeting date/time is invalid.' });
        return;
      }
      const normalizedScheduledFor = new Date(parsedScheduledMs).toISOString();

      const rawAgendaPdfUrl = String(req.body?.agendaPdfUrl || '').trim();
      const rawAgendaPdfName = String(req.body?.agendaPdfName || '').trim();
      const rawAgendaPdfFileId = stripCrlf(req.body?.agendaPdfFileId || '', 120);
      let agendaPdfUrl: string | undefined;
      let agendaPdfName: string | undefined;
      let agendaPdfFileId: string | undefined;

      if (rawAgendaPdfUrl) {
        const imagekitCfg = getImageKitConfig();
        const isTrustedImageKit = isImageKitUrl(rawAgendaPdfUrl, imagekitCfg?.urlEndpoint);
        const isTrustedLocalPdf = /^\/api\/uploads\/[a-zA-Z0-9._-]+\.pdf$/i.test(rawAgendaPdfUrl);
        if (!isSafeUploadedUrl(rawAgendaPdfUrl) || (!isTrustedImageKit && !isTrustedLocalPdf)) {
          res.status(400).json({
            error: 'Agenda PDF URL must come from ImageKit.io or cooperative storage.',
          });
          return;
        }
        const safeUrlBasename = path.basename(rawAgendaPdfUrl.split('?')[0]);
        const safeDisplayName = path
          .basename(stripCrlf(rawAgendaPdfName || safeUrlBasename || 'meeting-agenda.pdf', 180))
          .replace(/[<>:"/\\|?*]/g, '_')
          .trim();
        if (!/\.pdf$/i.test(safeUrlBasename) && !/\.pdf$/i.test(safeDisplayName)) {
          res.status(400).json({
            error: 'Agenda attachment must be a PDF document.',
          });
          return;
        }
        agendaPdfUrl = rawAgendaPdfUrl;
        agendaPdfName = safeDisplayName || 'meeting-agenda.pdf';
        if (rawAgendaPdfFileId) {
          agendaPdfFileId = rawAgendaPdfFileId;
        }
      }

      const rawMinutesAssigneeId =
        typeof req.body?.minutesAssigneeId === 'string'
          ? req.body.minutesAssigneeId.trim()
          : '';

      const meeting: CoopMeeting = {
        id: `mtg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        agenda: agenda || 'Regular cooperative treasury & member review session.',
        ...(agendaPdfUrl ? { agendaPdfUrl } : {}),
        ...(agendaPdfName ? { agendaPdfName } : {}),
        ...(agendaPdfFileId ? { agendaPdfFileId } : {}),
        scheduledFor: normalizedScheduledFor,
        locationOrLink,
        ...(platform ? { platform } : {}),
        ...(platformLink ? { platformLink } : {}),
        audience,
        status: 'scheduled',
        createdById: viewer.id,
        createdByName: viewer.name,
        createdAt: new Date().toISOString(),
        rsvps: [],
        minutesEntries: [],
        attendedMemberIds: [],
      };

      await updateDatabaseState((draft) => {
        if (rawMinutesAssigneeId) {
          const assignee = (draft.users || []).find(
            (u) => u.id === rawMinutesAssigneeId && u.status === 'active'
          );
          if (assignee) {
            meeting.minutesAssigneeId = assignee.id;
            meeting.minutesAssigneeName = assignee.name;
          }
        }
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        draft.meetings.unshift(meeting);

        const audienceLabel = getMeetingAudienceLabel(audience);
        const recipients = resolveMeetingRecipients(draft, meeting, viewer.id);

        const whenLabel = normalizedScheduledFor;
        const whereLabel = [platform, platformLink || locationOrLink].filter(Boolean).join(' · ');
        const agendaPdfLine = meeting.agendaPdfUrl
          ? `\nAgenda PDF: ${meeting.agendaPdfUrl}`
          : '';
        recipients.forEach((member) => {
          queueEmailNotification(draft, {
            type: 'meeting_scheduled',
            recipientEmail: member.email,
            recipientName: member.name,
            recipientUserId: member.id,
            subject: `Meeting scheduled: ${title}`,
            body: `Assalamu Alaikum ${member.name},\n\n${viewer.name} scheduled a meeting for ${audienceLabel}.\n\nTitle: ${title}\nWhen: ${whenLabel}\nPlatform: ${whereLabel}\nAgenda: ${meeting.agenda}${agendaPdfLine}\n\nPlease open Meetings to RSVP (InshaAllah join, busy, reschedule request, or other).`,
            relatedId: meeting.id,
          });
        });

        appendAuditLog(draft, {
          actor: viewer,
          action: 'MEETING_SCHEDULED',
          resourceType: 'notification',
          resourceId: meeting.id,
          summary: `${viewer.name} scheduled ${audienceLabel.toLowerCase()} meeting "${title}" for ${normalizedScheduledFor}`,
          payload: {
            meetingId: meeting.id,
            title,
            scheduledFor: normalizedScheduledFor,
            platform,
            platformLink: platformLink || locationOrLink,
            audience,
            agendaPdfName: meeting.agendaPdfName || undefined,
            recipientCount: recipients.length,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('meeting:scheduled', {
        meetingId: meeting.id,
        audience,
        senderId: viewer.id,
      });
      broadcastRealtimeEvent('notification:created', {
        type: 'meeting_scheduled',
        audience,
        senderId: viewer.id,
      });
      res.status(201).json({ meeting });
    } catch (err) {
      console.error('Schedule meeting error:', err);
      res.status(500).json({ error: 'Failed to schedule cooperative meeting.' });
    }
  }
);


apiRouter.post('/meetings/:id/rsvp', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { id } = req.params;
    const viewer = req.authUser!;
    if (viewer.status !== 'active') {
      res.status(403).json({ error: 'Only active members can respond to meeting invitations.' });
      return;
    }

    const rawDecision = String(req.body?.decision || '').trim();
    const decision =
      rawDecision === 'will_join' ||
      rawDecision === 'busy_respect' ||
      rawDecision === 'request_reschedule' ||
      rawDecision === 'other'
        ? (rawDecision as import('../types/cooperative.ts').MeetingRsvpDecision)
        : null;
    const note = String(req.body?.note || '').trim().slice(0, 500);

    if (!decision) {
      res.status(400).json({
        error:
          'RSVP decision must be will_join, busy_respect, request_reschedule, or other.',
      });
      return;
    }
    if (decision === 'other' && !note) {
      res.status(400).json({ error: 'Please add a short note for "Other" responses.' });
      return;
    }
    if (decision === 'request_reschedule' && !note) {
      res.status(400).json({
        error: 'Please share why a reschedule is important to you.',
      });
      return;
    }

    let updated: import('../types/cooperative.ts').CoopMeeting | null = null;
    let createdRequest: import('../types/cooperative.ts').MeetingRescheduleRequest | null = null;
    const schedulerEmails: Array<{ to: string; subject: string; text: string }> = [];

    await updateDatabaseState((draft) => {
      draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
      const meeting = draft.meetings.find((m) => m.id === id);
      if (!meeting) return draft;
      if (meeting.status !== 'scheduled') {
        throw new Error('MEETING_NOT_OPEN');
      }

      const access = getMemberCommitteeAccess(draft, viewer.id);
      const canSee = canUserViewMeeting(meeting, viewer.id, {
        isAdmin: viewer.role === 'admin',
        isShuraMember: access.isShuraMember,
        isAccountsMember: access.isAccountsMember,
      });
      if (!canSee) {
        throw new Error('MEETING_FORBIDDEN');
      }

      const nowIso = new Date().toISOString();
      const entry = {
        memberId: viewer.id,
        memberName: viewer.name,
        memberCode: viewer.memberCode || '',
        decision,
        ...(note ? { note } : {}),
        respondedAt: nowIso,
      };
      const existing = Array.isArray(meeting.rsvps) ? meeting.rsvps : [];
      const idxExisting = existing.findIndex((r) => r.memberId === viewer.id);
      if (idxExisting >= 0) existing[idxExisting] = entry;
      else existing.push(entry);
      meeting.rsvps = existing;

      if (decision === 'request_reschedule') {
        const requests = Array.isArray(meeting.rescheduleRequests)
          ? meeting.rescheduleRequests
          : [];
        const existingPending = requests.find(
          (r) => r.requesterId === viewer.id && r.status === 'pending'
        );
        if (existingPending) {
          existingPending.reason = note;
          existingPending.originalScheduledFor = meeting.scheduledFor;
          existingPending.requestedAt = nowIso;
          createdRequest = existingPending;
        } else {
          const newReq: import('../types/cooperative.ts').MeetingRescheduleRequest = {
            id: `rsch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            meetingId: meeting.id,
            requesterId: viewer.id,
            requesterName: viewer.name,
            requesterCode: viewer.memberCode || '',
            reason: note,
            originalScheduledFor: meeting.scheduledFor,
            status: 'pending',
            requestedAt: nowIso,
          };
          requests.unshift(newReq);
          createdRequest = newReq;
        }
        meeting.rescheduleRequests = requests;

        // Immediately notify the meeting scheduler (fallback to active admins if missing/inactive)
        const activeUsers = (draft.users || []).filter((u) => u.status === 'active');
        const scheduler = activeUsers.find((u) => u.id === meeting.createdById);
        const recipients = scheduler
          ? [scheduler]
          : activeUsers.filter((u) => u.role === 'admin');
        const fundName = draft.fundConfig?.fundName || 'Amanah Cooperative';
        const subject = `Reschedule request: ${meeting.title}`;

        for (const recipient of recipients) {
          const bodyText =
            `Assalamu Alaikum ${recipient.name},\n\n` +
            `${viewer.name} (${viewer.memberCode || 'Member'}) requested to reschedule your meeting.\n\n` +
            `Meeting: ${meeting.title}\n` +
            `Current Time: ${meeting.scheduledFor}\n` +
            `Note: ${note}\n\n` +
            `Please open your Committee Desk or Meetings page to reschedule or mark "Sorry, it's not possible".`;

          queueEmailNotification(draft, {
            type: 'meeting_scheduled',
            recipientEmail: recipient.email,
            recipientName: recipient.name,
            recipientUserId: recipient.id,
            subject,
            body: bodyText,
            relatedId: meeting.id,
          });
          if (recipient.email) {
            schedulerEmails.push({
              to: recipient.email,
              subject: `[${fundName}] ${subject}`,
              text: bodyText,
            });
          }
        }
      }

      updated = meeting;

      appendAuditLog(draft, {
        actor: viewer,
        action: decision === 'request_reschedule' ? 'MEETING_RESCHEDULE_REQUESTED' : 'MEETING_RSVP',
        resourceType: 'notification',
        resourceId: meeting.id,
        summary: `${viewer.name} RSVP'd "${decision}" for meeting "${meeting.title}"`,
        payload: {
          meetingId: meeting.id,
          decision,
          note: note || undefined,
          ...(createdRequest ? { rescheduleRequestId: createdRequest.id } : {}),
        },
      });
      return draft;
    });

    if (!updated) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }

    broadcastRealtimeEvent('meeting:updated', {
      meetingId: id,
      ...(createdRequest ? { rescheduleRequested: true } : {}),
    });
    if (schedulerEmails.length > 0) {
      broadcastRealtimeEvent('notification:created', {
        type: 'meeting_scheduled',
        rescheduleRequest: true,
        senderId: viewer.id,
      });
      void Promise.allSettled(
        schedulerEmails.map((email) =>
          sendEmail({
            to: email.to,
            subject: email.subject,
            text: email.text,
            category: 'general',
          })
        )
      ).catch((err) => {
        console.warn('[MeetingReschedule] Scheduler email dispatch error:', err);
      });
    }

    res.json({ meeting: updated, rescheduleRequest: createdRequest });
  } catch (err) {
    if (err instanceof Error && err.message === 'MEETING_NOT_OPEN') {
      res.status(409).json({ error: 'This meeting is no longer open for RSVPs.' });
      return;
    }
    if (err instanceof Error && err.message === 'MEETING_FORBIDDEN') {
      res.status(403).json({ error: 'You are not on the invitation list for this meeting.' });
      return;
    }
    console.error('Meeting RSVP error:', err);
    res.status(500).json({ error: 'Failed to record meeting RSVP.' });
  }
});

apiRouter.post(
  '/meetings/:id/reschedule-requests/:requestId/respond',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id, requestId } = req.params;
      const viewer = req.authUser!;
      const rawAction = String(req.body?.action || '').trim();
      const action = rawAction === 'reschedule' || rawAction === 'decline' ? rawAction : null;
      const resolutionNote = String(req.body?.resolutionNote || '').trim().slice(0, 500);
      const rawNewScheduledFor = String(req.body?.newScheduledFor || '').trim();

      if (!action) {
        res.status(400).json({ error: 'Action must be "reschedule" or "decline".' });
        return;
      }

      let normalizedNewScheduledFor: string | undefined;
      if (action === 'reschedule') {
        const parsedMs = Date.parse(rawNewScheduledFor);
        if (!rawNewScheduledFor || Number.isNaN(parsedMs)) {
          res.status(400).json({ error: 'Please provide a valid new date and time.' });
          return;
        }
        normalizedNewScheduledFor = new Date(parsedMs).toISOString();
      }

      let foundMeeting = false;
      let foundRequest = false;
      let forbidden = false;
      let updatedMeeting: CoopMeeting | null = null;
      let updatedRequest: import('../types/cooperative.ts').MeetingRescheduleRequest | null = null;
      let notifiedCount = 0;
      const outgoingEmails: Array<{ to: string; subject: string; text: string }> = [];

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const meeting = draft.meetings.find((m) => m.id === id);
        if (!meeting) return draft;
        foundMeeting = true;

        const isAdminActor = viewer.role === 'admin';
        const isScheduler = meeting.createdById === viewer.id;
        if (!isAdminActor && !isScheduler) {
          forbidden = true;
          return draft;
        }

        const requests = Array.isArray(meeting.rescheduleRequests)
          ? meeting.rescheduleRequests
          : [];
        const targetReq = requests.find((r) => r.id === requestId);
        if (!targetReq) return draft;
        foundRequest = true;

        const nowIso = new Date().toISOString();
        const fundName = draft.fundConfig?.fundName || 'Amanah Cooperative';

        if (action === 'reschedule' && normalizedNewScheduledFor) {
          const previousScheduledFor = meeting.scheduledFor;
          meeting.scheduledFor = normalizedNewScheduledFor;
          if (normalizedNewScheduledFor !== previousScheduledFor) {
            delete meeting.reminder30SentAt;
            delete meeting.reminder30ForScheduledFor;
          }

          const finalNote =
            resolutionNote ||
            `Rescheduled in response to ${targetReq.requesterName}'s request.`;
          for (const r of requests) {
            if (r.id === targetReq.id || r.status === 'pending') {
              r.status = 'rescheduled';
              r.resolvedAt = nowIso;
              r.resolvedById = viewer.id;
              r.resolvedByName = viewer.name;
              r.newScheduledFor = normalizedNewScheduledFor;
              r.resolutionNote =
                r.id === targetReq.id
                  ? finalNote
                  : `Meeting rescheduled to ${normalizedNewScheduledFor}.`;
            }
          }
          meeting.rescheduleRequests = requests;
          updatedRequest = targetReq;

          const recipients = resolveMeetingRecipients(draft, meeting, viewer.id);
          const whereLabel = [meeting.platform, meeting.platformLink || meeting.locationOrLink]
            .filter(Boolean)
            .join(' · ');
          const subject = `Meeting rescheduled: ${meeting.title}`;
          for (const member of recipients) {
            const bodyText =
              `Assalamu Alaikum ${member.name},\n\n` +
              `${viewer.name} rescheduled "${meeting.title}".\n\n` +
              `New Time: ${normalizedNewScheduledFor}\n` +
              `Platform: ${whereLabel}\n` +
              (resolutionNote ? `Host Note: ${resolutionNote}\n` : '') +
              `\nPlease open Meetings to review the updated schedule and confirm your RSVP.`;

            queueEmailNotification(draft, {
              type: 'meeting_scheduled',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject,
              body: bodyText,
              relatedId: meeting.id,
            });
            if (member.email) {
              outgoingEmails.push({
                to: member.email,
                subject: `[${fundName}] ${subject}`,
                text: bodyText,
              });
            }
          }
          notifiedCount = recipients.length;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'MEETING_RESCHEDULE_APPROVED',
            resourceType: 'notification',
            resourceId: meeting.id,
            summary: `${viewer.name} rescheduled "${meeting.title}" to ${normalizedNewScheduledFor} (request by ${targetReq.requesterName})`,
            payload: {
              meetingId: meeting.id,
              requestId: targetReq.id,
              previousScheduledFor,
              newScheduledFor: normalizedNewScheduledFor,
              resolutionNote: resolutionNote || undefined,
              notifiedCount,
            },
          });
        } else {
          const finalNote =
            resolutionNote || "Sorry, it's not possible to reschedule this meeting.";
          targetReq.status = 'declined';
          targetReq.resolvedAt = nowIso;
          targetReq.resolvedById = viewer.id;
          targetReq.resolvedByName = viewer.name;
          targetReq.resolutionNote = finalNote;
          meeting.rescheduleRequests = requests;
          updatedRequest = targetReq;

          const requester = (draft.users || []).find(
            (u) => u.id === targetReq.requesterId && u.status === 'active'
          );
          if (requester) {
            const subject = `Reschedule update: ${meeting.title}`;
            const bodyText =
              `Assalamu Alaikum ${requester.name},\n\n` +
              `Regarding your reschedule request for "${meeting.title}" (${meeting.scheduledFor}):\n\n` +
              `Host Response: ${finalNote}\n\n` +
              `Please open Meetings for full schedule details.`;

            queueEmailNotification(draft, {
              type: 'meeting_scheduled',
              recipientEmail: requester.email,
              recipientName: requester.name,
              recipientUserId: requester.id,
              subject,
              body: bodyText,
              relatedId: meeting.id,
            });
            if (requester.email) {
              outgoingEmails.push({
                to: requester.email,
                subject: `[${fundName}] ${subject}`,
                text: bodyText,
              });
            }
            notifiedCount = 1;
          }

          appendAuditLog(draft, {
            actor: viewer,
            action: 'MEETING_RESCHEDULE_DECLINED',
            resourceType: 'notification',
            resourceId: meeting.id,
            summary: `${viewer.name} declined reschedule request by ${targetReq.requesterName} for "${meeting.title}"`,
            payload: {
              meetingId: meeting.id,
              requestId: targetReq.id,
              resolutionNote: finalNote,
            },
          });
        }

        updatedMeeting = meeting;
        return draft;
      });

      if (!foundMeeting) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({
          error: 'Only the meeting scheduler or an admin can respond to reschedule requests.',
        });
        return;
      }
      if (!foundRequest) {
        res.status(404).json({ error: 'Reschedule request not found.' });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', { meetingId: id });
      if (notifiedCount > 0) {
        broadcastRealtimeEvent('notification:created', {
          type: 'meeting_scheduled',
          senderId: viewer.id,
        });
      }
      if (outgoingEmails.length > 0) {
        void Promise.allSettled(
          outgoingEmails.map((email) =>
            sendEmail({
              to: email.to,
              subject: email.subject,
              text: email.text,
              category: 'general',
            })
          )
        ).catch((err) => {
          console.warn('[MeetingReschedule] Response email dispatch error:', err);
        });
      }

      res.json({
        meeting: updatedMeeting,
        request: updatedRequest,
        notifiedCount,
      });
    } catch (err) {
      console.error('Respond meeting reschedule error:', err);
      res.status(500).json({ error: 'Failed to respond to reschedule request.' });
    }
  }
);

apiRouter.patch(
  '/meetings/:id',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const notifyMembers = Boolean(req.body?.notifyMembers);

      const stateForAuth = await loadDatabaseState();
      const effectiveAccess = getEffectiveMemberCommitteeAccess(stateForAuth, viewer);
      const roleFlags = {
        isAdmin: viewer.role === 'admin',
        isShuraMember: effectiveAccess.isShuraMember,
        isAccountsMember: effectiveAccess.isAccountsMember,
      };

      const rawTitle = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 160) : undefined;
      const rawAgenda = req.body?.agenda !== undefined ? String(req.body.agenda).trim().slice(0, 4000) : undefined;
      const rawScheduledFor =
        req.body?.scheduledFor !== undefined ? String(req.body.scheduledFor).trim() : undefined;
      const rawPlatform =
        req.body?.platform !== undefined ? stripCrlf(req.body.platform, 80) : undefined;
      const hasPlatformLink =
        req.body?.platformLink !== undefined || req.body?.locationOrLink !== undefined;
      const rawPlatformLink = hasPlatformLink
        ? stripCrlf(req.body?.platformLink ?? req.body?.locationOrLink, 480)
        : undefined;

      if (rawTitle !== undefined && !rawTitle) {
        res.status(400).json({ error: 'Meeting title cannot be empty.' });
        return;
      }
      if (rawPlatformLink !== undefined) {
        if (!rawPlatformLink) {
          res.status(400).json({ error: 'Meeting link or venue cannot be empty.' });
          return;
        }
        if (/^(javascript|data|vbscript|file):/i.test(rawPlatformLink)) {
          res.status(400).json({ error: 'Meeting link uses an unsupported URL scheme.' });
          return;
        }
      }

      let normalizedScheduledFor: string | undefined;
      if (rawScheduledFor !== undefined) {
        const parsedMs = Date.parse(rawScheduledFor);
        if (!rawScheduledFor || Number.isNaN(parsedMs)) {
          res.status(400).json({ error: 'Meeting date/time is invalid.' });
          return;
        }
        normalizedScheduledFor = new Date(parsedMs).toISOString();
      }

      const validAudiences: readonly MeetingAudience[] = [
        'all_members',
        'shura_committee',
        'accounts_committee',
        'accounts_and_shura',
      ];
      const rawAudience =
        typeof req.body?.audience === 'string' && req.body.audience.trim()
          ? req.body.audience.trim()
          : undefined;
      if (rawAudience !== undefined) {
        if (!validAudiences.includes(rawAudience as MeetingAudience)) {
          res.status(400).json({ error: 'Invalid meeting audience.' });
          return;
        }
        if (!roleFlags.isAdmin && !isMeetingAudienceAllowed(rawAudience as MeetingAudience, roleFlags)) {
          res.status(403).json({
            error: 'You do not have permission to mention this meeting audience.',
          });
          return;
        }
      }

      const clearAgendaPdf = Boolean(req.body?.clearAgendaPdf);
      const rawAgendaPdfUrl =
        req.body?.agendaPdfUrl !== undefined ? String(req.body.agendaPdfUrl || '').trim() : undefined;
      const rawAgendaPdfName =
        req.body?.agendaPdfName !== undefined ? String(req.body.agendaPdfName || '').trim() : undefined;
      const rawAgendaPdfFileId =
        req.body?.agendaPdfFileId !== undefined
          ? stripCrlf(req.body.agendaPdfFileId || '', 120)
          : undefined;

      let nextAgendaPdfUrl: string | undefined;
      let nextAgendaPdfName: string | undefined;
      let nextAgendaPdfFileId: string | undefined;
      if (!clearAgendaPdf && rawAgendaPdfUrl) {
        const imagekitCfg = getImageKitConfig();
        const isTrustedImageKit = isImageKitUrl(rawAgendaPdfUrl, imagekitCfg?.urlEndpoint);
        const isTrustedLocalPdf = /^\/api\/uploads\/[a-zA-Z0-9._-]+\.pdf$/i.test(rawAgendaPdfUrl);
        if (!isSafeUploadedUrl(rawAgendaPdfUrl) || (!isTrustedImageKit && !isTrustedLocalPdf)) {
          res.status(400).json({
            error: 'Agenda PDF URL must come from ImageKit.io or cooperative storage.',
          });
          return;
        }
        const safeUrlBasename = path.basename(rawAgendaPdfUrl.split('?')[0]);
        const safeDisplayName = path
          .basename(stripCrlf(rawAgendaPdfName || safeUrlBasename || 'meeting-agenda.pdf', 180))
          .replace(/[<>:"/\\|?*]/g, '_')
          .trim();
        if (!/\.pdf$/i.test(safeUrlBasename) && !/\.pdf$/i.test(safeDisplayName)) {
          res.status(400).json({ error: 'Agenda attachment must be a PDF document.' });
          return;
        }
        nextAgendaPdfUrl = rawAgendaPdfUrl;
        nextAgendaPdfName = safeDisplayName || 'meeting-agenda.pdf';
        if (rawAgendaPdfFileId) nextAgendaPdfFileId = rawAgendaPdfFileId;
      }

      const hasAssigneeField = req.body?.minutesAssigneeId !== undefined;
      const rawMinutesAssigneeId =
        hasAssigneeField && typeof req.body?.minutesAssigneeId === 'string'
          ? req.body.minutesAssigneeId.trim()
          : '';

      let found = false;
      let forbidden = false;
      let updated: CoopMeeting | null = null;
      let notifiedCount = 0;

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const target = draft.meetings.find((m) => m.id === id);
        if (!target) return draft;
        found = true;

        const isAdminActor = viewer.role === 'admin';
        const isScheduler = target.createdById === viewer.id;
        if (!isAdminActor && !isScheduler) {
          forbidden = true;
          return draft;
        }

        const previousScheduledFor = target.scheduledFor;
        if (rawTitle !== undefined) target.title = rawTitle;
        if (rawAgenda !== undefined) target.agenda = rawAgenda || 'Regular cooperative treasury & member review session.';
        if (normalizedScheduledFor !== undefined) {
          target.scheduledFor = normalizedScheduledFor;
          if (normalizedScheduledFor !== previousScheduledFor) {
            delete target.reminder30SentAt;
            delete target.reminder30ForScheduledFor;
          }
        }
        if (rawPlatform !== undefined) {
          if (rawPlatform) target.platform = rawPlatform;
          else delete target.platform;
        }
        if (rawPlatformLink !== undefined) {
          target.platformLink = rawPlatformLink;
          target.locationOrLink = rawPlatformLink;
        }
        if (rawAudience !== undefined) {
          target.audience = rawAudience as MeetingAudience;
          delete target.audienceMemberIds;
        }
        if (clearAgendaPdf) {
          delete target.agendaPdfUrl;
          delete target.agendaPdfName;
          delete target.agendaPdfFileId;
        } else if (nextAgendaPdfUrl) {
          target.agendaPdfUrl = nextAgendaPdfUrl;
          target.agendaPdfName = nextAgendaPdfName;
          if (nextAgendaPdfFileId) target.agendaPdfFileId = nextAgendaPdfFileId;
          else delete target.agendaPdfFileId;
        }
        if (hasAssigneeField) {
          if (!rawMinutesAssigneeId) {
            delete target.minutesAssigneeId;
            delete target.minutesAssigneeName;
          } else {
            const assignee = (draft.users || []).find(
              (u) => u.id === rawMinutesAssigneeId && u.status === 'active'
            );
            if (assignee) {
              target.minutesAssigneeId = assignee.id;
              target.minutesAssigneeName = assignee.name;
            }
          }
        }

        const effectiveAudience = target.audience || 'all_members';
        const audienceLabel = getMeetingAudienceLabel(effectiveAudience);

        if (notifyMembers) {
          const recipients = resolveMeetingRecipients(draft, target, viewer.id);
          const whereLabel = [target.platform, target.platformLink || target.locationOrLink]
            .filter(Boolean)
            .join(' · ');
          const agendaPdfLine = target.agendaPdfUrl
            ? `\nAgenda PDF: ${target.agendaPdfUrl}`
            : '';
          recipients.forEach((member) => {
            queueEmailNotification(draft, {
              type: 'meeting_scheduled',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Meeting updated: ${target.title}`,
              body: `Assalamu Alaikum ${member.name},\n\n${viewer.name} updated the scheduled meeting for ${audienceLabel}.\n\nTitle: ${target.title}\nWhen: ${target.scheduledFor}\nPlatform: ${whereLabel}\nAgenda: ${target.agenda}${agendaPdfLine}\n\nPlease open Meetings to review the updated schedule and confirm your RSVP.`,
              relatedId: target.id,
            });
          });
          notifiedCount = recipients.length;
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: 'MEETING_UPDATED',
          resourceType: 'notification',
          resourceId: target.id,
          summary: `${viewer.name} updated meeting "${target.title}"${notifyMembers ? ` and resent notifications (${notifiedCount})` : ''}`,
          payload: {
            meetingId: target.id,
            title: target.title,
            scheduledFor: target.scheduledFor,
            audience: effectiveAudience,
            notifyMembers,
            notifiedCount,
          },
        });

        updated = target;
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({ error: 'Only the meeting scheduler or an admin can edit this meeting.' });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', {
        meetingId: id,
        status: (updated as CoopMeeting | null)?.status,
      });
      if (notifyMembers && notifiedCount > 0) {
        broadcastRealtimeEvent('notification:created', {
          type: 'meeting_scheduled',
          audience: (updated as CoopMeeting | null)?.audience,
          senderId: viewer.id,
        });
      }
      res.json({ meeting: updated, notifiedCount });
    } catch (err) {
      console.error('Update meeting error:', err);
      res.status(500).json({ error: 'Failed to update meeting.' });
    }
  }
);

apiRouter.delete(
  '/meetings/:id',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      let found = false;
      let forbidden = false;

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const idx = draft.meetings.findIndex((m) => m.id === id);
        if (idx < 0) return draft;
        found = true;

        const target = draft.meetings[idx];
        const isAdminActor = viewer.role === 'admin';
        const isScheduler = target.createdById === viewer.id;
        if (!isAdminActor && !isScheduler) {
          forbidden = true;
          return draft;
        }

        draft.meetings.splice(idx, 1);

        appendAuditLog(draft, {
          actor: viewer,
          action: 'MEETING_DELETED',
          resourceType: 'notification',
          resourceId: target.id,
          summary: `${viewer.name} deleted meeting "${target.title}"`,
          payload: {
            meetingId: target.id,
            title: target.title,
            scheduledFor: target.scheduledFor,
            status: target.status,
          },
        });
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({ error: 'Only the meeting scheduler or an admin can delete this meeting.' });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', { meetingId: id, deleted: true });
      res.json({ ok: true, deletedId: id });
    } catch (err) {
      console.error('Delete meeting error:', err);
      res.status(500).json({ error: 'Failed to delete meeting.' });
    }
  }
);

apiRouter.patch(
  '/meetings/:id/status',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const status = req.body?.status;
      const notifyMembers = Boolean(req.body?.notifyMembers);
      if (!['scheduled', 'completed', 'cancelled'].includes(status)) {
        res.status(400).json({ error: 'Invalid meeting status.' });
        return;
      }

      let found = false;
      let forbidden = false;
      let updated: CoopMeeting | null = null;
      let notifiedCount = 0;

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const target = draft.meetings.find((m) => m.id === id);
        if (!target) return draft;
        found = true;

        const isAdminActor = viewer.role === 'admin';
        const isScheduler = target.createdById === viewer.id;
        if (!isAdminActor && !isScheduler) {
          forbidden = true;
          return draft;
        }

        const previousStatus = target.status;
        target.status = status;
        if (status === 'completed' && !target.completedAt) {
          target.completedAt = new Date().toISOString();
        }
        if (status === 'scheduled') {
          delete target.completedAt;
          if (previousStatus !== 'scheduled') {
            delete target.reminder30SentAt;
            delete target.reminder30ForScheduledFor;
          }
        }

        if (notifyMembers) {
          const recipients = resolveMeetingRecipients(draft, target, viewer.id);

          const whereLabel = [target.platform, target.platformLink || target.locationOrLink]
            .filter(Boolean)
            .join(' · ');
          const subject =
            status === 'cancelled'
              ? `Meeting cancelled: ${target.title}`
              : status === 'completed'
                ? `Meeting completed: ${target.title}`
                : `Meeting rescheduled / reopened: ${target.title}`;
          const messageBody = (memberName: string) =>
            status === 'cancelled'
              ? `Assalamu Alaikum ${memberName},\n\n${viewer.name} cancelled the following scheduled meeting.\n\nTitle: ${target.title}\nOriginal Time: ${target.scheduledFor}\nPlatform: ${whereLabel}\n\nPlease check Meetings for any future updates.`
              : `Assalamu Alaikum ${memberName},\n\n${viewer.name} updated the status of "${target.title}" to ${status}.\n\nWhen: ${target.scheduledFor}\nPlatform: ${whereLabel}\n\nPlease open Meetings for details.`;

          recipients.forEach((member) => {
            queueEmailNotification(draft, {
              type: 'meeting_scheduled',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject,
              body: messageBody(member.name),
              relatedId: target.id,
            });
          });
          notifiedCount = recipients.length;
        }

        appendAuditLog(draft, {
          actor: viewer,
          action: status === 'cancelled' ? 'MEETING_CANCELLED' : 'MEETING_STATUS_UPDATED',
          resourceType: 'notification',
          resourceId: target.id,
          summary: `${viewer.name} marked meeting "${target.title}" as ${status}${notifyMembers ? ` and notified ${notifiedCount} member(s)` : ''}`,
          payload: { meetingId: target.id, status, notifyMembers, notifiedCount },
        });

        updated = target;
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({
          error: 'Only the meeting scheduler or an admin can update meeting status.',
        });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', { meetingId: id, status });
      if (notifyMembers && notifiedCount > 0) {
        broadcastRealtimeEvent('notification:created', {
          type: 'meeting_scheduled',
          audience: (updated as CoopMeeting | null)?.audience,
          senderId: viewer.id,
        });
      }
      res.json({ meeting: updated, notifiedCount });
    } catch (err) {
      console.error('Update meeting status error:', err);
      res.status(500).json({ error: 'Failed to update meeting status.' });
    }
  }
);

apiRouter.patch(
  '/meetings/:id/attendance',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const actor = req.authUser;
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const rawAttended = Array.isArray(req.body?.attendedMemberIds)
        ? req.body.attendedMemberIds
        : null;
      if (!rawAttended) {
        res.status(400).json({ error: 'attendedMemberIds must be an array.' });
        return;
      }

      const requestedIds = Array.from(
        new Set<string>(
          rawAttended
            .map((v: unknown) => (typeof v === 'string' ? v.trim() : ''))
            .filter(Boolean)
        )
      ).slice(0, 500);

      let found = false;
      let forbidden = false;
      let updated: CoopMeeting | null = null;

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const target = draft.meetings.find((m) => m.id === id);
        if (!target) return draft;
        found = true;

        const isScheduler = target.createdById === actor.id;
        const isAdminActor = actor.role === 'admin';
        const isMinutesAssignee = Boolean(
          target.minutesAssigneeId && target.minutesAssigneeId === actor.id
        );
        if (!isScheduler && !isAdminActor && !isMinutesAssignee) {
          forbidden = true;
          return draft;
        }

        const activeIds = new Set(
          (draft.users || []).filter((u) => u.status === 'active').map((u) => u.id)
        );
        const validIds = requestedIds.filter((uid) => activeIds.has(uid));
        target.attendedMemberIds = validIds;
        target.attendeesCount = validIds.length;
        updated = target;

        appendAuditLog(draft, {
          actor,
          action: 'MEETING_ATTENDANCE_UPDATED',
          resourceType: 'notification',
          resourceId: target.id,
          summary: `${actor.name} updated attendance (${validIds.length} members) for "${target.title}"`,
          payload: { meetingId: target.id, attendeesCount: validIds.length },
        });
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({
          error: 'Only the meeting scheduler, assigned minutes taker, or an admin can update attendance.',
        });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', { meetingId: id });
      res.json({ meeting: updated });
    } catch (err) {
      console.error('Update meeting attendance error:', err);
      res.status(500).json({ error: 'Failed to update meeting attendance.' });
    }
  }
);

apiRouter.patch(
  '/meetings/:id/minutes',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const actor = req.authUser;
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (actor.status !== 'active') {
        res.status(403).json({ error: 'Only active members can record meeting minutes.' });
        return;
      }

      const minutes = typeof req.body?.minutes === 'string' ? req.body.minutes.trim() : '';
      const keyDecisions =
        typeof req.body?.keyDecisions === 'string' ? req.body.keyDecisions.trim() : '';
      const actionItems =
        typeof req.body?.actionItems === 'string' ? req.body.actionItems.trim() : '';
      const markCompleted = Boolean(req.body?.markCompleted);
      const rawAttendees = req.body?.attendeesCount;
      const hasRawAttendedList = Array.isArray(req.body?.attendedMemberIds);
      let attendeesCount: number | undefined;

      if (rawAttendees !== undefined && rawAttendees !== null && rawAttendees !== '') {
        const parsed = Number(rawAttendees);
        if (!Number.isInteger(parsed) || parsed < 0 || parsed > 10000) {
          res.status(400).json({ error: 'Attendance count must be a valid non-negative integer.' });
          return;
        }
        attendeesCount = parsed;
      }

      if (!minutes) {
        res.status(400).json({ error: 'Meeting minutes are required.' });
        return;
      }
      if (minutes.length > 10000) {
        res.status(400).json({ error: 'Meeting minutes must be 10,000 characters or fewer.' });
        return;
      }
      if (keyDecisions.length > 4000) {
        res.status(400).json({ error: 'Key decisions must be 4,000 characters or fewer.' });
        return;
      }
      if (actionItems.length > 4000) {
        res.status(400).json({ error: 'Action items must be 4,000 characters or fewer.' });
        return;
      }

      let found = false;
      let forbidden = false;
      let cancelled = false;
      let updated: CoopMeeting | null = null;

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const target = draft.meetings.find((m) => m.id === id);
        if (!target) return draft;
        found = true;

        if (target.status === 'cancelled') {
          cancelled = true;
          return draft;
        }

        const isAdminActor = actor.role === 'admin';
        const canFinalize = canUserFinalizeMeetingMinutes(target, actor.id, isAdminActor);
        if (!canUserWriteMeetingMinutes(target, actor.id, isAdminActor)) {
          forbidden = true;
          return draft;
        }

        const nowIso = new Date().toISOString();

        // Preserve any legacy single-author minutes entry before appending a new author
        const entries: MeetingMinutesEntry[] = Array.isArray(target.minutesEntries)
          ? [...target.minutesEntries]
          : [];
        if (entries.length === 0 && target.minutes && target.minutes.trim()) {
          entries.push({
            id: `legacy-${target.id}`,
            authorId: target.minutesRecordedById || 'legacy',
            authorName: target.minutesRecordedByName || 'Meeting Recorder',
            minutes: target.minutes.trim(),
            ...(target.keyDecisions ? { keyDecisions: target.keyDecisions } : {}),
            ...(target.actionItems ? { actionItems: target.actionItems } : {}),
            recordedAt: target.minutesRecordedAt || target.createdAt,
          });
        }

        // Upsert this actor's own entry so multiple attended members each keep a named header
        const existingIdx = entries.findIndex((entry) => entry.authorId === actor.id);
        if (existingIdx >= 0) {
          entries[existingIdx] = {
            ...entries[existingIdx],
            authorName: actor.name,
            ...(actor.memberCode ? { authorCode: actor.memberCode } : {}),
            minutes,
            keyDecisions: keyDecisions || undefined,
            actionItems: actionItems || undefined,
            updatedAt: nowIso,
          };
        } else {
          entries.push({
            id: `min-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            authorId: actor.id,
            authorName: actor.name,
            ...(actor.memberCode ? { authorCode: actor.memberCode } : {}),
            minutes,
            ...(keyDecisions ? { keyDecisions } : {}),
            ...(actionItems ? { actionItems } : {}),
            recordedAt: nowIso,
          });
        }

        target.minutesEntries = entries;
        target.minutes = buildLegacyMinutesSummaryFromEntries(entries);
        // Keep top-level keyDecisions/actionItems synced with combined or latest when single
        if (entries.length === 1) {
          target.keyDecisions = entries[0].keyDecisions || undefined;
          target.actionItems = entries[0].actionItems || undefined;
        } else {
          const allDecisions = entries
            .filter((e) => e.keyDecisions && e.keyDecisions.trim())
            .map((e) => `[${e.authorName}] ${e.keyDecisions!.trim()}`)
            .join('\n');
          const allActions = entries
            .filter((e) => e.actionItems && e.actionItems.trim())
            .map((e) => `[${e.authorName}] ${e.actionItems!.trim()}`)
            .join('\n');
          target.keyDecisions = allDecisions || undefined;
          target.actionItems = allActions || undefined;
        }

        target.minutesRecordedById = actor.id;
        target.minutesRecordedByName = actor.name;
        target.minutesRecordedAt = nowIso;

        if (canFinalize) {
          if (hasRawAttendedList) {
            const activeIds = new Set(
              (draft.users || []).filter((u) => u.status === 'active').map((u) => u.id)
            );
            const cleanIds = Array.from(
              new Set<string>(
                (req.body.attendedMemberIds as unknown[])
                  .map((v) => (typeof v === 'string' ? v.trim() : ''))
                  .filter((uid) => uid && activeIds.has(uid))
              )
            ).slice(0, 500);
            target.attendedMemberIds = cleanIds;
            target.attendeesCount = attendeesCount ?? cleanIds.length;
          } else if (attendeesCount !== undefined) {
            target.attendeesCount = attendeesCount;
          }
          if (markCompleted) {
            target.status = 'completed';
            target.completedAt = target.completedAt || nowIso;
          }
        }

        appendAuditLog(draft, {
          actor,
          action: 'MEETING_MINUTES_SAVED',
          resourceType: 'notification',
          resourceId: target.id,
          summary: `${actor.name} ${existingIdx >= 0 ? 'updated' : 'added'} minutes for "${target.title}" (${entries.length} author${entries.length === 1 ? '' : 's'})`,
          payload: {
            meetingId: target.id,
            authorCount: entries.length,
            completed: target.status === 'completed',
          },
        });

        updated = target;
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (cancelled) {
        res.status(409).json({ error: 'Cannot record minutes for a cancelled meeting.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({
          error:
            'Only attended members, the assigned minutes taker, the meeting scheduler, or an admin can record meeting minutes.',
        });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', {
        meetingId: id,
        status: (updated as CoopMeeting | null)?.status,
      });
      res.json({ meeting: updated });
    } catch (err) {
      console.error('Save meeting minutes error:', err);
      res.status(500).json({ error: 'Failed to save meeting minutes.' });
    }
  }
);

apiRouter.patch(
  '/meetings/:id/minutes-assignee',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const actor = req.authUser;
      if (!actor) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const rawAssigneeId =
        typeof req.body?.minutesAssigneeId === 'string'
          ? req.body.minutesAssigneeId.trim()
          : '';

      let found = false;
      let forbidden = false;
      let invalidAssignee = false;
      let updated: CoopMeeting | null = null;

      await updateDatabaseState((draft) => {
        draft.meetings = Array.isArray(draft.meetings) ? draft.meetings : [];
        const target = draft.meetings.find((m) => m.id === id);
        if (!target) return draft;
        found = true;

        const isScheduler = target.createdById === actor.id;
        const isAdminActor = actor.role === 'admin';
        if (!isScheduler && !isAdminActor) {
          forbidden = true;
          return draft;
        }

        if (!rawAssigneeId) {
          delete target.minutesAssigneeId;
          delete target.minutesAssigneeName;
          updated = target;
          return draft;
        }

        const member = (draft.users || []).find(
          (u) => u.id === rawAssigneeId && u.status === 'active'
        );
        if (!member) {
          invalidAssignee = true;
          return draft;
        }

        target.minutesAssigneeId = member.id;
        target.minutesAssigneeName = member.name;
        updated = target;
        return draft;
      });

      if (!found) {
        res.status(404).json({ error: 'Meeting not found.' });
        return;
      }
      if (forbidden) {
        res.status(403).json({
          error: 'Only the meeting scheduler or an admin can assign a minutes taker.',
        });
        return;
      }
      if (invalidAssignee) {
        res.status(400).json({ error: 'Selected member is not active or does not exist.' });
        return;
      }

      broadcastRealtimeEvent('meeting:updated', {
        meetingId: id,
        status: (updated as CoopMeeting | null)?.status,
      });
      res.json({ meeting: updated });
    } catch (err) {
      console.error('Assign meeting minutes taker error:', err);
      res.status(500).json({ error: 'Failed to assign minutes taker.' });
    }
  }
);

// 12. Cooperative Notice Board (Logged-In Only; Admin & Manager Write Access)
const VALID_NOTICE_PRIORITIES: ReadonlySet<NoticePriority> = new Set([
  'normal',
  'important',
  'urgent',
]);

apiRouter.get('/notices', requireAuth, async (_req: AuthenticatedRequest, res) => {
  try {
    const rawNotices = await loadNoticesOnly();
    const notices = [...rawNotices].sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
    res.json({ notices });
  } catch (err) {
    console.error('Fetch notices error:', err);
    res.status(500).json({ error: 'Failed to load cooperative notices.' });
  }
});

apiRouter.post(
  '/notices',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const title = String(req.body?.title || '').trim();
      const body = String(req.body?.body || '').trim();
      const rawPriority = String(req.body?.priority || 'normal').trim() as NoticePriority;
      const priority: NoticePriority = VALID_NOTICE_PRIORITIES.has(rawPriority)
        ? rawPriority
        : 'normal';
      const pinned = Boolean(req.body?.pinned);

      if (title.length < 3 || title.length > 160) {
        res.status(400).json({ error: 'Notice title must be between 3 and 160 characters.' });
        return;
      }
      if (body.length < 3 || body.length > 2000) {
        res.status(400).json({ error: 'Notice message must be between 3 and 2000 characters.' });
        return;
      }

      const now = new Date().toISOString();
      const notice: CoopNotice = {
        id: `notice-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        body,
        priority,
        pinned,
        authorId: viewer.id,
        authorName: viewer.name,
        authorCode: viewer.memberCode,
        authorRole: viewer.role,
        createdAt: now,
        updatedAt: now,
      };

      await updateDatabaseState((draft) => {
        draft.notices = Array.isArray(draft.notices) ? draft.notices : [];
        draft.notices.unshift(notice);

        draft.users
          .filter((u) => u.status === 'active')
          .forEach((member) => {
            queueEmailNotification(draft, {
              type: 'cooperative_notice',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: `Cooperative Notice: ${title}`,
              body: `${viewer.name} (${viewer.role}) posted a ${priority} cooperative notice: "${title}". ${body}`,
              relatedId: notice.id,
            });
          });

        appendAuditLog(draft, {
          actor: viewer,
          action: 'NOTICE_PUBLISHED',
          resourceType: 'notification',
          resourceId: notice.id,
          summary: `${viewer.name} published ${priority} notice "${title}"`,
          payload: { noticeId: notice.id, title, priority, pinned },
        });
        return draft;
      });

      broadcastRealtimeEvent('notice:updated', { action: 'created', noticeId: notice.id });
      broadcastRealtimeEvent('notification:created', { type: 'cooperative_notice' });
      broadcastRealtimeEvent('audit:updated', { action: 'NOTICE_PUBLISHED' });
      res.status(201).json({ notice });
    } catch (err) {
      console.error('Create notice error:', err);
      res.status(500).json({ error: 'Failed to publish notice.' });
    }
  }
);

apiRouter.patch(
  '/notices/:id',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const { id } = req.params;
      const hasTitle = req.body?.title !== undefined;
      const hasBody = req.body?.body !== undefined;
      const hasPriority = req.body?.priority !== undefined;
      const hasPinned = req.body?.pinned !== undefined;

      const title = hasTitle ? String(req.body.title || '').trim() : undefined;
      const body = hasBody ? String(req.body.body || '').trim() : undefined;
      const priority = hasPriority ? (String(req.body.priority || '').trim() as NoticePriority) : undefined;
      const pinned = hasPinned ? Boolean(req.body.pinned) : undefined;

      if (title !== undefined && (title.length < 3 || title.length > 160)) {
        res.status(400).json({ error: 'Notice title must be between 3 and 160 characters.' });
        return;
      }
      if (body !== undefined && (body.length < 3 || body.length > 2000)) {
        res.status(400).json({ error: 'Notice message must be between 3 and 2000 characters.' });
        return;
      }
      if (priority !== undefined && !VALID_NOTICE_PRIORITIES.has(priority)) {
        res.status(400).json({ error: 'Invalid notice priority.' });
        return;
      }

      let updated: CoopNotice | null = null;
      await updateDatabaseState((draft) => {
        draft.notices = Array.isArray(draft.notices) ? draft.notices : [];
        const target = draft.notices.find((n) => n.id === id);
        if (!target) return draft;

        if (title !== undefined) target.title = title;
        if (body !== undefined) target.body = body;
        if (priority !== undefined) target.priority = priority;
        if (pinned !== undefined) target.pinned = pinned;
        target.updatedAt = new Date().toISOString();
        updated = { ...target };

        appendAuditLog(draft, {
          actor: viewer,
          action: 'NOTICE_UPDATED',
          resourceType: 'notification',
          resourceId: target.id,
          summary: `${viewer.name} updated notice "${target.title}"`,
          payload: {
            noticeId: target.id,
            title: target.title,
            priority: target.priority,
            pinned: target.pinned,
          },
        });
        return draft;
      });

      if (!updated) {
        res.status(404).json({ error: 'Notice not found.' });
        return;
      }

      broadcastRealtimeEvent('notice:updated', { action: 'updated', noticeId: id });
      broadcastRealtimeEvent('audit:updated', { action: 'NOTICE_UPDATED' });
      res.json({ notice: updated });
    } catch (err) {
      console.error('Update notice error:', err);
      res.status(500).json({ error: 'Failed to update notice.' });
    }
  }
);

apiRouter.delete(
  '/notices/:id',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const { id } = req.params;
      let removed: CoopNotice | null = null;

      await updateDatabaseState((draft) => {
        draft.notices = Array.isArray(draft.notices) ? draft.notices : [];
        const idx = draft.notices.findIndex((n) => n.id === id);
        if (idx === -1) return draft;
        const [deleted] = draft.notices.splice(idx, 1);
        removed = deleted;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'NOTICE_DELETED',
          resourceType: 'notification',
          resourceId: deleted.id,
          summary: `${viewer.name} deleted notice "${deleted.title}"`,
          payload: { noticeId: deleted.id, title: deleted.title },
        });
        return draft;
      });

      if (!removed) {
        res.status(404).json({ error: 'Notice not found.' });
        return;
      }

      broadcastRealtimeEvent('notice:updated', { action: 'deleted', noticeId: id });
      broadcastRealtimeEvent('audit:updated', { action: 'NOTICE_DELETED' });
      res.json({ ok: true, id });
    } catch (err) {
      console.error('Delete notice error:', err);
      res.status(500).json({ error: 'Failed to delete notice.' });
    }
  }
);

// ---------------------------------------------------------------------------
// 10B. Frequently Asked Questions (Public read; Admin add/edit/delete)
// ---------------------------------------------------------------------------

const VALID_FAQ_CATEGORIES = new Set<FaqCategory>([
  'membership',
  'fund',
  'loans',
  'governance',
]);

apiRouter.get('/faqs', async (_req, res) => {
  try {
    const faqs = await loadFaqsOnly();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({ faqs });
  } catch (err) {
    console.error('Fetch FAQs error:', err);
    res.status(500).json({ error: 'Failed to load frequently asked questions.' });
  }
});

apiRouter.post(
  '/faqs',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const question = String(req.body?.question || '').trim();
      const questionBn = String(req.body?.questionBn || '').trim();
      const answer = String(req.body?.answer || '').trim();
      const answerBn = String(req.body?.answerBn || '').trim();
      const articleRef = String(req.body?.articleRef || '').trim();
      const articleRefBn = String(req.body?.articleRefBn || '').trim();
      const rawCategory = String(req.body?.category || 'membership').trim() as FaqCategory;

      if (!VALID_FAQ_CATEGORIES.has(rawCategory)) {
        res.status(400).json({ error: 'Invalid FAQ category.' });
        return;
      }
      if (question.length < 5 || question.length > 300) {
        res.status(400).json({ error: 'FAQ question must be between 5 and 300 characters.' });
        return;
      }
      if (questionBn && (questionBn.length < 5 || questionBn.length > 300)) {
        res.status(400).json({ error: 'Bangla FAQ question must be between 5 and 300 characters.' });
        return;
      }
      if (answer.length < 5 || answer.length > 4000) {
        res.status(400).json({ error: 'FAQ answer must be between 5 and 4000 characters.' });
        return;
      }
      if (answerBn && (answerBn.length < 5 || answerBn.length > 4000)) {
        res.status(400).json({ error: 'Bangla FAQ answer must be between 5 and 4000 characters.' });
        return;
      }
      if (articleRef.length > 80 || articleRefBn.length > 80) {
        res.status(400).json({ error: 'Charter reference must be 80 characters or fewer.' });
        return;
      }

      const now = new Date().toISOString();
      let createdFaq = null as FaqItem | null;
      let sortedFaqs: FaqItem[] = [];

      await updateDatabaseState((draft) => {
        draft.faqs = Array.isArray(draft.faqs) ? draft.faqs : [];
        const maxOrder = draft.faqs.reduce(
          (max, item) => (typeof item.sortOrder === 'number' && item.sortOrder > max ? item.sortOrder : max),
          0
        );
        const faq: FaqItem = {
          id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          category: rawCategory,
          articleRef: articleRef || 'Charter Policy',
          ...(articleRefBn ? { articleRefBn } : {}),
          question,
          ...(questionBn ? { questionBn } : {}),
          answer,
          ...(answerBn ? { answerBn } : {}),
          sortOrder: maxOrder + 1,
          createdAt: now,
          updatedAt: now,
          updatedBy: viewer.name,
        };
        createdFaq = faq;
        draft.faqs.push(faq);
        draft.faqs = sortFaqItems(draft.faqs);
        sortedFaqs = draft.faqs;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'FAQ_CREATED',
          resourceType: 'config',
          resourceId: faq.id,
          summary: `${viewer.name} added FAQ "${question.slice(0, 80)}"`,
          payload: { faqId: faq.id, category: faq.category, articleRef: faq.articleRef, question },
        });
        return draft;
      });

      broadcastRealtimeEvent('faq:updated', { action: 'created', faqId: createdFaq?.id });
      broadcastRealtimeEvent('audit:updated', { action: 'FAQ_CREATED' });
      res.status(201).json({ faq: createdFaq, faqs: sortedFaqs });
    } catch (err) {
      console.error('Create FAQ error:', err);
      res.status(500).json({ error: 'Failed to add FAQ entry.' });
    }
  }
);

apiRouter.patch(
  '/faqs/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const { id } = req.params;
      const hasQuestion = req.body?.question !== undefined;
      const hasQuestionBn = req.body?.questionBn !== undefined;
      const hasAnswer = req.body?.answer !== undefined;
      const hasAnswerBn = req.body?.answerBn !== undefined;
      const hasCategory = req.body?.category !== undefined;
      const hasArticleRef = req.body?.articleRef !== undefined;
      const hasArticleRefBn = req.body?.articleRefBn !== undefined;
      const hasSortOrder = req.body?.sortOrder !== undefined;

      const question = hasQuestion ? String(req.body.question || '').trim() : undefined;
      const questionBn = hasQuestionBn ? String(req.body.questionBn || '').trim() : undefined;
      const answer = hasAnswer ? String(req.body.answer || '').trim() : undefined;
      const answerBn = hasAnswerBn ? String(req.body.answerBn || '').trim() : undefined;
      const category = hasCategory ? (String(req.body.category || '').trim() as FaqCategory) : undefined;
      const articleRef = hasArticleRef ? String(req.body.articleRef || '').trim() : undefined;
      const articleRefBn = hasArticleRefBn ? String(req.body.articleRefBn || '').trim() : undefined;
      const sortOrder = hasSortOrder ? Number(req.body.sortOrder) : undefined;

      if (category !== undefined && !VALID_FAQ_CATEGORIES.has(category)) {
        res.status(400).json({ error: 'Invalid FAQ category.' });
        return;
      }
      if (question !== undefined && (question.length < 5 || question.length > 300)) {
        res.status(400).json({ error: 'FAQ question must be between 5 and 300 characters.' });
        return;
      }
      if (questionBn !== undefined && questionBn.length > 0 && (questionBn.length < 5 || questionBn.length > 300)) {
        res.status(400).json({ error: 'Bangla FAQ question must be between 5 and 300 characters.' });
        return;
      }
      if (answer !== undefined && (answer.length < 5 || answer.length > 4000)) {
        res.status(400).json({ error: 'FAQ answer must be between 5 and 4000 characters.' });
        return;
      }
      if (answerBn !== undefined && answerBn.length > 0 && (answerBn.length < 5 || answerBn.length > 4000)) {
        res.status(400).json({ error: 'Bangla FAQ answer must be between 5 and 4000 characters.' });
        return;
      }
      if ((articleRef !== undefined && articleRef.length > 80) || (articleRefBn !== undefined && articleRefBn.length > 80)) {
        res.status(400).json({ error: 'Charter reference must be 80 characters or fewer.' });
        return;
      }
      if (sortOrder !== undefined && (!Number.isFinite(sortOrder) || sortOrder < 0)) {
        res.status(400).json({ error: 'Sort order must be a non-negative number.' });
        return;
      }

      let updatedFaq: FaqItem | null = null;
      let sortedFaqs: FaqItem[] = [];

      await updateDatabaseState((draft) => {
        draft.faqs = Array.isArray(draft.faqs) ? draft.faqs : [];
        const target = draft.faqs.find((item) => item.id === id);
        if (!target) return draft;

        if (question !== undefined) target.question = question;
        if (questionBn !== undefined) {
          if (questionBn) target.questionBn = questionBn;
          else delete target.questionBn;
        }
        if (answer !== undefined) target.answer = answer;
        if (answerBn !== undefined) {
          if (answerBn) target.answerBn = answerBn;
          else delete target.answerBn;
        }
        if (category !== undefined) target.category = category;
        if (articleRef !== undefined) target.articleRef = articleRef || 'Charter Policy';
        if (articleRefBn !== undefined) {
          if (articleRefBn) target.articleRefBn = articleRefBn;
          else delete target.articleRefBn;
        }
        if (sortOrder !== undefined) target.sortOrder = sortOrder;
        target.updatedAt = new Date().toISOString();
        target.updatedBy = viewer.name;

        draft.faqs = sortFaqItems(draft.faqs);
        updatedFaq = { ...target };
        sortedFaqs = draft.faqs;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'FAQ_UPDATED',
          resourceType: 'config',
          resourceId: target.id,
          summary: `${viewer.name} updated FAQ "${target.question.slice(0, 80)}"`,
          payload: { faqId: target.id, category: target.category, articleRef: target.articleRef },
        });
        return draft;
      });

      if (!updatedFaq) {
        res.status(404).json({ error: 'FAQ item not found.' });
        return;
      }

      broadcastRealtimeEvent('faq:updated', { action: 'updated', faqId: id });
      broadcastRealtimeEvent('audit:updated', { action: 'FAQ_UPDATED' });
      res.json({ faq: updatedFaq, faqs: sortedFaqs });
    } catch (err) {
      console.error('Update FAQ error:', err);
      res.status(500).json({ error: 'Failed to update FAQ entry.' });
    }
  }
);

apiRouter.delete(
  '/faqs/:id',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const { id } = req.params;
      let removed: FaqItem | null = null;
      let sortedFaqs: FaqItem[] = [];

      await updateDatabaseState((draft) => {
        draft.faqs = Array.isArray(draft.faqs) ? draft.faqs : [];
        const idx = draft.faqs.findIndex((item) => item.id === id);
        if (idx === -1) return draft;
        const [deleted] = draft.faqs.splice(idx, 1);
        removed = deleted;
        draft.faqs = sortFaqItems(draft.faqs);
        sortedFaqs = draft.faqs;

        appendAuditLog(draft, {
          actor: viewer,
          action: 'FAQ_DELETED',
          resourceType: 'config',
          resourceId: deleted.id,
          summary: `${viewer.name} deleted FAQ "${deleted.question.slice(0, 80)}"`,
          payload: { faqId: deleted.id, question: deleted.question },
        });
        return draft;
      });

      if (!removed) {
        res.status(404).json({ error: 'FAQ item not found.' });
        return;
      }

      broadcastRealtimeEvent('faq:updated', { action: 'deleted', faqId: id });
      broadcastRealtimeEvent('audit:updated', { action: 'FAQ_DELETED' });
      res.json({ ok: true, id, faqs: sortedFaqs });
    } catch (err) {
      console.error('Delete FAQ error:', err);
      res.status(500).json({ error: 'Failed to delete FAQ entry.' });
    }
  }
);

// ---------------------------------------------------------------------------
// 11. Monthly PDF Summary Reports, Auto-Email Scheduler & JSON Backup
// ---------------------------------------------------------------------------

apiRouter.get(
  ['/reports/balance-sheet', '/reports/monthly-sheet'],
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const monthParam = String(req.query?.month || '').trim();
      if (monthParam && !/^\d{4}-\d{2}$/.test(monthParam)) {
        res.status(400).json({ error: 'Month parameter must use YYYY-MM format.' });
        return;
      }
      const state = await loadDatabaseState();
      const sheet = buildMonthlySheetData(state, monthParam || undefined);
      res.json({ sheet });
    } catch (err) {
      console.error('Balance sheet build error:', err);
      res.status(500).json({ error: 'Failed to load balance sheet.' });
    }
  }
);

apiRouter.get(
  '/reports/monthly-payment-orders',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser;
      if (!viewer) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const monthParam = String(req.query?.month || '').trim();
      if (monthParam && !/^\d{4}-\d{2}$/.test(monthParam)) {
        res.status(400).json({ error: 'Month parameter must use YYYY-MM format.' });
        return;
      }
      const state = await loadAndSyncOverdueState();
      const canIssue = hasAccountsCommitteeAccess(state, viewer) || viewer.role === 'admin';
      const includeDetails = hasGovernanceCommitteeAccess(state, viewer) || canIssue;
      const report = buildMonthlyPaymentOrdersReport(state, {
        requestedMonth: monthParam || undefined,
        viewerUserId: viewer.id,
        includeDetails,
        canIssue,
        issuedBatches: state.monthlyPaymentOrderBatches || [],
      });
      res.json({ report });
    } catch (err) {
      console.error('Monthly payment orders build error:', err);
      res.status(500).json({ error: 'Failed to load monthly payment orders.' });
    }
  }
);

apiRouter.post(
  '/reports/monthly-payment-orders/issue',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser;
      if (!viewer) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }

      const currentMonthKey = getDhakaCurrentYearMonth().monthKey;
      const requestedMonth = String(req.body?.month || currentMonthKey).trim();
      if (!/^\d{4}-\d{2}$/.test(requestedMonth)) {
        res.status(400).json({ error: 'Month must use YYYY-MM format.' });
        return;
      }
      if (requestedMonth > currentMonthKey) {
        res.status(400).json({
          error: 'Cannot issue a monthly payment order for a future month.',
          code: 'FUTURE_MONTH_FORBIDDEN',
        });
        return;
      }

      const rawNote = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
      const note = rawNote ? rawNote.slice(0, 400) : undefined;
      const notifyMembers = req.body?.notifyMembers !== false;

      const initialState = await loadAndSyncOverdueState();
      const canIssue =
        hasAccountsCommitteeAccess(initialState, viewer) || viewer.role === 'admin';
      if (!canIssue) {
        res.status(403).json({
          error:
            'Only seated Accounts Committee members or administrators can issue monthly payment orders.',
        });
        return;
      }

      let savedBatch: MonthlyPaymentOrderBatch | null = null;
      let isReissue = false;
      let notifiedCount = 0;

      const updatedState = await updateDatabaseState((draft) => {
        draft.monthlyPaymentOrderBatches = Array.isArray(draft.monthlyPaymentOrderBatches)
          ? draft.monthlyPaymentOrderBatches
          : [];

        const nowIso = new Date().toISOString();
        const batchId = `mpo-${requestedMonth}`;
        const existingIdx = draft.monthlyPaymentOrderBatches.findIndex(
          (b) => b.month === requestedMonth || b.id === batchId
        );
        const existing = existingIdx >= 0 ? draft.monthlyPaymentOrderBatches[existingIdx] : null;
        isReissue = Boolean(existing);

        const draftReport = buildMonthlyPaymentOrdersReport(draft, {
          requestedMonth,
          viewerUserId: viewer.id,
          includeDetails: true,
          canIssue: true,
          issuedBatches: draft.monthlyPaymentOrderBatches,
        });

        const activeMembers = draft.users.filter(
          (u) => u.status === 'active' && !isAdminOnlyUser(u)
        );
        const rowByMemberId = new Map(draftReport.rows.map((r) => [r.memberId, r]));
        const ccy = draft.fundConfig.currency || 'BDT';
        const monthLabel = formatBillingMonth(requestedMonth);

        const nextBatch: MonthlyPaymentOrderBatch = {
          id: batchId,
          month: requestedMonth,
          version: existing ? existing.version + 1 : 1,
          status: 'issued',
          issuedAt: existing ? existing.issuedAt : nowIso,
          issuedById: existing ? existing.issuedById : viewer.id,
          issuedByName: existing ? existing.issuedByName : viewer.name,
          issuedByCode: existing ? existing.issuedByCode : viewer.memberCode,
          ...(note ? { note } : existing?.note ? { note: existing.note } : {}),
          notifiedMemberCount: existing ? existing.notifiedMemberCount : 0,
          updatedAt: nowIso,
          updatedById: viewer.id,
          updatedByName: viewer.name,
          updatedByCode: viewer.memberCode,
          snapshotSummary: draftReport.summary,
        };

        if (notifyMembers) {
          for (const member of activeMembers) {
            const row = rowByMemberId.get(member.id);
            let detailText: string;
            if (!row || row.status === 'settled') {
              detailText = `Your account has no outstanding payment due for ${monthLabel}.`;
            } else if (row.status === 'in_review') {
              detailText = `Your payment order (${row.orderRef}) is currently under review.`;
            } else if (row.route === 'p2p') {
              detailText = `Order ${row.orderRef}: Total ${row.totalOrderBeforeP2p} ${ccy} assigned via P2P (${row.totalP2pAssigned} ${ccy}). Please check your P2P Assignments tab for recipient details.`;
            } else if (row.route === 'split') {
              detailText = `Order ${row.orderRef}: Total ${row.totalOrderBeforeP2p} ${ccy} — ${row.totalP2pAssigned} ${ccy} via P2P and ${row.totalCentralDue} ${ccy} to the Central Bank Account.`;
            } else {
              detailText = `Order ${row.orderRef}: No P2P assignment this month. Please send ${row.totalCentralDue} ${ccy} to the Central Bank Account.`;
            }

            queueEmailNotification(draft, {
              type: 'monthly_payment_order_issued',
              recipientEmail: member.email,
              recipientName: member.name,
              recipientUserId: member.id,
              subject: isReissue
                ? `Updated Payment Order Issued (${monthLabel} · Rev ${nextBatch.version})`
                : `Monthly Payment Order Issued (${monthLabel})`,
              body: `Assalamu Alaikum ${member.name}, Accounts Committee (${viewer.memberCode}) has ${isReissue ? 'updated and re-issued' : 'officially issued'} the Monthly Payment Order list for ${monthLabel}. ${detailText}${nextBatch.note ? ` Note: "${nextBatch.note}"` : ''} Open Monthly Payment Orders in your dashboard to view details or download the PDF.`,
              relatedId: requestedMonth,
            });
            notifiedCount += 1;
          }
          nextBatch.notifiedMemberCount = notifiedCount;
        }

        if (existingIdx >= 0) {
          draft.monthlyPaymentOrderBatches[existingIdx] = nextBatch;
        } else {
          draft.monthlyPaymentOrderBatches.unshift(nextBatch);
        }
        savedBatch = nextBatch;

        appendAuditLog(draft, {
          actor: viewer,
          action: isReissue ? 'MONTHLY_PAYMENT_ORDER_REISSUED' : 'MONTHLY_PAYMENT_ORDER_ISSUED',
          resourceType: 'report',
          resourceId: nextBatch.id,
          summary: `${viewer.memberCode} ${isReissue ? 're-issued' : 'issued'} Monthly Payment Orders for ${requestedMonth} (Rev ${nextBatch.version}, ${draftReport.summary.totalMembers} members, ${notifiedCount} notified)`,
          payload: {
            month: requestedMonth,
            version: nextBatch.version,
            isReissue,
            notifyMembers,
            notifiedCount,
            totalOrderBeforeP2p: draftReport.summary.totalOrderBeforeP2p,
            totalP2pAssigned: draftReport.summary.totalP2pAssigned,
            totalCentralDue: draftReport.summary.totalCentralDue,
            ...(nextBatch.note ? { note: nextBatch.note } : {}),
          },
        });

        return draft;
      });

      broadcastRealtimeEvent('payment-order:issued', {
        month: requestedMonth,
        version: savedBatch?.version ?? 1,
        isReissue,
        senderId: viewer.id,
      });
      broadcastRealtimeEvent('audit:updated', {
        action: isReissue ? 'MONTHLY_PAYMENT_ORDER_REISSUED' : 'MONTHLY_PAYMENT_ORDER_ISSUED',
        resourceType: 'report',
        resourceId: `mpo-${requestedMonth}`,
      });
      if (notifiedCount > 0) {
        broadcastRealtimeEvent('notification:created', {
          type: 'monthly_payment_order_issued',
          month: requestedMonth,
        });
      }

      const finalReport = buildMonthlyPaymentOrdersReport(updatedState, {
        requestedMonth,
        viewerUserId: viewer.id,
        includeDetails: true,
        canIssue: true,
        issuedBatches: updatedState.monthlyPaymentOrderBatches || [],
      });

      res.status(isReissue ? 200 : 201).json({
        ok: true,
        batch: savedBatch,
        notifiedCount,
        report: finalReport,
      });
    } catch (err) {
      console.error('Issue monthly payment order error:', err);
      res.status(500).json({ error: 'Failed to issue monthly payment order.' });
    }
  }
);

apiRouter.get('/reports/monthly-pdf/download', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const monthParam = String(req.query?.month || req.query?.monthKey || '').trim();
    const monthKey = /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : getDhakaCurrentYearMonth().monthKey;

    const state = await loadDatabaseState();
    const { buffer, filename } = generateMonthlyFundSummaryPdfBuffer(state, monthKey);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', buildContentDispositionHeader('attachment', filename));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  } catch (err) {
    console.error('Monthly PDF download error:', err);
    res.status(500).json({ error: 'Failed to generate monthly PDF summary.' });
  }
});

async function dispatchMonthlyPdfReport(options: {
  monthKey: string;
  actor: ReturnType<typeof sanitizeUser> | null;
  isAutomated: boolean;
}) {
  const state = await loadDatabaseState();
  const recipients = state.users
    .filter((u) => u.status === 'active' && Boolean(u.email))
    .map((u) => ({ email: u.email, name: u.name }));

  const { buffer, summary } = generateMonthlyFundSummaryPdfBuffer(state, options.monthKey);
  const emailStats = await sendMonthlyPdfSummaryEmail({
    recipients,
    monthKey: summary.monthKey,
    fundName: summary.fundName,
    currency: summary.currency,
    amanahHeight: summary.amanahHeight,
    currentBalance: summary.currentBalance,
    monthlyCollected: summary.monthContributionsCollected,
    activeLoanTotal: summary.activeQardHasanTotal,
    pdfBuffer: buffer,
    templateOverrides: state.fundConfig?.emailTemplates,
  });

  if (emailStats.sentCount > 0 || !options.isAutomated) {
    await updateDatabaseState((draft) => {
      if (emailStats.sentCount > 0) {
        draft.fundConfig.lastMonthlyPdfSentMonth = summary.monthKey;
      }
      if (options.actor) {
        appendAuditLog(draft, {
          actor: options.actor,
          action: 'MONTHLY_PDF_SUMMARY_EMAILED',
          resourceType: 'config',
          resourceId: summary.monthKey,
          summary: `${options.actor.name} emailed ${summary.monthKey} PDF summary to ${emailStats.sentCount}/${emailStats.totalRecipients} active member(s)`,
          payload: {
            monthKey: summary.monthKey,
            sentCount: emailStats.sentCount,
            failedCount: emailStats.failedCount,
            errors: emailStats.errors,
          },
        });
      }
      return draft;
    });
  }

  return { summary, emailStats };
}

apiRouter.post(
  '/reports/monthly-pdf/email',
  requireAuth,
  requireGovernanceAccess,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const monthParam = String(req.body?.month || '').trim();
      const monthKey = /^\d{4}-\d{2}$/.test(monthParam)
        ? monthParam
        : getDhakaCurrentYearMonth().monthKey;

      const { summary, emailStats } = await dispatchMonthlyPdfReport({
        monthKey,
        actor: viewer,
        isAutomated: false,
      });

      broadcastRealtimeEvent('audit:updated', {
        action: 'MONTHLY_PDF_SUMMARY_EMAILED',
        resourceType: 'config',
        resourceId: summary.monthKey,
      });

      const smtpConfigured = isSmtpConfigured();
      res.json({
        ok: emailStats.sentCount > 0,
        smtpConfigured,
        skipped: !smtpConfigured,
        reason: !smtpConfigured
          ? 'SMTP is not configured on the server.'
          : emailStats.errors[0] || undefined,
        monthKey: summary.monthKey,
        totalRecipients: emailStats.totalRecipients,
        totalMembers: emailStats.totalRecipients,
        sentCount: emailStats.sentCount,
        failedCount: emailStats.failedCount,
        errors: emailStats.errors,
      });
    } catch (err) {
      console.error('Monthly PDF email error:', err);
      res.status(500).json({ error: 'Failed to email monthly PDF summary.' });
    }
  }
);

apiRouter.get(
  '/reports/backup-json',
  requireAuth,
  requireGovernanceAccess,
  async (_req, res) => {
    try {
      const state = await loadDatabaseState();
      const tabs = buildGoogleSheetsBlueprint(state);
      const dateStr = new Date().toISOString().slice(0, 10);
      const backupPayload = {
        exportedAt: new Date().toISOString(),
        fundConfig: state.fundConfig,
        tabs,
      };
      const backupFilename = buildSemanticDownloadFileName({
        category: 'fund-backup',
        dateStamp: dateStr,
        ext: 'json',
      });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        buildContentDispositionHeader('attachment', backupFilename)
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(JSON.stringify(backupPayload, null, 2));
    } catch (err) {
      console.error('Fund JSON backup error:', err);
      res.status(500).json({ error: 'Failed to generate fund JSON backup.' });
    }
  }
);

apiRouter.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

export async function runMonthlyPdfSummaryJobIfDue(now = new Date()): Promise<boolean> {
  if (!isMonthlyPdfScheduleDue(now)) {
    return false;
  }
  if (String(process.env.MONTHLY_REPORT_AUTO_EMAIL || 'true').trim().toLowerCase() === 'false') {
    return false;
  }
  if (!isSmtpConfigured()) {
    return false;
  }
  if (getSmtpAuthCooldownStatus().blocked) {
    return false;
  }

  const state = await loadDatabaseState();
  if (state.fundConfig.monthlyReportAutoEmail === false) {
    return false;
  }

  const prevMonthKey = getPreviousMonthKey(now);
  if (state.fundConfig.lastMonthlyPdfSentMonth === prevMonthKey) {
    return false;
  }

  const alreadyQueuedForMonth = (state.emailQueue || []).some(
    (item) =>
      item.category === 'monthly_pdf' &&
      item.status !== 'sent' &&
      item.subject.includes(prevMonthKey)
  );
  if (alreadyQueuedForMonth) {
    return false;
  }

  const activeUsersCount = state.users.filter((u) => u.status === 'active').length;
  if (activeUsersCount === 0) {
    return false;
  }

  const { emailStats } = await dispatchMonthlyPdfReport({
    monthKey: prevMonthKey,
    actor: null,
    isAutomated: true,
  });

  if (emailStats.sentCount > 0) {
    console.log(
      `[Scheduler] Auto-emailed ${prevMonthKey} Monthly PDF summary to ${emailStats.sentCount}/${emailStats.totalRecipients} active members.`
    );
    return true;
  }
  return false;
}




