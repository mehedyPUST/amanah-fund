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

export interface SheetTabBlueprint {
  sheetName: string;
  rows: (string | number)[][];
}

export interface GoogleSheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface GoogleSheetInspectResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: GoogleSheetTabMeta[];
  previewTab: string;
  previewRows: string[][];
}

export interface GoogleSheetConnectResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  sheets: GoogleSheetTabMeta[];
  config: FundConfig;
}

export interface RegisterMemberPayload {
  name: string;
  nameBn?: string;
  email: string;
  secondaryEmail?: string;
  password: string;
  fatherName: string;
  fatherNameBn?: string;
  motherName: string;
  motherNameBn?: string;
  gender: MemberGender;
  maritalStatus: MaritalStatus;
  spouseName?: string;
  spouseNameBn?: string;
  dateOfBirth: string;
  referenceMemberName: string;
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
  nominees: NomineeInfo[];
}

