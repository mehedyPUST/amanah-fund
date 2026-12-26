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
} from '../../types/cooperative.ts';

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
  deleteMemberOtp?: StoredAdminDeleteMemberOtp;
  mustChangePassword?: boolean;
  createdByAdmin?: boolean;
}

export interface StoredPasswordResetOtp {
  otpHash: string;
  salt: string;
  issuedAt: string;
  expiresAt: string;
  failedAttempts: number;
  lastFailedAt?: string;
}

export interface StoredAdminDeleteMemberOtp {
  targetUserId: string;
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

export interface DatabaseState {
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

/** Centralized MongoDB collection registry (physical collection names preserved for backwards compatibility). */
export const DATABASE_COLLECTIONS = {
  users: 'users',
  fundConfig: 'fundConfig',
  contributions: 'savings',
  loans: 'loans',
  halalProjects: 'halalProjects',
  notifications: 'emailNotifications',
  auditLogs: 'auditLogs',
  decisionPolls: 'decisionPolls',
  meetings: 'meetings',
  notices: 'notices',
  profileChangeRequests: 'profileChangeRequests',
  passwordResetRequests: 'passwordResetRequests',
  emailQueue: 'emailQueue',
  faqs: 'faqs',
  preApprovedPhones: 'preApprovedPhones',
  usedActivationOtps: 'usedActivationOtps',
  revokedTokens: 'revokedTokens',
  pushDeviceTokens: 'fcmTokens',
  committeeTerms: 'committeeTerms',
  p2pAssignments: 'p2pAssignments',
  monthlyPaymentOrderBatches: 'monthlyPaymentOrderBatches',
} as const;

export const DEFAULT_FUND_CONFIG_ID = 'default-config';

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

export interface UserBootstrapSummary {
  hasMembers: boolean;
  activeMembersCount: number;
  activeReferences: Array<{ name: string; memberCode: string }>;
}
