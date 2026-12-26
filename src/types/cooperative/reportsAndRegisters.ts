import type {
  UserRole,
  CentralAccountConfig,
  FundConfig,
} from './usersAndConfig.ts';
import type {
  SettlementChannel,
  LoanUrgencyLevel,
  P2pAssignmentPaymentType,
  P2pAssignmentStatus,
  Contribution,
  InstallmentItem,
  LoanRequest,
} from './financeAndLoans.ts';

export interface MonthlySheetSummaryMetrics {
  contributionAmount: number;
  qardHasanAmount: number;
  dueHasanaAmount: number;
}

export interface MonthlySheetUserThisMonthMetrics extends MonthlySheetSummaryMetrics {
  repaidAmount: number;
  dueChangeAmount: number;
}

export interface MonthlySheetMemberRow {
  serialNo: number;
  userId: string;
  name: string;
  memberCode: string;
  photoUrl?: string;
  role: UserRole;
  mobile: string;
  email: string;
  contributionStatus: 'paid' | 'partial' | 'pending' | 'due';
  contributionAmount: number;
  contributionPendingAmount: number;
  contributionTarget: number;
  hasQardHasan: boolean;
  qardHasanAmount: number;
  activeLoanId?: string;
  activeApplicationId?: string;
  dueHasanaAmount: number;
  installmentDueThisMonth: number;
  thisMonthInstallmentStatus?: 'paid' | 'due' | 'partial' | 'pending' | 'none';
  thisMonthInstallmentTarget?: number;
  thisMonthInstallmentPaid?: number;
  thisMonthInstallmentDue?: number;
  overallQardDueMonths?: number;
  overallContributionDueMonths?: number;
  overallContributionDueAmount?: number;
  netAmanahBalance?: number;
  previousSummary: MonthlySheetSummaryMetrics;
  thisMonth: MonthlySheetUserThisMonthMetrics;
  thisMonthSummary: MonthlySheetSummaryMetrics;
}

export interface MonthlySheetData {
  month: string; // YYYY-MM
  previousMonth: string; // YYYY-MM
  nextMonth: string; // YYYY-MM
  currency: FundConfig['currency'];
  monthlyTarget: number;
  availableMonths: string[];
  previousMonthSummary: MonthlySheetSummaryMetrics;
  thisMonthOnly: MonthlySheetSummaryMetrics;
  thisMonthRepaidAmount: number;
  thisMonthSummary: MonthlySheetSummaryMetrics; // previous + this month (rolls into next month's previousMonthSummary)
  fundSummary: {
    fundHeight: number;
    totalQardHasan: number;
    totalDueHasana: number;
  };
  rows: MonthlySheetMemberRow[];
}

export type CommitteeKey = 'shura' | 'accounts' | 'bank_holders';

export const COMMITTEE_SEAT_LIMITS: Record<CommitteeKey, number> = {
  shura: 5,
  accounts: 4,
  bank_holders: 3,
};

export const TOTAL_COMMITTEE_SEATS =
  COMMITTEE_SEAT_LIMITS.shura +
  COMMITTEE_SEAT_LIMITS.accounts +
  COMMITTEE_SEAT_LIMITS.bank_holders;

export type CommitteeEndDateMode = 'auto' | 'custom';

export function areAllCommitteeSeatsFilled(counts: {
  shuraCount: number;
  accountsCount: number;
  bankHolderCount: number;
}): boolean {
  return (
    counts.shuraCount >= COMMITTEE_SEAT_LIMITS.shura &&
    counts.accountsCount >= COMMITTEE_SEAT_LIMITS.accounts &&
    counts.bankHolderCount >= COMMITTEE_SEAT_LIMITS.bank_holders
  );
}

export interface CommitteeMemberSeat {
  memberId: string;
  memberName: string;
  memberCode: string;
  photoUrl?: string;
  role: UserRole;
  roles?: UserRole[];
  assignedAt: string;
  note?: string;
  isSmsReceiver?: boolean;
}

