'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import Skeleton from 'react-loading-skeleton';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  Ban,
  CalendarClock,
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  HandCoins,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  Vote,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ActiveMemberDirectoryItem,
  Contribution,
  CoopMeeting,
  DashboardOverview,
  DecisionPoll,
  FundConfig,
  HalalProject,
  InstallmentSubmissionEntry,
  LoanRequest,
  P2pAssignmentPaymentType,
  P2pAssignmentStatus,
  P2pMemberDuesSummary,
  P2pPaymentAssignment,
  ProfileChangeRequest,
  PublicUser,
} from '../../types/cooperative.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { api } from '../../utils/api.ts';
import {
  formatBillingMonth,
  formatDateTime,
  formatMoney,
  formatShortDate,
  getDhakaCurrentYearMonth,
  round2,
} from '../../utils/format.ts';
import { computeTargetLoanP2pFundingSummary } from '../../utils/p2pDues.ts';
import { formatProfileChangeEntries } from '../../utils/profileChanges.ts';
import {
  type CommitteeDeskUrlSlug,
  getAllowedCommitteeDeskTabs,
  getAllowedCommitteeDeskTabsForSlug,
} from '../../utils/navigation.ts';
import { toSafeHref } from '../../utils/safeUrl.ts';
import { useLocale, useTranslations } from 'next-intl';
import { ActionModal, type ActionModalDetailItem } from '../forms/ActionModal.tsx';
import {
  MeetingRescheduleRespondModal,
  type RescheduleRespondTarget,
} from './MeetingRescheduleRespondModal.tsx';
import { CollectionGoalChart } from '../dashboard/CollectionGoalChart.tsx';
import { HisabDeskDuesPanel, type HisabSubTab } from '../contributions/HisabDeskDuesPanel.tsx';
import { MonthlyPaymentOrdersView } from '../contributions/MonthlyPaymentOrdersView.tsx';
import { MultiMemberP2pAssignModal } from '../contributions/MultiMemberP2pAssignModal.tsx';
import { ProfileChangeDiffPreview } from '../members/ProfileChangeDiffPreview.tsx';
import { SignedLoanDossierModal } from '../loans/SignedLoanDossierModal.tsx';
import { StatusText } from '../layout/StatusText.tsx';
import { useToast } from '../layout/ToastProvider.tsx';
import { ContributionVerificationTab } from './committee-desk/ContributionVerificationTab.tsx';
import { InstallmentVerificationTab } from './committee-desk/InstallmentVerificationTab.tsx';
import { GovernanceBallotsTab } from './committee-desk/GovernanceBallotsTab.tsx';
import { MeetingsAndProfileRequestsTab } from './committee-desk/MeetingsAndProfileRequestsTab.tsx';
import { CollectionGoalProgressBanner } from './committee-desk/CollectionGoalProgressBanner.tsx';
import { CentralChequeDisbursementsPanel } from './committee-desk/CentralChequeDisbursementsPanel.tsx';
import { QardHasanWorkflowTab } from './committee-desk/QardHasanWorkflowTab.tsx';
import { P2pPaymentAssignmentModal } from './committee-desk/P2pPaymentAssignmentModal.tsx';

export type CommitteeDeskTab =
  | 'contributions'
  | 'qard-hasan'
  | 'p2p-routing'
  | 'installments'
  | 'ballots'
  | 'meetings-profiles';

type DeskModalState =
  | {
      mode: 'confirm';
      tone: 'emerald' | 'amber' | 'red';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
      customContent?: ReactNode;
      maxWidthClass?: string;
      confirmLabel: string;
      inputLabel?: string;
      inputPlaceholder?: string;
      inputRequired?: boolean;
      inputMultiline?: boolean;
      initialInputValue?: string;
      run: (inputValue: string) => Promise<void>;
    }
  | {
      mode: 'notice';
      tone: 'emerald' | 'amber' | 'red' | 'slate';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
      customContent?: ReactNode;
    };

interface CommitteeDeskViewProps {
  user: PublicUser;
  config: FundConfig | null;
  treasury?: DashboardOverview['treasury'] | null;
  isAccountsMember?: boolean;
  isShuraMember?: boolean;
  isBankHolderMember?: boolean;
  isSmsReceiver?: boolean;
  hasDesignatedSmsReceiver?: boolean;
  smsReceiverMemberName?: string;
  smsReceiverMemberCode?: string;
  isCommitteeStaff?: boolean;
  hasSeatedAccountsCommittee?: boolean;
  loading?: boolean;
  availableLiquidity: number;
  contributions: Contribution[];
  loans: LoanRequest[];
  halalProjects: HalalProject[];
  polls: DecisionPoll[];
  meetings: CoopMeeting[];
  profileChangeRequests: ProfileChangeRequest[];
  deskSlug?: CommitteeDeskUrlSlug | null;
  requestedTab?: { tab: CommitteeDeskTab; key: number } | null;
  onTabChange?: (tab: CommitteeDeskTab) => void;
  onViewMemberProfile?: (memberId: string) => void;
  onNavigateToMeetings?: () => void;
  onNavigateToVoting?: () => void;
  onRefresh: () => Promise<void>;
}

