import type {
  UserRole,
  SessionRole,
  UserStatus,
  EncryptedEnvelope,
  MemberGender,
  MaritalStatus,
  NomineeInfo,
  StructuredBdAddress,
  MemberSocialMedia,
  MemberPrimaryBankInfo,
  FundConfig,
} from './usersAndConfig.ts';
import type {
  FundSourceKey,
  LoanUrgencyLevel,
  Contribution,
  EligibilityCheck,
  LoanRequest,
} from './financeAndLoans.ts';

export interface DecisionPollVote {
  voterId: string;
  voterName: string;
  voterRole: UserRole;
  optionId: string;
  comment?: string;
  castAt: string;
  signatureHash: string;
  isSelf?: boolean;
}

export interface DecisionPollOption {
  id: string;
  label: string;
  voteCount?: number;
}

export type PollAudience =
  | 'all_members'
  | 'shura_committee'
  | 'accounts_committee'
  | 'selected_members';

export type PollBallotMode = 'secret' | 'open';

export interface DecisionPoll {
  id: string;
  title: string;
  description: string;
  category: 'policy' | 'project' | 'qard_hasan' | 'general';
  options: DecisionPollOption[];
  status: 'open' | 'closed';
  ballotMode?: PollBallotMode;
  visibilityAudience?: PollAudience;
  visibilityMemberIds?: string[];
  visibilityMemberCount?: number;
  voterAudience?: PollAudience;
  voterMemberIds?: string[];
  voterMemberCount?: number;
  canViewerVote?: boolean;
  voteResultRevealed: boolean;
  createdById: string;
  createdByName: string;
  createdAt: string;
  closesAt?: string;
  revealedAt?: string;
  revealedByName?: string;
  votes: DecisionPollVote[];
  totalVotesCast?: number;
  adminVoteLedger?: DecisionPollVote[];
}

export type MeetingAudience =
  | 'all_members'
  | 'shura_committee'
  | 'accounts_committee'
  | 'accounts_and_shura'
  | 'selected_members';

export type MeetingRsvpDecision =
  | 'will_join'
  | 'busy_respect'
  | 'request_reschedule'
  | 'other';

export interface MeetingRsvp {
  memberId: string;
  memberName: string;
  memberCode: string;
  decision: MeetingRsvpDecision;
  note?: string;
  respondedAt: string;
}

export interface MeetingMinutesEntry {
  id: string;
  authorId: string;
  authorName: string;
  authorCode?: string;
  minutes: string;
  keyDecisions?: string;
  actionItems?: string;
  recordedAt: string;
  updatedAt?: string;
}

export type MeetingRescheduleRequestStatus =
  | 'pending'
  | 'rescheduled'
  | 'declined';

export interface MeetingRescheduleRequest {
  id: string;
  meetingId: string;
  requesterId: string;
  requesterName: string;
  requesterCode: string;
  reason: string;
  originalScheduledFor: string;
  status: MeetingRescheduleRequestStatus;
  requestedAt: string;
  resolvedAt?: string;
  resolvedById?: string;
  resolvedByName?: string;
  resolutionNote?: string;
  newScheduledFor?: string;
}

export interface CoopMeeting {
  id: string;
  title: string;
  agenda: string;
  agendaPdfUrl?: string;
  agendaPdfName?: string;
  agendaPdfFileId?: string;
  scheduledFor: string;
  /** @deprecated Prefer platform + platformLink; kept for older records */
  locationOrLink: string;
  platform?: string;
  platformLink?: string;
  audience?: MeetingAudience;
  /** When audience is selected_members (or mixed targeting), only these members receive the notice */
  audienceMemberIds?: string[];
  status: 'scheduled' | 'completed' | 'cancelled';
  completedAt?: string;
  minutes?: string;
  keyDecisions?: string;
  actionItems?: string;
  /** Individual attributed minutes entries submitted by one or more attended members */
  minutesEntries?: MeetingMinutesEntry[];
  /** Explicit member IDs recorded as attended by scheduler/admin (in addition to will_join RSVPs) */
  attendedMemberIds?: string[];
  attendeesCount?: number;
  minutesRecordedById?: string;
  minutesRecordedByName?: string;
  minutesRecordedAt?: string;
  minutesAssigneeId?: string;
  minutesAssigneeName?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  rsvps?: MeetingRsvp[];
  /** Reschedule requests raised by invited members via RSVP */
  rescheduleRequests?: MeetingRescheduleRequest[];
  /** ISO timestamp when the automatic 30-minute pre-meeting reminder was sent */
  reminder30SentAt?: string;
  /** Exact scheduledFor ISO value that reminder30SentAt covers; cleared on reschedule */
  reminder30ForScheduledFor?: string;
}

