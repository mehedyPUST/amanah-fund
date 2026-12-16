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
  CalendarPlus,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  HandCoins,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Vote,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ActiveMemberDirectoryItem,
  CommunityPost,
  Contribution,
  CoopMeeting,
  DashboardOverview,
  DecisionPoll,
  FundConfig,
  HalalProject,
  LoanRequest,
  P2pAssignmentPaymentType,
  P2pAssignmentStatus,
  P2pPaymentAssignment,
  ProfileChangeRequest,
  PublicUser,
} from '../types/coop.ts';
import { queryKeys } from '../lib/queryKeys.ts';
import { api } from '../utils/api.ts';
import {
  formatBillingMonth,
  formatDateTime,
  formatMoney,
  formatShortDate,
  getDhakaCurrentYearMonth,
} from '../utils/format.ts';
import { formatProfileChangeEntries } from '../utils/profileChanges.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../utils/modalLock.ts';
import { toSafeHref } from '../utils/safeUrl.ts';
import { useTranslations } from 'next-intl';
import { ActionModal, type ActionModalDetailItem } from './ActionModal.tsx';
import { DateInput } from './DateInput.tsx';
import { ManagerCollectionGoalChart } from './ManagerCollectionGoalChart.tsx';
import { MemberAuditLogWidget } from './MemberAuditLogWidget.tsx';
import { ProfileChangeDiffPreview } from './ProfileChangeDiffPreview.tsx';
import { SignedLoanDossierModal } from './SignedLoanDossierModal.tsx';
import { StatusText } from './StatusText.tsx';
import { useToast } from './ToastProvider.tsx';

export type ManagerDeskTab =
  | 'contributions'
  | 'qard-hasan'
  | 'p2p-routing'
  | 'installments'
  | 'ballots'
  | 'meetings-profiles'
  | 'community-drafts';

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
    }
  | {
      mode: 'loan-approved-post';
      loan: LoanRequest;
      title: string;
      content: string;
    };

interface ManagerDeskViewProps {
  user: PublicUser;
  config: FundConfig | null;
  treasury?: DashboardOverview['treasury'] | null;
  isAccountsMember?: boolean;
  isShuraMember?: boolean;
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
  requestedTab?: { tab: ManagerDeskTab; key: number } | null;
  onViewMemberProfile?: (memberId: string) => void;
  onRefresh: () => Promise<void>;
}