export function CommitteeDeskView({
  user,
  config,
  treasury = null,
  isAccountsMember = false,
  isShuraMember = false,
  isBankHolderMember = false,
  isSmsReceiver = false,
  hasDesignatedSmsReceiver = false,
  smsReceiverMemberName,
  smsReceiverMemberCode,
  hasSeatedAccountsCommittee = false,
  loading = false,
  availableLiquidity,
  contributions,
  loans,
  halalProjects,
  polls,
  meetings,
  profileChangeRequests,
  deskSlug = null,
  requestedTab = null,
  onTabChange,
  onViewMemberProfile,
  onNavigateToMeetings,
  onNavigateToVoting,
  onRefresh,
}: CommitteeDeskViewProps) {
  const t = useTranslations('ManagerDesk');
  const tLoans = useTranslations('Loans');
  const tVoting = useTranslations('Voting');
  const tCommon = useTranslations('Common');
  const tRoles = useTranslations('Common.roles');
  const tP2pResp = useTranslations('Notifications.p2pResponse');
  const toast = useToast();
  const queryClient = useQueryClient();
  const ccy = config?.currency || 'BDT';
  const canConfirmCentral = hasDesignatedSmsReceiver
    ? Boolean(isSmsReceiver)
    : isAccountsMember || (!hasSeatedAccountsCommittee && user.role === 'admin');
  const canVerifyOwnAsSmsReceiver = hasDesignatedSmsReceiver && Boolean(isSmsReceiver);
  const canActAsAccountsCommittee =
    isAccountsMember || (!hasSeatedAccountsCommittee && user.role === 'admin');
  const canCreatePoll = isShuraMember;
  const centralVerifierOnlyNote = hasDesignatedSmsReceiver
    ? smsReceiverMemberName
      ? t('smsReceiverOnlyNote', {
          name: smsReceiverMemberCode
            ? `${smsReceiverMemberName} (${smsReceiverMemberCode})`
            : smsReceiverMemberName,
        })
      : t('smsReceiverOnlyFallbackNote')
    : t('accountsOnlyNote');
  const roleLabel = (role: string) => (tRoles.has(role) ? tRoles(role) : role);
  const locale = useLocale();
  const isBn = locale === 'bn';
  const [rescheduleRespondTarget, setRescheduleRespondTarget] =
    useState<RescheduleRespondTarget | null>(null);
  const [activeTab, setActiveTab] = useState<CommitteeDeskTab>(
    requestedTab?.tab || 'p2p-routing'
  );
  const hasUserSelectedTabRef = useRef(Boolean(requestedTab));
  const [contribSearch, setContribSearch] = useState('');
  const [instSearch, setInstSearch] = useState('');
  const [selectedContribIds, setSelectedContribIds] = useState<string[]>([]);
  const [selectedInstKeys, setSelectedInstKeys] = useState<string[]>([]);
  const contribSelectAllRef = useRef<HTMLInputElement | null>(null);
  const instSelectAllRef = useRef<HTMLInputElement | null>(null);
  const [modal, setModal] = useState<DeskModalState | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [priorityUpdatingId, setPriorityUpdatingId] = useState<string | null>(null);
  const [dossierLoan, setDossierLoan] = useState<LoanRequest | null>(null);
  const [chequeModalLoan, setChequeModalLoan] = useState<LoanRequest | null>(null);
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeBankName, setChequeBankName] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [chequeNotes, setChequeNotes] = useState('');
  const [chequeBusy, setChequeBusy] = useState(false);

  const activeRoleKey = `${deskSlug || ''}:${user.role}:${isAccountsMember}:${isShuraMember}:${isBankHolderMember}:${isSmsReceiver}`;
  const prevRoleKeyRef = useRef(activeRoleKey);

  // P2P Routing & Payment Assignment state
  const ALL_DUE_OPTION = '__ALL_DUE__';
  const currentMonthKey = getDhakaCurrentYearMonth().monthKey;
  const [p2pRelevantMonth, setP2pRelevantMonth] = useState(currentMonthKey);
  const [p2pMode, setP2pMode] = useState<'contribution' | 'installment' | 'both'>('contribution');
  const [p2pPayerUserId, setP2pPayerUserId] = useState('');
  const [p2pTargetLoanId, setP2pTargetLoanId] = useState('');
  const [p2pContribAmountMode, setP2pContribAmountMode] = useState<'full' | 'partial'>('full');
  const [p2pContribAmount, setP2pContribAmount] = useState<string>(
    config?.monthlyContributionAmount ? String(config.monthlyContributionAmount) : ''
  );
  const [p2pBillingMonth, setP2pBillingMonth] = useState(ALL_DUE_OPTION);
  const [p2pInstallmentNumber, setP2pInstallmentNumber] = useState<string>(ALL_DUE_OPTION);
  const [p2pKistiAmountMode, setP2pKistiAmountMode] = useState<'full' | 'partial'>('full');
  const [p2pKistiAmount, setP2pKistiAmount] = useState<string>('');
  const [p2pNote, setP2pNote] = useState('');
  const [p2pSubmitting, setP2pSubmitting] = useState(false);
  const [p2pStatusFilter, setP2pStatusFilter] = useState<'all' | P2pAssignmentStatus>('all');
  const [p2pTypeFilter, setP2pTypeFilter] = useState<'all' | P2pAssignmentPaymentType>('all');
  const [hisabSubTab, setHisabSubTab] = useState<HisabSubTab>('applications');
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [multiAssignLoanId, setMultiAssignLoanId] = useState<string | null>(null);

  const p2pAssignmentsQuery = useQuery({
    queryKey: queryKeys.dashboard.p2pAssignments(),
    queryFn: () => api.getP2pAssignments(),
    refetchInterval: activeTab === 'p2p-routing' ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  const p2pTargetsQuery = useQuery({
    queryKey: ['dashboard', 'p2p-targets'] as const,
    queryFn: () => api.getP2pTargets(),
    enabled: activeTab === 'p2p-routing',
  });
  const p2pPayerDuesQuery = useQuery({
    queryKey: queryKeys.dashboard.p2pPayerDues(p2pRelevantMonth),
    queryFn: () => api.getP2pPayerDues(p2pRelevantMonth),
    enabled: activeTab === 'p2p-routing',
    refetchInterval: activeTab === 'p2p-routing' ? 30_000 : false,
    refetchIntervalInBackground: false,
  });
  const activeMembersQuery = useQuery({
    queryKey: queryKeys.members.active(),
    queryFn: () => api.getActiveMembers(),
    enabled: activeTab === 'p2p-routing',
  });

  const p2pAssignments: P2pPaymentAssignment[] = p2pAssignmentsQuery.data?.assignments ?? [];
  const activeP2pAssignmentsCount = p2pAssignments.filter(
    (a) => a.status === 'assigned' || a.status === 'submitted'
  ).length;
  const eligibleP2pTargets = useMemo(() => {
    const apiTargets = p2pTargetsQuery.data?.targets ?? [];
    const seen = new Set(apiTargets.map((tItem) => tItem.loanId));
    const fallbackLoans = loans
      .filter(
        (l) =>
          !seen.has(l.id) &&
          (l.status === 'approved_pending_disbursement' || l.status === 'pending_accounts_decision') &&
          l.accountsDecision?.settlementChannel !== 'central_account'
      )
      .map((l) => {
        const funding = computeTargetLoanP2pFundingSummary(
          { contributions, loans, p2pAssignments },
          l.id
        );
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
          urgencyLevel: l.urgencyLevel || ('normal' as const),
          priorityScore: l.priorityScore || 0,
          isDesignatedP2p: l.accountsDecision?.settlementChannel === 'p2p',
          fundingSource: l.accountsDecision?.fundingSource || ('monthly_contributions' as const),
          payoutChannel: l.decryptedSensitiveNotes?.channel || ('mfs' as const),
          provider: l.decryptedSensitiveNotes?.provider || '—',
          disbursementAccount: l.decryptedSensitiveNotes?.disbursementAccount || '',
          accountMasked: l.decryptedSensitiveNotes?.disbursementAccount || '—',
        };
      });
    return [...apiTargets, ...fallbackLoans];
  }, [p2pTargetsQuery.data?.targets, loans, contributions, p2pAssignments]);

  const activeMemberOptions: ActiveMemberDirectoryItem[] = useMemo(
    () => activeMembersQuery.data?.members ?? [],
    [activeMembersQuery.data?.members]
  );

  const payerDuesList: P2pMemberDuesSummary[] = useMemo(
    () => p2pPayerDuesQuery.data?.members ?? [],
    [p2pPayerDuesQuery.data?.members]
  );

  const payerDuesById = useMemo(
    () => new Map(payerDuesList.map((m) => [m.memberId, m])),
    [payerDuesList]
  );

  const selectedTargetLoan = useMemo(
    () => eligibleP2pTargets.find((target) => target.loanId === p2pTargetLoanId) || null,
    [eligibleP2pTargets, p2pTargetLoanId]
  );

  const selectedTargetRemainingAssignable = useMemo(
    () =>
      selectedTargetLoan
        ? round2(
            Math.max(
              0,
              selectedTargetLoan.remainingAssignableAmount ?? selectedTargetLoan.remainingToFund
            )
          )
        : 0,
    [selectedTargetLoan]
  );

  const selectedPayerDues = useMemo(
    () => (p2pPayerUserId ? payerDuesById.get(p2pPayerUserId) || null : null),
    [payerDuesById, p2pPayerUserId]
  );

  const selectableContribMonths = useMemo(
    () =>
      (selectedPayerDues?.unpaidContributionMonths ?? []).filter(
        (m) => m.remainingAssignableAmount > 0
      ),
    [selectedPayerDues]
  );

  const selectableDueInstallments = useMemo(
    () =>
      (selectedPayerDues?.dueInstallments ?? []).filter(
        (inst) => inst.remainingAssignableAmount > 0
      ),
    [selectedPayerDues]
  );

  const canPayerPayContrib =
    (selectedPayerDues?.availableContributionAssignableDue ?? 0) > 0 &&
    selectableContribMonths.length > 0;
  const canPayerPayKisti =
    (selectedPayerDues?.availableKistiAssignableDue ?? 0) > 0 &&
    selectableDueInstallments.length > 0;
  const canPayerPayBoth = canPayerPayContrib && canPayerPayKisti;

  const isConsolidatedContrib =
    selectableContribMonths.length > 1 && p2pBillingMonth === ALL_DUE_OPTION;
  const isConsolidatedKisti =
    selectableDueInstallments.length > 1 && p2pInstallmentNumber === ALL_DUE_OPTION;

  const selectedContribMonthItem = useMemo(
    () =>
      isConsolidatedContrib
        ? null
        : selectableContribMonths.find((m) => m.billingMonth === p2pBillingMonth) ||
          selectableContribMonths[0] ||
          null,
    [isConsolidatedContrib, selectableContribMonths, p2pBillingMonth]
  );

  const selectedKistiDueItem = useMemo(
    () =>
      isConsolidatedKisti
        ? null
        : selectableDueInstallments.find(
            (inst) => String(inst.installmentNumber) === p2pInstallmentNumber
          ) ||
          selectableDueInstallments[0] ||
          null,
    [isConsolidatedKisti, selectableDueInstallments, p2pInstallmentNumber]
  );

  const contribScopeMaxAmount = useMemo(() => {
    if (!selectedPayerDues) return 0;
    if (isConsolidatedContrib) {
      return round2(Math.max(0, selectedPayerDues.availableContributionAssignableDue));
    }
    return round2(Math.max(0, selectedContribMonthItem?.remainingAssignableAmount ?? 0));
  }, [selectedPayerDues, isConsolidatedContrib, selectedContribMonthItem]);

  const kistiScopeMaxAmount = useMemo(() => {
    if (!selectedPayerDues) return 0;
    if (isConsolidatedKisti) {
      return round2(Math.max(0, selectedPayerDues.availableKistiAssignableDue));
    }
    return round2(Math.max(0, selectedKistiDueItem?.remainingAssignableAmount ?? 0));
  }, [selectedPayerDues, isConsolidatedKisti, selectedKistiDueItem]);

  useEffect(() => {
    if (!p2pTargetLoanId && eligibleP2pTargets.length > 0) {
      const firstOpen =
        eligibleP2pTargets.find(
          (tItem) => (tItem.remainingAssignableAmount ?? tItem.remainingToFund) > 0
        ) || eligibleP2pTargets[0];
      setP2pTargetLoanId(firstOpen.loanId);
    }
  }, [eligibleP2pTargets, p2pTargetLoanId]);

  useEffect(() => {
    if (selectedTargetLoan && p2pPayerUserId === selectedTargetLoan.borrowerId) {
      setP2pPayerUserId('');
    }
  }, [selectedTargetLoan, p2pPayerUserId]);

  // Synchronize mode, unpaid billing month, due installment, and full defaults whenever payer or dues change
  useEffect(() => {
    if (!selectedPayerDues) return;

    if (p2pMode === 'both' && !canPayerPayBoth) {
      if (canPayerPayContrib) setP2pMode('contribution');
      else if (canPayerPayKisti) setP2pMode('installment');
    } else if (p2pMode === 'contribution' && !canPayerPayContrib && canPayerPayKisti) {
      setP2pMode('installment');
    } else if (p2pMode === 'installment' && !canPayerPayKisti && canPayerPayContrib) {
      setP2pMode('contribution');
    }

    if (selectableContribMonths.length > 1) {
      if (p2pContribAmountMode === 'full') {
        if (p2pBillingMonth !== ALL_DUE_OPTION) {
          setP2pBillingMonth(ALL_DUE_OPTION);
        }
        setP2pContribAmount(String(selectedPayerDues.availableContributionAssignableDue));
      } else {
        const matched =
          p2pBillingMonth === ALL_DUE_OPTION ||
          selectableContribMonths.some((m) => m.billingMonth === p2pBillingMonth);
        if (!matched) {
          setP2pBillingMonth(ALL_DUE_OPTION);
        }
      }
    } else if (selectableContribMonths.length === 1) {
      const onlyMonth = selectableContribMonths[0];
      if (p2pBillingMonth !== onlyMonth.billingMonth) {
        setP2pBillingMonth(onlyMonth.billingMonth);
      }
      if (p2pContribAmountMode === 'full') {
        setP2pContribAmount(String(onlyMonth.remainingAssignableAmount));
      }
    } else {
      setP2pContribAmount('0');
    }

    if (selectableDueInstallments.length > 1) {
      if (p2pKistiAmountMode === 'full') {
        if (p2pInstallmentNumber !== ALL_DUE_OPTION) {
          setP2pInstallmentNumber(ALL_DUE_OPTION);
        }
        setP2pKistiAmount(String(selectedPayerDues.availableKistiAssignableDue));
      } else {
        const matched =
          p2pInstallmentNumber === ALL_DUE_OPTION ||
          selectableDueInstallments.some(
            (inst) => String(inst.installmentNumber) === p2pInstallmentNumber
          );
        if (!matched) {
          setP2pInstallmentNumber(ALL_DUE_OPTION);
        }
      }
    } else if (selectableDueInstallments.length === 1) {
      const onlyInst = selectableDueInstallments[0];
      if (p2pInstallmentNumber !== String(onlyInst.installmentNumber)) {
        setP2pInstallmentNumber(String(onlyInst.installmentNumber));
      }
      if (p2pKistiAmountMode === 'full') {
        setP2pKistiAmount(String(onlyInst.remainingAssignableAmount));
      }
    } else {
      setP2pInstallmentNumber('');
      setP2pKistiAmount('0');
    }
  }, [
    selectedPayerDues,
    p2pMode,
    canPayerPayBoth,
    canPayerPayContrib,
    canPayerPayKisti,
    selectableContribMonths,
    selectableDueInstallments,
    p2pBillingMonth,
    p2pRelevantMonth,
    p2pInstallmentNumber,
    p2pContribAmountMode,
    p2pKistiAmountMode,
  ]);

  const includeContribInForm = p2pMode === 'contribution' || p2pMode === 'both';
  const includeKistiInForm = p2pMode === 'installment' || p2pMode === 'both';

  const plannedContribAmount = includeContribInForm
    ? p2pContribAmountMode === 'full'
      ? contribScopeMaxAmount
      : round2(Number(p2pContribAmount) || 0)
    : 0;
  const plannedKistiAmount = includeKistiInForm
    ? p2pKistiAmountMode === 'full'
      ? kistiScopeMaxAmount
      : round2(Number(p2pKistiAmount) || 0)
    : 0;
  const plannedTotalAmount = round2(plannedContribAmount + plannedKistiAmount);

  const p2pValidationError = useMemo(() => {
    if (!selectedTargetLoan) return t('p2pSelectRequiredError');
    if (selectedTargetRemainingAssignable <= 0) {
      return t('p2pTargetFullyAssignedError', {
        name: selectedTargetLoan.borrowerName,
        amount: formatMoney(selectedTargetLoan.amount, ccy),
      });
    }
    if (!p2pPayerUserId) return null;
    if (!selectedPayerDues) return null;
    if (selectedPayerDues.remainingAssignableTotalDue <= 0) {
      return t('p2pNoRemainingDueError', { name: selectedPayerDues.memberName });
    }
    if (includeContribInForm) {
      if (!canPayerPayContrib || (!isConsolidatedContrib && !selectedContribMonthItem)) {
        return t('p2pNoContribDueError', { name: selectedPayerDues.memberName });
      }
      if (!Number.isFinite(plannedContribAmount) || plannedContribAmount <= 0) {
        return t('p2pInvalidAmountError');
      }
      if (plannedContribAmount > contribScopeMaxAmount) {
        return t('p2pContribExceedsCapError', {
          cap: formatMoney(contribScopeMaxAmount, ccy),
          month: isConsolidatedContrib
            ? t('p2pAllUnpaidMonthsShort', { count: selectableContribMonths.length })
            : formatBillingMonth(selectedContribMonthItem?.billingMonth || p2pRelevantMonth),
        });
      }
    }
    if (includeKistiInForm) {
      if (!selectedPayerDues.hasActiveLoan) {
        return t('p2pPayerNoActiveLoanHint');
      }
      if (!canPayerPayKisti || (!isConsolidatedKisti && !selectedKistiDueItem)) {
        return t('p2pNoKistiDueError', { name: selectedPayerDues.memberName });
      }
      if (!Number.isFinite(plannedKistiAmount) || plannedKistiAmount <= 0) {
        return t('p2pInvalidAmountError');
      }
      if (plannedKistiAmount > kistiScopeMaxAmount) {
        return t('p2pKistiExceedsCapError', {
          cap: formatMoney(kistiScopeMaxAmount, ccy),
          num: isConsolidatedKisti
            ? selectableDueInstallments.map((i) => i.installmentNumber).join(', ')
            : String(selectedKistiDueItem?.installmentNumber || ''),
        });
      }
    }
    if (plannedTotalAmount <= 0) {
      return t('p2pInvalidAmountError');
    }
    if (plannedTotalAmount > selectedPayerDues.remainingAssignableTotalDue) {
      return t('p2pTotalExceedsHeadroomError', {
        total: formatMoney(plannedTotalAmount, ccy),
        headroom: formatMoney(selectedPayerDues.remainingAssignableTotalDue, ccy),
      });
    }
    if (plannedTotalAmount > selectedTargetRemainingAssignable) {
      return t('p2pExceedsTargetLoanHardError', {
        planned: formatMoney(plannedTotalAmount, ccy),
        remaining: formatMoney(selectedTargetRemainingAssignable, ccy),
        demanded: formatMoney(selectedTargetLoan.amount, ccy),
      });
    }
    return null;
  }, [
    selectedTargetLoan,
    selectedTargetRemainingAssignable,
    p2pPayerUserId,
    selectedPayerDues,
    includeContribInForm,
    includeKistiInForm,
    canPayerPayContrib,
    canPayerPayKisti,
    isConsolidatedContrib,
    isConsolidatedKisti,
    selectedContribMonthItem,
    selectedKistiDueItem,
    contribScopeMaxAmount,
    kistiScopeMaxAmount,
    selectableContribMonths,
    selectableDueInstallments,
    p2pRelevantMonth,
    plannedContribAmount,
    plannedKistiAmount,
    plannedTotalAmount,
    ccy,
    t,
  ]);

  const remainingHeadroomAfterPlan = selectedPayerDues
    ? Math.max(0, round2(selectedPayerDues.remainingAssignableTotalDue - plannedTotalAmount))
    : 0;

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
      hasUserSelectedTabRef.current = true;
    }
  }, [requestedTab]);

  useEffect(() => {
    if (prevRoleKeyRef.current !== activeRoleKey) {
      prevRoleKeyRef.current = activeRoleKey;
      if (!requestedTab?.tab) {
        hasUserSelectedTabRef.current = false;
      }
    }
  }, [activeRoleKey, requestedTab?.tab]);

  const pendingContributions = contributions.filter(
    (c) => c.status === 'pending' && c.settlementChannel !== 'p2p'
  );
  const canReviewContribution = (c: Contribution) =>
    canConfirmCentral &&
    (user.role === 'admin' || canVerifyOwnAsSmsReceiver || c.userId !== user.id);
  const filteredPendingContributions = pendingContributions.filter((c) => {
    const q = contribSearch.trim().toLowerCase();
    if (!q) return true;
    const txNo = (c.decryptedDetails?.referenceId || c.maskedReference).toLowerCase();
    return (
      c.memberName.toLowerCase().includes(q) ||
      c.memberCode.toLowerCase().includes(q) ||
      c.providerName.toLowerCase().includes(q) ||
      txNo.includes(q) ||
      c.billingMonth.includes(q)
    );
  });
  const eligiblePendingContributions = pendingContributions.filter(canReviewContribution);
  const eligibleFilteredContributions = filteredPendingContributions.filter(canReviewContribution);

  const byPriorityDesc = (a: LoanRequest, b: LoanRequest) => {
    const scoreDiff = (b.priorityScore ?? 0) - (a.priorityScore ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return String(a.requestedAt || '').localeCompare(String(b.requestedAt || ''));
  };

  const shuraPendingLoans = loans
    .filter((l) => l.status === 'pending_shura_review')
    .sort(byPriorityDesc);
  const pendingReviewLoans = loans
    .filter((l) => l.status === 'pending_manager_review')
    .sort(byPriorityDesc);
  const pendingDisbursementLoans = loans
    .filter(
      (l) =>
        l.status === 'pending_accounts_decision' ||
        l.status === 'approved_pending_disbursement' ||
        l.status === 'deferred_next_month'
    )
    .sort(byPriorityDesc);
  const pendingRescheduleLoans = loans.filter(
    (l) => l.status === 'active' && l.rescheduleRequest?.status === 'pending'
  );
  const votingLoans = loans.filter((l) => l.status === 'pending_vote');
  const openPolls = polls.filter((p) => p.status === 'open');
  const openProjects = halalProjects.filter((p) => p.votingStatus === 'open');
  const pendingInstallments = loans.flatMap((loan) =>
    loan.installments.flatMap((inst) => {
      const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
      if (subs.length > 0) {
        return subs
          .filter((s) => s.status === 'pending_verification' && s.settlementChannel !== 'p2p')
          .map((sub) => ({ loan, inst, submission: sub }));
      }
      if (inst.status === 'pending_verification' && inst.settlementChannel !== 'p2p') {
        return [{ loan, inst, submission: undefined as InstallmentSubmissionEntry | undefined }];
      }
      return [];
    })
  );
  const getInstEntryKey = (item: (typeof pendingInstallments)[number]) =>
    `${item.loan.id}#${item.inst.installmentNumber}#${item.submission?.id || 'main'}`;
  const getInstBatchGroupKey = (item: (typeof pendingInstallments)[number]) =>
    item.submission?.batchGroupId ? `${item.loan.id}::${item.submission.batchGroupId}` : null;
  const canReviewInstallment = (item: (typeof pendingInstallments)[number]) =>
    canConfirmCentral &&
    (user.role === 'admin' || canVerifyOwnAsSmsReceiver || item.loan.borrowerId !== user.id);
  const instBatchGroupCounts = new Map<string, number>();
  for (const item of pendingInstallments) {
    const gk = getInstBatchGroupKey(item);
    if (gk) instBatchGroupCounts.set(gk, (instBatchGroupCounts.get(gk) || 0) + 1);
  }
  const hasGroupedPendingInstallments = Array.from(instBatchGroupCounts.values()).some((n) => n > 1);
  const filteredPendingInstallments = pendingInstallments.filter((item) => {
    const q = instSearch.trim().toLowerCase();
    if (!q) return true;
    const txNo = (
      item.submission?.decryptedReceipt?.referenceId ||
      item.submission?.maskedReference ||
      item.inst.decryptedReceipt?.referenceId ||
      item.inst.maskedReference ||
      ''
    ).toLowerCase();
    const provider = (
      item.submission?.repaymentProvider ||
      item.inst.repaymentProvider ||
      ''
    ).toLowerCase();
    const loanAppId = (item.loan.applicationId || item.loan.id).toLowerCase();
    return (
      item.loan.borrowerName.toLowerCase().includes(q) ||
      item.loan.borrowerCode.toLowerCase().includes(q) ||
      loanAppId.includes(q) ||
      provider.includes(q) ||
      txNo.includes(q) ||
      `#${item.inst.installmentNumber}`.includes(q)
    );
  });
  const eligiblePendingInstallments = pendingInstallments.filter(canReviewInstallment);
  const eligibleFilteredInstallments = filteredPendingInstallments.filter(canReviewInstallment);

  const MAX_BULK_VERIFY_ITEMS = 100;
  const eligibleContribIdSet = new Set(eligiblePendingContributions.map((c) => c.id));
  const eligibleInstKeySet = new Set(eligiblePendingInstallments.map(getInstEntryKey));

  const validSelectedContribIds = selectedContribIds.filter((id) => eligibleContribIdSet.has(id));
  const validSelectedContribSet = new Set(validSelectedContribIds);
  const selectedContribEntries = eligiblePendingContributions.filter((c) =>
    validSelectedContribSet.has(c.id)
  );
  const selectedContribTotalAmount = round2(
    selectedContribEntries.reduce((sum, c) => sum + c.amount, 0)
  );
  const visibleSelectedContribCount = eligibleFilteredContributions.filter((c) =>
    validSelectedContribSet.has(c.id)
  ).length;
  const hiddenSelectedContribCount = validSelectedContribIds.length - visibleSelectedContribCount;
  const allFilteredContribSelected =
    eligibleFilteredContributions.length > 0 &&
    visibleSelectedContribCount === eligibleFilteredContributions.length;
  const someFilteredContribSelected =
    visibleSelectedContribCount > 0 && !allFilteredContribSelected;

  const validSelectedInstKeys = selectedInstKeys.filter((k) => eligibleInstKeySet.has(k));
  const validSelectedInstSet = new Set(validSelectedInstKeys);
  const selectedInstEntries = eligiblePendingInstallments.filter((item) =>
    validSelectedInstSet.has(getInstEntryKey(item))
  );
  const selectedInstTotalAmount = round2(
    selectedInstEntries.reduce(
      (sum, item) => sum + (item.submission?.amount ?? item.inst.amount),
      0
    )
  );
  const visibleSelectedInstCount = eligibleFilteredInstallments.filter((item) =>
    validSelectedInstSet.has(getInstEntryKey(item))
  ).length;
  const hiddenSelectedInstCount = validSelectedInstKeys.length - visibleSelectedInstCount;
  const allFilteredInstSelected =
    eligibleFilteredInstallments.length > 0 &&
    visibleSelectedInstCount === eligibleFilteredInstallments.length;
  const someFilteredInstSelected =
    visibleSelectedInstCount > 0 && !allFilteredInstSelected;

  useEffect(() => {
    const validSet = new Set(
      contributions
        .filter(
          (c) =>
            c.status === 'pending' &&
            c.settlementChannel !== 'p2p' &&
            canConfirmCentral &&
            (user.role === 'admin' || canVerifyOwnAsSmsReceiver || c.userId !== user.id)
        )
        .map((c) => c.id)
    );
    setSelectedContribIds((prev) => {
      const next = prev.filter((id) => validSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [contributions, canConfirmCentral, user.role, canVerifyOwnAsSmsReceiver, user.id]);

  useEffect(() => {
    const validSet = new Set<string>();
    for (const loan of loans) {
      const allowed =
        canConfirmCentral &&
        (user.role === 'admin' || canVerifyOwnAsSmsReceiver || loan.borrowerId !== user.id);
      if (!allowed) continue;
      for (const inst of loan.installments) {
        const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
        if (subs.length > 0) {
          for (const sub of subs) {
            if (sub.status === 'pending_verification' && sub.settlementChannel !== 'p2p') {
              validSet.add(`${loan.id}#${inst.installmentNumber}#${sub.id || 'main'}`);
            }
          }
        } else if (inst.status === 'pending_verification' && inst.settlementChannel !== 'p2p') {
          validSet.add(`${loan.id}#${inst.installmentNumber}#main`);
        }
      }
    }
    setSelectedInstKeys((prev) => {
      const next = prev.filter((key) => validSet.has(key));
      return next.length === prev.length ? prev : next;
    });
  }, [loans, canConfirmCentral, user.role, canVerifyOwnAsSmsReceiver, user.id]);

  useEffect(() => {
    if (contribSelectAllRef.current) {
      contribSelectAllRef.current.indeterminate = someFilteredContribSelected;
    }
  }, [someFilteredContribSelected]);

  useEffect(() => {
    if (instSelectAllRef.current) {
      instSelectAllRef.current.indeterminate = someFilteredInstSelected;
    }
  }, [someFilteredInstSelected]);
  const pendingProfileRequests =
    user.role === 'admin'
      ? profileChangeRequests.filter((r) => r.status === 'pending')
      : [];
  const scheduledMeetings = meetings.filter((m) => m.status === 'scheduled');

  const isBankDeskRole =
    user.role !== 'admin' &&
    !isAccountsMember &&
    !isShuraMember &&
    (isBankHolderMember || isSmsReceiver);
  const shuraAcceptedThisMonthLoans = useMemo(
    () =>
      loans
        .filter(
          (l) =>
            l.status === 'pending_accounts_decision' ||
            l.status === 'approved_pending_disbursement'
        )
        .sort(byPriorityDesc),
    [loans]
  );
  const returnedToShuraLoans = useMemo(
    () =>
      shuraAcceptedThisMonthLoans.filter((l) => Boolean(l.shuraPriorityReview)),
    [shuraAcceptedThisMonthLoans]
  );
  const returnableToShuraLoans = useMemo(
    () =>
      shuraAcceptedThisMonthLoans.filter(
        (l) => l.centralChequeDisbursement?.status !== 'pending_bank_entry'
      ),
    [shuraAcceptedThisMonthLoans]
  );
  const chequePendingLoans = useMemo(
    () =>
      loans
        .filter(
          (l) =>
            l.centralChequeDisbursement?.status === 'pending_bank_entry' &&
            (l.status === 'approved_pending_disbursement' ||
              l.status === 'pending_accounts_decision')
        )
        .sort(byPriorityDesc),
    [loans]
  );
  const chequeDisbursedLoans = useMemo(
    () =>
      loans
        .filter((l) => l.centralChequeDisbursement?.status === 'disbursed')
        .sort((a, b) =>
          String(b.centralChequeDisbursement?.enteredAt || b.disbursedAt || '').localeCompare(
            String(a.centralChequeDisbursement?.enteredAt || a.disbursedAt || '')
          )
        ),
    [loans]
  );
  const thisMonthSavingsTarget = treasury?.thisMonthContributionTarget ?? 0;
  const thisMonthKistiTarget = treasury?.thisMonthHasanInstallmentNeed ?? 0;
  const thisMonthCollectionGoal = Math.round((thisMonthSavingsTarget + thisMonthKistiTarget) * 100) / 100;
  const shuraAcceptedTotalDemand = Math.round(
    shuraAcceptedThisMonthLoans.reduce((sum, l) => sum + l.amount, 0) * 100
  ) / 100;
  const collectionGoalOverage = Math.round(
    Math.max(0, shuraAcceptedTotalDemand - thisMonthCollectionGoal) * 100
  ) / 100;
  const collectionGoalRemaining = Math.round(
    Math.max(0, thisMonthCollectionGoal - shuraAcceptedTotalDemand) * 100
  ) / 100;
  const collectionGoalUsagePct =
    thisMonthCollectionGoal > 0
      ? Math.min(100, Math.round((shuraAcceptedTotalDemand / thisMonthCollectionGoal) * 100))
      : shuraAcceptedTotalDemand > 0
        ? 100
        : 0;
  const processedCentralContributions = useMemo(
    () =>
      contributions
        .filter((c) => c.settlementChannel !== 'p2p' && c.status !== 'pending')
        .sort((a, b) =>
          String(b.reviewedAt || b.submittedAt || '').localeCompare(
            String(a.reviewedAt || a.submittedAt || '')
          )
        ),
    [contributions]
  );
  const filteredProcessedCentralContributions = processedCentralContributions.filter((c) => {
    const q = contribSearch.trim().toLowerCase();
    if (!q) return true;
    const txNo = (c.decryptedDetails?.referenceId || c.maskedReference).toLowerCase();
    return (
      c.memberName.toLowerCase().includes(q) ||
      c.memberCode.toLowerCase().includes(q) ||
      c.providerName.toLowerCase().includes(q) ||
      txNo.includes(q) ||
      c.billingMonth.includes(q)
    );
  });
  const processedCentralInstallments = useMemo(
    () =>
      loans
        .flatMap((loan) =>
          loan.installments.flatMap((inst) => {
            const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
            if (subs.length > 0) {
              return subs
                .filter(
                  (s) =>
                    s.settlementChannel !== 'p2p' &&
                    (s.status === 'paid' || s.status === 'rejected')
                )
                .map((sub) => ({ loan, inst, submission: sub }));
            }
            if (
              inst.settlementChannel !== 'p2p' &&
              inst.status === 'paid' &&
              Boolean(inst.paidAt || inst.submittedAt)
            ) {
              return [{ loan, inst, submission: undefined as InstallmentSubmissionEntry | undefined }];
            }
            return [];
          })
        )
        .sort((a, b) => {
          const dateA = String(
            a.submission?.rejectedAt ||
              a.submission?.paidAt ||
              a.submission?.submittedAt ||
              a.inst.paidAt ||
              a.inst.submittedAt ||
              ''
          );
          const dateB = String(
            b.submission?.rejectedAt ||
              b.submission?.paidAt ||
              b.submission?.submittedAt ||
              b.inst.paidAt ||
              b.inst.submittedAt ||
              ''
          );
          return dateB.localeCompare(dateA);
        }),
    [loans]
  );
  const isGovernanceStaffRole =
    user.role === 'admin' || isAccountsMember || isShuraMember;
  const qardHasanActionCount =
    user.role === 'admin'
      ? shuraPendingLoans.length +
        pendingReviewLoans.length +
        pendingDisbursementLoans.length +
        votingLoans.length
      : isShuraMember
        ? shuraPendingLoans.length + pendingReviewLoans.length + votingLoans.length
        : isAccountsMember
          ? pendingReviewLoans.length + pendingDisbursementLoans.length + votingLoans.length
          : 0;
  const pendingRescheduleRequests = useMemo(() => {
    const items: Array<{
      meeting: CoopMeeting;
      request: NonNullable<CoopMeeting['rescheduleRequests']>[number];
    }> = [];
    for (const meeting of meetings) {
      if (meeting.status !== 'scheduled') continue;
      if (user.role !== 'admin' && meeting.createdById !== user.id) continue;
      for (const reqItem of meeting.rescheduleRequests || []) {
        if (reqItem.status === 'pending') {
          items.push({ meeting, request: reqItem });
        }
      }
    }
    return items.sort(
      (a, b) => Date.parse(b.request.requestedAt) - Date.parse(a.request.requestedAt)
    );
  }, [meetings, user.id, user.role]);
  const ballotsCount = votingLoans.length + openPolls.length + openProjects.length;
  const meetingsProfilesCount =
    scheduledMeetings.length +
    pendingProfileRequests.length +
    pendingRescheduleRequests.length;

  useEffect(() => {
    if (loading || hasUserSelectedTabRef.current) return;
    if (deskSlug === 'shura-desk') {
      setActiveTab('qard-hasan');
      return;
    }
    if (deskSlug === 'bank-desk') {
      if (pendingContributions.length > 0) {
        setActiveTab('contributions');
      } else if (pendingInstallments.length > 0) {
        setActiveTab('installments');
      } else {
        setActiveTab('contributions');
      }
      return;
    }
    if (deskSlug === 'accounts-desk') {
      setActiveTab('p2p-routing');
      return;
    }
    if (isShuraMember && !canConfirmCentral) {
      setActiveTab('qard-hasan');
      return;
    }
    if (!isGovernanceStaffRole) {
      if (pendingContributions.length > 0) {
        setActiveTab('contributions');
      } else if (pendingInstallments.length > 0) {
        setActiveTab('installments');
      }
      return;
    }
    if (canActAsAccountsCommittee && !isShuraMember) {
      setActiveTab('p2p-routing');
      return;
    }
    if (canConfirmCentral && pendingContributions.length > 0) {
      setActiveTab('contributions');
      return;
    }
    if (qardHasanActionCount > 0) {
      setActiveTab('qard-hasan');
    } else if (pendingInstallments.length > 0 && (canConfirmCentral || user.role === 'admin')) {
      setActiveTab('installments');
    } else if (ballotsCount > 0) {
      setActiveTab('ballots');
    } else if (meetingsProfilesCount > 0) {
      setActiveTab('meetings-profiles');
    }
  }, [
    loading,
    deskSlug,
    activeRoleKey,
    user.role,
    isShuraMember,
    isGovernanceStaffRole,
    canConfirmCentral,
    canActAsAccountsCommittee,
    shuraPendingLoans.length,
    pendingContributions.length,
    qardHasanActionCount,
    pendingInstallments.length,
    ballotsCount,
    meetingsProfilesCount,
  ]);

  function showNotice(
    tone: 'emerald' | 'amber' | 'red' | 'slate',
    title: string,
    description: string,
    details?: ActionModalDetailItem[]
  ) {
    setModal({ mode: 'notice', tone, title, description, details });
  }

  async function runConfirmedModal(inputValue: string) {
    if (!modal || modal.mode !== 'confirm') return;
    setModalBusy(true);
    try {
      await modal.run(inputValue);
    } catch (err) {
      showNotice(
        'red',
        t('actionFailedTitle'),
        err instanceof Error ? err.message : t('unexpectedError')
      );
    } finally {
      setModalBusy(false);
    }
  }

  function openContributionDetailsModal(c: Contribution) {
    const txNo = c.decryptedDetails?.referenceId || c.maskedReference;
    const receiptHref = toSafeHref(c.receiptPhotoUrl);
    const details: ActionModalDetailItem[] = [
      { label: t('member'), value: `${c.memberName} (${c.memberCode})` },
      { label: t('billingMonth'), value: formatBillingMonth(c.billingMonth) },
      { label: t('amount'), value: formatMoney(c.amount, ccy) },
      { label: t('channelProvider'), value: `${c.channel.toUpperCase()} · ${c.providerName}` },
      { label: t('txNumber'), value: txNo },
      { label: t('senderAccount'), value: c.decryptedDetails?.senderAccount || '—' },
    ];
    if (c.submittedAt) {
      details.push({ label: t('submittedAtLabel'), value: formatDateTime(c.submittedAt) });
    }
    if (c.decryptedDetails?.notes) {
      details.push({ label: t('memberNoteLabel'), value: c.decryptedDetails.notes });
    }
    setModal({
      mode: 'notice',
      tone: 'slate',
      title: t('contribDetailsTitle'),
      description: t('contribDetailsDesc'),
      details,
      customContent: receiptHref ? (
        <a
          href={receiptHref}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/75 dark:bg-teal-950/35 text-teal-800 dark:text-teal-300 hover:bg-teal-100/80 dark:hover:bg-teal-950/60 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('inspectReceiptSlip')}</span>
        </a>
      ) : undefined,
    });
  }

  function confirmContributionDecision(c: Contribution, decision: 'approved' | 'rejected') {
    const txNo = c.decryptedDetails?.referenceId || c.maskedReference;
    if (decision === 'approved') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('approveContribTitle', { name: c.memberName }),
        description: t('approveContribDesc'),
        details: [
          { label: t('member'), value: `${c.memberName} (${c.memberCode})` },
          { label: t('billingMonth'), value: formatBillingMonth(c.billingMonth) },
          { label: t('amount'), value: formatMoney(c.amount, ccy) },
          { label: t('channelProvider'), value: `${c.channel.toUpperCase()} · ${c.providerName}` },
          { label: t('txNumber'), value: txNo },
          { label: t('senderAccount'), value: c.decryptedDetails?.senderAccount || '—' },
        ],
        inputLabel: t('optionalRemarkLabel'),
        inputPlaceholder: t('optionalRemarkPlaceholder'),
        inputRequired: false,
        confirmLabel: t('approveCreditBtn'),
        run: async (note) => {
          await api.reviewContribution(c.id, 'approved', note || undefined);
          setModal(null);
          await onRefresh();
          toast.success(
            t('contribApprovedTitle'),
            t('contribApprovedDesc', {
              amount: formatMoney(c.amount, ccy),
              name: c.memberName,
              txNo,
            })
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('denyContribTitle', { name: c.memberName }),
        description: t('denyContribDesc'),
        details: [
          { label: t('member'), value: `${c.memberName} (${c.memberCode})` },
          { label: t('amount'), value: formatMoney(c.amount, ccy) },
          { label: t('txNumber'), value: txNo },
        ],
        inputLabel: t('mandatoryNoteLabel'),
        inputPlaceholder: t('denyContribNotePlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('denyNotifyBtn'),
        run: async (note) => {
          await api.reviewContribution(c.id, 'rejected', note);
          setModal(null);
          await onRefresh();
          toast.warning(
            t('contribDeniedTitle'),
            t('contribDeniedDesc', { name: c.memberName, code: c.memberCode })
          );
        },
      });
    }
  }

  function toggleContribSelection(id: string) {
    setSelectedContribIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_BULK_VERIFY_ITEMS) {
        toast.warning(t('bulkMaxLimitWarning', { max: MAX_BULK_VERIFY_ITEMS }));
        return prev;
      }
      return [...prev, id];
    });
  }

  function toggleSelectAllVisibleContribs() {
    const visibleIds = eligibleFilteredContributions.map((c) => c.id);
    if (visibleIds.length === 0) return;
    if (allFilteredContribSelected) {
      const visibleSet = new Set(visibleIds);
      setSelectedContribIds((prev) => prev.filter((id) => !visibleSet.has(id)));
      return;
    }
    setSelectedContribIds((prev) => {
      const nextSet = new Set(prev);
      let truncated = false;
      for (const id of visibleIds) {
        if (nextSet.has(id)) continue;
        if (nextSet.size >= MAX_BULK_VERIFY_ITEMS) {
          truncated = true;
          break;
        }
        nextSet.add(id);
      }
      if (truncated) {
        toast.warning(t('bulkMaxLimitWarning', { max: MAX_BULK_VERIFY_ITEMS }));
      }
      return Array.from(nextSet);
    });
  }

  function renderBulkPreviewList(
    rows: Array<{ id: string; title: string; subtitle: string; amount: string }>
  ): ReactNode {
    const MAX_PREVIEW = 8;
    const shown = rows.slice(0, MAX_PREVIEW);
    const extraCount = rows.length - shown.length;
    return (
      <div className="space-y-1.5 text-left">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {t('bulkIncludedListLabel')}
        </div>
        <div className="max-h-48 overflow-y-auto scrollbar-subtle rounded-xl border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
          {shown.map((row) => (
            <div
              key={row.id}
              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {row.title}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {row.subtitle}
                </div>
              </div>
              <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                {row.amount}
              </div>
            </div>
          ))}
          {extraCount > 0 && (
            <div className="px-3 py-1.5 text-[11px] text-center text-slate-500 dark:text-slate-400">
              {t('bulkMoreItemsSuffix', { count: extraCount })}
            </div>
          )}
        </div>
      </div>
    );
  }

  function confirmBulkContributionDecision(decision: 'approved' | 'rejected') {
    const targets = selectedContribEntries;
    if (targets.length === 0) return;
    const totalAmount = round2(targets.reduce((sum, c) => sum + c.amount, 0));
    const preview = renderBulkPreviewList(
      targets.map((c) => ({
        id: c.id,
        title: `${c.memberName} (${c.memberCode}) · ${formatBillingMonth(c.billingMonth)}`,
        subtitle: `${c.providerName} · Tx #${c.decryptedDetails?.referenceId || c.maskedReference}`,
        amount: formatMoney(c.amount, ccy),
      }))
    );

    if (decision === 'approved') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('bulkContribApproveTitle', { count: targets.length }),
        description: t('bulkContribApproveDesc'),
        details: [
          { label: t('bulkSelectedCountLabel'), value: String(targets.length) },
          { label: t('bulkTotalAmountLabel'), value: formatMoney(totalAmount, ccy) },
        ],
        customContent: preview,
        inputLabel: t('optionalRemarkLabel'),
        inputPlaceholder: t('optionalRemarkPlaceholder'),
        inputRequired: false,
        confirmLabel: t('bulkContribApproveConfirm', { count: targets.length }),
        run: async (note) => {
          const result = await api.bulkReviewContributions(
            targets.map((c) => c.id),
            'approved',
            note.trim() || undefined
          );
          setModal(null);
          setSelectedContribIds((prev) =>
            prev.filter((id) => !result.processedIds.includes(id))
          );
          await onRefresh();
          if (result.processedCount === 0) {
            toast.warning(t('bulkNoItemsProcessed'));
            return;
          }
          const skippedSuffix =
            result.skippedCount > 0
              ? t('bulkContribSkippedNote', { skipped: result.skippedCount })
              : '';
          toast.success(
            t('bulkContribApprovedTitle'),
            `${t('bulkContribApprovedDesc', {
              count: result.processedCount,
              amount: formatMoney(result.totalAmount, ccy),
            })}${skippedSuffix}`
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('bulkContribDeclineTitle', { count: targets.length }),
        description: t('bulkContribDeclineDesc'),
        details: [
          { label: t('bulkSelectedCountLabel'), value: String(targets.length) },
          { label: t('bulkTotalAmountLabel'), value: formatMoney(totalAmount, ccy) },
        ],
        customContent: preview,
        inputLabel: t('mandatoryNoteLabel'),
        inputPlaceholder: t('bulkContribDeclinePlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('bulkContribDeclineConfirm', { count: targets.length }),
        run: async (note) => {
          const result = await api.bulkReviewContributions(
            targets.map((c) => c.id),
            'rejected',
            note.trim()
          );
          setModal(null);
          setSelectedContribIds((prev) =>
            prev.filter((id) => !result.processedIds.includes(id))
          );
          await onRefresh();
          if (result.processedCount === 0) {
            toast.warning(t('bulkNoItemsProcessed'));
            return;
          }
          const skippedSuffix =
            result.skippedCount > 0
              ? t('bulkContribSkippedNote', { skipped: result.skippedCount })
              : '';
          toast.warning(
            t('bulkContribDeniedTitle'),
            `${t('bulkContribDeniedDesc', { count: result.processedCount })}${skippedSuffix}`
          );
        },
      });
    }
  }

  function confirmInitiateLoanVote(loan: LoanRequest) {
    const appId = loan.applicationId || loan.id;
    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('initiateVoteTitle', { id: appId }),
      description: t('initiateVoteDesc'),
      details: [
        { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
        { label: t('principal'), value: formatMoney(loan.amount, ccy) },
        {
          label: t('repaymentPlan'),
          value: t('repaymentPlanValue', { months: loan.installmentMonths }),
        },
        { label: t('purpose'), value: loan.purpose },
      ],
      inputLabel: t('votingWindowLabel'),
      inputPlaceholder: t('votingWindowPlaceholder'),
      inputRequired: true,
      initialInputValue: '48',
      confirmLabel: t('openSecretBallotBtn'),
      run: async (hoursInput) => {
        const hours = Math.min(720, Math.max(1, Math.round(Number(hoursInput) || 48)));
        await api.initiateLoanVote(loan.id, { durationHours: hours });
        setModal(null);
        await onRefresh();
        toast.success(
          t('votingOpenedTitle'),
          t('votingOpenedDesc', { id: appId, hours })
        );
      },
    });
  }

  function confirmDeclineLoanReview(loan: LoanRequest) {
    const appId = loan.applicationId || loan.id;
    setModal({
      mode: 'confirm',
      tone: 'red',
      title: t('declineLoanTitle', { id: appId }),
      description: t('declineLoanDesc'),
      details: [
        { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
        { label: t('requestedAmount'), value: formatMoney(loan.amount, ccy) },
      ],
      inputLabel: t('reasonDecliningLabel'),
      inputPlaceholder: t('reasonDecliningLoanPlaceholder'),
      inputRequired: true,
      inputMultiline: true,
      confirmLabel: t('declineRequestBtn'),
      run: async (note) => {
        await api.adminReviewLoan(loan.id, 'reject', note);
        setModal(null);
        await onRefresh();
        toast.warning(
          t('loanDeclinedTitle'),
          t('loanDeclinedDesc', { id: appId, name: loan.borrowerName })
        );
      },
    });
  }

  function confirmShuraReview(loan: LoanRequest, decision: 'approve' | 'decline') {
    const appId = loan.applicationId || loan.id;
    const round = loan.shuraReviewRound || 1;
    const signedCount = (loan.shuraReviews || []).filter(
      (r) => r.decision === 'approve' && (r.round || 1) === round
    ).length;
    const requiredCount = Math.max(5, loan.shuraRequiredSignatures || 5);
    if (decision === 'approve') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('shuraApproveTitle', { id: appId }),
        description: t('shuraApproveDesc', {
          name: loan.borrowerName,
          count: signedCount + 1,
          total: requiredCount,
        }),
        details: [
          { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
          { label: t('requestedAmount'), value: formatMoney(loan.amount, ccy) },
          {
            label: t('shuraSignaturesLabel'),
            value: t('shuraSignaturesProgress', { count: signedCount, total: requiredCount }),
          },
          { label: t('purpose'), value: loan.purpose },
        ],
        inputLabel: t('shuraOptionalNoteLabel'),
        inputPlaceholder: t('shuraOptionalNotePlaceholder'),
        inputRequired: false,
        confirmLabel: t('shuraConfirmSignBtn'),
        run: async (note) => {
          await api.shuraReviewLoan(loan.id, {
            decision: 'approve',
            reason: note.trim() || undefined,
          });
          setModal(null);
          await onRefresh();
          toast.success(
            t('shuraSignedToastTitle'),
            t('shuraSignedToastDesc', { id: appId })
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('shuraDeclineTitle', { id: appId }),
        description: t('shuraDeclineDesc', { name: loan.borrowerName }),
        details: [
          { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
          { label: t('requestedAmount'), value: formatMoney(loan.amount, ccy) },
          { label: t('purpose'), value: loan.purpose },
        ],
        inputLabel: t('shuraDeclineReasonLabel'),
        inputPlaceholder: t('shuraDeclineReasonPlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('shuraConfirmDeclineBtn'),
        run: async (reason) => {
          await api.shuraReviewLoan(loan.id, {
            decision: 'decline',
            reason: reason.trim(),
          });
          setModal(null);
          await onRefresh();
          toast.warning(
            t('shuraDeclinedToastTitle'),
            t('shuraDeclinedToastDesc', { id: appId })
          );
        },
      });
    }
  }

  function confirmReviewLoanReschedule(loan: LoanRequest, decision: 'approve' | 'reject') {
    const appId = loan.applicationId || loan.id;
    setModal({
      mode: 'confirm',
      tone: decision === 'approve' ? 'emerald' : 'red',
      title:
        decision === 'approve'
          ? tLoans('approveRescheduleTitle', { id: appId })
          : tLoans('declineRescheduleTitle', { id: appId }),
      description:
        decision === 'approve'
          ? tLoans('approveRescheduleDesc')
          : tLoans('declineRescheduleDesc'),
      details: [
        { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
        ...(loan.rescheduleRequest
          ? [
              {
                label: tLoans('detailRequestedMonths'),
                value: tLoans('monthsCount', { count: loan.rescheduleRequest.requestedMonths }),
              },
              {
                label: tLoans('detailReason'),
                value: loan.rescheduleRequest.reason,
              },
            ]
          : []),
      ],
      confirmLabel:
        decision === 'approve'
          ? tLoans('approveRescheduleBtn')
          : tLoans('declineRescheduleBtn'),
      run: async () => {
        await api.reviewLoanReschedule(loan.id, decision);
        setModal(null);
        await onRefresh();
        if (decision === 'approve') {
          toast.success(
            tLoans('rescheduleApprovedTitle'),
            tLoans('rescheduleApprovedDesc', { id: appId })
          );
        } else {
          toast.warning(
            tLoans('rescheduleDeclinedTitle'),
            tLoans('rescheduleDeclinedDesc', { id: appId })
          );
        }
      },
    });
  }

  async function handleUpdateLoanPriority(
    loan: LoanRequest,
    urgencyLevel: 'normal' | 'high' | 'emergency'
  ) {
    if (priorityUpdatingId === loan.id) return;
    const appId = loan.applicationId || loan.id;
    setPriorityUpdatingId(loan.id);
    try {
      await api.updateLoanPriority(loan.id, { urgencyLevel });
      await onRefresh();
      toast.success(
        t('priorityUpdatedTitle'),
        t('priorityUpdatedDesc', {
          id: appId,
          priority: t(`urgencyLabel_${urgencyLevel}`),
        })
      );
    } catch (err) {
      showNotice(
        'red',
        t('actionFailedTitle'),
        err instanceof Error ? err.message : t('unexpectedError')
      );
    } finally {
      setPriorityUpdatingId(null);
    }
  }

  function confirmDisbursement(loan: LoanRequest) {
    const appId = loan.applicationId || loan.id;
    const insufficient = loan.amount > availableLiquidity;
    setModal({
      mode: 'confirm',
      tone: insufficient ? 'amber' : 'emerald',
      title: t('disburseTitle', { id: appId }),
      description: insufficient
        ? t('disburseWarnDesc', {
            amount: formatMoney(loan.amount, ccy),
            balance: formatMoney(availableLiquidity, ccy),
          })
        : t('disburseOkDesc', { amount: formatMoney(loan.amount, ccy) }),
      details: [
        { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
        { label: t('disbursementAmount'), value: formatMoney(loan.amount, ccy) },
        { label: t('currentFundBalance'), value: formatMoney(availableLiquidity, ccy) },
        {
          label: t('payoutDestination'),
          value: loan.decryptedSensitiveNotes
            ? `${loan.decryptedSensitiveNotes.channel.toUpperCase()} · ${loan.decryptedSensitiveNotes.provider} (${loan.decryptedSensitiveNotes.disbursementAccount})`
            : t('encryptedPayoutFallback'),
        },
      ],
      inputLabel: t('disburseTxLabel'),
      inputPlaceholder: t('disburseTxPlaceholder'),
      inputRequired: false,
      confirmLabel: t('confirmDisburseBtn'),
      run: async (txNo) => {
        await api.disburseLoan(loan.id, txNo ? { transactionNumber: txNo } : undefined);
        setModal(null);
        await onRefresh();
        toast.success(
          t('loanDisbursedTitle'),
          t('loanDisbursedDesc', {
            amount: formatMoney(loan.amount, ccy),
            id: appId,
            txPart: txNo ? ` (Tx #${txNo})` : '',
          })
        );
      },
    });
  }

  function confirmBatchPriorityDefer() {
    const plan = treasury?.monthlyLiquidityPlan;
    if (!plan || plan.shortfallAmount <= 0) return;
    setModal({
      mode: 'confirm',
      tone: 'amber',
      title: t('batchDeferTitle'),
      description: t('batchDeferDesc', {
        shortfall: formatMoney(plan.shortfallAmount, ccy),
      }),
      confirmLabel: t('batchDeferConfirmBtn'),
      run: async () => {
        const res = await api.accountsPriorityDeferLoans();
        setModal(null);
        await onRefresh();
        toast.warning(
          t('batchDeferredTitle'),
          t('batchDeferredDesc', { count: res.deferredLoans.length })
        );
      },
    });
  }

  function confirmReactivateDeferred(loan: LoanRequest) {
    const appId = loan.applicationId || loan.id;
    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('reactivateDeferredTitle', { id: appId }),
      description: t('reactivateDeferredDesc', { name: loan.borrowerName }),
      confirmLabel: t('reactivateDeferredBtn'),
      run: async () => {
        await api.accountsDecisionLoan(loan.id, { action: 'reactivate_deferred' });
        setModal(null);
        await onRefresh();
        toast.success(
          t('loanReactivatedToastTitle'),
          t('loanReactivatedToastDesc', { id: appId })
        );
      },
    });
  }

  function confirmReturnLoansToShura(targetLoans: LoanRequest[]) {
    if (targetLoans.length === 0) return;
    const targetDemand = Math.round(
      targetLoans.reduce((sum, l) => sum + l.amount, 0) * 100
    ) / 100;
    setModal({
      mode: 'confirm',
      tone: 'amber',
      title: t('returnToShuraTitle'),
      description: t('returnToShuraDesc', {
        count: targetLoans.length,
        demand: formatMoney(targetDemand, ccy),
        goal: formatMoney(thisMonthCollectionGoal, ccy),
      }),
      inputLabel: t('returnToShuraInputLabel'),
      inputPlaceholder: t('returnToShuraPlaceholder'),
      inputRequired: false,
      inputMultiline: true,
      confirmLabel: t('returnToShuraConfirmBtn'),
      run: async (note) => {
        const res = await api.accountsReturnLoansToShura({
          loanIds: targetLoans.map((l) => l.id),
          note: note?.trim() || undefined,
        });
        setModal(null);
        await onRefresh();
        toast.warning(
          t('returnToShuraSuccessTitle'),
          t('returnToShuraSuccessDesc', { count: res.returnedLoans.length })
        );
      },
    });
  }

  function confirmShuraPriorityAction(
    loan: LoanRequest,
    action: 'waitlist_next_month' | 'mark_central_cheque'
  ) {
    const appId = loan.applicationId || loan.id;
    const isWaitlist = action === 'waitlist_next_month';
    setModal({
      mode: 'confirm',
      tone: isWaitlist ? 'amber' : 'emerald',
      title: isWaitlist
        ? t('waitlistNextMonthTitle', { id: appId })
        : t('markChequeTitle', { id: appId }),
      description: isWaitlist
        ? t('waitlistNextMonthDesc', {
            name: loan.borrowerName,
            amount: formatMoney(loan.amount, ccy),
          })
        : t('markChequeDesc', {
            name: loan.borrowerName,
            amount: formatMoney(loan.amount, ccy),
          }),
      inputLabel: isWaitlist ? t('waitlistNoteLabel') : t('markChequeNoteLabel'),
      inputPlaceholder: isWaitlist
        ? t('waitlistNotePlaceholder')
        : t('markChequeNotePlaceholder'),
      inputRequired: false,
      inputMultiline: true,
      confirmLabel: isWaitlist ? t('waitlistNextMonthBtn') : t('markCentralChequeBtn'),
      run: async (note) => {
        await api.shuraPriorityActionLoan(loan.id, {
          action,
          note: note?.trim() || undefined,
        });
        setModal(null);
        await onRefresh();
        toast.success(
          isWaitlist ? t('waitlistedSuccessTitle') : t('markedChequeSuccessTitle'),
          isWaitlist
            ? t('waitlistedSuccessDesc', { id: appId })
            : t('markedChequeSuccessDesc', { id: appId })
        );
      },
    });
  }

  function openChequeEntryModal(loan: LoanRequest) {
    setChequeModalLoan(loan);
    setChequeNumber('');
    setChequeBankName(loan.decryptedSensitiveNotes?.provider || '');
    setChequeDate('');
    setChequeNotes('');
  }

  async function handleSubmitChequeDisbursement() {
    if (!chequeModalLoan) return;
    const cleanCheque = chequeNumber.trim();
    if (cleanCheque.length < 3) {
      toast.error(t('chequeNumberRequired'));
      return;
    }
    setChequeBusy(true);
    try {
      const appId = chequeModalLoan.applicationId || chequeModalLoan.id;
      await api.bankChequeDisburseLoan(chequeModalLoan.id, {
        chequeNumber: cleanCheque,
        bankName: chequeBankName.trim() || undefined,
        chequeDate: chequeDate.trim() || undefined,
        notes: chequeNotes.trim() || undefined,
      });
      setChequeModalLoan(null);
      await onRefresh();
      toast.success(
        t('chequeDisbursedTitle'),
        t('chequeDisbursedDesc', { cheque: cleanCheque, id: appId })
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tCommon('error'));
    } finally {
      setChequeBusy(false);
    }
  }

  function openInstallmentDetailsModal(
    loan: LoanRequest,
    inst: LoanRequest['installments'][number],
    submission: InstallmentSubmissionEntry | undefined,
    isGroupedBatch: boolean
  ) {
    const appId = loan.applicationId || loan.id;
    const txNo =
      submission?.decryptedReceipt?.referenceId ||
      submission?.maskedReference ||
      inst.decryptedReceipt?.referenceId ||
      inst.maskedReference ||
      '—';
    const providerLabel = submission?.repaymentProvider || inst.repaymentProvider || '—';
    const channelLabel = submission?.repaymentChannel || inst.repaymentChannel || '—';
    const receiptHref = toSafeHref(submission?.receiptPhotoUrl || inst.receiptPhotoUrl);
    const amountValue = submission?.amount ?? inst.amount;
    const isPartialEntry = Boolean(submission && submission.amount < inst.amount);
    const senderAcct =
      submission?.decryptedReceipt?.senderAccount ||
      inst.decryptedReceipt?.senderAccount;
    const submittedAt = submission?.submittedAt || inst.submittedAt;
    const details: ActionModalDetailItem[] = [
      { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
      {
        label: t('loanInstallmentLabel'),
        value: `${t('installmentRowLabel', { id: appId, num: inst.installmentNumber })}${
          isGroupedBatch ? ` · ${t('bulkGroupBadge')}` : ''
        }`,
      },
      {
        label: t('installmentAmount'),
        value: `${formatMoney(amountValue, ccy)}${
          isPartialEntry ? ` / ${formatMoney(inst.amount, ccy)}` : ''
        }`,
      },
      {
        label: t('channelProvider'),
        value: `${channelLabel.toUpperCase()} · ${providerLabel}`,
      },
      { label: t('txNumber'), value: txNo },
    ];
    if (senderAcct) {
      details.push({ label: t('senderAccount'), value: senderAcct });
    }
    if (submittedAt) {
      details.push({ label: t('submittedAtLabel'), value: formatDateTime(submittedAt) });
    }
    setModal({
      mode: 'notice',
      tone: 'slate',
      title: t('instDetailsTitle'),
      description: t('instDetailsDesc'),
      details,
      customContent: receiptHref ? (
        <a
          href={receiptHref}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/75 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('viewRepaymentSlip')}</span>
        </a>
      ) : undefined,
    });
  }

  function confirmInstallmentDecision(
    loan: LoanRequest,
    installmentNumber: number,
    decision: 'approve' | 'reject',
    submission?: InstallmentSubmissionEntry
  ) {
    const appId = loan.applicationId || loan.id;
    const inst = loan.installments.find((i) => i.installmentNumber === installmentNumber);
    const txNo =
      submission?.decryptedReceipt?.referenceId ||
      submission?.maskedReference ||
      inst?.decryptedReceipt?.referenceId ||
      inst?.maskedReference ||
      '—';
    const providerLabel = submission?.repaymentProvider || inst?.repaymentProvider || '—';
    const amountValue = submission?.amount ?? inst?.amount ?? 0;
    if (decision === 'approve') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('acceptInstTitle', { num: installmentNumber, id: appId }),
        description: t('acceptInstDesc'),
        details: [
          { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
          { label: t('installmentAmount'), value: formatMoney(amountValue, ccy) },
          { label: t('provider'), value: providerLabel },
          { label: t('txNumber'), value: txNo },
        ],
        confirmLabel: t('acceptRestoreBtn'),
        run: async () => {
          await api.verifyInstallmentRepayment(
            loan.id,
            installmentNumber,
            'approve',
            undefined,
            submission?.id
          );
          setModal(null);
          await onRefresh();
          toast.success(
            t('instAcceptedTitle'),
            t('instAcceptedDesc', { num: installmentNumber, id: appId, txNo })
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('denyInstTitle', { num: installmentNumber, id: appId }),
        description: t('denyInstDesc'),
        details: [
          { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
          { label: t('txNumber'), value: txNo },
        ],
        inputLabel: t('mandatoryNoteLabel'),
        inputPlaceholder: t('denyInstPlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('denySendNoteBtn'),
        run: async (note) => {
          await api.verifyInstallmentRepayment(
            loan.id,
            installmentNumber,
            'reject',
            note,
            submission?.id
          );
          setModal(null);
          await onRefresh();
          toast.warning(
            t('instDeniedTitle'),
            t('instDeniedDesc', { name: loan.borrowerName, num: installmentNumber })
          );
        },
      });
    }
  }

  function toggleInstSelection(target: (typeof pendingInstallments)[number]) {
    const groupKey = getInstBatchGroupKey(target);
    const affectedKeys = groupKey
      ? eligiblePendingInstallments
          .filter((item) => getInstBatchGroupKey(item) === groupKey)
          .map(getInstEntryKey)
      : [getInstEntryKey(target)];

    setSelectedInstKeys((prev) => {
      const prevSet = new Set(prev);
      const isSelected = affectedKeys.every((k) => prevSet.has(k));
      if (isSelected) {
        return prev.filter((k) => !affectedKeys.includes(k));
      }
      const nextSet = new Set(prev);
      let wouldExceed = false;
      for (const k of affectedKeys) {
        if (!nextSet.has(k)) {
          if (nextSet.size >= MAX_BULK_VERIFY_ITEMS) {
            wouldExceed = true;
            break;
          }
          nextSet.add(k);
        }
      }
      if (wouldExceed) {
        toast.warning(t('bulkMaxLimitWarning', { max: MAX_BULK_VERIFY_ITEMS }));
        return prev;
      }
      return Array.from(nextSet);
    });
  }

  function toggleSelectAllVisibleInsts() {
    const visibleKeys = eligibleFilteredInstallments.map(getInstEntryKey);
    if (visibleKeys.length === 0) return;
    if (allFilteredInstSelected) {
      const keysToRemove = new Set(visibleKeys);
      for (const item of eligibleFilteredInstallments) {
        const gk = getInstBatchGroupKey(item);
        if (gk) {
          for (const sib of eligiblePendingInstallments) {
            if (getInstBatchGroupKey(sib) === gk) {
              keysToRemove.add(getInstEntryKey(sib));
            }
          }
        }
      }
      setSelectedInstKeys((prev) => prev.filter((k) => !keysToRemove.has(k)));
      return;
    }

    setSelectedInstKeys((prev) => {
      const nextSet = new Set(prev);
      const seenGroups = new Set<string>();
      let truncated = false;
      for (const item of eligibleFilteredInstallments) {
        const gk = getInstBatchGroupKey(item);
        if (gk && seenGroups.has(gk)) continue;
        const unitKeys = gk
          ? eligiblePendingInstallments
              .filter((sib) => getInstBatchGroupKey(sib) === gk)
              .map(getInstEntryKey)
          : [getInstEntryKey(item)];
        if (gk) seenGroups.add(gk);
        const missingKeys = unitKeys.filter((k) => !nextSet.has(k));
        if (missingKeys.length === 0) continue;
        if (nextSet.size + missingKeys.length > MAX_BULK_VERIFY_ITEMS) {
          truncated = true;
          break;
        }
        for (const k of missingKeys) nextSet.add(k);
      }
      if (truncated) {
        toast.warning(t('bulkMaxLimitWarning', { max: MAX_BULK_VERIFY_ITEMS }));
      }
      return Array.from(nextSet);
    });
  }

  function confirmBulkInstallmentDecision(decision: 'approve' | 'reject') {
    const targets = selectedInstEntries;
    if (targets.length === 0) return;
    const totalAmount = round2(
      targets.reduce((sum, item) => sum + (item.submission?.amount ?? item.inst.amount), 0)
    );
    const preview = renderBulkPreviewList(
      targets.map((item) => {
        const txNo =
          item.submission?.decryptedReceipt?.referenceId ||
          item.submission?.maskedReference ||
          item.inst.decryptedReceipt?.referenceId ||
          item.inst.maskedReference ||
          '—';
        const provider = item.submission?.repaymentProvider || item.inst.repaymentProvider || '—';
        const amountVal = item.submission?.amount ?? item.inst.amount;
        return {
          id: getInstEntryKey(item),
          title: `${item.loan.borrowerName} · ${t('installmentRowLabel', {
            id: item.loan.applicationId || item.loan.id,
            num: item.inst.installmentNumber,
          })}`,
          subtitle: `${provider} · Tx #${txNo}`,
          amount: formatMoney(amountVal, ccy),
        };
      })
    );

    // Send one representative item per batchGroupId to keep backend requests minimal and exact.
    const seenGroups = new Set<string>();
    const requestItems: Array<{
      loanId: string;
      installmentNumber: number;
      submissionId?: string;
    }> = [];
    for (const item of targets) {
      const gk = getInstBatchGroupKey(item);
      if (gk) {
        if (seenGroups.has(gk)) continue;
        seenGroups.add(gk);
      }
      requestItems.push({
        loanId: item.loan.id,
        installmentNumber: item.inst.installmentNumber,
        ...(item.submission?.id ? { submissionId: item.submission.id } : {}),
      });
    }

    if (decision === 'approve') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('bulkInstApproveTitle', { count: targets.length }),
        description: t('bulkInstApproveDesc'),
        details: [
          { label: t('bulkSelectedCountLabel'), value: String(targets.length) },
          { label: t('bulkTotalAmountLabel'), value: formatMoney(totalAmount, ccy) },
        ],
        customContent: preview,
        confirmLabel: t('bulkInstApproveConfirm', { count: targets.length }),
        run: async () => {
          const result = await api.bulkVerifyInstallments(requestItems, 'approve');
          setModal(null);
          setSelectedInstKeys([]);
          await onRefresh();
          if (result.processedCount === 0) {
            toast.warning(t('bulkNoItemsProcessed'));
            return;
          }
          const skippedSuffix =
            result.skippedCount > 0
              ? t('bulkContribSkippedNote', { skipped: result.skippedCount })
              : '';
          toast.success(
            t('bulkInstApprovedTitle'),
            `${t('bulkInstApprovedDesc', {
              count: result.processedCount,
              amount: formatMoney(result.totalAmount, ccy),
            })}${skippedSuffix}`
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('bulkInstDeclineTitle', { count: targets.length }),
        description: t('bulkInstDeclineDesc'),
        details: [
          { label: t('bulkSelectedCountLabel'), value: String(targets.length) },
          { label: t('bulkTotalAmountLabel'), value: formatMoney(totalAmount, ccy) },
        ],
        customContent: preview,
        inputLabel: t('mandatoryNoteLabel'),
        inputPlaceholder: t('bulkInstDeclinePlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('bulkInstDeclineConfirm', { count: targets.length }),
        run: async (note) => {
          const result = await api.bulkVerifyInstallments(requestItems, 'reject', note.trim());
          setModal(null);
          setSelectedInstKeys([]);
          await onRefresh();
          if (result.processedCount === 0) {
            toast.warning(t('bulkNoItemsProcessed'));
            return;
          }
          const skippedSuffix =
            result.skippedCount > 0
              ? t('bulkContribSkippedNote', { skipped: result.skippedCount })
              : '';
          toast.warning(
            t('bulkInstDeniedTitle'),
            `${t('bulkInstDeniedDesc', { count: result.processedCount })}${skippedSuffix}`
          );
        },
      });
    }
  }

  function confirmRevealBallot(
    type: 'loan' | 'poll' | 'project',
    id: string,
    title: string,
    castCount: number
  ) {
    setModal({
      mode: 'confirm',
      tone: 'amber',
      title: t('revealBallotTitle'),
      description: t('revealBallotDesc'),
      details: [
        { label: t('ballotItem'), value: title },
        { label: t('secretBallotsCast'), value: String(castCount) },
      ],
      confirmLabel: t('stopRevealBtn'),
      run: async () => {
        if (type === 'loan') {
          await api.revealLoanVote(id);
        } else if (type === 'poll') {
          await api.revealPoll(id);
        } else {
          await api.revealHalalProjectVote(id);
        }
        setModal(null);
        await onRefresh();
        toast.success(t('voteRevealedTitle'), t('voteRevealedDesc', { title }));
      },
    });
  }

  function confirmProfileReqReview(req: ProfileChangeRequest, decision: 'approved' | 'rejected') {
    if (decision === 'approved') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        maxWidthClass: 'max-w-3xl',
        title: t('approveProfileTitle', { name: req.memberName }),
        description: t('approveProfileDesc'),
        customContent: <ProfileChangeDiffPreview request={req} />,
        confirmLabel: t('approveProfileBtn'),
        run: async () => {
          await api.reviewProfileChangeRequest(req.id, 'approved');
          setModal(null);
          await onRefresh();
          toast.success(
            t('profileApprovedTitle'),
            t('profileApprovedDesc', { name: req.memberName })
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        maxWidthClass: 'max-w-3xl',
        title: t('declineProfileTitle', { name: req.memberName }),
        description: t('declineProfileDesc'),
        customContent: <ProfileChangeDiffPreview request={req} />,
        inputLabel: t('reasonDecliningLabel'),
        inputPlaceholder: t('declineProfilePlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('declineRequestBtn'),
        run: async (note) => {
          await api.reviewProfileChangeRequest(req.id, 'rejected', note);
          setModal(null);
          await onRefresh();
          toast.warning(
            t('profileDeclinedTitle'),
            t('profileDeclinedDesc', { name: req.memberName })
          );
        },
      });
    }
  }

  async function handleCreateP2pAssignment(e: FormEvent) {
    e.preventDefault();
    if (!canActAsAccountsCommittee) return;
    if (!p2pPayerUserId || !p2pTargetLoanId) {
      showNotice('red', t('actionFailedTitle'), t('p2pSelectRequiredError'));
      return;
    }
    if (p2pValidationError) {
      showNotice('red', t('actionFailedTitle'), p2pValidationError);
      return;
    }
    setP2pSubmitting(true);
    try {
      const noteTrimmed = p2pNote.trim() || undefined;
      const contribMonthsPayload = isConsolidatedContrib
        ? {
            consolidated: true,
            billingMonths: selectableContribMonths.map((m) => m.billingMonth),
          }
        : {
            billingMonth: selectedContribMonthItem?.billingMonth || undefined,
          };
      const kistiInstsPayload = isConsolidatedKisti
        ? {
            consolidated: true,
            installmentNumbers: selectableDueInstallments.map((i) => i.installmentNumber),
            dueDate: selectableDueInstallments[0]?.dueDate,
          }
        : {
            installmentNumber: selectedKistiDueItem?.installmentNumber,
            dueDate: selectedKistiDueItem?.dueDate,
          };

      if (p2pMode === 'both') {
        await api.createP2pAssignment({
          mode: 'both',
          payerUserId: p2pPayerUserId,
          targetLoanId: p2pTargetLoanId,
          contributionAmount: plannedContribAmount,
          ...(isConsolidatedContrib
            ? {
                contributionConsolidated: true,
                billingMonths: contribMonthsPayload.billingMonths,
              }
            : {
                billingMonth: contribMonthsPayload.billingMonth,
              }),
          installmentAmount: plannedKistiAmount,
          ...(isConsolidatedKisti
            ? {
                installmentConsolidated: true,
                installmentNumbers: kistiInstsPayload.installmentNumbers,
              }
            : {
                installmentNumber: kistiInstsPayload.installmentNumber,
              }),
          dueDate: kistiInstsPayload.dueDate,
          relevantMonth: p2pRelevantMonth,
          note: noteTrimmed,
        });
      } else if (p2pMode === 'contribution') {
        await api.createP2pAssignment({
          paymentType: 'contribution',
          payerUserId: p2pPayerUserId,
          targetLoanId: p2pTargetLoanId,
          assignedAmount: plannedContribAmount,
          ...contribMonthsPayload,
          relevantMonth: p2pRelevantMonth,
          note: noteTrimmed,
        });
      } else {
        await api.createP2pAssignment({
          paymentType: 'installment',
          payerUserId: p2pPayerUserId,
          targetLoanId: p2pTargetLoanId,
          assignedAmount: plannedKistiAmount,
          ...kistiInstsPayload,
          relevantMonth: p2pRelevantMonth,
          note: noteTrimmed,
        });
      }
      setP2pNote('');
      setP2pContribAmountMode('full');
      setP2pKistiAmountMode('full');
      setP2pBillingMonth(ALL_DUE_OPTION);
      setP2pInstallmentNumber(ALL_DUE_OPTION);
      setAssignModalOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.p2pAssignments() }),
        queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-targets'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-payer-dues'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard', 'monthly-payment-orders'] }),
        onRefresh(),
      ]);
      toast.success(t('p2pAssignedToastTitle'), t('p2pAssignedToastDesc'));
    } catch (err) {
      showNotice(
        'red',
        t('actionFailedTitle'),
        err instanceof Error ? err.message : t('unexpectedError')
      );
    } finally {
      setP2pSubmitting(false);
    }
  }

  function confirmCancelP2pAssignment(item: P2pPaymentAssignment) {
    setModal({
      mode: 'confirm',
      tone: 'red',
      title: t('p2pCancelConfirmTitle'),
      description: t('p2pCancelConfirmDesc', {
        payer: `${item.payerName} (${item.payerCode})`,
        recipient: `${item.recipientName} (${item.recipientCode})`,
        amount: formatMoney(item.assignedAmount, ccy),
      }),
      inputLabel: t('optionalRemarkLabel'),
      inputPlaceholder: t('p2pCancelReasonPlaceholder'),
      inputRequired: false,
      confirmLabel: t('p2pCancelConfirmBtn'),
      run: async (reason) => {
        await api.cancelP2pAssignment(item.id, reason.trim() || undefined);
        setModal(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.p2pAssignments() }),
          queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-targets'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-payer-dues'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard', 'monthly-payment-orders'] }),
          onRefresh(),
        ]);
        toast.info(t('p2pCancelledToastTitle'), t('p2pCancelledToastDesc'));
      },
    });
  }

  function confirmReassignP2pAssignment(item: P2pPaymentAssignment) {
    setModal({
      mode: 'confirm',
      tone: 'amber',
      title: tP2pResp('reassignModalTitle'),
      description: tP2pResp('reassignModalDesc', {
        payer: `${item.payerName} (${item.payerCode})`,
        recipient: `${item.recipientName} (${item.recipientCode})`,
        amount: formatMoney(item.assignedAmount, ccy),
      }),
      inputLabel: t('optionalRemarkLabel'),
      inputPlaceholder:
        item.assigneeResponseMessage || tP2pResp('reassignModalReasonPlaceholder'),
      inputRequired: false,
      confirmLabel: tP2pResp('reassignModalConfirmBtn'),
      run: async (reason) => {
        const finalReason =
          reason.trim() ||
          item.assigneeResponseMessage ||
          tP2pResp('reassignModalDefaultReason');
        await api.cancelP2pAssignment(item.id, finalReason);
        setModal(null);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.p2pAssignments() }),
          queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-targets'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-payer-dues'] }),
          queryClient.invalidateQueries({ queryKey: ['dashboard', 'monthly-payment-orders'] }),
          onRefresh(),
        ]);
        toast.info(t('p2pCancelledToastTitle'), tP2pResp('reassignModalToastDesc'));
        setP2pTargetLoanId(item.targetLoanId);
        setP2pPayerUserId('');
        setP2pBillingMonth(ALL_DUE_OPTION);
        setP2pInstallmentNumber(ALL_DUE_OPTION);
        setP2pContribAmountMode('full');
        setP2pKistiAmountMode('full');
        setP2pNote(item.note || '');
        setAssignModalOpen(true);
      },
    });
  }

  const filteredP2pAssignments = useMemo(() => {
    return p2pAssignments.filter((item) => {
      if (p2pStatusFilter !== 'all' && item.status !== p2pStatusFilter) return false;
      if (p2pTypeFilter !== 'all' && item.paymentType !== p2pTypeFilter) return false;
      return true;
    });
  }, [p2pAssignments, p2pStatusFilter, p2pTypeFilter]);

  const otherLoanApplications = useMemo(() => {
    const eligibleIds = new Set(eligibleP2pTargets.map((target) => target.loanId));
    return loans
      .filter(
        (l) =>
          !eligibleIds.has(l.id) &&
          (l.status === 'pending_shura_review' ||
            l.status === 'pending_manager_review' ||
            l.status === 'pending_vote' ||
            l.status === 'deferred_next_month' ||
            l.status === 'pending_accounts_decision' ||
            l.status === 'approved_pending_disbursement')
      )
      .sort(byPriorityDesc);
  }, [loans, eligibleP2pTargets]);

  const tabs: Array<{
    id: CommitteeDeskTab;
    label: string;
    count: number;
    Icon: typeof CreditCard;
    activeClass: string;
    idleClass: string;
    activeTextClass: string;
    activeIconClass: string;
    hoverClass: string;
  }> = [
    {
      id: 'p2p-routing',
      label: t('tabs.p2pRouting'),
      count: activeP2pAssignmentsCount,
      Icon: ArrowRightLeft,
      activeClass: 'border-sky-500 dark:border-sky-500/80 bg-sky-50/85 dark:bg-sky-950/40 shadow-xs',
      idleClass: 'amanah-card-sky border-sky-200/85 dark:border-sky-800/60',
      activeTextClass: 'text-sky-800 dark:text-sky-300',
      activeIconClass: 'text-sky-600 dark:text-sky-400',
      hoverClass: 'hover:border-sky-400 dark:hover:border-sky-700',
    },
    {
      id: 'contributions',
      label: t('tabs.contributions'),
      count: pendingContributions.length,
      Icon: CreditCard,
      activeClass: 'border-emerald-500 dark:border-emerald-500/80 bg-emerald-50/85 dark:bg-emerald-950/40 shadow-xs',
      idleClass: 'amanah-card-emerald border-emerald-200/85 dark:border-emerald-800/60',
      activeTextClass: 'text-emerald-800 dark:text-emerald-300',
      activeIconClass: 'text-emerald-600 dark:text-emerald-400',
      hoverClass: 'hover:border-emerald-400 dark:hover:border-emerald-700',
    },
    {
      id: 'qard-hasan',
      label: t('tabs.qardHasan'),
      count: qardHasanActionCount,
      Icon: HandCoins,
      activeClass: 'border-teal-500 dark:border-teal-500/80 bg-teal-50/85 dark:bg-teal-950/40 shadow-xs',
      idleClass: 'amanah-card-teal border-teal-200/85 dark:border-teal-800/60',
      activeTextClass: 'text-teal-800 dark:text-teal-300',
      activeIconClass: 'text-teal-600 dark:text-teal-400',
      hoverClass: 'hover:border-teal-400 dark:hover:border-teal-700',
    },
    {
      id: 'installments',
      label: t('tabs.installments'),
      count: pendingInstallments.length,
      Icon: ShieldCheck,
      activeClass: 'border-emerald-500 dark:border-emerald-500/80 bg-emerald-50/85 dark:bg-emerald-950/40 shadow-xs',
      idleClass: 'amanah-card-emerald border-emerald-200/85 dark:border-emerald-800/60',
      activeTextClass: 'text-emerald-800 dark:text-emerald-300',
      activeIconClass: 'text-emerald-600 dark:text-emerald-400',
      hoverClass: 'hover:border-emerald-400 dark:hover:border-emerald-700',
    },
    {
      id: 'ballots',
      label: t('tabs.ballots'),
      count: ballotsCount,
      Icon: Vote,
      activeClass: 'border-amber-500 dark:border-amber-500/80 bg-amber-50/85 dark:bg-amber-950/40 shadow-xs',
      idleClass: 'amanah-card-amber border-amber-200/85 dark:border-amber-800/60',
      activeTextClass: 'text-amber-800 dark:text-amber-300',
      activeIconClass: 'text-amber-600 dark:text-amber-400',
      hoverClass: 'hover:border-amber-400 dark:hover:border-amber-700',
    },
    {
      id: 'meetings-profiles',
      label: t('tabs.meetingsProfiles'),
      count: meetingsProfilesCount,
      Icon: CalendarPlus,
      activeClass: 'border-sky-500 dark:border-sky-500/80 bg-sky-50/85 dark:bg-sky-950/40 shadow-xs',
      idleClass: 'amanah-card-sky border-sky-200/85 dark:border-sky-800/60',
      activeTextClass: 'text-sky-800 dark:text-sky-300',
      activeIconClass: 'text-sky-600 dark:text-sky-400',
      hoverClass: 'hover:border-sky-400 dark:hover:border-sky-700',
    },
  ];

  const visibleTabs = useMemo(() => {
    const allowedSet = new Set<CommitteeDeskTab>(
      getAllowedCommitteeDeskTabs({
        isAdmin: user.role === 'admin',
        isAccountsMember,
        isShuraMember,
        isBankHolderMember,
        isSmsReceiver,
      })
    );
    const slugAllowedSet = deskSlug
      ? new Set<CommitteeDeskTab>(getAllowedCommitteeDeskTabsForSlug(deskSlug))
      : null;
    const effective = tabs.filter(
      (tabItem) =>
        allowedSet.has(tabItem.id) &&
        (!slugAllowedSet || slugAllowedSet.has(tabItem.id))
    );
    return effective.length > 0 ? effective : tabs.filter((tabItem) => allowedSet.has(tabItem.id));
  }, [tabs, deskSlug, user.role, isAccountsMember, isShuraMember, isBankHolderMember, isSmsReceiver]);

  useEffect(() => {
    if (visibleTabs.length > 0 && !visibleTabs.some((tabItem) => tabItem.id === activeTab)) {
      setActiveTab(visibleTabs[0].id);
    }
  }, [visibleTabs, activeTab]);

  const deskTitle =
    deskSlug === 'shura-desk'
      ? t('shuraTitle')
      : deskSlug === 'accounts-desk'
        ? t('accountsTitle')
        : deskSlug === 'bank-desk'
          ? t('bankTitle')
          : deskSlug === 'governance-desk' || user.role === 'admin'
            ? t('governanceTitle')
            : isShuraMember
              ? t('shuraTitle')
              : isAccountsMember
                ? t('accountsTitle')
                : isBankHolderMember || isSmsReceiver
                  ? t('bankTitle')
                  : t('title');
  const deskSubtitle =
    deskSlug === 'shura-desk'
      ? t('shuraHeaderSubtitle')
      : deskSlug === 'accounts-desk'
        ? t('accountsHeaderSubtitle')
        : deskSlug === 'bank-desk'
          ? t('bankHeaderSubtitle')
          : deskSlug === 'governance-desk' || user.role === 'admin'
            ? t('headerSubtitle')
            : isShuraMember
              ? t('shuraHeaderSubtitle')
              : isAccountsMember
                ? t('accountsHeaderSubtitle')
                : isBankHolderMember || isSmsReceiver
                  ? t('bankHeaderSubtitle')
                  : t('headerSubtitle');

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-3 sm:space-y-5"
    >
      {/* Header: Desktop full row; Mobile skips redundant title (already in navbar) */}
      <header className="space-y-1.5 sm:space-y-3">
        <div className="hidden sm:flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
              <ClipboardCheck
                className="w-4 h-4 text-emerald-700 dark:text-emerald-400"
                aria-hidden="true"
              />
            </div>
            <p className="text-[13px] text-slate-600 dark:text-slate-300 leading-snug truncate min-w-0">
              {deskSubtitle}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-none">
              {isBn ? 'তহবিল ব্যালেন্স' : 'Fund Balance'}
            </div>
            <div className="mt-0.5 text-xl font-bold font-mono tabular-nums tracking-tight text-emerald-700 dark:text-emerald-400 leading-tight">
              {loading ? (
                <Skeleton width={96} height={24} />
              ) : (
                formatMoney(availableLiquidity, ccy)
              )}
            </div>
          </div>
        </div>

        {/* Mobile compact balance strip only when tab rail needs full width (3+ tabs) */}
        {visibleTabs.length > 2 && (
          <div className="flex sm:hidden items-center justify-between px-4 py-2.5 rounded-2xl amanah-card-emerald border ring-1 ring-inset ring-white/75 dark:ring-white/[0.06] text-xs">
            <span className="text-emerald-800 dark:text-emerald-300 font-semibold">
              {isBn ? 'তহবিল ব্যালেন্স' : 'Fund Balance'}
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-emerald-700 dark:text-[#00ED64]">
              {loading ? (
                <Skeleton width={76} height={16} />
              ) : (
                formatMoney(availableLiquidity, ccy)
              )}
            </span>
          </div>
        )}

        {/* Clean Hairline Underline Tab Rail (+ inline compact balance on mobile for 2-tab desks) */}
        <div className="border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <nav
            role="tablist"
            aria-label={deskTitle}
            className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar min-w-0"
          >
            {visibleTabs.map((tab) => {
              const active = activeTab === tab.id;
              const Icon = tab.Icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    hasUserSelectedTabRef.current = true;
                    setActiveTab(tab.id);
                    onTabChange?.(tab.id);
                  }}
                  className={`relative min-h-[40px] sm:min-h-[42px] py-2 text-xs sm:text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 rounded-t ${
                    active
                      ? 'text-slate-900 dark:text-white font-semibold'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{tab.label}</span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      active
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : tab.count > 0
                          ? 'text-slate-700 dark:text-slate-300 font-medium'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {loading ? '—' : tab.count}
                  </span>
                  {active && (
                    <motion.span
                      layoutId="committee-desk-tab-line"
                      transition={{ type: 'spring', bounce: 0.15, duration: 0.28 }}
                      className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-600 dark:bg-emerald-400"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {visibleTabs.length <= 2 && (
            <div className="sm:hidden shrink-0 text-right pl-2">
              <div className="text-[9px] font-medium text-slate-500 dark:text-slate-400 leading-none">
                {isBn ? 'ব্যালেন্স' : 'Balance'}
              </div>
              <div className="text-[13px] font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 leading-tight">
                {loading ? (
                  <Skeleton width={64} height={15} />
                ) : (
                  formatMoney(availableLiquidity, ccy)
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Urgent over-target alert only when outside Qard Hasan tab */}
      {canActAsAccountsCommittee &&
        activeTab !== 'qard-hasan' &&
        collectionGoalOverage > 0 &&
        returnableToShuraLoans.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/85 dark:bg-amber-950/35 text-xs text-amber-900 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span className="leading-snug">
                {t('goalOverTargetWarning', { amount: formatMoney(collectionGoalOverage, ccy) })}
              </span>
            </div>
            <button
              type="button"
              disabled={modalBusy}
              onClick={() => confirmReturnLoansToShura(returnableToShuraLoans)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
            >
              {t('returnAllToShuraBtn')}
            </button>
          </div>
        )}

      {/* Collection Goal vs Shura Demand (shown on Qard Hasan tab where loan decisions happen) */}
      {canActAsAccountsCommittee && activeTab === 'qard-hasan' && (
        <CollectionGoalProgressBanner
          treasury={treasury}
          currentMonthKey={currentMonthKey}
          currency={ccy}
          loading={loading}
          modalBusy={modalBusy}
          returnableToShuraLoans={returnableToShuraLoans}
          shuraAcceptedThisMonthLoans={shuraAcceptedThisMonthLoans}
          thisMonthSavingsTarget={thisMonthSavingsTarget}
          thisMonthKistiTarget={thisMonthKistiTarget}
          thisMonthCollectionGoal={thisMonthCollectionGoal}
          shuraAcceptedTotalDemand={shuraAcceptedTotalDemand}
          collectionGoalOverage={collectionGoalOverage}
          collectionGoalRemaining={collectionGoalRemaining}
          collectionGoalUsagePct={collectionGoalUsagePct}
          onReturnLoansToShura={confirmReturnLoansToShura}
        />
      )}

      {/* Bank Desk: Central Fund Cheque Disbursements (ANY Bank Account Holder can enter & initiate) */}
      {isBankDeskRole && (
        <CentralChequeDisbursementsPanel
          currentUserId={user.id}
          currency={ccy}
          isBankHolderMember={isBankHolderMember}
          chequeBusy={chequeBusy}
          chequePendingLoans={chequePendingLoans}
          chequeDisbursedLoans={chequeDisbursedLoans}
          onOpenChequeEntryModal={openChequeEntryModal}
        />
      )}

      <AnimatePresence mode="wait" initial={false}>
      {/* TAB 1: Pending Monthly Contributions */}
      {activeTab === 'contributions' && (
        <ContributionVerificationTab
          loading={loading}
          currency={ccy}
          searchQuery={contribSearch}
          onSearchChange={setContribSearch}
          pendingContributions={pendingContributions}
          filteredPendingContributions={filteredPendingContributions}
          eligibleFilteredContributions={eligibleFilteredContributions}
          filteredProcessedCentralContributions={filteredProcessedCentralContributions}
          isBankDeskRole={isBankDeskRole}
          isBankHolderMember={isBankHolderMember}
          isSmsReceiver={isSmsReceiver}
          canConfirmCentral={canConfirmCentral}
          centralVerifierOnlyNote={centralVerifierOnlyNote}
          modalBusy={modalBusy}
          contribSelectAllRef={contribSelectAllRef}
          validSelectedContribIds={validSelectedContribIds}
          validSelectedContribSet={validSelectedContribSet}
          allFilteredContribSelected={allFilteredContribSelected}
          selectedContribTotalAmount={selectedContribTotalAmount}
          hiddenSelectedContribCount={hiddenSelectedContribCount}
          canReviewContribution={canReviewContribution}
          onToggleSelectAll={toggleSelectAllVisibleContribs}
          onToggleSelect={toggleContribSelection}
          onClearSelection={() => setSelectedContribIds([])}
          onBulkDecision={confirmBulkContributionDecision}
          onOpenDetails={openContributionDetailsModal}
          onDecision={confirmContributionDecision}
          onViewMemberProfile={onViewMemberProfile}
        />
      )}

      {/* TAB 2: Qard Hasan 3-Stage Workflow */}
      {activeTab === 'qard-hasan' && (
        <QardHasanWorkflowTab
          user={user}
          currency={ccy}
          treasury={treasury}
          availableLiquidity={availableLiquidity}
          isShuraMember={isShuraMember}
          canActAsAccountsCommittee={canActAsAccountsCommittee}
          modalBusy={modalBusy}
          priorityUpdatingId={priorityUpdatingId}
          shuraPendingLoans={shuraPendingLoans}
          pendingReviewLoans={pendingReviewLoans}
          votingLoans={votingLoans}
          returnedToShuraLoans={returnedToShuraLoans}
          pendingDisbursementLoans={pendingDisbursementLoans}
          pendingRescheduleLoans={pendingRescheduleLoans}
          onViewMemberProfile={onViewMemberProfile}
          onUpdateLoanPriority={handleUpdateLoanPriority}
          onOpenDossierModal={setDossierLoan}
          onShuraReview={confirmShuraReview}
          onInitiateLoanVote={confirmInitiateLoanVote}
          onDeclineLoanReview={confirmDeclineLoanReview}
          onRevealBallot={confirmRevealBallot}
          onShuraPriorityAction={confirmShuraPriorityAction}
          onBatchPriorityDefer={confirmBatchPriorityDefer}
          onReturnLoansToShura={confirmReturnLoansToShura}
          onReactivateDeferred={confirmReactivateDeferred}
          onAssignP2pPayers={(loanId) => {
            hasUserSelectedTabRef.current = true;
            setP2pTargetLoanId(loanId);
            setActiveTab('p2p-routing');
            onTabChange?.('p2p-routing');
          }}
          onConfirmDisbursement={confirmDisbursement}
          onReviewLoanReschedule={confirmReviewLoanReschedule}
        />
      )}

      {/* TAB: Accounts Committee Hisab Desk (Member Dues + Qard Hasan Assignment + Ledger) */}
      {activeTab === 'p2p-routing' && (
        <motion.div
          key="tab-p2p-routing"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
        >
          <HisabDeskDuesPanel
            ccy={ccy}
            centralAccount={config?.centralAccount}
            currentMonthKey={currentMonthKey}
            relevantMonth={p2pRelevantMonth}
            onRelevantMonthChange={setP2pRelevantMonth}
            subTab={hisabSubTab}
            onSubTabChange={setHisabSubTab}
            payerDuesList={payerDuesList}
            loadingDues={p2pPayerDuesQuery.isPending}
            duesError={p2pPayerDuesQuery.isError}
            onRetryDues={() => void p2pPayerDuesQuery.refetch()}
            eligibleTargets={eligibleP2pTargets}
            otherLoanApplications={otherLoanApplications}
            assignments={p2pAssignments}
            canActAsAccountsCommittee={canActAsAccountsCommittee}
            modalBusy={modalBusy}
            onViewMemberProfile={onViewMemberProfile}
            onAssignForMember={(memberId) => {
              setP2pPayerUserId(memberId);
              const firstOpen =
                eligibleP2pTargets.find(
                  (target) =>
                    target.borrowerId !== memberId &&
                    (target.remainingAssignableAmount ?? target.remainingToFund) > 0
                ) || eligibleP2pTargets.find((target) => target.borrowerId !== memberId);
              if (firstOpen) setP2pTargetLoanId(firstOpen.loanId);
              setP2pBillingMonth(ALL_DUE_OPTION);
              setP2pInstallmentNumber(ALL_DUE_OPTION);
              setP2pContribAmountMode('full');
              setP2pKistiAmountMode('full');
              setAssignModalOpen(true);
            }}
            onAssignForLoan={(loanId) => {
              setMultiAssignLoanId(loanId);
            }}
            onCancelAssignment={confirmCancelP2pAssignment}
            onReassignAssignment={confirmReassignP2pAssignment}
            paymentOrderContent={
              <MonthlyPaymentOrdersView
                user={user}
                config={config}
                isGovernanceCommittee
                embedded
                controlledMonth={p2pRelevantMonth}
                onMonthChange={setP2pRelevantMonth}
                showBottomIssueBar
                onViewMemberProfile={onViewMemberProfile}
              />
            }
            ledgerContent={
              <div>
                <div className="px-4 py-3.5 sm:px-5 border-b border-slate-200/75 dark:border-slate-800/80 bg-white/55 dark:bg-slate-950/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      {t('p2pLedgerHeading', { count: filteredP2pAssignments.length })}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t('p2pLedgerDesc')}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0 w-full sm:w-auto">
                    <select
                      aria-label={t('p2pFilterTypeAria')}
                      value={p2pTypeFilter}
                      onChange={(e) =>
                        setP2pTypeFilter(e.target.value as 'all' | P2pAssignmentPaymentType)
                      }
                      className="min-h-[42px] sm:min-h-[34px] px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    >
                      <option value="all">{t('p2pFilterAllTypes')}</option>
                      <option value="contribution">{t('p2pTypeContribution')}</option>
                      <option value="installment">{t('p2pTypeInstallment')}</option>
                    </select>
                    <select
                      aria-label={t('p2pFilterStatusAria')}
                      value={p2pStatusFilter}
                      onChange={(e) =>
                        setP2pStatusFilter(e.target.value as 'all' | P2pAssignmentStatus)
                      }
                      className="min-h-[42px] sm:min-h-[34px] px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                    >
                      <option value="all">{t('p2pFilterAllStatuses')}</option>
                      <option value="assigned">{t('p2pStatusAssigned')}</option>
                      <option value="submitted">{t('p2pStatusSubmitted')}</option>
                      <option value="completed">{t('p2pStatusCompleted')}</option>
                      <option value="cancelled">{t('p2pStatusCancelled')}</option>
                    </select>
                  </div>
                </div>

                {p2pAssignmentsQuery.isPending ? (
                  <div className="p-4 sm:p-5 space-y-2.5">
                    <Skeleton height={60} borderRadius={10} />
                    <Skeleton height={60} borderRadius={10} />
                  </div>
                ) : filteredP2pAssignments.length === 0 ? (
                  <div className="px-6 py-12 text-xs text-center text-slate-500 dark:text-slate-400">
                    {t('p2pNoAssignments')}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredP2pAssignments.map((item) => {
                      const statusTextClass =
                        item.status === 'completed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.status === 'submitted'
                            ? 'text-sky-700 dark:text-sky-400'
                            : item.status === 'cancelled'
                              ? 'text-slate-500 dark:text-slate-400'
                              : 'text-amber-700 dark:text-amber-300';
                      const statusText =
                        item.status === 'completed'
                          ? t('p2pStatusCompleted')
                          : item.status === 'submitted'
                            ? t('p2pStatusSubmitted')
                            : item.status === 'cancelled'
                              ? t('p2pStatusCancelled')
                              : t('p2pStatusAssigned');

                      return (
                        <div
                          key={item.id}
                          className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <div className="space-y-1.5 text-xs min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span
                                className={`font-medium ${
                                  item.paymentType === 'contribution'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-teal-700 dark:text-teal-400'
                                }`}
                              >
                                {item.paymentType === 'contribution'
                                  ? t('p2pTypeContribution')
                                  : t('p2pTypeInstallment')}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className={`font-medium ${statusTextClass}`}>
                                {statusText}
                              </span>
                              {item.isPartial && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-amber-700 dark:text-amber-300 font-medium">
                                    {t('p2pPartialBadge')}
                                  </span>
                                </>
                              )}
                              {item.batchGroupId && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-sky-700 dark:text-sky-400 font-medium">
                                    {t('p2pBatchBadge')}
                                  </span>
                                </>
                              )}
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                {formatMoney(item.assignedAmount, ccy)}
                              </span>
                            </div>

                            <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                              {onViewMemberProfile ? (
                                <button
                                  type="button"
                                  onClick={() => onViewMemberProfile(item.payerUserId)}
                                  className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  {item.payerName}
                                </button>
                              ) : (
                                <span>{item.payerName}</span>
                              )}
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                ({item.payerCode})
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                              {onViewMemberProfile ? (
                                <button
                                  type="button"
                                  onClick={() => onViewMemberProfile(item.recipientUserId)}
                                  className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  {item.recipientName}
                                </button>
                              ) : (
                                <span>{item.recipientName}</span>
                              )}
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                ({item.recipientCode})
                              </span>
                            </div>

                            <div className="font-mono text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span>{item.targetApplicationId || item.targetLoanId}</span>
                              {item.billingMonths && item.billingMonths.length > 1 ? (
                                <span>
                                  · {item.billingMonths.map((bm) => formatBillingMonth(bm)).join(', ')}
                                </span>
                              ) : item.billingMonth ? (
                                <span>· {formatBillingMonth(item.billingMonth)}</span>
                              ) : null}
                              {item.installmentNumbers && item.installmentNumbers.length > 1 ? (
                                <span>
                                  · Installment {item.installmentNumbers.map((n) => `#${n}`).join(', ')}
                                </span>
                              ) : item.installmentNumber ? (
                                <span>
                                  · {t('p2pInstallmentNumInline', { num: item.installmentNumber })}
                                </span>
                              ) : null}
                              <span>
                                · {(item.recipientChannel || 'mfs').toUpperCase()} · {item.recipientProvider}{' '}
                                ({item.recipientAccountFull || item.recipientAccountMasked || '—'})
                              </span>
                            </div>

                            {item.note && (
                              <div className="mt-1 flex items-start gap-1.5 text-slate-700 dark:text-slate-300">
                                <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
                                <span className="whitespace-pre-line break-words">
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {t('p2pNoteDisplayLabel')}:
                                  </span>{' '}
                                  {item.note}
                                </span>
                              </div>
                            )}

                            {item.assigneeResponseStatus && (
                              <div
                                className={`mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 pl-3 py-1 space-y-1 text-xs ${
                                  item.assigneeNeedsReassignment
                                    ? 'text-rose-900 dark:text-rose-100'
                                    : item.assigneeResponseStatus === 'will_pay'
                                      ? 'text-emerald-900 dark:text-emerald-100'
                                      : 'text-sky-900 dark:text-sky-100'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-semibold">
                                  {item.assigneeNeedsReassignment ? (
                                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                                  ) : item.assigneeResponseStatus === 'will_pay' ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                                  )}
                                  <span>
                                    {item.assigneeNeedsReassignment
                                      ? tP2pResp('ledgerBadgeReassign')
                                      : item.assigneeResponseStatus === 'will_pay'
                                        ? tP2pResp('ledgerBadgeConfirmed')
                                        : tP2pResp('ledgerBadgeCustom')}
                                  </span>
                                  {item.assigneeRespondedAt && (
                                    <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                                      · {formatDateTime(item.assigneeRespondedAt)}
                                    </span>
                                  )}
                                </div>
                                {item.assigneeResponseMessage && (
                                  <p className="text-slate-700 dark:text-slate-200">
                                    &ldquo;{item.assigneeResponseMessage}&rdquo;
                                  </p>
                                )}
                                {item.assigneePaymentDetails && (
                                  <div className="font-mono text-slate-700 dark:text-slate-200 flex flex-wrap gap-x-2 gap-y-0.5 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                                    <span className="uppercase font-semibold">
                                      {item.assigneePaymentDetails.channel}
                                    </span>
                                    <span>· {item.assigneePaymentDetails.providerName}</span>
                                    <span>· {item.assigneePaymentDetails.senderAccount}</span>
                                    {item.assigneePaymentDetails.referenceId && (
                                      <span>
                                        · {tP2pResp('refShort')}:{' '}
                                        {item.assigneePaymentDetails.referenceId}
                                      </span>
                                    )}
                                    {item.assigneePaymentDetails.plannedDate && (
                                      <span>
                                        · {tP2pResp('plannedDateShort')}:{' '}
                                        {item.assigneePaymentDetails.plannedDate}
                                      </span>
                                    )}
                                    {item.assigneePaymentDetails.note && (
                                      <span className="font-sans text-slate-600 dark:text-slate-300">
                                        · {item.assigneePaymentDetails.note}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {canActAsAccountsCommittee && item.status === 'assigned' && (
                            <div className="flex flex-row sm:flex-col items-stretch sm:items-end gap-2 shrink-0 pt-1 sm:pt-0">
                              {item.assigneeNeedsReassignment && (
                                <button
                                  type="button"
                                  disabled={modalBusy}
                                  onClick={() => confirmReassignP2pAssignment(item)}
                                  className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[34px] px-3.5 py-2 sm:py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>{tP2pResp('ledgerReassignBtn')}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={modalBusy}
                                onClick={() => confirmCancelP2pAssignment(item)}
                                className="flex-1 sm:flex-initial min-h-[42px] sm:min-h-[34px] px-3.5 py-2 sm:py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{tCommon('cancel')}</span>
                              </button>
                            </div>
                          )}
                          {canActAsAccountsCommittee && item.status === 'submitted' && (
                            <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 text-xs font-medium shrink-0 sm:pt-0.5">
                              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>{t('p2pPaidCancelLockedBadge')}</span>
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            }
          />

          {/* Assignment Modal (Full or Partial Payment Routing) */}
          <P2pPaymentAssignmentModal
            open={assignModalOpen}
            onClose={() => setAssignModalOpen(false)}
            currency={ccy}
            currentMonthKey={currentMonthKey}
            allDueOptionValue={ALL_DUE_OPTION}
            canActAsAccountsCommittee={canActAsAccountsCommittee}
            eligibleP2pTargets={eligibleP2pTargets}
            selectedTargetLoan={selectedTargetLoan}
            selectedTargetRemainingAssignable={selectedTargetRemainingAssignable}
            p2pTargetLoanId={p2pTargetLoanId}
            onTargetLoanChange={setP2pTargetLoanId}
            p2pRelevantMonth={p2pRelevantMonth}
            onRelevantMonthChange={setP2pRelevantMonth}
            p2pPayerUserId={p2pPayerUserId}
            onPayerUserChange={setP2pPayerUserId}
            payerDuesList={payerDuesList}
            payerDuesPending={p2pPayerDuesQuery.isPending}
            activeMemberOptions={activeMemberOptions}
            loans={loans}
            selectedPayerDues={selectedPayerDues}
            plannedTotalAmount={plannedTotalAmount}
            plannedContribAmount={plannedContribAmount}
            plannedKistiAmount={plannedKistiAmount}
            remainingHeadroomAfterPlan={remainingHeadroomAfterPlan}
            p2pValidationError={p2pValidationError}
            p2pMode={p2pMode}
            onModeChange={setP2pMode}
            canPayerPayContrib={canPayerPayContrib}
            canPayerPayKisti={canPayerPayKisti}
            canPayerPayBoth={canPayerPayBoth}
            includeContribInForm={includeContribInForm}
            includeKistiInForm={includeKistiInForm}
            p2pContribAmountMode={p2pContribAmountMode}
            onContribAmountModeChange={setP2pContribAmountMode}
            p2pContribAmount={p2pContribAmount}
            onContribAmountChange={setP2pContribAmount}
            selectableContribMonths={selectableContribMonths}
            isConsolidatedContrib={isConsolidatedContrib}
            selectedContribMonthItem={selectedContribMonthItem}
            contribScopeMaxAmount={contribScopeMaxAmount}
            onBillingMonthChange={setP2pBillingMonth}
            p2pKistiAmountMode={p2pKistiAmountMode}
            onKistiAmountModeChange={setP2pKistiAmountMode}
            p2pKistiAmount={p2pKistiAmount}
            onKistiAmountChange={setP2pKistiAmount}
            selectableDueInstallments={selectableDueInstallments}
            isConsolidatedKisti={isConsolidatedKisti}
            selectedKistiDueItem={selectedKistiDueItem}
            kistiScopeMaxAmount={kistiScopeMaxAmount}
            onInstallmentNumberChange={setP2pInstallmentNumber}
            p2pNote={p2pNote}
            onNoteChange={setP2pNote}
            p2pSubmitting={p2pSubmitting}
            onSubmit={handleCreateP2pAssignment}
          />
        </motion.div>
      )}

      {/* TAB 3: Pending Hasan Installments */}
      {activeTab === 'installments' && (
        <InstallmentVerificationTab
          currency={ccy}
          searchQuery={instSearch}
          onSearchChange={setInstSearch}
          pendingInstallments={pendingInstallments}
          filteredPendingInstallments={filteredPendingInstallments}
          eligibleFilteredInstallments={eligibleFilteredInstallments}
          processedCentralInstallments={processedCentralInstallments}
          isBankDeskRole={isBankDeskRole}
          isBankHolderMember={isBankHolderMember}
          isSmsReceiver={isSmsReceiver}
          canConfirmCentral={canConfirmCentral}
          centralVerifierOnlyNote={centralVerifierOnlyNote}
          modalBusy={modalBusy}
          instSelectAllRef={instSelectAllRef}
          validSelectedInstKeys={validSelectedInstKeys}
          validSelectedInstSet={validSelectedInstSet}
          allFilteredInstSelected={allFilteredInstSelected}
          hasGroupedPendingInstallments={hasGroupedPendingInstallments}
          selectedInstTotalAmount={selectedInstTotalAmount}
          hiddenSelectedInstCount={hiddenSelectedInstCount}
          instBatchGroupCounts={instBatchGroupCounts}
          getInstEntryKey={getInstEntryKey}
          getInstBatchGroupKey={getInstBatchGroupKey}
          canReviewInstallment={canReviewInstallment}
          onToggleSelectAll={toggleSelectAllVisibleInsts}
          onToggleSelect={toggleInstSelection}
          onClearSelection={() => setSelectedInstKeys([])}
          onBulkDecision={confirmBulkInstallmentDecision}
          onOpenDetails={openInstallmentDetailsModal}
          onDecision={confirmInstallmentDecision}
          onViewMemberProfile={onViewMemberProfile}
        />
      )}

      {/* TAB 4: Decision Polls & Secret Ballots */}
      {activeTab === 'ballots' && (
        <GovernanceBallotsTab
          currency={ccy}
          canCreatePoll={canCreatePoll}
          ballotsCount={ballotsCount}
          votingLoans={votingLoans}
          openPolls={openPolls}
          openProjects={openProjects}
          modalBusy={modalBusy}
          onNavigateToVoting={onNavigateToVoting}
          onRevealBallot={confirmRevealBallot}
        />
      )}

      {/* TAB 5: Meetings & Profile Change Requests */}
      {activeTab === 'meetings-profiles' && (
        <MeetingsAndProfileRequestsTab
          isAdmin={user.role === 'admin'}
          isBn={isBn}
          meetings={meetings}
          pendingRescheduleRequests={pendingRescheduleRequests}
          pendingProfileRequests={pendingProfileRequests}
          modalBusy={modalBusy}
          roleLabel={roleLabel}
          onNavigateToMeetings={onNavigateToMeetings}
          onOpenRescheduleRespond={setRescheduleRespondTarget}
          onReviewProfileRequest={confirmProfileReqReview}
          onViewMemberProfile={onViewMemberProfile}
        />
      )}
      </AnimatePresence>

      {/* Monthly Collection Progress shown only on Contributions tab where savings collection is verified */}
      {activeTab === 'contributions' && (
        <CollectionGoalChart
          contributions={contributions}
          config={config}
          treasury={treasury}
          loading={loading}
        />
      )}

      <ActionModal
        open={Boolean(modal)}
        mode={modal?.mode || 'notice'}
        tone={modal?.tone || 'emerald'}
        title={modal?.title || ''}
        description={modal?.description || ''}
        details={modal?.details}
        customContent={modal?.customContent}
        maxWidthClass={modal?.mode === 'confirm' ? modal.maxWidthClass : undefined}
        confirmLabel={modal?.mode === 'confirm' ? modal.confirmLabel : t('okGotIt')}
        inputLabel={modal?.mode === 'confirm' ? modal.inputLabel : undefined}
        inputPlaceholder={modal?.mode === 'confirm' ? modal.inputPlaceholder : undefined}
        inputRequired={modal?.mode === 'confirm' ? modal.inputRequired : false}
        inputMultiline={modal?.mode === 'confirm' ? modal.inputMultiline : false}
        initialInputValue={modal?.mode === 'confirm' ? modal.initialInputValue || '' : ''}
        busy={modalBusy}
        onConfirm={modal?.mode === 'confirm' ? runConfirmedModal : undefined}
        onClose={() => {
          if (!modalBusy) setModal(null);
        }}
      />

      <ActionModal
        open={Boolean(chequeModalLoan)}
        mode="confirm"
        tone="emerald"
        title={
          chequeModalLoan
            ? t('chequeModalTitle', {
                id: chequeModalLoan.applicationId || chequeModalLoan.id,
              })
            : ''
        }
        description={
          chequeModalLoan
            ? t('chequeModalDesc', {
                name: chequeModalLoan.borrowerName,
                amount: formatMoney(chequeModalLoan.amount, ccy),
              })
            : ''
        }
        confirmLabel={t('chequeConfirmBtn')}
        busy={chequeBusy}
        customContent={
          <div className="space-y-3 text-left">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('chequeNumberLabel')} *
              </span>
              <input
                type="text"
                value={chequeNumber}
                onChange={(e) => setChequeNumber(e.target.value)}
                placeholder={t('chequeNumberPlaceholder')}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('chequeBankLabel')}
              </span>
              <input
                type="text"
                value={chequeBankName}
                onChange={(e) => setChequeBankName(e.target.value)}
                placeholder={t('chequeBankPlaceholder')}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('chequeDateLabel')}
              </span>
              <input
                type="date"
                value={chequeDate}
                onChange={(e) => setChequeDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('chequeNotesLabel')}
              </span>
              <textarea
                rows={2}
                value={chequeNotes}
                onChange={(e) => setChequeNotes(e.target.value)}
                placeholder={t('chequeNotesPlaceholder')}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
            </label>
          </div>
        }
        onConfirm={() => {
          void handleSubmitChequeDisbursement();
        }}
        onClose={() => {
          if (!chequeBusy) setChequeModalLoan(null);
        }}
      />

      <SignedLoanDossierModal
        open={Boolean(dossierLoan)}
        loan={dossierLoan}
        fundName={config?.fundName}
        onClose={() => setDossierLoan(null)}
      />

      <MultiMemberP2pAssignModal
        open={Boolean(multiAssignLoanId)}
        targetLoan={
          multiAssignLoanId
            ? eligibleP2pTargets.find((item) => item.loanId === multiAssignLoanId) || null
            : null
        }
        payerDuesList={payerDuesList}
        loadingDues={p2pPayerDuesQuery.isPending}
        relevantMonth={p2pRelevantMonth}
        ccy={ccy}
        onClose={() => setMultiAssignLoanId(null)}
        onAssigned={async (summary) => {
          setMultiAssignLoanId(null);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.p2pAssignments() }),
            queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-targets'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-payer-dues'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard', 'monthly-payment-orders'] }),
            onRefresh(),
          ]);
          if (summary.failedCount > 0) {
            toast.info(
              t('hisabDesk.multiModal.partialSuccessTitle'),
              t('hisabDesk.multiModal.partialSuccessDesc', {
                ok: summary.assignedCount,
                failed: summary.failedCount,
                error: summary.firstError || t('unexpectedError'),
              })
            );
          } else if (summary.remainingAfter <= 0.005) {
            toast.success(
              t('hisabDesk.p2pAssignCompleteLabel'),
              t('hisabDesk.multiModal.completeToastDesc', {
                count: summary.assignedCount,
                amount: formatMoney(summary.assignedTotal, ccy),
              })
            );
          } else {
            toast.success(
              t('p2pAssignedToastTitle'),
              t('hisabDesk.multiModal.assignedToastDesc', {
                count: summary.assignedCount,
                amount: formatMoney(summary.assignedTotal, ccy),
              })
            );
          }
        }}
      />

      <MeetingRescheduleRespondModal
        target={rescheduleRespondTarget}
        isBn={isBn}
        onClose={() => setRescheduleRespondTarget(null)}
        onResolved={async () => {
          await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.meetings() });
          await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.notifications() });
          onRefresh();
        }}
      />
    </motion.div>
  );
}
