import type {
  UserRole,
  EncryptedEnvelope,
  FundConfig,
  ContributionSensitiveDetails,
} from './usersAndConfig.ts';

export type SettlementChannel = 'central_account' | 'p2p';
export type FundSourceKey =
  | 'monthly_contributions'
  | 'installment_refunds'
  | 'central_own_fund'
  | 'mixed';
export type LoanUrgencyLevel = 'emergency' | 'high' | 'normal';

export interface FundSourceAllocationBreakdown {
  fromMonthlyContributions: number;
  fromInstallmentRefunds: number;
  fromCentralOwnFund: number;
}

export type P2pAssignmentPaymentType = 'contribution' | 'installment';
export type P2pAssignmentStatus = 'assigned' | 'submitted' | 'completed' | 'cancelled';
export type P2pAssigneeResponseStatus = 'will_pay' | 'unable_to_pay' | 'custom';

export interface P2pAssigneePaymentDetails {
  channel: 'bank' | 'mfs';
  providerName: string;
  senderAccount: string;
  referenceId?: string;
  plannedDate?: string;
  note?: string;
  submittedAt: string;
}

export interface P2pPaymentAssignment {
  id: string;
  paymentType: P2pAssignmentPaymentType;
  payerUserId: string;
  payerName: string;
  payerCode: string;
  targetLoanId: string;
  targetApplicationId?: string;
  recipientUserId: string;
  recipientName: string;
  recipientCode: string;
  recipientChannel?: 'bank' | 'mfs';
  recipientProvider?: string;
  recipientAccountMasked?: string;
  recipientAccountFull?: string;
  assignedAmount: number;
  isPartial?: boolean;
  batchGroupId?: string;
  billingMonth?: string;
  billingMonths?: string[];
  contributionAllocations?: Array<{ billingMonth: string; amount: number }>;
  installmentNumber?: number;
  installmentNumbers?: number[];
  installmentAllocations?: Array<{ installmentNumber: number; amount: number; dueDate?: string }>;
  dueDate?: string;
  note?: string;
  status: P2pAssignmentStatus;
  assigneeResponseStatus?: P2pAssigneeResponseStatus;
  assigneeResponseMessage?: string;
  assigneeRespondedAt?: string;
  assigneeNeedsReassignment?: boolean;
  assigneePaymentDetails?: P2pAssigneePaymentDetails;
  linkedTransactionId?: string;
  submittedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancelledReason?: string;
  assignedById: string;
  assignedByName: string;
  assignedByCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface P2pContributionMonthDueItem {
  billingMonth: string;
  targetAmount: number;
  approvedAmount: number;
  pendingAmount: number;
  openAssignedAmount: number;
  remainingDueBeforeP2p: number;
  remainingAssignableAmount: number;
}

export interface P2pInstallmentDueItem {
  loanId: string;
  applicationId: string;
  installmentNumber: number;
  dueDate: string;
  dueMonth: string;
  isOverdue: boolean;
  isDueInRelevantMonth: boolean;
  amount: number;
  paidAmount: number;
  pendingAmount: number;
  openAssignedAmount: number;
  remainingDueBeforeP2p: number;
  remainingAssignableAmount: number;
}

export interface P2pOpenCommitmentItem {
  assignmentId: string;
  paymentType: P2pAssignmentPaymentType;
  targetLoanId: string;
  targetApplicationId?: string;
  recipientUserId: string;
  recipientName: string;
  recipientCode: string;
  assignedAmount: number;
  billingMonth?: string;
  billingMonths?: string[];
  contributionAllocations?: Array<{ billingMonth: string; amount: number }>;
  installmentNumber?: number;
  installmentNumbers?: number[];
  installmentAllocations?: Array<{ installmentNumber: number; amount: number; dueDate?: string }>;
  status: P2pAssignmentStatus;
  note?: string;
  assigneeResponseStatus?: P2pAssigneeResponseStatus;
  assigneeNeedsReassignment?: boolean;
  isPartial?: boolean;
  batchGroupId?: string;
  createdAt: string;
}

export interface P2pMemberDuesSummary {
  memberId: string;
  memberName: string;
  memberCode: string;
  relevantMonth: string;
  currentMonthContributionTarget: number;
  currentMonthContributionPaidOrPending: number;
  currentMonthContributionOpenAssigned: number;
  currentMonthContributionRemainingDue: number;
  unpaidContributionMonths: P2pContributionMonthDueItem[];
  totalContributionDueBeforeP2p: number;
  openAssignedContributionAmount: number;
  availableContributionAssignableDue: number;
  remainingCentralContributionPayable: number;
  hasActiveLoan: boolean;
  activeLoanId?: string;
  activeLoanApplicationId?: string;
  activeLoanTotalRemainingBalance: number;
  currentRelevantKistiDueBeforeP2p: number;
  currentRelevantKistiOpenAssigned: number;
  availableCurrentRelevantKistiAssignableDue: number;
  totalKistiDueBeforeP2p: number;
  openAssignedKistiAmount: number;
  availableKistiAssignableDue: number;
  remainingCentralKistiPayable: number;
  dueInstallments: P2pInstallmentDueItem[];
  nextUpcomingInstallment?: {
    installmentNumber: number;
    dueDate: string;
    amount: number;
  };
  relevantMonthTotalDueBeforeP2p: number;
  totalDueBeforeP2p: number;
  totalOpenP2pAssignedAmount: number;
  totalInFlightP2pSubmittedAmount: number;
  remainingAssignableTotalDue: number;
  remainingCentralTotalPayable: number;
  openCommitments: P2pOpenCommitmentItem[];
}

export interface Contribution {
  id: string;
  userId: string;
  memberName: string;
  memberCode: string;
  billingMonth: string; // YYYY-MM
  amount: number;
  channel: 'bank' | 'mfs';
  providerName: string;
  maskedReference: string;
  receiptPhotoUrl?: string;
  receiptAiSummary?: string;
  batchGroupId?: string;
  encryptedDetails: EncryptedEnvelope;
  decryptedDetails?: ContributionSensitiveDetails;
  status: 'pending' | 'awaiting_recipient_ack' | 'approved' | 'rejected';
  settlementChannel?: SettlementChannel;
  p2pAssignmentId?: string;
  p2pTargetLoanId?: string;
  p2pTargetApplicationId?: string;
  p2pRecipientUserId?: string;
  p2pRecipientName?: string;
  p2pRecipientCode?: string;
  p2pRecipientAccountMasked?: string;
  p2pPayerConfirmedAt?: string;
  p2pRecipientConfirmedAt?: string;
  p2pRecipientConfirmedBy?: string;
  p2pRecipientNote?: string;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewerName?: string;
  reviewNote?: string;
  entryHash: string;
}

export interface LoanVote {
  voterId: string;
  voterName: string;
  voterRole: UserRole;
  decision: 'approve' | 'reject';
  comment?: string;
  castAt: string;
  signatureHash: string;
  isSelf?: boolean;
}

export interface LoanRescheduleRequest {
  requestedMonths: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface RepaymentReceiptDetails {
  referenceId: string;
  senderAccount: string;
  notes?: string;
}

export interface InstallmentSubmissionEntry {
  id: string;
  amount: number;
  status: 'pending_verification' | 'awaiting_recipient_ack' | 'paid' | 'rejected';
  settlementChannel: SettlementChannel;
  batchGroupId?: string;
  p2pAssignmentId?: string;
  p2pTargetLoanId?: string;
  p2pTargetApplicationId?: string;
  p2pRecipientUserId?: string;
  p2pRecipientName?: string;
  p2pRecipientCode?: string;
  p2pRecipientAccountMasked?: string;
  p2pPayerConfirmedAt?: string;
  p2pRecipientConfirmedAt?: string;
  p2pRecipientConfirmedBy?: string;
  p2pRecipientNote?: string;
  submittedAt: string;
  paidAt?: string;
  repaymentChannel?: 'bank' | 'mfs';
  repaymentProvider?: string;
  maskedReference?: string;
  receiptPhotoUrl?: string;
  encryptedReceipt?: EncryptedEnvelope;
  decryptedReceipt?: RepaymentReceiptDetails;
  verifiedBy?: string;
  verifierName?: string;
  rejectionNote?: string;
  rejectedBy?: string;
  rejectedAt?: string;
}

export interface InstallmentItem {
  installmentNumber: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  pendingAmount?: number;
  status: 'scheduled' | 'pending_verification' | 'awaiting_recipient_ack' | 'paid' | 'overdue';
  settlementChannel?: SettlementChannel;
  p2pAssignmentId?: string;
  p2pTargetLoanId?: string;
  p2pTargetApplicationId?: string;
  p2pRecipientUserId?: string;
  p2pRecipientName?: string;
  p2pRecipientCode?: string;
  p2pRecipientAccountMasked?: string;
  p2pPayerConfirmedAt?: string;
  p2pRecipientConfirmedAt?: string;
  p2pRecipientConfirmedBy?: string;
  p2pRecipientNote?: string;
  submittedAt?: string;
  paidAt?: string;
  overdueNotifiedAt?: string;
  repaymentChannel?: 'bank' | 'mfs';
  repaymentProvider?: string;
  maskedReference?: string;
  receiptPhotoUrl?: string;
  encryptedReceipt?: EncryptedEnvelope;
  decryptedReceipt?: RepaymentReceiptDetails;
  verifiedBy?: string;
  verifierName?: string;
  rejectionNote?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  partialSubmissions?: InstallmentSubmissionEntry[];
}

export interface LoanSensitiveDetails {
  emergencyContext: string;
  disbursementAccount: string;
  channel: 'bank' | 'mfs';
  provider: string;
  bankBranch?: string;
  bankAccountName?: string;
}

export interface EligibilityCheck {
  noActiveLoan: boolean;
  noOverdueInstallments: boolean;
  overdueCount?: number;
  activeLoanId?: string;
  activeApplicationId?: string;
  returnedLoanId?: string;
  returnedApplicationId?: string;
  beforeMaturityDate: boolean;
  memberTotalSavings?: number;
  effectiveMaxLoanAmount?: number;
  effectiveMaxInstallmentMonths?: number;
  eligible: boolean;
  reasons: string[];
}

export interface LoanApplicantSignature {
  signedById: string;
  signedByName: string;
  signedByCode: string;
  authMethod: 'pin' | 'password';
  signedAt: string;
  statement: string;
  signatureHash: string;
  signatureImageUrl?: string;
}

export interface ShuraCommitteeReviewEntry {
  memberId: string;
  memberName: string;
  memberCode: string;
  photoUrl?: string;
  decision: 'approve' | 'decline';
  reason?: string;
  reviewedAt: string;
  round: number;
  signatureHash: string;
  isSelf?: boolean;
}

export interface ShuraDeclineSummary {
  round: number;
  declinedById: string;
  declinedByName: string;
  declinedByCode: string;
  reason: string;
  declinedAt: string;
}

export interface AccountsDisbursementRecord {
  disbursedById: string;
  disbursedByName: string;
  disbursedByCode?: string;
  disbursedByRole?: UserRole;
  disbursedAt: string;
  channel: 'bank' | 'mfs';
  provider: string;
  transactionNumber: string;
  receiptPhotoUrl?: string;
  notes?: string;
  signatureHash: string;
  settlementChannel?: SettlementChannel;
  fundingSource?: FundSourceKey;
  fundingBreakdown?: FundSourceAllocationBreakdown;
}

export interface AccountsCommitteeDecision {
  decidedById: string;
  decidedByName: string;
  decidedByCode?: string;
  decidedAt: string;
  action: 'approve_allocate' | 'defer_next_month';
  settlementChannel: SettlementChannel;
  fundingSource: FundSourceKey;
  fundingBreakdown: FundSourceAllocationBreakdown;
  scheduledForMonth?: string;
  note?: string;
  signatureHash: string;
}

export interface ShuraPriorityReviewNotice {
  returnedById: string;
  returnedByName: string;
  returnedByCode?: string;
  returnedAt: string;
  reason: string;
  monthKey: string;
  totalDemand: number;
  collectionGoal: number;
}

export interface CentralChequeDisbursementRecord {
  status: 'pending_bank_entry' | 'disbursed';
  markedById: string;
  markedByName: string;
  markedByCode?: string;
  markedAt: string;
  note?: string;
  chequeNumber?: string;
  chequeDate?: string;
  bankName?: string;
  enteredById?: string;
  enteredByName?: string;
  enteredByCode?: string;
  enteredAt?: string;
  receiptPhotoUrl?: string;
  entryNotes?: string;
}

export interface SignedLoanApplicationDocument {
  schemaVersion: '1.0';
  fundName?: string;
  applicationId: string;
  loanId: string;
  generatedAt: string;
  status: LoanRequest['status'];
  applicant: {
    userId: string;
    name: string;
    memberCode: string;
    email?: string;
    mobile?: string;
    occupation?: string;
    district?: string;
    signatureUrl?: string;
  };
  request: {
    amount: number;
    currency: FundConfig['currency'];
    installmentMonths: number;
    monthlyInstallment: number;
    purpose: string;
    urgencyLevel?: LoanUrgencyLevel;
    emergencyContext?: string;
    channel?: 'bank' | 'mfs';
    provider?: string;
    disbursementAccountMasked?: string;
    firstInstallmentDueDate?: string;
    requestedAt: string;
  };
  eligibilitySnapshot: {
    memberTotalSavings: number;
    savingsCapPct: number;
    effectiveMaxLoanAmount: number;
    capRule: string;
    noActiveLoan: boolean;
    eligible: boolean;
  };
  applicantSignature: LoanApplicantSignature;
  shuraReviewRound?: number;
  shuraAssignedMembers?: Array<{ memberId: string; memberName: string; memberCode: string }>;
  shuraReviews: ShuraCommitteeReviewEntry[];
  shuraRequiredSignatures: number;
  shuraVotesCount?: number;
  shuraDeclineSummary?: ShuraDeclineSummary;
  shuraCompletedAt?: string;
  installments?: Array<{
    installmentNumber: number;
    dueDate: string;
    amount: number;
    paidAmount: number;
    status: InstallmentItem['status'];
  }>;
  accountsDecision?: AccountsCommitteeDecision;
  accountsDisbursement?: AccountsDisbursementRecord;
  documentSha256: string;
}

export interface LoanRequest {
  id: string;
  applicationId?: string;
  borrowerId: string;
  borrowerName: string;
  borrowerCode: string;
  amount: number;
  installmentMonths: number;
  monthlyInstallment: number;
  purpose: string;
  urgencyLevel?: LoanUrgencyLevel;
  priorityScore?: number;
  priorityUpdatedBy?: string;
  priorityUpdatedAt?: string;
  priorityNote?: string;
  encryptedSensitiveNotes: EncryptedEnvelope;
  decryptedSensitiveNotes?: LoanSensitiveDetails;
  status:
    | 'pending_manager_review'
    | 'pending_shura_review'
    | 'shura_declined'
    | 'pending_vote'
    | 'pending_accounts_decision'
    | 'approved_pending_disbursement'
    | 'deferred_next_month'
    | 'active'
    | 'repaid'
    | 'rejected';
  rescheduleRequest?: LoanRescheduleRequest;
  eligibilitySnapshot: EligibilityCheck;
  applicantSignature?: LoanApplicantSignature;
  shuraReviewRound?: number;
  shuraRequiredSignatures?: number;
  shuraVotesCount?: number;
  hasCurrentUserShuraReviewed?: boolean;
  shuraAssignedMembers?: Array<{ memberId: string; memberName: string; memberCode: string }>;
  shuraReviews?: ShuraCommitteeReviewEntry[];
  shuraReviewHistory?: ShuraCommitteeReviewEntry[];
  shuraDeclineSummary?: ShuraDeclineSummary;
  shuraCompletedAt?: string;
  appealNote?: string;
  appealedAt?: string;
  applicantDeclineResponse?: 'acknowledged_dismissed' | 'appealed';
  applicantDeclineRespondedAt?: string;
  accountsDecision?: AccountsCommitteeDecision;
  accountsDisbursement?: AccountsDisbursementRecord;
  shuraPriorityReview?: ShuraPriorityReviewNotice;
  centralChequeDisbursement?: CentralChequeDisbursementRecord;
  deferredFromMonth?: string;
  deferredToMonth?: string;
  deferralReason?: string;
  deferredAt?: string;
  deferredBy?: string;
  p2pFundedAmount?: number;
  p2pFundedContributionsCount?: number;
  signedApplicationJson?: SignedLoanApplicationDocument;
  votes: LoanVote[];
  requiredApprovals: number;
  totalEligibleVoters: number;
  voteInitiatedAt?: string;
  voteInitiatedBy?: string;
  /** ISO timestamp when the secret ballot closes; members may change votes until this time (or until reveal). */
  voteDeadlineAt?: string;
  voteDurationHours?: number;
  voteResultRevealed?: boolean;
  voteResultRevealedAt?: string;
  voteResultRevealedBy?: string;
  totalVotesCast?: number;
  approveCount?: number;
  rejectCount?: number;
  adminVoteLedger?: LoanVote[];
  disbursementSignature?: {
    signedById: string;
    signedByName: string;
    signedByRole: UserRole;
    signedAt: string;
    signatureHash: string;
    transactionNumber?: string;
  };
  installments: InstallmentItem[];
  totalRepaid: number;
  remainingBalance: number;
  requestedAt: string;
  approvedAt?: string;
  adminDecision?: 'approved' | 'rejected';
  adminReviewedAt?: string;
  adminReviewedBy?: string;
  adminReviewNote?: string;
  disbursedAt?: string;
  completedAt?: string;
  entryHash: string;
}

export interface PlacementVote {
  voterId: string;
  voterName: string;
  voterRole: UserRole;
  decision: 'yes' | 'no';
  comment?: string;
  castAt: string;
  signatureHash: string;
  isSelf?: boolean;
}

export interface ProfitDistributionAllocation {
  userId: string;
  memberName: string;
  memberCode: string;
  contributionWeightPct: number;
  payoutAmount: number;
}

export interface ProfitDistributionRecord {
  id: string;
  periodLabel: string;
  realizedProfit: number;
  coopSharePct: number;
  distributablePool: number;
  distributedAt: string;
  distributedBy: string;
  allocations: ProfitDistributionAllocation[];
}

export interface HalalProject {
  id: string;
  title: string;
  sector: string;
  shariahStructure: 'Mudarabah' | 'Musharakah' | 'Murabahah';
  targetAllocation: number;
  projectedAnnualReturn: string;
  riskTier: 'Conservative' | 'Balanced' | 'Growth';
  status: 'proposed' | 'vetted' | 'active_post_maturity';
  shariahScholarNote: string;
  createdAt: string;
  votingStatus: 'open' | 'approved' | 'rejected';
  votes: PlacementVote[];
  requiredApprovals: number;
  totalEligibleVoters: number;
  voteResultRevealed?: boolean;
  revealedAt?: string;
  revealedBy?: string;
  totalVotesCast?: number;
  yesCount?: number;
  noCount?: number;
  adminVoteLedger?: PlacementVote[];
  proposedBy?: string;
  approvedAt?: string;
  realizedProfitTotal?: number;
  distributions?: ProfitDistributionRecord[];
}

