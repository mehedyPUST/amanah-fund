import type {
  FcmPushPlatform,
} from './governanceAndComms.ts';

export type UserRole = 'admin' | 'member';
export type SessionRole =
  | 'admin'
  | 'shura_member'
  | 'accounts_committee'
  | 'bank_holder'
  | 'member';
export type UserStatus = 'pending_approval' | 'pending_activation' | 'active' | 'suspended';

export type DashboardSectionId =
  | 'fund-overview'
  | 'monthly-contribution'
  | 'qard-hasan'
  | 'my-amanah'
  | 'my-profile'
  | 'notifications'
  | 'statistics'
  | 'voting'
  | 'transaction-history'
  | 'meetings'
  | 'committee-desk'
  | 'site-activity'
  | 'member-registry'
  | 'site-settings'
  | 'member-profile'
  | 'committees'
  | 'members'
  | 'balance-sheet'
  | 'monthly-payment-orders'
  | 'coop-register';

export interface EncryptedEnvelope {
  iv: string;
  tag: string;
  ciphertext: string;
  keyVersion: string;
}

export interface NotificationPreferences {
  inAppAlerts: boolean;
  emailBallots: boolean;
  emailRepayments: boolean;
  soundEnabled: boolean;
  pushAlerts?: boolean;
}

export type MobileMemberTileId =
  | 'pay-monthly-contribution'
  | 'qard-hasan'
  | 'request-loan'
  | 'my-amanah'
  | 'members'
  | 'balance-sheet'
  | 'monthly-payment-orders'
  | 'transaction-history'
  | 'statistics'
  | 'committees'
  | 'meetings'
  | 'voting'
  | 'charter'
  | 'how-it-works'
  | 'about'
  | 'faq'
  | 'public-website'
  | 'monthly-pulse'
  | 'active-borrowers'
  | 'approval-queues'
  | 'notifications'
  | 'my-profile'
  | 'committee-desk'
  | 'member-registry'
  | 'verify-contributions'
  | 'review-qard-hasan'
  | 'verify-installments'
  | 'site-settings'
  | 'site-activity';

export interface MobileMemberOverviewIconsConfig {
  services: MobileMemberTileId[];
  more: MobileMemberTileId[];
}

export type NomineeGender = 'male' | 'female' | 'other';
export type MemberGender = NomineeGender;
export type MaritalStatus = 'single' | 'married' | 'widowed' | 'divorced';
export type IdentityDocType = 'nid' | 'birth_reg';

export interface NomineeInfo {
  name: string;
  nameBn?: string;
  dateOfBirth: string;
  gender: NomineeGender;
  occupation: string;
  relation: string;
  sharePercentage: number;
  nidOrBirthReg: string;
  identityDocType?: IdentityDocType;
  identityFrontUrl?: string;
  identityBackUrl?: string;
  mobile?: string;
  address: string;
  addressDetails?: StructuredBdAddress;
  photoUrl?: string;
}

export interface StructuredBdAddress {
  careOf: string;
  villageRoadHouse: string;
  division: string;
  district: string;
  upazila: string;
  postOffice: string;
  postCode: string;
}

export interface MemberSocialMedia {
  whatsapp?: string;
  facebook?: string;
  linkedin?: string;
}

export interface MemberPrimaryBankInfo {
  bankName: string;
  branchName: string;
  accountName: string;
  accountNo: string;
}

export interface DigitalAgreementRecord {
  agreementId: string;
  charterVersion: string;
  signedAt: string;
  activatedAt?: string;
  declarationText: string;
  sha256Hash: string;
  storageFormat: 'encrypted_json';
}

export interface PublicAgreementVerification {
  found: boolean;
  projectHeading: string;
  name: string;
  nameBn?: string;
  memberCode: string;
  agreementId?: string;
  joiningDate: string;
  approvalDate: string | null;
  activationDate?: string | null;
  verified: boolean;
  active: boolean;
  status: UserStatus;
}