export interface ProfileChangePayload {
  name?: string;
  nameBn?: string;
  email?: string;
  secondaryEmail?: string;
  fatherName?: string;
  fatherNameBn?: string;
  motherName?: string;
  motherNameBn?: string;
  gender?: MemberGender;
  maritalStatus?: MaritalStatus;
  spouseName?: string;
  spouseNameBn?: string;
  dateOfBirth?: string;
  referenceMemberName?: string;
  mobile?: string;
  occupation?: string;
  companyOrganization?: string;
  nid?: string;
  presentAddress?: string;
  permanentAddress?: string;
  presentAddressDetails?: StructuredBdAddress;
  permanentAddressDetails?: StructuredBdAddress;
  socialMedia?: MemberSocialMedia;
  primaryBankInfo?: MemberPrimaryBankInfo;
  photoUrl?: string;
  nidFrontUrl?: string;
  nidBackUrl?: string;
  signatureUrl?: string;
  nominees?: NomineeInfo[];
}

export interface ProfileChangeRequest {
  id: string;
  userId: string;
  memberName: string;
  memberCode: string;
  memberRole: UserRole;
  requestedChanges: ProfileChangePayload;
  previousValues?: ProfileChangePayload;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedBy?: string;
  reviewerName?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface ActiveBorrowerSummary {
  loanId: string;
  borrowerId: string;
  borrowerName: string;
  borrowerCode: string;
  mainAmount: number;
  dueAmount: number;
  totalRepaid: number;
  nextDueDate?: string;
  missedInstallmentsCount: number;
}

export interface MonthClearanceEntry {
  userId: string;
  memberName: string;
  memberCode: string;
  role: UserRole;
  cleared: boolean;
  contributedAmount: number;
  targetAmount: number;
  status: 'cleared' | 'pending' | 'due';
}

export type NotificationType =
  | 'signup_pending_admin'
  | 'signup_activation_issued'
  | 'signup_approved'
  | 'contribution_placed_manager'
  | 'contribution_accepted'
  | 'contribution_rejected'
  | 'loan_vote_requested'
  | 'loan_shura_review_requested'
  | 'loan_shura_declined'
  | 'loan_shura_all_signed'
  | 'loan_accounts_handover'
  | 'loan_accounts_decision_needed'
  | 'loan_deferred_next_month'
  | 'loan_disbursed_active'
  | 'loan_approved_confirmation'
  | 'loan_rejected_notice'
  | 'loan_repayment_notice'
  | 'loan_repayment_rejected'
  | 'p2p_transfer_ack_requested'
  | 'p2p_transfer_acknowledged'
  | 'p2p_transfer_disputed'
  | 'p2p_payment_assigned'
  | 'p2p_assignment_reassignment_needed'
  | 'p2p_assignment_payment_details'
  | 'monthly_contribution_reminder'
  | 'monthly_payment_order_issued'
  | 'profit_distribution_notice'
  | 'meeting_scheduled'
  | 'decision_vote_requested'
  | 'profile_update_requested'
  | 'profile_update_reviewed'
  | 'member_code_updated'
  | 'cooperative_notice';

export interface EmailNotification {
  id: string;
  type: NotificationType;
  recipientEmail: string;
  recipientName: string;
  recipientUserId?: string;
  subject: string;
  body: string;
  deliveryChannel: 'gmail_api' | 'in_app_outbox';
  deliveryStatus: 'queued' | 'sent_via_gmail';
  relatedId?: string;
  createdAt: string;
  sentAt?: string;
  readByRecipient?: boolean;
}

export type FcmPushPlatform = 'web' | 'pwa' | 'android' | 'ios';

export interface FcmDeviceTokenRecord {
  id: string;
  userId: string;
  token: string;
  platform: FcmPushPlatform;
  userAgentLabel?: string;
  createdAt: string;
  updatedAt: string;
  lastSuccessAt?: string;
}

export interface FirebaseClientWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface PushNotificationStatusResponse {
  configuredServer: boolean;
  configuredClient: boolean;
  vapidPublicKey: string;
  firebaseConfig: FirebaseClientWebConfig | null;
  devicesCount: number;
  devices: Array<{
    id: string;
    platform: FcmPushPlatform;
    userAgentLabel?: string;
    updatedAt: string;
    lastSuccessAt?: string;
  }>;
  pushAlertsEnabled: boolean;
}

export interface PushTestResponse {
  ok: boolean;
  deliveredCount: number;
  failedCount: number;
  removedInvalidCount: number;
  totalDevices: number;
  configuredServer: boolean;
  reason?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  resourceType:
    | 'auth'
    | 'contribution'
    | 'loan'
    | 'vote'
    | 'repayment'
    | 'config'
    | 'halal_project'
    | 'report'
    | 'notification'
    | 'workspace_sync'
    | 'committee';
  resourceId: string;
  summary: string;
  encryptedPayload: EncryptedEnvelope;
  decryptedPayload?: Record<string, unknown>;
  prevHash: string;
  entryHash: string;
  hashVerified?: boolean;
  chainLinkVerified?: boolean;
}

export interface MonthlyCashflowPoint {
  month: string;
  contributions: number;
  disbursed: number;
  repaid: number;
}

export interface LeaderboardEntry {
  userId: string;
  memberName: string;
  memberCode: string;
  photoUrl?: string;
  totalContributed: number;
  approvedContributionsCount: number;
  approvedMonthsCount: number;
  currentStreakMonths: number;
  consistencyScore: number;
  currentMonthPaid: boolean;
  isSelf: boolean;
}

export interface FundSourcePoolsSummary {
  monthlyContributionsInflow: number;
  monthlyContributionsDisbursed: number;
  monthlyContributionsAvailable: number;
  installmentRefundsInflow: number;
  installmentRefundsDisbursed: number;
  installmentRefundsAvailable: number;
  centralOwnReserveDisbursed: number;
  centralAccountCashBalance: number;
  p2pDirectSettledTotal: number;
  p2pPendingAckCount: number;
  p2pPendingAckAmount: number;
}

export interface MonthlyPriorityQueueItem {
  loanId: string;
  applicationId?: string;
  borrowerId: string;
  borrowerName: string;
  borrowerCode: string;
  amount: number;
  urgencyLevel: LoanUrgencyLevel;
  priorityScore: number;
  requestedAt: string;
  status: LoanRequest['status'];
  recommendedAction: 'allocate_this_month' | 'defer_next_month';
  projectedCumulativeUsage: number;
}

export interface MonthlyLiquidityPlanSummary {
  monthKey: string;
  monthlyContributionsCollected: number;
  monthlyInstallmentRefundsCollected: number;
  monthlyTotalCollection: number;
  monthlyDisbursedSoFar: number;
  monthlyRemainingCapacity: number;
  queuedApprovedDemand: number;
  shortfallAmount: number;
  deferredLoansCount: number;
  priorityQueue?: MonthlyPriorityQueueItem[];
}

export interface P2pTargetLoanOption {
  loanId: string;
  applicationId: string;
  borrowerId: string;
  borrowerName: string;
  borrowerCode: string;
  amount: number;
  p2pFundedAmount: number;
  p2pInFlightSubmittedAmount?: number;
  p2pOpenAssignedAmount?: number;
  remainingAssignableAmount?: number;
  remainingToFund: number;
  urgencyLevel: LoanUrgencyLevel;
  priorityScore: number;
  isDesignatedP2p: boolean;
  fundingSource: FundSourceKey;
  payoutChannel: 'bank' | 'mfs';
  provider: string;
  disbursementAccount: string;
  accountMasked: string;
}

export interface DashboardOverview {
  config: FundConfig;
  phase: 'qard_hasan' | 'halal_investment';
  daysUntilMaturity: number;
  treasury: {
    totalContributionsPool: number;
    approvedContributionsCount?: number;
    amanahHeight: number;
    currentBalance: number;
    qardHasanTotalCurrent: number;
    totalLoansDisbursed: number;
    approvedLoansDeducted: number;
    totalRepaid: number;
    activeLoansOutstanding: number;
    centralBalance: number;
    availableLiquidity: number;
    pendingContributionsAmount: number;
    pendingContributionsCount: number;
    pendingLoansReviewCount: number;
    pendingShuraReviewCount: number;
    pendingVotesCount: number;
    pendingDisbursementsCount: number;
    deferredLoansCount?: number;
    pendingRepaymentsCount: number;
    overdueInstallmentsCount: number;
    totalProfitDistributedPool: number;
    activeMembersCount: number;
    contributingMembersCount: number;
    pendingMembersCount: number;
    pendingProfileRequestsCount: number;
    openDecisionPollsCount: number;
    upcomingMeetingsCount: number;
    unreadNotificationsCount: number;
    emailQueueAttentionCount?: number;
    thisMonthKey: string;
    thisMonthContributionTarget: number;
    thisMonthContributionCollected: number;
    thisMonthDueTarget: number;
    thisMonthDueRemaining: number;
    thisMonthHasanInstallmentNeed: number;
    thisMonthHasanInstallmentCollected: number;
    thisMonthClearanceTotalMembers: number;
    thisMonthClearanceClearedMembers: number;
    activeBorrowers: ActiveBorrowerSummary[];
    thisMonthMemberClearance: MonthClearanceEntry[];
    fundSources?: FundSourcePoolsSummary;
    monthlyLiquidityPlan?: MonthlyLiquidityPlanSummary;
  };
  personal: {
    totalContributed: number;
    approvedContributionsCount: number;
    pendingContributionsCount: number;
    pendingP2pAckCount?: number;
    lastContribution: {
      id: string;
      billingMonth: string;
      amount: number;
      submittedAt: string;
      status: Contribution['status'];
    } | null;
    nextContributionDeadline: string;
    dueContributionMonths: number;
    dueContributionAmount: number;
    activeLoanBalance: number;
    activeLoanMainAmount: number;
    activeLoanDueAmount: number;
    totalRepaidPersonal: number;
    lastHasanInstallment: {
      loanId: string;
      applicationId?: string;
      installmentNumber: number;
      amount: number;
      paidAt: string;
    } | null;
    missedInstallmentsCount: number;
    missedInstallmentsAmount: number;
    nextLoanDeadline: string | null;
    nextOverallDeadline: string;
    totalProfitDistributed: number;
    eligibility: EligibilityCheck;
    isShuraMember?: boolean;
    isAccountsMember?: boolean;
    hasSeatedAccountsCommittee?: boolean;
    isBankHolderMember?: boolean;
    isSmsReceiver?: boolean;
    hasDesignatedSmsReceiver?: boolean;
    smsReceiverMemberName?: string;
    smsReceiverMemberCode?: string;
    activeSessionRole?: SessionRole;
    availableSessionRoles?: SessionRole[];
    pendingMyShuraSignatureCount?: number;
    pendingAccountsDisbursementCount?: number;
  };
  monthlySeries: MonthlyCashflowPoint[];
  leaderboard: LeaderboardEntry[];
  storageEngine: 'mongodb_atlas' | 'encrypted_local_vault';
}

export interface MemberPublicProfileAbout {
  email: string;
  mobile?: string;
  occupation?: string;
  companyOrganization?: string;
  presentAddress?: string;
  referenceMemberName?: string;
  joinedAt: string;
}

export interface MemberPublicProfileContributionItem {
  id: string;
  billingMonth: string;
  amount: number;
  channel: 'bank' | 'mfs';
  submittedAt: string;
  status: 'approved';
}

export interface MemberPublicProfileFundSummary {
  currency: FundConfig['currency'];
  monthlyTarget: number;
  totalContributed: number;
  approvedContributionsCount: number;
  pendingContributionsCount: number;
  approvedMonthsCount: number;
  currentStreakMonths: number;
  consistencyScore: number;
  currentMonthPaid: boolean;
  fundSharePct: number;
  totalProfitDistributed: number;
  activeLoanBalance: number;
  totalRepaid: number;
  totalLoansTakenCount: number;
  loansRepaidCount: number;
  recentContributions: MemberPublicProfileContributionItem[];
}

export interface MemberPublicProfile {
  id: string;
  name: string;
  memberCode: string;
  role: UserRole;
  status: UserStatus;
  joinedAt: string;
  photoUrl?: string;
  isSelf: boolean;
  about: MemberPublicProfileAbout;
  fundSummary: MemberPublicProfileFundSummary;
}

export type NoticePriority = 'normal' | 'important' | 'urgent';

export interface CoopNotice {
  id: string;
  title: string;
  body: string;
  priority: NoticePriority;
  pinned?: boolean;
  authorId: string;
  authorName: string;
  authorCode: string;
  authorRole: UserRole;
  createdAt: string;
  updatedAt?: string;
}

export interface PasswordResetRequest {
  id: string;
  userId: string;
  memberName: string;
  memberCode: string;
  email: string;
  reason?: string;
  status: 'pending' | 'completed' | 'declined';
  requestedAt: string;
  resolvedAt?: string;
  resolvedById?: string;
  resolvedByName?: string;
  emailSent?: boolean;
  resolutionNote?: string;
}

export type EmailQueueStatus = 'pending' | 'retrying' | 'sent' | 'failed';

export type EmailQueueCategory =
  | 'transaction'
  | 'registration'
  | 'password_reset'
  | 'monthly_pdf'
  | 'template_test'
  | 'general';

export interface EmailQueueAttachment {
  filename: string;
  contentBase64: string;
  contentType?: string;
}

export interface EmailQueueItem {
  id: string;
  to: string[];
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailQueueAttachment[];
  category: EmailQueueCategory;
  status: EmailQueueStatus;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  messageId?: string;
  nextAttemptAt: string;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
}

export interface EmailQueueStats {
  total: number;
  pending: number;
  retrying: number;
  failed: number;
  sent: number;
}

export interface AdminSystemStatus {
  storageEngine: 'mongodb_atlas' | 'encrypted_local_vault';
  storageReason?:
    | 'connected'
    | 'missing_uri'
    | 'placeholder_uri'
    | 'invalid_uri_scheme'
    | 'connection_failed';
  connectionErrorCode?: string | null;
  encryption: {
    configured: boolean;
    mode: 'custom_aes256' | 'jwt_derived' | 'dev_fallback';
  };
  smtp: {
    configured: boolean;
    host: string | null;
    port: number;
    secure: boolean;
    from: string | null;
    queueStats: EmailQueueStats;
  };
  mediaStorage: {
    provider: 'imagekit' | 'imgbb' | 'local_vault';
    folder: string | null;
    urlEndpointConfigured: boolean;
    urlEndpoint?: string | null;
    publicKeyConfigured?: boolean;
    imageKitStatus?:
      | 'connected'
      | 'auth_failed'
      | 'partial_config'
      | 'unconfigured'
      | 'unreachable';
    imageKitError?: string | null;
    endpointMismatch?: boolean;
    detectedEndpointOrigin?: string | null;
    mediaAudit?: {
      totalReferences: number;
      imagekitCount: number;
      localVaultCount: number;
      imgbbCount: number;
    };
  };
  geminiAi: {
    configured: boolean;
    model: string;
  };
  groqAi?: {
    configured: boolean;
    model: string;
    features: string[];
  };
  fcmPush?: {
    configuredServer: boolean;
    vapidConfigured: boolean;
    registeredDevicesCount: number;
    subscribedMembersCount: number;
  };
  totals: {
    activeMembers: number;
    pendingMembers: number;
    contributionsCount: number;
    loansCount: number;
    halalProjectsCount: number;
    auditLogsCount: number;
  };
  runtime: {
    nodeVersion: string;
    uptimeSeconds: number;
  };
}

export interface MediaSyncReport {
  checkedAt: string;
  imageKitStatus:
    | 'connected'
    | 'auth_failed'
    | 'partial_config'
    | 'unconfigured'
    | 'unreachable';
  imageKitError?: string | null;
  folder: string | null;
  totalReferences: number;
  imagekitReferences: number;
  localVaultReferences: number;
  imgbbReferences: number;
  migratedLocalCount: number;
  missingLocalCount: number;
  repairedPhotoDriftCount: number;
  imagekitFilesCount: number;
  orphanedFilesCount: number;
  purgedOrphansCount: number;
  orphanedSample?: Array<{ fileId: string; name: string; filePath: string; url: string }>;
}

export type AiRewriteContext =
  | 'meeting_schedule'
  | 'notice'
  | 'loan_purpose'
  | 'poll'
  | 'investment_thesis'
  | 'faq'
  | 'general';

export type AiRewriteTone = 'clear' | 'concise' | 'formal';

export interface AiRewriteResult {
  rewrittenTitle?: string;
  rewrittenText: string;
  improvements: string[];
  model: string;
}