export function ManagerDeskView({
  user,
  config,
  treasury = null,
  isAccountsMember = false,
  isShuraMember = false,
  isSmsReceiver = false,
  hasDesignatedSmsReceiver = false,
  smsReceiverMemberName,
  smsReceiverMemberCode,
  isCommitteeStaff = false,
  hasSeatedAccountsCommittee = false,
  loading = false,
  availableLiquidity,
  contributions,
  loans,
  halalProjects,
  polls,
  meetings,
  profileChangeRequests,
  requestedTab = null,
  onViewMemberProfile,
  onRefresh,
}: ManagerDeskViewProps) {
  const t = useTranslations('ManagerDesk');
  const tCommon = useTranslations('Common');
  const tRoles = useTranslations('Common.roles');
  const tStatuses = useTranslations('Status');
  const toast = useToast();
  const queryClient = useQueryClient();
  const ccy = config?.currency || 'BDT';
  const canConfirmCentral = hasDesignatedSmsReceiver
    ? Boolean(isSmsReceiver)
    : isAccountsMember || (!hasSeatedAccountsCommittee && user.role === 'admin');
  const canActAsAccountsCommittee =
    isAccountsMember || (!hasSeatedAccountsCommittee && user.role === 'admin');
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
  const statusLabel = (status: string) =>
    tStatuses.has(status) ? tStatuses(status) : status.replace(/_/g, ' ');
  const pollCategoryLabel = (cat: DecisionPoll['category']) => {
    switch (cat) {
      case 'policy':
        return t('pollCategoryPolicy');
      case 'project':
        return t('pollCategoryProject');
      case 'qard_hasan':
        return t('pollCategoryQardHasan');
      default:
        return t('pollCategoryGeneral');
    }
  };
  const [activeTab, setActiveTab] = useState<ManagerDeskTab>(
    requestedTab?.tab || 'contributions'
  );
  const hasUserSelectedTabRef = useRef(Boolean(requestedTab));
  const [contribSearch, setContribSearch] = useState('');
  const [modal, setModal] = useState<DeskModalState | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [dossierLoan, setDossierLoan] = useState<LoanRequest | null>(null);
  const [communityDrafts, setCommunityDrafts] = useState<CommunityPost[]>([]);
  const [draftsLoading, setDraftsLoading] = useState(false);

  // P2P Routing & Payment Assignment state
  const currentMonthKey = getDhakaCurrentYearMonth().monthKey;
  const [p2pPaymentType, setP2pPaymentType] = useState<P2pAssignmentPaymentType>('contribution');
  const [p2pPayerUserId, setP2pPayerUserId] = useState('');
  const [p2pTargetLoanId, setP2pTargetLoanId] = useState('');
  const [p2pAssignedAmount, setP2pAssignedAmount] = useState<string>(
    config?.monthlyContributionAmount ? String(config.monthlyContributionAmount) : ''
  );
  const [p2pBillingMonth, setP2pBillingMonth] = useState(currentMonthKey);
  const [p2pInstallmentNumber, setP2pInstallmentNumber] = useState<string>('');
  const [p2pNote, setP2pNote] = useState('');
  const [p2pSubmitting, setP2pSubmitting] = useState(false);
  const [p2pStatusFilter, setP2pStatusFilter] = useState<'all' | P2pAssignmentStatus>('all');
  const [p2pTypeFilter, setP2pTypeFilter] = useState<'all' | P2pAssignmentPaymentType>('all');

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
      .map((l) => ({
        loanId: l.id,
        applicationId: l.applicationId || l.id,
        borrowerId: l.borrowerId,
        borrowerName: l.borrowerName,
        borrowerCode: l.borrowerCode,
        amount: l.amount,
        p2pFundedAmount: l.p2pFundedAmount || 0,
        remainingToFund: Math.max(0, l.amount - (l.p2pFundedAmount || 0)),
        urgencyLevel: l.urgencyLevel || ('normal' as const),
        priorityScore: l.priorityScore || 0,
        isDesignatedP2p: l.accountsDecision?.settlementChannel === 'p2p',
        fundingSource: l.accountsDecision?.fundingSource || ('monthly_contributions' as const),
        payoutChannel: l.decryptedSensitiveNotes?.channel || ('mfs' as const),
        provider: l.decryptedSensitiveNotes?.provider || '—',
        disbursementAccount: l.decryptedSensitiveNotes?.disbursementAccount || '',
        accountMasked: l.decryptedSensitiveNotes?.disbursementAccount || '—',
      }));
    return [...apiTargets, ...fallbackLoans];
  }, [p2pTargetsQuery.data?.targets, loans]);

  const activeMemberOptions: ActiveMemberDirectoryItem[] = useMemo(
    () => activeMembersQuery.data?.members ?? [],
    [activeMembersQuery.data?.members]
  );

  const selectedTargetLoan = useMemo(
    () => eligibleP2pTargets.find((target) => target.loanId === p2pTargetLoanId) || null,
    [eligibleP2pTargets, p2pTargetLoanId]
  );

  const selectedPayerActiveLoan = useMemo(() => {
    if (!p2pPayerUserId) return null;
    return loans.find((l) => l.borrowerId === p2pPayerUserId && l.status === 'active') || null;
  }, [loans, p2pPayerUserId]);

  const selectedPayerUnpaidInstallments = useMemo(() => {
    if (!selectedPayerActiveLoan) return [];
    return selectedPayerActiveLoan.installments.filter(
      (i) => i.status === 'scheduled' || i.status === 'overdue'
    );
  }, [selectedPayerActiveLoan]);

  useEffect(() => {
    if (!p2pTargetLoanId && eligibleP2pTargets.length > 0) {
      setP2pTargetLoanId(eligibleP2pTargets[0].loanId);
    }
  }, [eligibleP2pTargets, p2pTargetLoanId]);

  useEffect(() => {
    if (p2pPaymentType === 'contribution') {
      if (!p2pAssignedAmount && config?.monthlyContributionAmount) {
        setP2pAssignedAmount(String(config.monthlyContributionAmount));
      }
      setP2pInstallmentNumber('');
    } else if (p2pPaymentType === 'installment') {
      if (selectedPayerUnpaidInstallments.length > 0) {
        const currentMatched = selectedPayerUnpaidInstallments.find(
          (i) => String(i.installmentNumber) === p2pInstallmentNumber
        );
        const inst = currentMatched || selectedPayerUnpaidInstallments[0];
        if (!currentMatched) {
          setP2pInstallmentNumber(String(inst.installmentNumber));
        }
        const dueAmt = Math.max(0, Number((inst.amount - (inst.paidAmount || 0)).toFixed(2)));
        setP2pAssignedAmount(String(dueAmt || inst.amount));
      } else {
        setP2pInstallmentNumber('');
      }
    }
  }, [
    p2pPaymentType,
    p2pPayerUserId,
    selectedPayerUnpaidInstallments,
    config?.monthlyContributionAmount,
  ]);

  useEffect(() => {
    if (activeTab !== 'community-drafts') return;
    let cancelled = false;
    setDraftsLoading(true);
    api
      .getCommunityDrafts()
      .then((res) => {
        if (!cancelled) setCommunityDrafts(res.posts || []);
      })
      .catch(() => {
        if (!cancelled) setCommunityDrafts([]);
      })
      .finally(() => {
        if (!cancelled) setDraftsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
      hasUserSelectedTabRef.current = true;
    }
  }, [requestedTab]);

  // Create Decision Poll state
  const [pollTitle, setPollTitle] = useState('');
  const [pollDesc, setPollDesc] = useState('');
  const [pollCategory, setPollCategory] = useState<DecisionPoll['category']>('general');
  const [pollOptions, setPollOptions] = useState<string[]>(() => [
    t('defaultOptionApprove'),
    t('defaultOptionDecline'),
  ]);
  const [pollClosesAt, setPollClosesAt] = useState('');

  // Schedule Meeting state
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingWhen, setMeetingWhen] = useState('');
  const [meetingWhere, setMeetingWhere] = useState('');
  const [meetingAgenda, setMeetingAgenda] = useState('');
  const [rewritingMeeting, setRewritingMeeting] = useState(false);

  const pendingContributions = contributions.filter(
    (c) => c.status === 'pending' && c.settlementChannel !== 'p2p'
  );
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

  const shuraPendingLoans = loans.filter((l) => l.status === 'pending_shura_review');
  const pendingGuarantorLoans = loans.filter((l) => l.status === 'pending_guarantor');
  const pendingReviewLoans = loans.filter((l) => l.status === 'pending_manager_review');
  const pendingDisbursementLoans = loans.filter(
    (l) =>
      l.status === 'pending_accounts_decision' ||
      l.status === 'approved_pending_disbursement' ||
      l.status === 'deferred_next_month'
  );
  const votingLoans = loans.filter((l) => l.status === 'pending_vote');
  const openPolls = polls.filter((p) => p.status === 'open');
  const openProjects = halalProjects.filter((p) => p.votingStatus === 'open');
  const pendingInstallments = loans.flatMap((loan) =>
    loan.installments
      .filter((inst) => inst.status === 'pending_verification' && inst.settlementChannel !== 'p2p')
      .map((inst) => ({ loan, inst }))
  );
  const pendingProfileRequests =
    user.role === 'admin'
      ? profileChangeRequests.filter((r) => r.status === 'pending')
      : [];
  const scheduledMeetings = meetings.filter((m) => m.status === 'scheduled');

  const qardHasanActionCount =
    shuraPendingLoans.length +
    pendingReviewLoans.length +
    pendingDisbursementLoans.length +
    votingLoans.length +
    pendingGuarantorLoans.length;
  const ballotsCount = votingLoans.length + openPolls.length + openProjects.length;
  const meetingsProfilesCount = scheduledMeetings.length + pendingProfileRequests.length;

  useEffect(() => {
    if (loading || hasUserSelectedTabRef.current) return;
    if (isShuraMember && !canConfirmCentral && shuraPendingLoans.length > 0) {
      setActiveTab('qard-hasan');
      return;
    }
    if (canConfirmCentral && pendingContributions.length > 0) return;
    if (qardHasanActionCount > 0) {
      setActiveTab('qard-hasan');
    } else if (pendingInstallments.length > 0) {
      setActiveTab('installments');
    } else if (ballotsCount > 0) {
      setActiveTab('ballots');
    } else if (meetingsProfilesCount > 0) {
      setActiveTab('meetings-profiles');
    }
  }, [
    loading,
    isShuraMember,
    canConfirmCentral,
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

  function confirmInstallmentDecision(
    loan: LoanRequest,
    installmentNumber: number,
    decision: 'approve' | 'reject'
  ) {
    const appId = loan.applicationId || loan.id;
    const inst = loan.installments.find((i) => i.installmentNumber === installmentNumber);
    const txNo = inst?.decryptedReceipt?.referenceId || inst?.maskedReference || '—';
    if (decision === 'approve') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('acceptInstTitle', { num: installmentNumber, id: appId }),
        description: t('acceptInstDesc'),
        details: [
          { label: t('borrower'), value: `${loan.borrowerName} (${loan.borrowerCode})` },
          { label: t('installmentAmount'), value: formatMoney(inst?.amount || 0, ccy) },
          { label: t('provider'), value: inst?.repaymentProvider || '—' },
          { label: t('txNumber'), value: txNo },
        ],
        confirmLabel: t('acceptRestoreBtn'),
        run: async () => {
          await api.verifyInstallmentRepayment(loan.id, installmentNumber, 'approve');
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
          await api.verifyInstallmentRepayment(loan.id, installmentNumber, 'reject', note);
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

  function buildLoanApprovalPost(loan: LoanRequest): { title: string; content: string } {
    const amount = formatMoney(loan.amount, ccy);
    const title = t('loanPostTitle', { name: loan.borrowerName, id: loan.applicationId || loan.id });
    const content = t('loanPostContent', {
      name: loan.borrowerName,
      code: loan.borrowerCode,
      amount,
      months: loan.installmentMonths,
      purpose: loan.purpose,
    });
    return { title, content };
  }

  function openLoanApprovedPostModal(loan: LoanRequest) {
    const { title, content } = buildLoanApprovalPost(loan);
    setModal({
      mode: 'loan-approved-post',
      loan,
      title,
      content,
    });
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
          const prior = loans.find((l) => l.id === id);
          await api.revealLoanVote(id);
          await onRefresh();
          if (prior) {
            openLoanApprovedPostModal(prior);
            return;
          }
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

  function handleCreatePoll(e: FormEvent) {
    e.preventDefault();
    const cleanedOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (cleanedOptions.length < 2) {
      showNotice('red', t('invalidPollTitle'), t('invalidPollDesc'));
      return;
    }
    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('launchPollTitle'),
      description: t('launchPollDesc'),
      details: [
        { label: t('questionTitleLabel'), value: pollTitle.trim() },
        { label: t('category'), value: pollCategoryLabel(pollCategory) },
        { label: t('optionsLabel'), value: cleanedOptions.join(' · ') },
      ],
      confirmLabel: t('launchPollBtn'),
      run: async () => {
        await api.createPoll({
          title: pollTitle.trim(),
          description: pollDesc.trim() || undefined,
          category: pollCategory,
          options: cleanedOptions,
          closesAt: pollClosesAt || undefined,
        });
        setPollTitle('');
        setPollDesc('');
        setPollOptions([t('defaultOptionApprove'), t('defaultOptionDecline')]);
        setPollClosesAt('');
        setModal(null);
        await onRefresh();
        toast.success(t('pollOpenedTitle'), t('pollOpenedDesc'));
      },
    });
  }

  function handleScheduleMeeting(e: FormEvent) {
    e.preventDefault();
    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('scheduleMeetingTitle'),
      description: t('scheduleMeetingDesc'),
      details: [
        { label: t('meetingTitleDetail'), value: meetingTitle.trim() },
        { label: t('dateAndTime'), value: formatDateTime(meetingWhen.trim()) },
        { label: t('locationOrLink'), value: meetingWhere.trim() },
      ],
      confirmLabel: t('scheduleNotifyBtn'),
      run: async () => {
        await api.createMeeting({
          title: meetingTitle.trim(),
          agenda: meetingAgenda.trim() || undefined,
          scheduledFor: meetingWhen.trim(),
          locationOrLink: meetingWhere.trim(),
        });
        setMeetingTitle('');
        setMeetingWhen('');
        setMeetingWhere('');
        setMeetingAgenda('');
        setModal(null);
        await onRefresh();
        toast.success(t('meetingScheduledTitle'), t('meetingScheduledDesc'));
      },
    });
  }

  async function handleRewriteMeeting() {
    if (!meetingTitle.trim() && !meetingAgenda.trim()) {
      showNotice('amber', t('draftFirstTitle'), t('draftFirstDesc'));
      return;
    }
    setRewritingMeeting(true);
    try {
      const res = await api.rewriteWithAi({
        context: 'meeting_schedule',
        title: meetingTitle.trim() ? meetingTitle : undefined,
        text: meetingAgenda.trim() || meetingTitle.trim(),
        tone: 'formal',
      });
      if (res.result.rewrittenTitle && meetingTitle.trim()) {
        setMeetingTitle(res.result.rewrittenTitle);
      }
      if (meetingAgenda.trim()) {
        setMeetingAgenda(res.result.rewrittenText);
      } else if (res.result.rewrittenText && !meetingTitle.trim()) {
        setMeetingTitle(res.result.rewrittenText);
      }
    } catch (err) {
      showNotice(
        'red',
        t('aiRewriteUnavailableTitle'),
        err instanceof Error ? err.message : t('aiRewriteUnavailableDesc')
      );
    } finally {
      setRewritingMeeting(false);
    }
  }

  function confirmMeetingStatus(m: CoopMeeting, status: CoopMeeting['status']) {
    setModal({
      mode: 'confirm',
      tone: status === 'cancelled' ? 'red' : 'emerald',
      title:
        status === 'completed' ? t('markMeetingCompletedTitle') : t('cancelMeetingTitle'),
      description: t('updateMeetingStatusDesc', {
        title: m.title,
        date: formatDateTime(m.scheduledFor),
      }),
      confirmLabel: status === 'completed' ? t('markCompletedBtn') : t('cancelMeetingBtn'),
      run: async () => {
        await api.updateMeetingStatus(m.id, status);
        setModal(null);
        await onRefresh();
        if (status === 'completed') {
          toast.success(
            t('meetingStatusUpdatedTitle'),
            t('meetingStatusUpdatedDesc', { title: m.title, status: statusLabel(status) })
          );
        } else {
          toast.warning(
            t('meetingStatusUpdatedTitle'),
            t('meetingStatusUpdatedDesc', { title: m.title, status: statusLabel(status) })
          );
        }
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
    const numericAmount = Number(p2pAssignedAmount);
    if (!p2pPayerUserId || !p2pTargetLoanId) {
      showNotice('red', t('actionFailedTitle'), t('p2pSelectRequiredError'));
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showNotice('red', t('actionFailedTitle'), t('p2pInvalidAmountError'));
      return;
    }
    setP2pSubmitting(true);
    try {
      await api.createP2pAssignment({
        paymentType: p2pPaymentType,
        payerUserId: p2pPayerUserId,
        targetLoanId: p2pTargetLoanId,
        assignedAmount: numericAmount,
        billingMonth: p2pPaymentType === 'contribution' ? p2pBillingMonth || undefined : undefined,
        installmentNumber:
          p2pPaymentType === 'installment' && p2pInstallmentNumber
            ? Number(p2pInstallmentNumber)
            : undefined,
        note: p2pNote.trim() || undefined,
      });
      setP2pNote('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.p2pAssignments() }),
        queryClient.invalidateQueries({ queryKey: ['dashboard', 'p2p-targets'] }),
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
          onRefresh(),
        ]);
        toast.info(t('p2pCancelledToastTitle'), t('p2pCancelledToastDesc'));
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

  const tabs: Array<{
    id: ManagerDeskTab;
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
    {
      id: 'community-drafts',
      label: t('tabs.communityDrafts'),
      count: communityDrafts.length,
      Icon: ClipboardCheck,
      activeClass: 'border-violet-500 dark:border-violet-500/80 bg-violet-50/85 dark:bg-violet-950/40 shadow-xs',
      idleClass: 'amanah-card-violet border-violet-200/85 dark:border-violet-800/60',
      activeTextClass: 'text-violet-800 dark:text-violet-300',
      activeIconClass: 'text-violet-600 dark:text-violet-400',
      hoverClass: 'hover:border-violet-400 dark:hover:border-violet-700',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-3 sm:space-y-5"
    >
      {/* Manager Desk Header + Interactive Queue KPI Cards */}
      <section className="border-0 bg-transparent p-0 shadow-none ring-0 backdrop-blur-none rounded-none lg:amanah-card-emerald lg:backdrop-blur-xl lg:border lg:border-emerald-200/85 dark:lg:border-emerald-800/60 lg:ring-1 lg:ring-inset lg:ring-white/75 lg:dark:ring-white/5 lg:rounded-2xl lg:p-5 lg:shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] lg:dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)] space-y-3 sm:space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
          <div className="space-y-0.5 sm:space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
              <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="line-clamp-1">{t('title')}</span>
            </div>
            <h2 className="text-sm sm:text-lg font-semibold text-slate-900 dark:text-white">
              {t('headerSubtitle')}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="text-xs font-mono tabular-nums px-3.5 py-2 rounded-xl border border-emerald-200/75 dark:border-emerald-800/55 bg-gradient-to-r from-emerald-50/90 to-teal-50/90 dark:from-emerald-950/40 dark:to-teal-950/40 text-emerald-800 dark:text-emerald-300">
              {t('availableFundBalanceLabel', { amount: formatMoney(availableLiquidity, ccy) })}
            </div>
          </div>
        </div>

        {/* Clickable Queue Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-2.5">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  hasUserSelectedTabRef.current = true;
                  setActiveTab(tab.id);
                }}
                className={`p-3 sm:p-3.5 rounded-2xl border backdrop-blur-xl ring-1 ring-inset ring-white/70 dark:ring-white/5 text-left transition-all cursor-pointer active:scale-[0.99] ${
                  active
                    ? tab.activeClass
                    : `${tab.idleClass} ${tab.hoverClass} shadow-xs hover:shadow-md`
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-medium truncate ${
                      active ? tab.activeTextClass : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </span>
                  <Icon
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? tab.activeIconClass : 'text-slate-400 dark:text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {loading ? <Skeleton width={32} height={24} /> : tab.count}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait" initial={false}>
      {/* TAB 1: Pending Monthly Contributions */}
      {activeTab === 'contributions' && (
        <motion.section
          key="tab-contributions"
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
          className="amanah-card-emerald backdrop-blur-xl border border-emerald-200/85 dark:border-emerald-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('pendingContribHeading', { count: pendingContributions.length })}
              </h3>
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={contribSearch}
                onChange={(e) => setContribSearch(e.target.value)}
                placeholder={t('searchContribPlaceholder')}
                className="w-full min-h-[44px] sm:min-h-0 pl-8 pr-3 py-1.5 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-colors"
              />
            </div>
          </div>

          {loading ? (
            <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {[1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1">
                    <Skeleton width={260} height={14} />
                    <Skeleton width={340} height={12} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Skeleton width={90} height={32} borderRadius={8} />
                    <Skeleton width={116} height={32} borderRadius={8} />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredPendingContributions.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
              {pendingContributions.length === 0
                ? t('allContribProcessed')
                : t('noContribMatch')}
            </div>
          ) : (
            <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredPendingContributions.map((c) => {
                const txNo = c.decryptedDetails?.referenceId || c.maskedReference;
                return (
                  <div
                    key={c.id}
                    className="px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 hover:bg-emerald-50/20 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="space-y-1 text-xs min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        {onViewMemberProfile ? (
                          <button
                            type="button"
                            onClick={() => onViewMemberProfile(c.userId)}
                            className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {c.memberName}
                          </button>
                        ) : (
                          <span>{c.memberName}</span>
                        )}
                        <span className="font-mono text-slate-500 dark:text-slate-400">({c.memberCode})</span>
                        <span>·</span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatMoney(c.amount, ccy)}
                        </span>
                        <span>·</span>
                        <span className="font-mono text-teal-700 dark:text-teal-400">
                          {formatBillingMonth(c.billingMonth)}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-400 font-mono">
                        {c.channel.toUpperCase()} · {c.providerName} · Tx #{txNo} ·{' '}
                        {t('senderPrefix', { account: c.decryptedDetails?.senderAccount || '—' })}
                      </div>
                      {c.decryptedDetails?.notes && (
                        <div className="text-slate-500 dark:text-slate-400">
                          {t('memberNotePrefix', { note: c.decryptedDetails.notes })}
                        </div>
                      )}
                      {toSafeHref(c.receiptPhotoUrl) && (
                        <a
                          href={toSafeHref(c.receiptPhotoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 hover:underline font-medium"
                        >
                          <span>{t('inspectReceiptSlip')}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full lg:w-auto">
                      {!canConfirmCentral ? (
                        <span className="col-span-2 text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-center">
                          {centralVerifierOnlyNote}
                        </span>
                      ) : user.role === 'admin' || c.userId !== user.id ? (
                        <>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmContributionDecision(c, 'approved')}
                            className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('approve')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmContributionDecision(c, 'rejected')}
                            className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('denyWithNote')}</span>
                          </button>
                        </>
                      ) : (
                        <span className="col-span-2 text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-center">
                          {t('peerAdminRequired')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.section>
      )}

      {/* TAB 2: Qard Hasan 3-Stage Workflow */}
      {activeTab === 'qard-hasan' && (
        <motion.div
          key="tab-qard-hasan"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          className="space-y-6"
        >
          {/* Shura Committee 5-Signature Verification Queue */}
          <section className="amanah-card-amber border border-amber-200/85 dark:border-amber-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                <span>{t('shuraQueueHeading', { count: shuraPendingLoans.length })}</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t('shuraFiveSignaturesHint')}
              </p>
            </div>

            {shuraPendingLoans.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {t('shuraQueueEmpty')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {shuraPendingLoans.map((loan) => {
                  const round = loan.shuraReviewRound || 1;
                  const approvals = (loan.shuraReviews || []).filter(
                    (r) => r.decision === 'approve' && (r.round || 1) === round
                  );
                  const requiredCount = Math.max(5, loan.shuraRequiredSignatures || 5);
                  const alreadySigned = (loan.shuraReviews || []).some(
                    (r) => r.memberId === user.id && (r.round || 1) === round
                  );
                  const isSelfBorrower = loan.borrowerId === user.id && user.role !== 'admin';
                  const urgency = loan.urgencyLevel || 'normal';
                  return (
                    <div
                      key={loan.id}
                      className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-amber-50/25 dark:bg-amber-950/10"
                    >
                      <div className="space-y-1.5 text-xs min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {loan.applicationId || loan.id}
                          </span>
                          <StatusText status={loan.status} />
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                              urgency === 'emergency'
                                ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                                : urgency === 'high'
                                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {t(`urgencyLabel_${urgency}`)}
                          </span>
                          <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                            {t('shuraSignaturesProgress', {
                              count: approvals.length,
                              total: requiredCount,
                            })}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white text-sm">
                          {onViewMemberProfile ? (
                            <button
                              type="button"
                              onClick={() => onViewMemberProfile(loan.borrowerId)}
                              className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                            >
                              {loan.borrowerName}
                            </button>
                          ) : (
                            loan.borrowerName
                          )}{' '}
                          ({loan.borrowerCode}) ·{' '}
                          <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>{' '}
                          {t('monthsInline', { months: loan.installmentMonths })}
                        </div>
                        <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{loan.purpose}</p>
                        {approvals.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {approvals.map((sig) => (
                              <span
                                key={sig.memberId}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium"
                              >
                                <Check className="w-3 h-3" aria-hidden="true" />
                                <span>{sig.memberName}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                        <button
                          type="button"
                          onClick={() => setDossierLoan(loan)}
                          className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                          <span>{t('shuraPreviewDossierBtn')}</span>
                        </button>

                        {isSelfBorrower ? (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
                            {t('shuraSelfSubmittedNote')}
                          </span>
                        ) : isShuraMember ? (
                          alreadySigned ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('shuraYouSigned')}</span>
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={modalBusy}
                                onClick={() => confirmShuraReview(loan, 'approve')}
                                className="min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-emerald-600/20 transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('shuraSignApproveBtn')}</span>
                              </button>
                              <button
                                type="button"
                                disabled={modalBusy}
                                onClick={() => confirmShuraReview(loan, 'decline')}
                                className="min-h-[40px] sm:min-h-0 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('shuraDeclineBtn')}</span>
                              </button>
                            </>
                          )
                        ) : (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
                            {t('shuraMemberRequiredNote')}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Stage 1: Awaiting Vote Initiation */}
          <section className="amanah-card-sky border border-sky-200/85 dark:border-sky-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('stage1Heading', { count: pendingReviewLoans.length })}
              </h3>
            </div>

            {pendingReviewLoans.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {t('stage1Empty')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {pendingReviewLoans.map((loan) => (
                  <div
                    key={loan.id}
                    className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {loan.applicationId || loan.id}
                        </span>
                        <StatusText status={loan.status} />
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white text-sm">
                        {onViewMemberProfile ? (
                          <button
                            type="button"
                            onClick={() => onViewMemberProfile(loan.borrowerId)}
                            className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {loan.borrowerName}
                          </button>
                        ) : (
                          loan.borrowerName
                        )}{' '}
                        ({loan.borrowerCode}) ·{' '}
                        <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>{' '}
                        {t('monthsInline', { months: loan.installmentMonths })}
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{loan.purpose}</p>
                      {loan.decryptedSensitiveNotes && (
                        <div className="font-mono text-slate-500 dark:text-slate-400">
                          {t('payoutPrefix', {
                            details: `${loan.decryptedSensitiveNotes.channel.toUpperCase()} · ${loan.decryptedSensitiveNotes.provider} · ${loan.decryptedSensitiveNotes.disbursementAccount}`,
                          })}
                        </div>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                      {user.role === 'admin' || loan.borrowerId !== user.id ? (
                        <>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmInitiateLoanVote(loan)}
                            className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <Vote className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('initiateVote')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmDeclineLoanReview(loan)}
                            className="min-h-[44px] sm:min-h-0 justify-center px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                          >
                            {t('decline')}
                          </button>
                        </>
                      ) : (
                        <span className="col-span-2 text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
                          {t('selfSubmittedVoteNote')}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {pendingGuarantorLoans.length > 0 && (
            <section className="amanah-card-amber backdrop-blur-xl border border-amber-200/85 dark:border-amber-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('guarantorHeading', { count: pendingGuarantorLoans.length })}
                </h3>
              </div>
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {pendingGuarantorLoans.map((loan) => (
                  <div
                    key={loan.id}
                    className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-amber-50/35 dark:bg-amber-950/15"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {loan.applicationId || loan.id}
                        </span>
                        <StatusText status={loan.status} />
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-white text-sm">
                        {onViewMemberProfile ? (
                          <button
                            type="button"
                            onClick={() => onViewMemberProfile(loan.borrowerId)}
                            className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {loan.borrowerName}
                          </button>
                        ) : (
                          loan.borrowerName
                        )}{' '}
                        ({loan.borrowerCode}) ·{' '}
                        <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>{' '}
                        {t('monthsInline', { months: loan.installmentMonths })}
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{loan.purpose}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-600 dark:text-slate-400">
                        <span>{t('guarantorsLabel')}</span>
                        {(loan.guarantors || []).map((g) => (
                          <span
                            key={g.memberId}
                            className={`px-2 py-0.5 rounded border ${
                              g.status === 'accepted'
                                ? 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                                : 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30'
                            }`}
                          >
                            {g.memberName} ({g.memberCode}): {statusLabel(g.status)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-white/80 dark:bg-slate-900/80 shrink-0">
                      {t('waitingGuarantorBadge')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Stage 2: Ongoing Ballots */}
          <section className="amanah-card-teal backdrop-blur-xl border border-teal-200/85 dark:border-teal-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('stage2Heading', { count: votingLoans.length })}
              </h3>
            </div>

            {votingLoans.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {t('stage2Empty')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {votingLoans.map((loan) => (
                  <div
                    key={loan.id}
                    className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {loan.applicationId || loan.id} ·{' '}
                        {onViewMemberProfile ? (
                          <button
                            type="button"
                            onClick={() => onViewMemberProfile(loan.borrowerId)}
                            className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {loan.borrowerName}
                          </button>
                        ) : (
                          loan.borrowerName
                        )}{' '}
                        ({loan.borrowerCode}) ·{' '}
                        <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">
                        {t('pollOngoingLoanCount', {
                          cast: loan.totalVotesCast ?? loan.votes.length,
                          eligible: loan.totalEligibleVoters,
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() =>
                        confirmRevealBallot(
                          'loan',
                          loan.id,
                          t('qardHasanBallotTitle', {
                            id: loan.applicationId || loan.id,
                            name: loan.borrowerName,
                          }),
                          loan.totalVotesCast ?? loan.votes.length
                        )
                      }
                      className="min-h-[44px] sm:min-h-0 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('stopRevealBtn')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Stage 3: Accounts Committee Allocation & Disbursement Confirmation */}
          <section className="amanah-card-emerald backdrop-blur-xl border border-emerald-200/85 dark:border-emerald-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('stage3Heading', { count: pendingDisbursementLoans.length })}
              </h3>
              {canActAsAccountsCommittee && (treasury?.monthlyLiquidityPlan?.shortfallAmount ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={confirmBatchPriorityDefer}
                  className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {t('deferShortfallByPriorityBtn')}
                </button>
              )}
            </div>

            {(treasury?.fundSources || treasury?.monthlyLiquidityPlan) && (
              <div className="space-y-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 pb-3 border-b border-slate-100 dark:border-slate-800">
                {treasury?.fundSources && (
                  <p>
                    {t('poolBreakdownRow', {
                      savings: formatMoney(treasury.fundSources.monthlyContributionsAvailable, ccy),
                      refunds: formatMoney(treasury.fundSources.installmentRefundsAvailable, ccy),
                      central: formatMoney(treasury.fundSources.centralAccountCashBalance, ccy),
                      p2p: formatMoney(treasury.fundSources.p2pDirectSettledTotal, ccy),
                    })}
                  </p>
                )}
                {treasury?.monthlyLiquidityPlan && (
                  <p className="text-slate-600 dark:text-slate-400">
                    {t('monthlyCapacityRow', {
                      collection: formatMoney(treasury.monthlyLiquidityPlan.monthlyTotalCollection, ccy),
                      disbursed: formatMoney(treasury.monthlyLiquidityPlan.monthlyDisbursedSoFar, ccy),
                      remaining: formatMoney(treasury.monthlyLiquidityPlan.monthlyRemainingCapacity, ccy),
                      shortfall: formatMoney(treasury.monthlyLiquidityPlan.shortfallAmount, ccy),
                    })}
                  </p>
                )}
              </div>
            )}

            {pendingDisbursementLoans.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {t('stage3Empty')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {pendingDisbursementLoans.map((loan) => {
                  const shortLiquidity = loan.amount > availableLiquidity;
                  const isDeferred = loan.status === 'deferred_next_month';
                  return (
                    <div
                      key={loan.id}
                      className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-emerald-50/30 dark:bg-emerald-950/10"
                    >
                      <div className="space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-white">
                            {loan.applicationId || loan.id}
                          </span>
                          <StatusText status={loan.status} />
                          {isDeferred && (
                            <span className="font-mono text-amber-700 dark:text-amber-400 font-medium">
                              {t('deferredToMonthBadge', {
                                month: loan.deferredToMonth
                                  ? formatBillingMonth(loan.deferredToMonth)
                                  : t('nextMonthFallback'),
                              })}
                            </span>
                          )}
                          {shortLiquidity && !isDeferred && (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('exceedsBalance')}</span>
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-slate-900 dark:text-white text-sm">
                          {onViewMemberProfile ? (
                            <button
                              type="button"
                              onClick={() => onViewMemberProfile(loan.borrowerId)}
                              className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                            >
                              {loan.borrowerName}
                            </button>
                          ) : (
                            loan.borrowerName
                          )}{' '}
                          ({loan.borrowerCode}) ·{' '}
                          <span className="font-mono tabular-nums">{formatMoney(loan.amount, ccy)}</span>
                        </div>
                        {loan.decryptedSensitiveNotes && (
                          <div className="font-mono text-slate-600 dark:text-slate-400">
                            {t('payoutPrefix', {
                              details: `${loan.decryptedSensitiveNotes.channel.toUpperCase()} · ${loan.decryptedSensitiveNotes.provider} · ${loan.decryptedSensitiveNotes.disbursementAccount}`,
                            })}
                          </div>
                        )}
                      </div>
                      {!canActAsAccountsCommittee ? (
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 shrink-0">
                          {t('accountsCommitteeOnlyNote')}
                        </span>
                      ) : user.role !== 'admin' && loan.borrowerId === user.id ? (
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 shrink-0">
                          {t('selfSubmittedPayoutNote')}
                        </span>
                      ) : isDeferred ? (
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => confirmReactivateDeferred(loan)}
                          className="min-h-[44px] sm:min-h-0 w-full lg:w-auto justify-center px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                        >
                          <span>{t('reactivateDeferredBtn')}</span>
                        </button>
                      ) : (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 w-full lg:w-auto">
                          {loan.accountsDecision?.settlementChannel !== 'central_account' && (
                            <button
                              type="button"
                              disabled={modalBusy}
                              onClick={() => {
                                hasUserSelectedTabRef.current = true;
                                setP2pTargetLoanId(loan.id);
                                setActiveTab('p2p-routing');
                              }}
                              className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50/80 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/40 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('assignP2pPayersBtn')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmDisbursement(loan)}
                            className="min-h-[44px] sm:min-h-0 justify-center px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('confirmDisburseBtn')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* TAB: Accounts Committee Direct P2P Routing */}
      {activeTab === 'p2p-routing' && (
        <motion.div
          key="tab-p2p-routing"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
        >
          <section className="xl:col-span-5 amanah-card-sky border border-sky-200/85 dark:border-sky-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400">
                <ArrowRightLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('p2pFormEyebrow')}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('p2pFormHeading')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('p2pFormDesc')}
              </p>
            </div>

            {!canActAsAccountsCommittee ? (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-300">
                {t('accountsCommitteeOnlyNote')}
              </div>
            ) : eligibleP2pTargets.length === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
                {t('p2pNoTargets')}
              </div>
            ) : (
              <form onSubmit={handleCreateP2pAssignment} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('p2pPaymentTypeLabel')}
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setP2pPaymentType('contribution')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        p2pPaymentType === 'contribution'
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                      }`}
                    >
                      {t('p2pTypeContribution')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setP2pPaymentType('installment')}
                      className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                        p2pPaymentType === 'installment'
                          ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-teal-400'
                      }`}
                    >
                      {t('p2pTypeInstallment')}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('p2pTargetLoanLabel')}
                  </label>
                  <select
                    required
                    value={p2pTargetLoanId}
                    onChange={(e) => setP2pTargetLoanId(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                  >
                    <option value="">{t('p2pSelectTargetPlaceholder')}</option>
                    {eligibleP2pTargets.map((target) => (
                      <option key={target.loanId} value={target.loanId}>
                        {target.borrowerName} ({target.borrowerCode}) · {target.loanId} ·{' '}
                        {t('p2pRemainingInline', {
                          amount: formatMoney(target.remainingToFund, ccy),
                        })}
                      </option>
                    ))}
                  </select>
                  {selectedTargetLoan && (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-xs space-y-0.5">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                        <span>
                          {selectedTargetLoan.borrowerName} ({selectedTargetLoan.borrowerCode})
                        </span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatMoney(selectedTargetLoan.remainingToFund, ccy)} /{' '}
                          {formatMoney(selectedTargetLoan.amount, ccy)}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        {selectedTargetLoan.payoutChannel.toUpperCase()} · {selectedTargetLoan.provider} ·{' '}
                        {selectedTargetLoan.disbursementAccount || selectedTargetLoan.accountMasked}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('p2pPayerLabel')}
                  </label>
                  <select
                    required
                    value={p2pPayerUserId}
                    onChange={(e) => setP2pPayerUserId(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                  >
                    <option value="">{t('p2pSelectPayerPlaceholder')}</option>
                    {activeMemberOptions
                      .filter(
                        (m) =>
                          m.id !== selectedTargetLoan?.borrowerId &&
                          m.role !== 'admin'
                      )
                      .map((member) => {
                        const hasActiveLoan = loans.some(
                          (l) => l.borrowerId === member.id && l.status === 'active'
                        );
                        return (
                          <option key={member.id} value={member.id}>
                            {member.name} ({member.memberCode})
                            {hasActiveLoan ? ` · ${t('p2pActiveBorrowerTag')}` : ''}
                          </option>
                        );
                      })}
                  </select>
                  {p2pPaymentType === 'installment' &&
                    p2pPayerUserId &&
                    !selectedPayerActiveLoan && (
                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                        {t('p2pPayerNoActiveLoanHint')}
                      </p>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('p2pAmountLabel', { currency: ccy })}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      required
                      value={p2pAssignedAmount}
                      onChange={(e) => setP2pAssignedAmount(e.target.value)}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                    />
                  </div>

                  {p2pPaymentType === 'contribution' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('billingMonth')}
                      </label>
                      <input
                        type="month"
                        value={p2pBillingMonth}
                        onChange={(e) => setP2pBillingMonth(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('p2pInstallmentNumLabel')}
                      </label>
                      {selectedPayerUnpaidInstallments.length > 0 ? (
                        <select
                          value={p2pInstallmentNumber}
                          onChange={(e) => {
                            const val = e.target.value;
                            setP2pInstallmentNumber(val);
                            const matched = selectedPayerUnpaidInstallments.find(
                              (i) => String(i.installmentNumber) === val
                            );
                            if (matched) {
                              setP2pAssignedAmount(
                                String(
                                  Math.max(0, Number((matched.amount - (matched.paidAmount || 0)).toFixed(2))) ||
                                    matched.amount
                                )
                              );
                            }
                          }}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                        >
                          {selectedPayerUnpaidInstallments.map((inst) => (
                            <option key={inst.installmentNumber} value={inst.installmentNumber}>
                              #{inst.installmentNumber} · {formatShortDate(inst.dueDate)} ·{' '}
                              {formatMoney(inst.amount, ccy)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="number"
                          min={1}
                          value={p2pInstallmentNumber}
                          onChange={(e) => setP2pInstallmentNumber(e.target.value)}
                          placeholder="1"
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                        />
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('p2pNoteLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={p2pNote}
                    onChange={(e) => setP2pNote(e.target.value)}
                    placeholder={t('p2pNotePlaceholder')}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                  />
                </div>

                <button
                  type="submit"
                  disabled={
                    p2pSubmitting ||
                    (p2pPaymentType === 'installment' && Boolean(p2pPayerUserId) && !selectedPayerActiveLoan)
                  }
                  className="w-full min-h-[44px] sm:min-h-0 py-2.5 px-4 rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-sm shadow-sky-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{p2pSubmitting ? t('saving') : t('p2pSubmitBtn')}</span>
                </button>
              </form>
            )}
          </section>

          <section className="xl:col-span-7 amanah-card-emerald border border-emerald-200/85 dark:border-emerald-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('p2pLedgerHeading', { count: filteredP2pAssignments.length })}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {t('p2pLedgerDesc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={t('p2pFilterTypeAria')}
                  value={p2pTypeFilter}
                  onChange={(e) =>
                    setP2pTypeFilter(e.target.value as 'all' | P2pAssignmentPaymentType)
                  }
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="all">{t('p2pFilterAllTypes')}</option>
                  <option value="contribution">{t('p2pTypeContribution')}</option>
                  <option value="installment">{t('p2pTypeInstallment')}</option>
                </select>
                <select
                  aria-label={t('p2pFilterStatusAria')}
                  value={p2pStatusFilter}
                  onChange={(e) => setP2pStatusFilter(e.target.value as 'all' | P2pAssignmentStatus)}
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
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
              <div className="space-y-2.5">
                <Skeleton height={76} />
                <Skeleton height={76} />
              </div>
            ) : filteredP2pAssignments.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
                {t('p2pNoAssignments')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredP2pAssignments.map((item) => {
                  const statusTone =
                    item.status === 'completed'
                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300'
                      : item.status === 'submitted'
                        ? 'border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/35 text-sky-700 dark:text-sky-300'
                        : item.status === 'cancelled'
                          ? 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400'
                          : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 text-amber-700 dark:text-amber-300';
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
                      className="px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 text-xs min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md border font-semibold ${
                              item.paymentType === 'contribution'
                                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                : 'border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/30 text-teal-700 dark:text-teal-300'
                            }`}
                          >
                            {item.paymentType === 'contribution'
                              ? t('p2pTypeContribution')
                              : t('p2pTypeInstallment')}
                          </span>
                          <span className={`px-2 py-0.5 rounded-md border font-semibold ${statusTone}`}>
                            {statusText}
                          </span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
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
                          <span>{item.targetLoanId}</span>
                          {item.billingMonth && (
                            <span>· {formatBillingMonth(item.billingMonth)}</span>
                          )}
                          {item.installmentNumber && (
                            <span>
                              · {t('p2pInstallmentNumInline', { num: item.installmentNumber })}
                            </span>
                          )}
                          <span>
                            · {(item.recipientChannel || 'mfs').toUpperCase()} · {item.recipientProvider}{' '}
                            ({item.recipientAccountFull || item.recipientAccountMasked || '—'})
                          </span>
                        </div>

                        {item.note && (
                          <div className="text-slate-600 dark:text-slate-400">
                            {item.note}
                          </div>
                        )}
                      </div>

                      {canActAsAccountsCommittee && (item.status === 'assigned' || item.status === 'submitted') && (
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => confirmCancelP2pAssignment(item)}
                          className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                        >
                          <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{tCommon('cancel')}</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* TAB 3: Pending Hasan Installments */}
      {activeTab === 'installments' && (
        <motion.section
          key="tab-installments"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          className="amanah-card-teal backdrop-blur-xl border border-teal-200/85 dark:border-teal-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
        >
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t('installmentsHeading', { count: pendingInstallments.length })}
            </h3>
          </div>

          {pendingInstallments.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
              {t('installmentsEmpty')}
            </div>
          ) : (
            <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {pendingInstallments.map(({ loan, inst }) => {
                const key = `${loan.id}#${inst.installmentNumber}`;
                const txNo = inst.decryptedReceipt?.referenceId || inst.maskedReference;
                return (
                  <div
                    key={key}
                    className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {onViewMemberProfile ? (
                          <button
                            type="button"
                            onClick={() => onViewMemberProfile(loan.borrowerId)}
                            className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                          >
                            {loan.borrowerName}
                          </button>
                        ) : (
                          loan.borrowerName
                        )}{' '}
                        ({loan.borrowerCode}) ·{' '}
                        {t('installmentRowLabel', {
                          id: loan.applicationId || loan.id,
                          num: inst.installmentNumber,
                        })}{' '}
                        ·{' '}
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatMoney(inst.amount, ccy)}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        {inst.repaymentChannel?.toUpperCase()} · {inst.repaymentProvider} · Tx #{txNo}
                      </div>
                      {toSafeHref(inst.receiptPhotoUrl) && (
                        <a
                          href={toSafeHref(inst.receiptPhotoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                        >
                          <span>{t('viewRepaymentSlip')}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full lg:w-auto">
                      {!canConfirmCentral ? (
                        <span className="col-span-2 text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-center">
                          {centralVerifierOnlyNote}
                        </span>
                      ) : user.role === 'admin' || loan.borrowerId !== user.id ? (
                        <>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() =>
                              confirmInstallmentDecision(loan, inst.installmentNumber, 'approve')
                            }
                            className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('accept')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() =>
                              confirmInstallmentDecision(loan, inst.installmentNumber, 'reject')
                            }
                            className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('denyWithNote')}</span>
                          </button>
                        </>
                      ) : (
                        <span className="col-span-2 text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-center">
                          {t('peerAdminRequired')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.section>
      )}

      {/* TAB 4: Decision Polls & Secret Ballots */}
      {activeTab === 'ballots' && (
        <motion.div
          key="tab-ballots"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
        >
          <section className="xl:col-span-5 amanah-card-teal border border-teal-200/85 dark:border-teal-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
              <Vote className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('initiatePollEyebrow')}</span>
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t('initiatePollHeading')}
            </h3>

            <form onSubmit={handleCreatePoll} className="space-y-3">
              <div>
                <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('pollQuestionLabel')}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={pollTitle}
                  onChange={(e) => setPollTitle(e.target.value)}
                  placeholder={t('pollQuestionPlaceholder')}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 transition-colors"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('category')}
                  </label>
                  <select
                    value={pollCategory}
                    onChange={(e) => setPollCategory(e.target.value as DecisionPoll['category'])}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 transition-colors"
                  >
                    <option value="general">{t('pollCategoryGeneral')}</option>
                    <option value="policy">{t('pollCategoryPolicy')}</option>
                    <option value="project">{t('pollCategoryProject')}</option>
                    <option value="qard_hasan">{t('pollCategoryQardHasan')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('targetCloseDateLabel')}
                  </label>
                  <DateInput
                    value={pollClosesAt}
                    onChange={setPollClosesAt}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 transition-colors"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('contextDescLabel')}
                </label>
                <textarea
                  rows={2}
                  value={pollDesc}
                  onChange={(e) => setPollDesc(e.target.value)}
                  placeholder={t('contextDescPlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 transition-colors"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <span>{t('ballotOptionsHeader', { count: pollOptions.length })}</span>
                  {pollOptions.length < 6 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>{t('addOption')}</span>
                    </button>
                  )}
                </div>
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={opt}
                      onChange={(e) =>
                        setPollOptions((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item))
                        )
                      }
                      placeholder={t('optionPlaceholder', { num: idx + 1 })}
                      className="flex-1 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 transition-colors"
                    />
                    {pollOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer inline-flex items-center justify-center transition-colors"
                        aria-label={t('removeOptionAria')}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={modalBusy}
                className="w-full min-h-[44px] sm:min-h-0 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
              >
                {t('reviewLaunchPollBtn')}
              </button>
            </form>
          </section>

          <section className="xl:col-span-7 amanah-card-emerald backdrop-blur-xl border border-emerald-200/85 dark:border-emerald-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('ongoingBallotsHeading', { count: ballotsCount })}
              </h3>
            </div>

            {ballotsCount === 0 ? (
              <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                {t('noActiveBallots')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {votingLoans.map((loan) => (
                  <div
                    key={loan.id}
                    className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {t('qardHasanBallotPrefix', {
                          name: loan.borrowerName,
                          id: loan.applicationId || loan.id,
                        })}{' '}
                        ·{' '}
                        <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">
                        {t('ballotsCastSecret', { cast: loan.totalVotesCast ?? loan.votes.length })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() =>
                        confirmRevealBallot(
                          'loan',
                          loan.id,
                          t('qardHasanBallotTitle', {
                            id: loan.applicationId || loan.id,
                            name: loan.borrowerName,
                          }),
                          loan.totalVotesCast ?? loan.votes.length
                        )
                      }
                      className="min-h-[44px] sm:min-h-0 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('stopRevealBtn')}</span>
                    </button>
                  </div>
                ))}

                {openPolls.map((poll) => (
                  <div
                    key={poll.id}
                    className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {t('decisionPollPrefix', { title: poll.title })}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">
                        {t('ballotsCastCount', { cast: poll.totalVotesCast ?? poll.votes.length })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() =>
                        confirmRevealBallot(
                          'poll',
                          poll.id,
                          poll.title,
                          poll.totalVotesCast ?? poll.votes.length
                        )
                      }
                      className="min-h-[44px] sm:min-h-0 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('stopRevealBtn')}</span>
                    </button>
                  </div>
                ))}

                {openProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {t('ventureProposalPrefix', {
                          title: proj.title,
                          amount: formatMoney(proj.targetAllocation, ccy),
                        })}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 font-mono">
                        {t('ballotsCastCount', { cast: proj.totalVotesCast ?? proj.votes.length })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() =>
                        confirmRevealBallot(
                          'project',
                          proj.id,
                          proj.title,
                          proj.totalVotesCast ?? proj.votes.length
                        )
                      }
                      className="min-h-[44px] sm:min-h-0 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('stopRevealBtn')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </motion.div>
      )}

      {/* TAB 5: Meetings & Profile Change Requests */}
      {activeTab === 'meetings-profiles' && (
        <motion.div
          key="tab-meetings-profiles"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
          className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
        >
          <section
            className={`${
              user.role === 'admin' ? 'xl:col-span-6' : 'xl:col-span-12'
            } amanah-card-teal backdrop-blur-xl border border-teal-200/85 dark:border-teal-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]`}
          >
            <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
              <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('meetingSchedulerEyebrow')}</span>
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {t('scheduleMeetingHeading')}
            </h3>

            <form onSubmit={handleScheduleMeeting} className="space-y-3">
              <input
                type="text"
                required
                value={meetingTitle}
                onChange={(e) => setMeetingTitle(e.target.value)}
                placeholder={t('meetingTitlePlaceholder')}
                className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-colors"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="datetime-local"
                  required
                  value={meetingWhen}
                  onChange={(e) => setMeetingWhen(e.target.value)}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm sm:text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-colors"
                />
                <input
                  type="text"
                  required
                  value={meetingWhere}
                  onChange={(e) => setMeetingWhere(e.target.value)}
                  placeholder={t('meetingWherePlaceholder')}
                  className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-colors"
                />
              </div>
              <textarea
                rows={3}
                value={meetingAgenda}
                onChange={(e) => setMeetingAgenda(e.target.value)}
                placeholder={t('meetingAgendaPlaceholder')}
                className="w-full px-3 py-2 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/30 transition-colors"
              />
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                <button
                  type="submit"
                  disabled={modalBusy || rewritingMeeting}
                  className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                >
                  {t('scheduleNotifyAllBtn')}
                </button>
                <button
                  type="button"
                  disabled={modalBusy || rewritingMeeting}
                  onClick={() => void handleRewriteMeeting()}
                  className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/25 hover:bg-teal-100/60 dark:hover:bg-teal-900/40 text-xs font-medium text-teal-700 dark:text-teal-300 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{rewritingMeeting ? t('rewriting') : t('aiRewriteBtn')}</span>
                </button>
              </div>
            </form>

            {meetings.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('scheduledMeetingsHeading', { count: meetings.length })}
                </div>
                <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {meetings.slice(0, 8).map((m) => (
                    <div
                      key={m.id}
                      className="px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <span className="truncate">{m.title}</span>
                          <StatusText status={m.status} />
                        </div>
                        <div className="font-mono text-slate-500 dark:text-slate-400">
                          {formatDateTime(m.scheduledFor)} · {m.locationOrLink}
                        </div>
                      </div>
                      {m.status === 'scheduled' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmMeetingStatus(m, 'completed')}
                            className="px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer transition-colors"
                          >
                            {t('done')}
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmMeetingStatus(m, 'cancelled')}
                            className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer transition-colors"
                          >
                            {tCommon('cancel')}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {user.role === 'admin' && (
            <section className="xl:col-span-6 amanah-card-amber border border-amber-200/85 dark:border-amber-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
              <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
                <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('profileRequestsEyebrow')}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('pendingProfileHeading', { count: pendingProfileRequests.length })}
              </h3>

              {pendingProfileRequests.length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  {t('noProfileRequests')}
                </div>
              ) : (
                <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {pendingProfileRequests.map((req) => (
                    <div key={req.id} className="px-4 py-4 sm:px-5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {onViewMemberProfile ? (
                            <button
                              type="button"
                              onClick={() => onViewMemberProfile(req.userId)}
                              className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                            >
                              {req.memberName}
                            </button>
                          ) : (
                            req.memberName
                          )}{' '}
                          ({req.memberCode}) ·{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {roleLabel(req.memberRole)}
                          </span>
                        </span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {formatShortDate(req.requestedAt)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 font-mono text-xs space-y-0.5 text-slate-700 dark:text-slate-300">
                        {formatProfileChangeEntries(req.requestedChanges).map((item) => (
                          <div key={item.key}>
                            <span className="text-slate-500 dark:text-slate-400">{item.label}:</span>{' '}
                            {item.value}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 sm:flex items-center gap-2">
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => confirmProfileReqReview(req, 'approved')}
                          className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('approve')}</span>
                        </button>
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => confirmProfileReqReview(req, 'rejected')}
                          className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('decline')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </motion.div>
      )}

      {activeTab === 'community-drafts' && (
        <motion.div
          key="tab-community-drafts"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
          className="space-y-4"
        >
          <section className="amanah-card-violet border border-violet-200/85 dark:border-violet-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('communityDraftsHeading', { count: communityDrafts.length })}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {t('communityDraftsDesc')}
              </p>
            </div>

            {draftsLoading ? (
              <div className="space-y-3">
                <Skeleton height={72} />
                <Skeleton height={72} />
              </div>
            ) : communityDrafts.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                {t('noSavedDrafts')}
              </p>
            ) : (
              <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {communityDrafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {draft.title}
                        </span>
                        <span className="text-xs font-medium px-2 py-0.5 rounded-md border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300">
                          {t('draftBadge')}
                        </span>
                        {draft.relatedLoanId && (
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                            {draft.relatedLoanId}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-3 whitespace-pre-wrap">
                        {draft.content}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('savedAt', { date: formatDateTime(draft.createdAt) })}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={async () => {
                          setModalBusy(true);
                          try {
                            await api.publishCommunityDraft(draft.id);
                            setCommunityDrafts((prev) => prev.filter((d) => d.id !== draft.id));
                            await onRefresh();
                            toast.success(
                              t('draftPublishedTitle'),
                              t('draftPublishedDesc', { title: draft.title })
                            );
                          } catch (err) {
                            const msg =
                              err instanceof Error ? err.message : t('publishFailedDesc');
                            showNotice('red', t('publishFailedTitle'), msg);
                          } finally {
                            setModalBusy(false);
                          }
                        }}
                        className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('publish')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={async () => {
                          setModalBusy(true);
                          try {
                            await api.deleteCommunityPost(draft.id, 'Discarded draft');
                            setCommunityDrafts((prev) => prev.filter((d) => d.id !== draft.id));
                            toast.info(t('draftDiscardedTitle'), t('draftDiscardedDesc'));
                          } catch (err) {
                            const msg =
                              err instanceof Error ? err.message : t('deleteDraftFailedDesc');
                            showNotice('red', t('deleteFailedTitle'), msg);
                          } finally {
                            setModalBusy(false);
                          }
                        }}
                        className="min-h-[44px] sm:min-h-0 justify-center px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors"
                      >
                        {t('discard')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Manager Oversight: Monthly Collection Progress vs Goals + Member Audit Log */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 flex flex-col [&>section]:flex-1">
          <ManagerCollectionGoalChart
            contributions={contributions}
            config={config}
            treasury={treasury}
            loading={loading}
          />
        </div>
        <div className="xl:col-span-5 flex flex-col [&>section]:flex-1">
          <MemberAuditLogWidget
            isCommitteeStaff={isCommitteeStaff || isAccountsMember}
            onViewMemberProfile={onViewMemberProfile}
          />
        </div>
      </div>

      <ActionModal
        open={Boolean(modal) && modal?.mode !== 'loan-approved-post'}
        mode={modal?.mode === 'loan-approved-post' ? 'notice' : modal?.mode || 'notice'}
        tone={modal?.mode === 'loan-approved-post' ? 'emerald' : modal?.tone || 'emerald'}
        title={modal?.mode === 'loan-approved-post' ? '' : modal?.title || ''}
        description={modal?.mode === 'loan-approved-post' ? '' : modal?.description || ''}
        details={modal?.mode === 'loan-approved-post' ? undefined : modal?.details}
        customContent={modal?.mode === 'confirm' ? modal.customContent : undefined}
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

      {/* Post-approval community announcement modal */}
      {modal?.mode === 'loan-approved-post' && (
        <LoanApprovedPostModal
          loan={modal.loan}
          initialTitle={modal.title}
          initialContent={modal.content}
          busy={modalBusy}
          onClose={() => {
            if (!modalBusy) setModal(null);
          }}
          onPostNow={async (title, content) => {
            setModalBusy(true);
            try {
              await api.createCommunityPost({
                category: 'Announcements',
                title,
                content,
                relatedLoanId: modal.loan.id,
              });
              await onRefresh();
              setModal(null);
              toast.success(t('postPublishedTitle'), t('postPublishedDesc'));
            } catch (err) {
              const msg = err instanceof Error ? err.message : t('postPublishFailedDesc');
              showNotice('red', t('couldNotPublishTitle'), msg);
            } finally {
              setModalBusy(false);
            }
          }}
          onSaveDraft={async (title, content) => {
            setModalBusy(true);
            try {
              await api.createCommunityPost({
                category: 'Announcements',
                title,
                content,
                status: 'draft',
                relatedLoanId: modal.loan.id,
              });
              await onRefresh();
              setModal(null);
              toast.success(t('draftSavedTitle'), t('draftSavedDesc'));
            } catch (err) {
              const msg = err instanceof Error ? err.message : t('saveDraftFailedDesc');
              showNotice('red', t('couldNotSaveDraftTitle'), msg);
            } finally {
              setModalBusy(false);
            }
          }}
        />
      )}

      <SignedLoanDossierModal
        open={Boolean(dossierLoan)}
        loan={dossierLoan}
        fundName={config?.fundName}
        onClose={() => setDossierLoan(null)}
      />
    </motion.div>
  );
}

/** Inline modal for posting a loan-approval community announcement now or later. */
function LoanApprovedPostModal({
  loan,
  initialTitle,
  initialContent,
  busy,
  onClose,
  onPostNow,
  onSaveDraft,
}: {
  loan: LoanRequest;
  initialTitle: string;
  initialContent: string;
  busy: boolean;
  onClose: () => void;
  onPostNow: (title: string, content: string) => Promise<void>;
  onSaveDraft: (title: string, content: string) => Promise<void>;
}) {
  const t = useTranslations('ManagerDesk');
  const tCommon = useTranslations('Common');
  const [mounted, setMounted] = useState(false);
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const modalTokenRef = useRef<symbol | null>(null);
  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('LoanApprovedPostModal');
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(true);

  useEffect(() => {
    const token = modalTokenRef.current;
    if (!token) return;
    const unregister = registerTopModal(token);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token) && !busy) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [busy, onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-3 sm:p-6">
      <div
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="loan-approved-post-title"
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/96 dark:bg-slate-900/96 backdrop-blur-xl ring-1 ring-inset ring-white/80 dark:ring-white/10 shadow-[0_24px_60px_-16px_rgba(15,23,42,0.3)]"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur">
          <div className="space-y-1 min-w-0">
            <h2
              id="loan-approved-post-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              {t('shareLoanApprovalTitle')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t('shareLoanApprovalDesc', { id: loan.applicationId || loan.id })}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="shrink-0 p-1.5 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 transition-colors"
            aria-label={tCommon('close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-3">
          <div className="space-y-1.5">
            <label className="text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
              {t('meetingTitleDetail')}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
              maxLength={140}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition-colors"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
              {t('contentLabel')}
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={busy}
              rows={8}
              maxLength={4000}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-y transition-colors"
            />
          </div>
        </div>

        <div className="sticky bottom-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2 px-5 py-4 border-t border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {t('dismiss')}
          </button>
          <button
            type="button"
            disabled={busy || title.trim().length < 3 || content.trim().length < 3}
            onClick={() => void onSaveDraft(title.trim(), content.trim())}
            className="px-4 py-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-950/50 cursor-pointer disabled:opacity-50 transition-colors"
          >
            {busy ? t('saving') : t('saveForLater')}
          </button>
          <button
            type="button"
            disabled={busy || title.trim().length < 3 || content.trim().length < 3}
            onClick={() => void onPostNow(title.trim(), content.trim())}
            className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
          >
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busy ? t('posting') : t('postNow')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