export interface CommitteeTerm {
  id: string;
  termNumber: number;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: 'active' | 'archived';
  shuraMembers: CommitteeMemberSeat[];
  accountsMembers: CommitteeMemberSeat[];
  bankHolderMembers: CommitteeMemberSeat[];
  smsReceiverMemberId?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy?: string;
  archivedAt?: string;
  archivedBy?: string;
}

export interface CommitteeEligibleMember {
  id: string;
  name: string;
  memberCode: string;
  role: UserRole;
  roles: UserRole[];
  photoUrl?: string;
  joinedAt: string;
}

export interface OrgStructureSummary {
  siteAdmins: CommitteeEligibleMember[];
  generalMembersCount: number;
}

export interface CommitteesOverviewPayload {
  activeTerm: CommitteeTerm | null;
  historyTerms: CommitteeTerm[];
  eligibleMembers: CommitteeEligibleMember[];
  orgSummary: OrgStructureSummary;
  seatLimits: Record<CommitteeKey, number>;
  termLengthYears: number;
  isActiveTermExpired: boolean;
  daysRemaining: number | null;
}

export type MonthlyPaymentOrderStatus =
  | 'settled'
  | 'in_review'
  | 'p2p_assigned'
  | 'split'
  | 'central_due';

export type MonthlyPaymentOrderRoute = 'none' | 'central' | 'p2p' | 'split';

export type MonthlyPaymentOrderKind = 'none' | 'savings' | 'installment' | 'both';

export interface MonthlyPaymentOrderDestination {
  assignmentId: string;
  paymentType: P2pAssignmentPaymentType;
  amount: number;
  status: P2pAssignmentStatus;
  recipientCode: string;
  recipientName?: string;
  targetApplicationId?: string;
  channel?: 'bank' | 'mfs';
  provider?: string;
  accountMasked?: string;
  isPartial: boolean;
  batchGroupId?: string;
  billingMonths?: string[];
  installmentNumbers?: number[];
  note?: string;
}

export interface MonthlyPaymentOrderSavingsMonthItem {
  billingMonth: string;
  targetAmount: number;
  remainingDueBeforeP2p: number;
  openP2pAssigned: number;
  remainingCentralPayable: number;
}

export interface MonthlyPaymentOrderInstallmentItem {
  installmentNumber: number;
  dueDate: string;
  amount: number;
  remainingDueBeforeP2p: number;
  openP2pAssigned: number;
  remainingCentralPayable: number;
  isOverdue: boolean;
}

export interface MonthlyPaymentOrderRow {
  serialNo: number;
  orderRef: string;
  memberId: string;
  memberCode: string;
  memberName?: string;
  isCurrentUser: boolean;
  month: string;
  orderKind: MonthlyPaymentOrderKind;
  route: MonthlyPaymentOrderRoute;
  status: MonthlyPaymentOrderStatus;
  currentMonthTarget: number;
  currentMonthPaidOrPending: number;
  savingsDueMonthsCount: number;
  savingsDueBeforeP2p: number;
  savingsP2pAssigned: number;
  savingsCentralDue: number;
  hasActiveLoan: boolean;
  activeLoanApplicationId?: string;
  kistiDueCount: number;
  kistiDueBeforeP2p: number;
  kistiP2pAssigned: number;
  kistiCentralDue: number;
  totalOrderBeforeP2p: number;
  totalP2pAssigned: number;
  totalCentralDue: number;
  totalInFlightSubmitted: number;
  isConsolidatedOrder: boolean;
  unpaidMonths: MonthlyPaymentOrderSavingsMonthItem[];
  dueInstallments: MonthlyPaymentOrderInstallmentItem[];
  p2pDestinations: MonthlyPaymentOrderDestination[];
}

export interface MonthlyPaymentOrdersSummary {
  totalMembers: number;
  membersSettled: number;
  membersInReview: number;
  membersCentralDue: number;
  membersP2pAssigned: number;
  membersSplit: number;
  totalSavingsTargetCurrentMonth: number;
  totalSavingsDueBeforeP2p: number;
  totalKistiDueBeforeP2p: number;
  totalOrderBeforeP2p: number;
  totalP2pAssigned: number;
  totalCentralDue: number;
  totalInFlightSubmitted: number;
}