export interface UserRegistrationDetails {
  nameBn?: string;
  fatherName?: string;
  fatherNameBn?: string;
  motherName?: string;
  motherNameBn?: string;
  gender?: MemberGender;
  maritalStatus?: MaritalStatus;
  spouseName?: string;
  spouseNameBn?: string;
  dateOfBirth: string;
  referenceMemberName: string;
  secondaryEmail?: string;
  mobile: string;
  occupation: string;
  companyOrganization: string;
  nid: string;
  presentAddress: string;
  permanentAddress: string;
  presentAddressDetails?: StructuredBdAddress;
  permanentAddressDetails?: StructuredBdAddress;
  socialMedia?: MemberSocialMedia;
  primaryBankInfo?: MemberPrimaryBankInfo;
  photoUrl: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  signatureUrl?: string;
  agreementPhotoUrl?: string;
  nominees?: NomineeInfo[];
  digitalAgreement?: DigitalAgreementRecord;
}

export interface RegisteredDeviceSummary {
  deviceId: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string;
}

export type ThemePreference = 'light' | 'dark' | 'classic';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roles?: UserRole[];
  activeSessionRole?: SessionRole;
  availableSessionRoles?: SessionRole[];
  sessionRoleLocked?: boolean;
  memberCode: string;
  status: UserStatus;
  joinedAt: string;
  phoneMasked?: string;
  photoUrl?: string;
  authProvider?: 'password' | 'google' | 'both';
  totpEnabled?: boolean;
  registeredDevices?: RegisteredDeviceSummary[];
  notificationPreferences?: NotificationPreferences;
  mobileOverviewIcons?: MobileMemberOverviewIconsConfig | null;
  themePreference?: ThemePreference;
  mustChangePassword?: boolean;
  registrationDetails?: UserRegistrationDetails;
}

export interface MemberActivationAdminView {
  memberCode: string;
  hasActiveOtp: boolean;
  issuedAt: string;
  issuedByName: string;
  emailSent: boolean;
  emailSentAt?: string;
  emailError?: string;
  activatedAt?: string;
  agreementAcceptedAt?: string;
  failedAttempts?: number;
}

export interface UsedActivationOtpRecord {
  id: string;
  otp: string;
  userId: string;
  memberCode: string;
  issuedAt: string;
  activatedAt?: string;
}

export interface PreApprovedPhoneRecord {
  id: string;
  phone: string;
  label?: string;
  addedById?: string;
  addedByName: string;
  addedAt: string;
  joinedUserId?: string;
  joinedMemberName?: string;
  joinedMemberCode?: string;
  joinedAt?: string;
}

export interface MemberPushNotificationStatus {
  enabled: boolean;
  deviceCount: number;
  platforms: FcmPushPlatform[];
  lastUpdatedAt?: string;
  lastSuccessAt?: string;
}

export interface MemberSummary extends PublicUser {
  totalContributed: number;
  approvedContributionsCount: number;
  activeLoanBalance: number;
  hasActiveLoan: boolean;
  activationCredentials?: MemberActivationAdminView;
  pushNotifications?: MemberPushNotificationStatus;
  createdByAdmin?: boolean;
}

export interface ActiveMemberDirectoryItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roles?: UserRole[];
  memberCode: string;
  status: UserStatus;
  joinedAt: string;
  photoUrl?: string;
  mobile: string;
  occupation?: string;
  companyOrganization?: string;
  presentDistrict?: string;
  presentAddress?: string;
  totalContributed: number;
  approvedContributionsCount: number;
  monthlyTarget: number;
}

export interface MemberKycDossier {
  memberId: string;
  applicantName: string;
  email: string;
  memberCode: string;
  status: UserStatus;
  submittedAt: string;
  fundName?: string;
  registrationDetails: UserRegistrationDetails | null;
}

export type EmailTemplateKey =
  | 'transactionSummary'
  | 'registrationApproved'
  | 'registrationPendingAdmin'
  | 'tempPassword'
  | 'passwordResetAdminAlert'
  | 'monthlyPdfSummary';

export interface EmailTemplateFormat {
  subject: string;
  greeting: string;
  introBody: string;
  footerNote: string;
  headerColor: string;
}

export type EmailTemplateCollection = Partial<
  Record<EmailTemplateKey, Partial<EmailTemplateFormat>>
>;

export type ContributionRateReviewDecision = 'kept' | 'changed';