export interface MonthlyPaymentOrderIssuedMeta {
  id: string;
  month: string;
  version: number;
  issuedAt: string;
  issuedById: string;
  issuedByCode: string;
  issuedByName?: string;
  note?: string;
  notifiedMemberCount: number;
  updatedAt?: string;
  updatedByCode?: string;
}

export interface MonthlyPaymentOrderBatch {
  id: string;
  month: string;
  version: number;
  status: 'issued';
  issuedAt: string;
  issuedById: string;
  issuedByName: string;
  issuedByCode: string;
  note?: string;
  notifiedMemberCount: number;
  updatedAt: string;
  updatedById: string;
  updatedByName: string;
  updatedByCode: string;
  snapshotSummary: MonthlyPaymentOrdersSummary;
}

export interface MonthlyPaymentOrdersReport {
  month: string;
  currentMonthKey: string;
  previousMonth: string;
  nextMonth: string;
  availableMonths: string[];
  issuedMonths: string[];
  issued: boolean;
  isDraftPreview: boolean;
  canIssue: boolean;
  issuedMeta: MonthlyPaymentOrderIssuedMeta | null;
  currency: FundConfig['currency'];
  fundName: string;
  generatedAt: string;
  privacyScoped: boolean;
  centralAccount: CentralAccountConfig | null;
  summary: MonthlyPaymentOrdersSummary;
  rows: MonthlyPaymentOrderRow[];
}

export type CoopRegisterTab = 'qard-hasan' | 'savings';

export interface CoopRegisterInstallmentSummary {
  installmentNumber: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  pendingAmount: number;
  status: InstallmentItem['status'];
  settlementChannel?: SettlementChannel;
  repaymentChannel?: 'bank' | 'mfs';
  repaymentProvider?: string;
  maskedReference?: string;
  submittedAt?: string;
  paidAt?: string;
}

export interface CoopRegisterLoanSummary {
  id: string;
  applicationId: string;
  borrowerId: string;
  borrowerName: string;
  borrowerCode: string;
  amount: number;
  installmentMonths: number;
  monthlyInstallment: number;
  paidInstallmentsCount: number;
  totalRepaid: number;
  remainingBalance: number;
  purpose: string;
  urgencyLevel?: LoanUrgencyLevel;
  status: LoanRequest['status'];
  monthKey: string;
  requestedAt: string;
  approvedAt?: string;
  disbursedAt?: string;
  completedAt?: string;
  deferredToMonth?: string;
  shuraVotesCount: number;
  shuraRequiredSignatures: number;
  shuraReviewRound: number;
  hasDisbursement: boolean;
  disbursementChannel?: 'bank' | 'mfs';
  disbursementProvider?: string;
  disbursementRefMasked?: string;
  settlementChannel?: SettlementChannel;
  installments: CoopRegisterInstallmentSummary[];
}

export interface CoopRegisterSavingsSummary {
  id: string;
  userId: string;
  memberName: string;
  memberCode: string;
  billingMonth: string;
  amount: number;
  channel: 'bank' | 'mfs';
  providerName: string;
  settlementChannel?: SettlementChannel;
  maskedReference: string;
  status: Contribution['status'];
  submittedAt: string;
  reviewedAt?: string;
  batchGroupId?: string;
}

export interface CoopRegisterLoansResponse {
  currency: FundConfig['currency'];
  projectStartDate?: string;
  availableMonths: string[];
  items: CoopRegisterLoanSummary[];
  counts: {
    total: number;
    active: number;
    repaid: number;
    inReview: number;
    deferred: number;
    rejected: number;
  };
}

export interface CoopRegisterSavingsResponse {
  currency: FundConfig['currency'];
  projectStartDate?: string;
  availableMonths: string[];
  items: CoopRegisterSavingsSummary[];
  counts: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    totalApprovedAmount: number;
  };
}