export interface ContributionRateReviewRecord {
  id: string;
  cycleMonth: string; // YYYY-MM checkpoint (every N months from project start)
  periodStartMonth: string; // YYYY-MM
  periodEndMonth: string; // YYYY-MM
  decision: ContributionRateReviewDecision;
  previousAmount: number;
  newAmount: number;
  effectiveFromMonth: string; // YYYY-MM
  reviewedAt: string; // ISO timestamp
  reviewedById: string;
  reviewedByName: string;
  note?: string;
}

export interface MonthlyContributionRateEntry {
  effectiveFromMonth: string; // YYYY-MM (inclusive)
  amount: number;
  updatedAt?: string;
  updatedBy?: string;
  note?: string;
}

export interface CentralAccountConfig {
  channel?: 'bank' | 'mfs';
  bankOrProvider?: string;
  accountName?: string;
  accountNumber?: string;
  branch?: string;
  routingNumber?: string;
  instructions?: string;
}

export interface FundConfig {
  id: string;
  fundName: string;
  currency: 'BDT' | 'USD' | 'MYR' | 'GBP';
  monthlyContributionAmount: number;
  monthlyContributionEffectiveMonth?: string; // YYYY-MM of latest active/scheduled change
  monthlyContributionSchedule?: MonthlyContributionRateEntry[];
  contributionReviewIntervalMonths?: number; // Default 6 months
  contributionRateReviews?: ContributionRateReviewRecord[];
  lastContributionRateReviewAt?: string;
  lastContributionRateReviewMonth?: string;
  lastContributionRateReviewOutcome?: ContributionRateReviewDecision;
  maxLoanAmount: number;
  maxInstallmentMonths: number;
  voteThresholdNumerator: number;
  voteThresholdDenominator: number;
  projectStartDate?: string; // YYYY-MM-DD — Starting date from which all cooperative calculations are performed
  maturityDate: string; // YYYY-MM-DD
  maxMembersCap?: number;
  membershipIntakeDeadline?: string; // YYYY-MM-DD
  loanSavingsCapPct?: number;
  monthlyDueDay?: number;
  registrationFeeAmount?: number;
  centralAccount?: CentralAccountConfig;
  halalInvestmentThesis: string;
  constitutionPdfUrl?: string;
  constitutionPdfName?: string;
  constitutionPdfFileId?: string;
  constitutionUploadedAt?: string;
  constitutionUploadedBy?: string;
  googleSheetId?: string;
  googleSheetUrl?: string;
  googleSheetTitle?: string;
  lastSheetSyncAt?: string;
  autoSyncSheet?: boolean;
  lastMonthlyPdfSentMonth?: string;
  monthlyReportAutoEmail?: boolean;
  emailTemplates?: EmailTemplateCollection;
  mobileMemberOverviewIcons?: MobileMemberOverviewIconsConfig;
  updatedAt: string;
  updatedBy: string;
}

export type FaqCategory = 'membership' | 'fund' | 'loans' | 'governance';

export interface FaqItem {
  id: string;
  category: FaqCategory;
  articleRef: string;
  articleRefBn?: string;
  question: string;
  questionBn?: string;
  answer: string;
  answerBn?: string;
  sortOrder?: number;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type UploadDocumentCategory =
  | 'cooperative-constitution'
  | 'member-kyc-photo'
  | 'member-nid-front'
  | 'member-nid-back'
  | 'member-signature'
  | 'member-signed-agreement'
  | 'nominee-kyc-photo'
  | 'nominee-identity-front'
  | 'nominee-identity-back'
  | 'contribution-receipt'
  | 'loan-repayment-slip'
  | 'meeting-agenda'
  | 'document';

export interface ConstitutionDocumentInfo {
  constitutionPdfUrl: string | null;
  constitutionPdfName: string | null;
  constitutionUploadedAt: string | null;
  constitutionUploadedBy: string | null;
  fundName: string;
}

export interface ReceiptAiExtraction {
  channel: 'bank' | 'mfs';
  providerName: string;
  referenceId: string;
  senderAccount: string;
  amount: number | null;
  confidence: 'high' | 'medium' | 'low';
  summary: string;
}

export interface ContributionSensitiveDetails {
  referenceId: string;
  senderAccount: string;
  senderAccountHolder?: string;
  notes?: string;
}

