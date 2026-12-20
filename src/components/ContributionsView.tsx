'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  Copy,
  ExternalLink,
  FileImage,
  FileText,
  Lock,
  Plus,
  Search,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import { queryKeys } from '../lib/queryKeys.ts';
import type {
  Contribution,
  FundConfig,
  P2pPaymentAssignment,
  P2pTargetLoanOption,
  PublicUser,
  ReceiptAiExtraction,
  SettlementChannel,
} from '../types/coop.ts';
import { api } from '../utils/api.ts';
import {
  BANK_PROVIDERS,
  MFS_PROVIDERS,
  formatBillingMonth,
  formatDateTime,
  formatMoney,
  getDhakaCurrentYearMonth,
  isPdfFileUrl,
  round2,
  shortHash,
} from '../utils/format.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../utils/modalLock.ts';
import { resolveMonthlyContributionTarget } from '../utils/contributionSchedule.ts';
import { isCentralAccountConfigured } from '../utils/centralAccount.ts';
import {
  allocateContributionAmountFifo,
  getMemberOpenP2pAssignedByMonth,
  listBillingMonthsBetweenInclusive,
} from '../utils/p2pDues.ts';
import {
  computeEffectiveMemberStartMonth,
  isContributionOnOrAfterProjectStart,
  resolveProjectStartDate,
  resolveProjectStartMonth,
} from '../utils/projectDates.ts';
import { toSafeHref } from '../utils/safeUrl.ts';
import { ActionModal, type ActionModalDetailItem } from './ActionModal.tsx';
import { ContributionGoalTracker } from './ContributionGoalTracker.tsx';
import { MotionCard } from './MotionCard.tsx';
import { ProviderSelect } from './ProviderSelect.tsx';
import { StatusText } from './StatusText.tsx';
import { useToast } from './ToastProvider.tsx';

function shiftBillingMonth(baseMonth: string, offset: number): string {
  const [yStr, mStr] = baseMonth.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const month = (Number(mStr) || 1) - 1;
  const d = new Date(Date.UTC(year, month + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function matchProviderOption(extracted: string, channel: 'bank' | 'mfs'): string {
  const list = channel === 'mfs' ? MFS_PROVIDERS : BANK_PROVIDERS;
  const norm = extracted.trim().toLowerCase();
  if (!norm) return list[0];
  const exactOrPartial = list.find(
    (opt) => opt.toLowerCase().includes(norm) || norm.includes(opt.toLowerCase())
  );
  return exactOrPartial || list[0];
}

type ContributionModalState =
  | {
      mode: 'confirm';
      tone: 'emerald' | 'amber' | 'red';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
      confirmLabel: string;
      inputLabel?: string;
      inputPlaceholder?: string;
      inputRequired?: boolean;
      inputMultiline?: boolean;
      run: (inputValue: string) => Promise<void>;
    }
  | {
      mode: 'notice';
      tone: 'emerald' | 'amber' | 'red' | 'slate';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
    };

interface ContributionsViewProps {
  contributions: Contribution[];
  config: FundConfig | null;
  user: PublicUser;
  loading: boolean;
  initialBillingMonth?: string | null;
  initialP2pRequest?: { assignmentId: string; key: number } | null;
  initialOpenCentralRequest?: { billingMonth?: string; key: number } | null;
  isAccountsMember?: boolean;
  isSmsReceiver?: boolean;
  hasDesignatedSmsReceiver?: boolean;
  smsReceiverMemberName?: string;
  hasSeatedAccountsCommittee?: boolean;
  onViewMemberProfile?: (memberId: string) => void;
  onRefresh: () => Promise<void>;
}

export function ContributionsView({
  contributions,
  config,
  user,
  loading,
  initialBillingMonth,
  initialP2pRequest = null,
  initialOpenCentralRequest = null,
  isAccountsMember = false,
  isSmsReceiver = false,
  hasDesignatedSmsReceiver = false,
  smsReceiverMemberName,
  hasSeatedAccountsCommittee = false,
  onViewMemberProfile,
  onRefresh,
}: ContributionsViewProps) {
  const t = useTranslations('Contributions');
  const tCommon = useTranslations('Common');
  const toast = useToast();
  const queryClient = useQueryClient();
  const ccy = config?.currency || 'BDT';
  const isAdmin = user.role === 'admin';
  const canConfirmCentral = hasDesignatedSmsReceiver
    ? isSmsReceiver
    : isAccountsMember || (!hasSeatedAccountsCommittee && user.role === 'admin');
  const isReviewer = canConfirmCentral || isAccountsMember || user.role === 'admin';

  const currentMonth = getDhakaCurrentYearMonth().monthKey;
  const effectiveProjectStartMonth = resolveProjectStartMonth(config);
  const defaultActiveBillingMonth =
    currentMonth < effectiveProjectStartMonth ? effectiveProjectStartMonth : currentMonth;
  const [billingMonth, setBillingMonth] = useState(
    initialBillingMonth || defaultActiveBillingMonth
  );
  const [advanceMode, setAdvanceMode] = useState(false);
  const [advanceMonths, setAdvanceMonths] = useState<string[]>([
    initialBillingMonth || defaultActiveBillingMonth,
  ]);

  const [mounted, setMounted] = useState(false);
  const [depositModalOpen, setDepositModalOpen] = useState(false);
  const [prefillBanner, setPrefillBanner] = useState<string | null>(null);
  const depositModalTokenRef = useRef<symbol | null>(null);
  if (!depositModalTokenRef.current) {
    depositModalTokenRef.current = Symbol('SubmitCapitalDepositModal');
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (initialBillingMonth) {
      setBillingMonth(initialBillingMonth);
      setAdvanceMonths([initialBillingMonth]);
      setAdvanceMode(false);
      if (!isAdmin) {
        setPrefillBanner(null);
        setDepositModalOpen(true);
      }
    }
  }, [initialBillingMonth, isAdmin]);

  const effectiveProjectStartDate = resolveProjectStartDate(config);
  const scopedContributions = useMemo(
    () =>
      contributions.filter((c) =>
        isContributionOnOrAfterProjectStart(c, effectiveProjectStartDate)
      ),
    [contributions, effectiveProjectStartDate]
  );

  const myContributions = useMemo(
    () => scopedContributions.filter((c) => c.userId === user.id),
    [scopedContributions, user.id]
  );

  const p2pAssignmentsQuery = useQuery({
    queryKey: queryKeys.dashboard.p2pAssignments(),
    queryFn: () => api.getP2pAssignments(),
    enabled: !isAdmin,
  });

  const allP2pAssignments = useMemo(
    () => p2pAssignmentsQuery.data?.assignments || [],
    [p2pAssignmentsQuery.data]
  );

  const myAssignedP2pContributions = useMemo(
    () =>
      allP2pAssignments.filter(
        (a) =>
          a.payerUserId === user.id &&
          a.paymentType === 'contribution' &&
          a.status === 'assigned'
      ),
    [allP2pAssignments, user.id]
  );

  const openP2pAssignedByMonth = useMemo(
    () => getMemberOpenP2pAssignedByMonth(allP2pAssignments, user.id),
    [allP2pAssignments, user.id]
  );

  const [channel, setChannel] = useState<'bank' | 'mfs'>('mfs');
  const [providerName, setProviderName] = useState<string>(MFS_PROVIDERS[0]);
  const [settlementChannel, setSettlementChannel] = useState<SettlementChannel>('central_account');
  const [p2pTargetLoanId, setP2pTargetLoanId] = useState('');
  const [activeP2pAssignmentId, setActiveP2pAssignmentId] = useState<string | null>(null);
  const [copiedAccountKey, setCopiedAccountKey] = useState<string | null>(null);
  const [p2pTargets, setP2pTargets] = useState<P2pTargetLoanOption[]>([]);
  const [loadingP2pTargets, setLoadingP2pTargets] = useState(false);
  const [senderAccount, setSenderAccount] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptPhotoUrl, setReceiptPhotoUrl] = useState('');
  const [receiptAiResult, setReceiptAiResult] = useState<ReceiptAiExtraction | null>(null);
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const [receiptNotice, setReceiptNotice] = useState<string | null>(null);
  const senderInputRef = useRef<HTMLInputElement | null>(null);

  const activeP2pAssignment = useMemo(
    () =>
      myAssignedP2pContributions.find((a) => a.id === activeP2pAssignmentId) || null,
    [myAssignedP2pContributions, activeP2pAssignmentId]
  );

  const getMonthDueStats = useMemo(() => {
    return (ym: string) => {
      const target = config ? resolveMonthlyContributionTarget(config, ym) : 3000;
      const settledOrPending = round2(
        myContributions
          .filter((c) => c.status !== 'rejected' && c.billingMonth === ym)
          .reduce((sum, c) => sum + c.amount, 0)
      );
      const remainingBeforeP2p = round2(Math.max(0, target - settledOrPending));
      const openP2p = round2(openP2pAssignedByMonth.get(ym) || 0);
      const remainingCentralPayable = round2(Math.max(0, remainingBeforeP2p - openP2p));
      return {
        billingMonth: ym,
        target,
        settledOrPending,
        remainingBeforeP2p,
        openP2p,
        remainingCentralPayable,
      };
    };
  }, [config, myContributions, openP2pAssignedByMonth]);

  const unpaidDueMonths = useMemo(() => {
    if (isAdmin) return [];
    const memberStartYm = computeEffectiveMemberStartMonth(
      user.joinedAt,
      effectiveProjectStartMonth,
      defaultActiveBillingMonth
    );
    const months = listBillingMonthsBetweenInclusive(memberStartYm, defaultActiveBillingMonth);
    return months
      .map((ym) => getMonthDueStats(ym))
      .filter((item) => item.remainingBeforeP2p > 0);
  }, [isAdmin, user.joinedAt, effectiveProjectStartMonth, defaultActiveBillingMonth, getMonthDueStats]);

  const totalRemainingCentralDue = useMemo(
    () => round2(unpaidDueMonths.reduce((s, item) => s + item.remainingCentralPayable, 0)),
    [unpaidDueMonths]
  );

  const upcomingMonthOptions = useMemo(
    () => Array.from({ length: 6 }, (_, i) => shiftBillingMonth(billingMonth, i)),
    [billingMonth]
  );

  const selectableAdvanceMonthOptions = useMemo(() => {
    const merged = new Set<string>([
      billingMonth,
      ...unpaidDueMonths.map((d) => d.billingMonth),
      ...upcomingMonthOptions,
    ]);
    return Array.from(merged).sort();
  }, [billingMonth, unpaidDueMonths, upcomingMonthOptions]);

  const effectiveBillingMonths = useMemo(() => {
    if (!advanceMode) return [billingMonth];
    const unique = Array.from(new Set([billingMonth, ...advanceMonths])).sort();
    return unique.slice(0, 12);
  }, [advanceMode, billingMonth, advanceMonths]);

  const selectionDueStats = useMemo(() => {
    const perMonth = effectiveBillingMonths.map((ym) => getMonthDueStats(ym));
    const targetSum = round2(perMonth.reduce((s, m) => s + m.target, 0));
    const totalRemainingBeforeP2p = round2(
      perMonth.reduce((s, m) => s + m.remainingBeforeP2p, 0)
    );
    const totalOpenP2p = round2(perMonth.reduce((s, m) => s + m.openP2p, 0));
    const totalRemainingCentral = round2(
      perMonth.reduce((s, m) => s + m.remainingCentralPayable, 0)
    );
    return {
      perMonth,
      targetSum,
      totalRemainingBeforeP2p,
      totalOpenP2p,
      totalRemainingCentral,
    };
  }, [effectiveBillingMonths, getMonthDueStats]);

  const expectedAmountForSelection = useMemo(() => {
    if (activeP2pAssignment) return round2(activeP2pAssignment.assignedAmount);
    if (settlementChannel === 'central_account') {
      if (selectionDueStats.totalOpenP2p > 0) {
        return selectionDueStats.totalRemainingCentral;
      }
      if (selectionDueStats.totalRemainingBeforeP2p > 0) {
        return selectionDueStats.totalRemainingBeforeP2p;
      }
      return selectionDueStats.targetSum;
    }
    if (selectionDueStats.totalRemainingBeforeP2p > 0) {
      return selectionDueStats.totalRemainingBeforeP2p;
    }
    return selectionDueStats.targetSum;
  }, [activeP2pAssignment, settlementChannel, selectionDueStats]);

  const [amount, setAmount] = useState(String(resolveMonthlyContributionTarget(config, currentMonth)));
  const amountEditedRef = useRef(false);
  useEffect(() => {
    if (config && !amountEditedRef.current) {
      setAmount(String(expectedAmountForSelection));
    }
  }, [config, expectedAmountForSelection]);

  useEffect(() => {
    if ((!depositModalOpen && settlementChannel !== 'p2p') || isAdmin) return;
    let cancelled = false;
    setLoadingP2pTargets(true);
    api
      .getP2pTargets()
      .then((res) => {
        if (cancelled) return;
        const list = res.targets || [];
        setP2pTargets(list);
        const firstEligible = list.find(
          (item) => (item.remainingAssignableAmount ?? item.remainingToFund) > 0
        );
        if (list.length > 0) {
          setP2pTargetLoanId((prev) =>
            prev &&
            list.some(
              (item) =>
                item.loanId === prev &&
                (item.remainingAssignableAmount ?? item.remainingToFund) > 0
            )
              ? prev
              : firstEligible?.loanId || list[0].loanId
          );
        } else {
          setP2pTargetLoanId('');
        }
      })
      .catch(() => {
        if (!cancelled) setP2pTargets([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingP2pTargets(false);
      });
    return () => {
      cancelled = true;
    };
  }, [depositModalOpen, settlementChannel, isAdmin]);

  const [modal, setModal] = useState<ContributionModalState | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useBodyScrollLock(depositModalOpen);

  useEffect(() => {
    if (!depositModalOpen || !depositModalTokenRef.current) return;
    const token = depositModalTokenRef.current;
    const unregister = registerTopModal(token);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token)) {
        e.preventDefault();
        e.stopPropagation();
        setDepositModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [depositModalOpen]);

  function copyP2pAccount(accountText: string, key: string) {
    if (!accountText) return;
    navigator.clipboard?.writeText(accountText).catch(() => {});
    setCopiedAccountKey(key);
    toast.success(t('p2pAccountCopiedTitle'), accountText);
    window.setTimeout(() => {
      setCopiedAccountKey((prev) => (prev === key ? null : prev));
    }, 2000);
  }

  function openDepositModal(targetMonth?: string) {
    const resolvedMonth = targetMonth || defaultActiveBillingMonth;
    setBillingMonth(resolvedMonth);
    setAdvanceMonths([resolvedMonth]);
    setAdvanceMode(false);
    setActiveP2pAssignmentId(null);
    setSettlementChannel('central_account');
    amountEditedRef.current = false;
    setPrefillBanner(null);
    setDepositModalOpen(true);
    window.setTimeout(() => {
      senderInputRef.current?.focus();
    }, 180);
  }

  function selectAllUnpaidMonths() {
    if (unpaidDueMonths.length === 0) return;
    const months = unpaidDueMonths.map((d) => d.billingMonth);
    setBillingMonth(months[0]);
    setAdvanceMonths(months);
    setAdvanceMode(months.length > 1);
    amountEditedRef.current = false;
  }

  function openDepositForP2pDirective(directive: P2pPaymentAssignment) {
    const coveredMonths =
      Array.isArray(directive.billingMonths) && directive.billingMonths.length > 0
        ? [...directive.billingMonths].sort()
        : directive.billingMonth
          ? [directive.billingMonth]
          : [defaultActiveBillingMonth];
    const targetMonth = coveredMonths[0];
    setBillingMonth(targetMonth);
    setAdvanceMonths(coveredMonths);
    setAdvanceMode(coveredMonths.length > 1);
    amountEditedRef.current = true;
    setAmount(String(directive.assignedAmount));
    setActiveP2pAssignmentId(directive.id);
    setSettlementChannel('p2p');
    setP2pTargetLoanId(directive.targetLoanId);
    if (directive.recipientChannel) {
      setChannel(directive.recipientChannel);
      if (directive.recipientProvider) {
        setProviderName(
          matchProviderOption(directive.recipientProvider, directive.recipientChannel)
        );
      }
    }
    setPrefillBanner(null);
    setDepositModalOpen(true);
    window.setTimeout(() => {
      senderInputRef.current?.focus();
    }, 180);
  }

  const lastHandledP2pRequestKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (!initialP2pRequest || isAdmin) return;
    if (lastHandledP2pRequestKeyRef.current === initialP2pRequest.key) return;
    const match = myAssignedP2pContributions.find(
      (item) => item.id === initialP2pRequest.assignmentId
    );
    if (!match) return;
    lastHandledP2pRequestKeyRef.current = initialP2pRequest.key;
    openDepositForP2pDirective(match);
  });

  const lastHandledCentralRequestKeyRef = useRef<number | null>(null);
  useEffect(() => {
    if (!initialOpenCentralRequest || isAdmin) return;
    if (lastHandledCentralRequestKeyRef.current === initialOpenCentralRequest.key) return;
    lastHandledCentralRequestKeyRef.current = initialOpenCentralRequest.key;
    openDepositModal(initialOpenCentralRequest.billingMonth);
  });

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
        t('actionFailed'),
        err instanceof Error ? err.message : t('unexpectedError')
      );
    } finally {
      setModalBusy(false);
    }
  }

  async function handleReceiptUploadAndScan(file: File) {
    setScanningReceipt(true);
    setReceiptNotice(null);
    try {
      const [uploadRes, aiRes] = await Promise.allSettled([
        api.uploadFile(file, {
          name: file.name,
          category: 'contribution-receipt',
          subject: `${user.memberCode}-${billingMonth}`,
        }),
        api.verifyReceiptWithGemini(file),
      ]);

      if (uploadRes.status === 'fulfilled') {
        setReceiptPhotoUrl(uploadRes.value.url);
      }

      if (aiRes.status === 'fulfilled' && aiRes.value.extraction) {
        const ext = aiRes.value.extraction;
        setReceiptAiResult(ext);
        setChannel(ext.channel);
        setProviderName(matchProviderOption(ext.providerName, ext.channel));
        if (ext.referenceId) setReferenceId(ext.referenceId);
        if (ext.senderAccount) setSenderAccount(ext.senderAccount);
        if (ext.amount && ext.amount > 0) {
          amountEditedRef.current = true;
          setAmount(String(ext.amount));
        }
        const aiSummary = t('aiExtracted', {
          confidence: ext.confidence,
          summary: ext.summary,
        });
        setReceiptNotice(aiSummary);
        toast.success(ext.summary || providerName, aiSummary);
      } else if (uploadRes.status === 'fulfilled') {
        const attachedMsg = t('receiptAttachedManual');
        setReceiptNotice(attachedMsg);
        toast.info(attachedMsg);
      } else {
        showNotice(
          'red',
          t('receiptUploadFailed'),
          t('receiptUploadFailedDesc')
        );
      }
    } finally {
      setScanningReceipt(false);
    }
  }

  function toggleAdvanceMonth(month: string) {
    if (month === billingMonth) return;
    setAdvanceMonths((prev) =>
      prev.includes(month) ? prev.filter((m) => m !== month) : [...prev, month]
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const numericAmount = round2(Number(amount));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showNotice('red', t('invalidAmount'), t('invalidAmountDesc'));
      return;
    }
    if (settlementChannel === 'central_account' && selectionDueStats.totalOpenP2p > 0) {
      if (selectionDueStats.totalRemainingCentral <= 0) {
        showNotice(
          'amber',
          t('p2pReservedMonthTitle'),
          t('p2pReservedMonthDesc')
        );
        return;
      }
      if (numericAmount > selectionDueStats.totalRemainingCentral) {
        showNotice(
          'red',
          t('centralExceedsUnassignedTitle'),
          t('centralExceedsUnassignedDesc', {
            remaining: formatMoney(selectionDueStats.totalRemainingCentral, ccy),
          })
        );
        return;
      }
    }
    if (!senderAccount.trim() || !referenceId.trim()) {
      showNotice(
        'red',
        t('missingTransferProof'),
        t('missingTransferProofDesc')
      );
      return;
    }
    if (settlementChannel === 'p2p' && !p2pTargetLoanId) {
      showNotice('red', t('p2pTargetRequiredTitle'), t('p2pTargetRequiredDesc'));
      return;
    }
    const selectedP2pTarget =
      settlementChannel === 'p2p'
        ? p2pTargets.find((target) => target.loanId === p2pTargetLoanId) || null
        : null;
    if (settlementChannel === 'p2p' && !activeP2pAssignment && selectedP2pTarget) {
      const targetRemaining =
        selectedP2pTarget.remainingAssignableAmount ?? selectedP2pTarget.remainingToFund;
      if (targetRemaining <= 0 || numericAmount > targetRemaining) {
        showNotice(
          'red',
          t('p2pExceedsTargetLoanTitle'),
          t('p2pExceedsTargetLoanDesc', {
            remaining: formatMoney(Math.max(0, targetRemaining), ccy),
          })
        );
        return;
      }
    }
    const p2pRecipientNameLabel =
      selectedP2pTarget?.borrowerName ||
      activeP2pAssignment?.recipientName ||
      t('p2pRecipientFallback');
    const p2pTargetAppLabel =
      selectedP2pTarget?.applicationId ||
      selectedP2pTarget?.loanId ||
      activeP2pAssignment?.targetApplicationId ||
      activeP2pAssignment?.targetLoanId ||
      p2pTargetLoanId;

    const monthsLabel =
      effectiveBillingMonths.length > 1
        ? effectiveBillingMonths.map(formatBillingMonth).join(', ')
        : formatBillingMonth(billingMonth);

    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('confirmDepositTitle'),
      description:
        settlementChannel === 'p2p'
          ? t('confirmP2pDepositDesc', {
              name: p2pRecipientNameLabel,
            })
          : t('confirmDepositDesc'),
      details: [
        { label: t('detailBillingMonths'), value: monthsLabel },
        { label: t('detailTotalDeposit'), value: formatMoney(numericAmount, ccy) },
        {
          label: t('detailSettlementChannel'),
          value:
            settlementChannel === 'p2p'
              ? `${t('settlementP2pLabel')} → ${p2pRecipientNameLabel} (${p2pTargetAppLabel})`
              : t('settlementCentralLabel'),
        },
        { label: t('detailChannelProvider'), value: `${channel.toUpperCase()} · ${providerName}` },
        { label: t('detailSenderAccount'), value: senderAccount.trim() },
        { label: t('detailTxNumber'), value: referenceId.trim() },
      ],
      confirmLabel: t('submitContributionBtn'),
      run: async () => {
        const countMonths = effectiveBillingMonths.length;
        const wasP2p = settlementChannel === 'p2p';
        await api.submitContribution({
          billingMonth,
          billingMonths: countMonths > 1 ? effectiveBillingMonths : undefined,
          amount: numericAmount,
          channel,
          providerName,
          senderAccount: senderAccount.trim(),
          referenceId: referenceId.trim(),
          notes: notes.trim(),
          receiptPhotoUrl: receiptPhotoUrl || undefined,
          receiptAiSummary: receiptAiResult?.summary || undefined,
          settlementChannel,
          p2pTargetLoanId: wasP2p ? p2pTargetLoanId : undefined,
          p2pAssignmentId:
            wasP2p && activeP2pAssignmentId ? activeP2pAssignmentId : undefined,
        });
        setSenderAccount('');
        setReferenceId('');
        setNotes('');
        setReceiptPhotoUrl('');
        setReceiptAiResult(null);
        setReceiptNotice(null);
        setAdvanceMode(false);
        setAdvanceMonths([billingMonth]);
        setSettlementChannel('central_account');
        setP2pTargetLoanId('');
        setActiveP2pAssignmentId(null);
        amountEditedRef.current = false;
        setPrefillBanner(null);
        setDepositModalOpen(false);
        setModal(null);
        await Promise.all([
          onRefresh(),
          queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.p2pAssignments() }),
        ]);
        toast.success(
          countMonths > 1
            ? t('advanceSubmittedTitle', { count: countMonths })
            : t('submittedTitle'),
          wasP2p ? t('p2pSubmittedDesc') : t('submittedDesc')
        );
      },
    });
  }

  function confirmP2pAck(item: Contribution, decision: 'acknowledge' | 'dispute') {
    const txNo = item.decryptedDetails?.referenceId || item.maskedReference;
    if (decision === 'acknowledge') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('p2pAckTitle', { name: item.memberName }),
        description: t('p2pAckDesc'),
        details: [
          { label: t('detailMember'), value: `${item.memberName} (${item.memberCode})` },
          { label: t('detailMonth'), value: formatBillingMonth(item.billingMonth) },
          { label: t('detailAmount'), value: formatMoney(item.amount, ccy) },
          { label: t('detailProvider'), value: `${item.channel.toUpperCase()} · ${item.providerName}` },
          { label: t('detailTxNumber'), value: txNo },
        ],
        inputLabel: t('approvalRemarkLabel'),
        inputPlaceholder: t('p2pAckRemarkPlaceholder'),
        inputRequired: false,
        confirmLabel: t('p2pConfirmReceiptBtn'),
        run: async (note) => {
          await api.acknowledgeP2pContribution(item.id, 'acknowledge', note || undefined);
          setModal(null);
          await onRefresh();
          toast.success(
            t('p2pAckSuccessTitle'),
            t('p2pAckSuccessDesc', {
              name: item.memberName,
              amount: formatMoney(item.amount, ccy),
            })
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('p2pDisputeTitle', { name: item.memberName }),
        description: t('p2pDisputeDesc'),
        details: [
          { label: t('detailMember'), value: `${item.memberName} (${item.memberCode})` },
          { label: t('detailAmount'), value: formatMoney(item.amount, ccy) },
          { label: t('detailTxNumber'), value: txNo },
        ],
        inputLabel: t('correctionMsgLabel'),
        inputPlaceholder: t('p2pDisputePlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('p2pDisputeBtn'),
        run: async (note) => {
          await api.acknowledgeP2pContribution(item.id, 'dispute', note);
          setModal(null);
          await onRefresh();
          toast.warning(
            t('p2pDisputedTitle'),
            t('p2pDisputedDesc', { name: item.memberName })
          );
        },
      });
    }
  }

  function confirmReview(item: Contribution, decision: 'approved' | 'rejected') {
    const txNo = item.decryptedDetails?.referenceId || item.maskedReference;
    if (decision === 'approved') {
      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('approveTitle', { name: item.memberName }),
        description: t('approveDesc'),
        details: [
          { label: t('detailMember'), value: `${item.memberName} (${item.memberCode})` },
          { label: t('detailMonth'), value: formatBillingMonth(item.billingMonth) },
          { label: t('detailAmount'), value: formatMoney(item.amount, ccy) },
          { label: t('detailProvider'), value: `${item.channel.toUpperCase()} · ${item.providerName}` },
          { label: t('detailTxNumber'), value: txNo },
        ],
        inputLabel: t('approvalRemarkLabel'),
        inputPlaceholder: t('approvalRemarkPlaceholder'),
        inputRequired: false,
        confirmLabel: t('approveCreditBtn'),
        run: async (note) => {
          await api.reviewContribution(item.id, 'approved', note || undefined);
          setModal(null);
          await onRefresh();
          toast.success(
            t('approvedNoticeTitle'),
            t('approvedNoticeDesc', {
              name: item.memberName,
              amount: formatMoney(item.amount, ccy),
              txNo,
            })
          );
        },
      });
    } else {
      setModal({
        mode: 'confirm',
        tone: 'red',
        title: t('denyTitle', { name: item.memberName }),
        description: t('denyDesc'),
        details: [
          { label: t('detailMember'), value: `${item.memberName} (${item.memberCode})` },
          { label: t('detailMonth'), value: formatBillingMonth(item.billingMonth) },
          { label: t('detailAmount'), value: formatMoney(item.amount, ccy) },
          { label: t('detailTxNumber'), value: txNo },
        ],
        inputLabel: t('correctionMsgLabel'),
        inputPlaceholder: t('correctionMsgPlaceholder'),
        inputRequired: true,
        inputMultiline: true,
        confirmLabel: t('denySendNoteBtn'),
        run: async (note) => {
          await api.reviewContribution(item.id, 'rejected', note);
          setModal(null);
          await onRefresh();
          toast.warning(
            t('deniedNoticeTitle'),
            t('deniedNoticeDesc', { name: item.memberName, code: item.memberCode })
          );
        },
      });
    }
  }

  function handlePrefillForCorrection(item: Contribution) {
    setBillingMonth(item.billingMonth);
    setAdvanceMode(false);
    setAdvanceMonths([item.billingMonth]);
    setActiveP2pAssignmentId(null);
    amountEditedRef.current = true;
    setAmount(String(item.amount));
    setChannel(item.channel);
    setProviderName(item.providerName);
    setNotes(
      item.decryptedDetails?.notes ||
        t('resubmitNote', { month: formatBillingMonth(item.billingMonth) })
    );
    setPrefillBanner(t('prefilledDesc', { month: formatBillingMonth(item.billingMonth) }));
    setDepositModalOpen(true);
    window.setTimeout(() => {
      senderInputRef.current?.focus();
    }, 180);
  }

  const otherContributions = useMemo(
    () => scopedContributions.filter((c) => c.userId !== user.id),
    [scopedContributions, user.id]
  );

  const ownApprovedTotal = round2(
    myContributions
      .filter((c) => c.status === 'approved')
      .reduce((sum, c) => sum + c.amount, 0)
  );
  const ownActiveCount = myContributions.filter(
    (c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack'
  ).length;
  const ownDeniedCount = myContributions.filter((c) => c.status === 'rejected').length;

  const othersApprovedTotal = round2(
    otherContributions
      .filter((c) => c.status === 'approved')
      .reduce((sum, c) => sum + c.amount, 0)
  );
  const othersApprovedCount = otherContributions.filter((c) => c.status === 'approved').length;

  const myIncomingP2p = useMemo(() => {
    const raw = scopedContributions.filter(
      (c) => c.status === 'awaiting_recipient_ack' && c.p2pRecipientUserId === user.id
    );
    const out: Array<{ item: Contribution; totalAmount: number; months: string[] }> = [];
    const batchIdxMap = new Map<string, number>();
    for (const c of raw) {
      if (c.batchGroupId) {
        const key = `${c.userId}:${c.batchGroupId}:${c.p2pAssignmentId || c.p2pTargetLoanId || ''}`;
        const existingIdx = batchIdxMap.get(key);
        if (existingIdx !== undefined) {
          out[existingIdx].totalAmount = round2(out[existingIdx].totalAmount + c.amount);
          if (!out[existingIdx].months.includes(c.billingMonth)) {
            out[existingIdx].months.push(c.billingMonth);
            out[existingIdx].months.sort();
          }
          continue;
        }
        batchIdxMap.set(key, out.length);
      }
      out.push({ item: c, totalAmount: c.amount, months: [c.billingMonth] });
    }
    return out;
  }, [scopedContributions, user.id]);

  const activeCount = scopedContributions.filter(
    (c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack'
  ).length;
  const deniedCount = scopedContributions.filter((c) => c.status === 'rejected').length;
  const historyCount = scopedContributions.filter((c) => c.status === 'approved').length;

  const filtered = scopedContributions.filter((c) => {
    if (filter === 'pending') {
      if (c.status !== 'pending' && c.status !== 'awaiting_recipient_ack') return false;
    } else if (filter !== 'all' && c.status !== filter) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const txNo = (c.decryptedDetails?.referenceId || c.maskedReference).toLowerCase();
      return (
        c.memberName.toLowerCase().includes(q) ||
        c.memberCode.toLowerCase().includes(q) ||
        c.providerName.toLowerCase().includes(q) ||
        c.billingMonth.includes(q) ||
        (c.p2pRecipientName || '').toLowerCase().includes(q) ||
        txNo.includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {!isAdmin && (
        <ContributionGoalTracker
          user={user}
          contributions={contributions}
          config={config}
          loading={loading}
          onSubmitContribution={(month) => openDepositModal(month)}
        />
      )}

      <section className={`grid grid-cols-2 ${isAdmin ? 'sm:grid-cols-3' : 'lg:grid-cols-4'} gap-2.5 sm:gap-4`}>
        {!isAdmin && (
          <MotionCard
            hue="emerald"
            delay={0.02}
            className="backdrop-blur-xl border rounded-2xl p-3.5 sm:p-4 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_26px_-14px_rgba(0,10,15,0.62)] transition-colors duration-200"
          >
            <div className="text-xs sm:text-[13px] font-medium text-emerald-700 dark:text-emerald-400">{t('ownSummary')}</div>
            {loading ? (
              <div className="mt-1.5 space-y-1.5">
                <Skeleton width="68%" height={22} />
                <Skeleton width="82%" height={12} />
              </div>
            ) : (
              <>
                <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatMoney(ownApprovedTotal, ccy)}
                </div>
                <div className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400 leading-snug">
                  {t('ownSummaryCounts', {
                    approved: myContributions.filter((c) => c.status === 'approved').length,
                    active: ownActiveCount,
                    denied: ownDeniedCount,
                  })}
                </div>
              </>
            )}
          </MotionCard>
        )}

        <MotionCard
          hue="teal"
          delay={0.06}
          className="backdrop-blur-xl border rounded-2xl p-3.5 sm:p-4 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_26px_-14px_rgba(0,10,15,0.62)] transition-colors duration-200"
        >
          <div className="text-xs sm:text-[13px] font-medium text-teal-700 dark:text-teal-400">
            {isAdmin ? t('allMembersApprovedPool') : t('otherMembersSummary')}
          </div>
          {loading ? (
            <div className="mt-1.5 space-y-1.5">
              <Skeleton width="68%" height={22} />
              <Skeleton width="72%" height={12} />
            </div>
          ) : (
            <>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatMoney(othersApprovedTotal, ccy)}
              </div>
              <div className="mt-1 text-xs font-mono text-slate-500 dark:text-slate-400">
                {t('verifiedDepositsCount', { count: othersApprovedCount })}
              </div>
            </>
          )}
        </MotionCard>

        <MotionCard
          hue="amber"
          delay={0.1}
          className="backdrop-blur-xl border rounded-2xl p-3.5 sm:p-4 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_26px_-14px_rgba(0,10,15,0.62)] transition-colors duration-200"
        >
          <div className="text-xs sm:text-[13px] font-medium text-amber-700 dark:text-amber-400">{t('activeRequests')}</div>
          {loading ? (
            <div className="mt-1.5 space-y-1.5">
              <Skeleton width="38%" height={22} />
              <Skeleton width="76%" height={12} />
            </div>
          ) : (
            <>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {activeCount}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('pendingManagerReview')}
              </div>
            </>
          )}
        </MotionCard>

        <MotionCard
          hue="rose"
          delay={0.14}
          className={`backdrop-blur-xl border rounded-2xl p-3.5 sm:p-4 shadow-[0_6px_22px_-12px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_26px_-14px_rgba(0,10,15,0.62)] transition-colors duration-200 ${isAdmin ? 'col-span-2 sm:col-span-1' : ''}`}
        >
          <div className="text-xs sm:text-[13px] font-medium text-rose-700 dark:text-rose-400">{t('deniedRequests')}</div>
          {loading ? (
            <div className="mt-1.5 space-y-1.5">
              <Skeleton width="38%" height={22} />
              <Skeleton width="76%" height={12} />
            </div>
          ) : (
            <>
              <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                {deniedCount}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('requiresCorrection')}
              </div>
            </>
          )}
        </MotionCard>
      </section>

      {myIncomingP2p.length > 0 && (
        <section className="rounded-2xl border border-sky-200/85 dark:border-sky-900/60 bg-sky-50/75 dark:bg-sky-950/30 p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-sky-950 dark:text-sky-100">
                {t('incomingP2pHeading', { count: myIncomingP2p.length })}
              </h3>
              <p className="text-xs text-sky-800 dark:text-sky-300 mt-0.5">
                {t('incomingP2pDesc')}
              </p>
            </div>
          </div>
          <div className="divide-y divide-sky-200/75 dark:divide-sky-900/50 border-t border-sky-200/75 dark:border-sky-900/50 -mx-4 sm:-mx-5 px-4 sm:px-5">
            {myIncomingP2p.map(({ item, totalAmount, months }) => {
              const txNumber = item.decryptedDetails?.referenceId || item.maskedReference;
              const batchItem =
                months.length > 1 ? { ...item, amount: totalAmount } : item;
              return (
                <div
                  key={item.batchGroupId || item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                      <span>{item.memberName} ({item.memberCode})</span>
                      <span>·</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {formatMoney(totalAmount, ccy)}
                      </span>
                      <span>·</span>
                      <span className="font-mono text-slate-600 dark:text-slate-300">
                        {months.map(formatBillingMonth).join(', ')}
                      </span>
                    </div>
                    <div className="font-mono text-slate-600 dark:text-slate-300">
                      {item.channel.toUpperCase()} · {item.providerName} · Tx #{txNumber}
                      {item.p2pTargetApplicationId ? ` · ${item.p2pTargetApplicationId}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => confirmP2pAck(batchItem, 'acknowledge')}
                      className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('p2pConfirmReceiptBtn')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => confirmP2pAck(batchItem, 'dispute')}
                      className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('p2pDisputeShortBtn')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!isAdmin && myAssignedP2pContributions.length > 0 && (
        <section className="rounded-2xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/25 p-4 sm:p-5 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-emerald-950 dark:text-emerald-100 inline-flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{t('assignedP2pHeading', { count: myAssignedP2pContributions.length })}</span>
              </h3>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                {t('assignedP2pDesc')}
              </p>
            </div>
          </div>
          <div className="divide-y divide-emerald-200/75 dark:divide-emerald-900/50 border-t border-emerald-200/75 dark:border-emerald-900/50 -mx-4 sm:-mx-5 px-4 sm:px-5">
            {myAssignedP2pContributions.map((directive) => {
              const accountText =
                directive.recipientAccountFull || directive.recipientAccountMasked || '';
              const copyKey = `contrib-dir-${directive.id}`;
              return (
                <div
                  key={directive.id}
                  className="py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                      <span>
                        {t('assignedP2pRecipientLine', {
                          name: directive.recipientName,
                          code: directive.recipientCode,
                        })}
                      </span>
                      <span>·</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {formatMoney(directive.assignedAmount, ccy)}
                      </span>
                      {directive.isPartial && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px] font-semibold">
                          {t('partialBadge')}
                        </span>
                      )}
                      {directive.billingMonths && directive.billingMonths.length > 1 ? (
                        <>
                          <span>·</span>
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            {directive.billingMonths.map(formatBillingMonth).join(', ')}
                          </span>
                        </>
                      ) : directive.billingMonth ? (
                        <>
                          <span>·</span>
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            {formatBillingMonth(directive.billingMonth)}
                          </span>
                        </>
                      ) : null}
                      <span>·</span>
                      <span className="font-mono text-sky-700 dark:text-sky-400">
                        {directive.targetApplicationId || directive.targetLoanId}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-slate-700 dark:text-slate-300">
                      <span>
                        {(directive.recipientChannel || 'mfs').toUpperCase()} ·{' '}
                        {directive.recipientProvider || '—'} ·{' '}
                        <strong>{accountText || '—'}</strong>
                      </span>
                      {accountText && (
                        <button
                          type="button"
                          onClick={() => copyP2pAccount(accountText, copyKey)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white/90 dark:bg-[#021923] text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60 font-sans text-xs font-medium cursor-pointer"
                        >
                          {copiedAccountKey === copyKey ? (
                            <>
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>{t('copiedShort')}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" aria-hidden="true" />
                              <span>{t('copyAccountBtn')}</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    {directive.note && (
                      <p className="text-slate-600 dark:text-slate-300">
                        {directive.note}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openDepositForP2pDirective(directive)}
                      className="min-h-[40px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('payP2pDirectiveBtn')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {totalRemainingCentralDue > 0 && (
            <div className="pt-2 border-t border-emerald-200/75 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 dark:text-emerald-200">
              <span>
                {t('remainderCentralPayableNotice', {
                  amount: formatMoney(totalRemainingCentralDue, ccy),
                })}
              </span>
              <button
                type="button"
                onClick={() => {
                  const firstCentralMonth =
                    unpaidDueMonths.find((m) => m.remainingCentralPayable > 0)?.billingMonth ||
                    defaultActiveBillingMonth;
                  openDepositModal(firstCentralMonth);
                }}
                className="px-3 py-1 rounded-lg border border-emerald-400/70 dark:border-emerald-700 bg-white/90 dark:bg-[#021923] text-emerald-800 dark:text-emerald-300 font-semibold hover:bg-emerald-100/70 cursor-pointer"
              >
                {t('payCentralRemainderBtn')}
              </button>
            </div>
          )}
        </section>
      )}

      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, delay: 0.04 }}
        className="border-0 bg-transparent p-0 shadow-none ring-0 backdrop-blur-none rounded-none lg:bg-white/95 lg:dark:bg-[#001E2B]/94 lg:backdrop-blur-xl lg:border lg:border-slate-200/85 lg:dark:border-[#163948] lg:rounded-2xl lg:p-6 lg:shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)] lg:dark:shadow-[0_10px_28px_-14px_rgba(0,10,15,0.62)]"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {isReviewer ? t('reviewerLedgerHeading') : t('memberLedgerHeading')}
            </h2>
            {!isAdmin && (
              <button
                type="button"
                onClick={() => openDepositModal()}
                className="min-h-[44px] sm:min-h-[36px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm shadow-emerald-700/20 hover:shadow-md transition-all duration-150 active:scale-[0.98] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('submitCapitalDeposit')}</span>
              </button>
            )}
          </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('searchPlaceholder')}
                  className="w-full pl-8 pr-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-0 text-sm sm:text-xs rounded-xl border border-slate-200/90 dark:border-[#1c4b5e] bg-white/95 dark:bg-[#00151F] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1 p-1 bg-slate-100/90 dark:bg-[#00151F]/80 rounded-xl border border-slate-200/75 dark:border-[#163948] w-full sm:w-fit">
                {(
                  [
                    { id: 'all', label: t('tabAllCount', { count: scopedContributions.length }) },
                    { id: 'pending', label: t('tabActiveCount', { count: activeCount }) },
                    { id: 'rejected', label: t('tabDeniedCount', { count: deniedCount }) },
                    { id: 'approved', label: t('tabHistoryCount', { count: historyCount }) },
                  ] as const
                ).map((tab) => {
                  const active = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`relative px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[36px] sm:min-h-0 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'text-slate-900 dark:text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="contrib-filter-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-white dark:bg-[#02232D] shadow-xs ring-1 ring-emerald-500/25"
                        />
                      )}
                      <span className="relative z-10">
                        {loading ? <Skeleton width={56} height={13} inline /> : tab.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div
                  key={i}
                  className="grid grid-cols-12 items-center gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800/70"
                >
                  <div className="col-span-4 space-y-1">
                    <Skeleton width="75%" height={14} />
                    <Skeleton width="45%" height={11} />
                  </div>
                  <div className="col-span-3">
                    <Skeleton width="80%" height={13} />
                  </div>
                  <div className="col-span-2">
                    <Skeleton width="80%" height={14} />
                  </div>
                  <div className="col-span-3 flex justify-end">
                    <Skeleton width={68} height={24} borderRadius={6} />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              {t('emptyFiltered')}
            </div>
          ) : (
            <>
              <div className="lg:hidden space-y-2.5">
                {filtered.map((item) => {
                  const isExpanded = expandedId === item.id;
                  const txNumber = item.decryptedDetails?.referenceId || item.maskedReference;
                  const canReviewRow =
                    canConfirmCentral &&
                    item.status === 'pending' &&
                    item.settlementChannel !== 'p2p' &&
                    (isAdmin || item.userId !== user.id);
                  const canAckP2pRow =
                    item.status === 'awaiting_recipient_ack' &&
                    item.p2pRecipientUserId === user.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200/85 dark:border-[#163948] bg-white/95 dark:bg-[#001E2B]/94 p-3.5 sm:p-4 space-y-2.5 shadow-[0_6px_22px_-14px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_26px_-14px_rgba(0,10,15,0.62)]"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="min-w-0">
                          {onViewMemberProfile ? (
                            <button
                              type="button"
                              onClick={() => onViewMemberProfile(item.userId)}
                              className="font-semibold text-sm text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline truncate block text-left cursor-pointer"
                            >
                              {item.memberName}
                            </button>
                          ) : (
                            <div className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                              {item.memberName}
                            </div>
                          )}
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {item.memberCode} · {formatBillingMonth(item.billingMonth)}
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {formatMoney(item.amount, ccy)}
                          </div>
                          <div className="mt-0.5">
                            <StatusText status={item.status} />
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {item.providerName}
                          </span>
                          <span> · {item.channel.toUpperCase()}</span>
                          <div className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                            Tx #{txNumber}
                          </div>
                          {item.settlementChannel === 'p2p' && (
                            <div className="text-xs font-medium text-sky-700 dark:text-sky-400 truncate">
                              P2P → {item.p2pRecipientName || '—'}
                              {item.p2pTargetApplicationId || item.p2pTargetLoanId
                                ? ` (${item.p2pTargetApplicationId || item.p2pTargetLoanId})`
                                : ''}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {toSafeHref(item.receiptPhotoUrl) && (
                            <a
                              href={toSafeHref(item.receiptPhotoUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-400 text-xs font-medium"
                            >
                              <span>{isPdfFileUrl(item.receiptPhotoUrl) ? t('pdfSlip') : t('slip')}</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : item.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {isExpanded ? t('hide') : t('crypto')}
                          </button>
                        </div>
                      </div>

                      {item.status === 'rejected' && (
                        <div className="p-2.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/30 space-y-2 text-xs">
                          <div className="text-red-800 dark:text-red-300">
                            <span className="font-semibold">
                              {t('deniedByPrefix', { name: item.reviewerName || t('managerFallback') })}
                            </span>{' '}
                            <span>{item.reviewNote || t('correctionFallback')}</span>
                          </div>
                          {!isAdmin && item.userId === user.id && (
                            <button
                              type="button"
                              onClick={() => handlePrefillForCorrection(item)}
                              className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              {t('fixResubmit')}
                            </button>
                          )}
                        </div>
                      )}

                      {canAckP2pRow && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmP2pAck(item, 'acknowledge')}
                            className="min-h-[44px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" aria-hidden="true" />
                            <span>{t('p2pConfirmReceiptBtn')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmP2pAck(item, 'dispute')}
                            className="min-h-[44px] px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                            <span>{t('p2pDisputeShortBtn')}</span>
                          </button>
                        </div>
                      )}

                      {canReviewRow && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmReview(item, 'approved')}
                            className="min-h-[44px] px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" aria-hidden="true" />
                            <span>{t('approve')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => confirmReview(item, 'rejected')}
                            className="min-h-[44px] px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 text-red-700 dark:text-red-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                            <span>{t('deny')}</span>
                          </button>
                        </div>
                      )}

                      {isReviewer &&
                        item.status === 'pending' &&
                        item.settlementChannel !== 'p2p' &&
                        !canReviewRow && (
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            {canConfirmCentral
                              ? t('peerReviewFull')
                              : hasDesignatedSmsReceiver
                                ? `${t('smsReceiverConfirmOnlyShort')}${smsReceiverMemberName ? ` (${smsReceiverMemberName})` : ''}`
                                : t('accountsConfirmOnlyShort')}
                          </div>
                        )}

                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden p-3 rounded-lg bg-teal-50/55 dark:bg-[#01141C]/85 text-xs space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600 dark:text-slate-400">
                              <span className="inline-flex items-center gap-1.5 font-medium text-teal-800 dark:text-teal-200">
                                <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                                <span>{t('aesEnvelope')}</span>
                              </span>
                              <span className="font-mono text-xs">{formatDateTime(item.submittedAt)}</span>
                            </div>
                            {item.decryptedDetails ? (
                              <div className="grid grid-cols-1 gap-1.5 font-mono text-xs">
                                <div>
                                  <span className="text-slate-500 dark:text-slate-400">Tx#: </span>
                                  <span className="text-slate-900 dark:text-white">{item.decryptedDetails.referenceId}</span>
                                </div>
                                <div>
                                  <span className="text-slate-500 dark:text-slate-400">{t('detailSenderAccount')}: </span>
                                  <span className="text-slate-900 dark:text-white">{item.decryptedDetails.senderAccount}</span>
                                </div>
                                {item.decryptedDetails.notes && (
                                  <div>
                                    <span className="text-slate-500 dark:text-slate-400">{t('notes')}: </span>
                                    <span className="text-slate-900 dark:text-white font-sans">{item.decryptedDetails.notes}</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-slate-500 dark:text-slate-400 italic text-xs">
                                {t('decryptedRestricted')}
                              </div>
                            )}
                            <div className="pt-1.5 border-t border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-500 dark:text-slate-400 break-all space-y-1">
                              <div>Ciphertext: {item.encryptedDetails.ciphertext.slice(0, 48)}…</div>
                              <div>Entry Hash: {shortHash(item.entryHash)}</div>
                              {item.reviewerName && (
                                <div className="font-sans text-xs text-slate-600 dark:text-slate-300">
                                  {t('reviewedByLine', { name: item.reviewerName, note: item.reviewNote || '' })}
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>

              <div className="hidden lg:block overflow-x-auto rounded-xl border border-slate-200/85 dark:border-[#123342]/90 bg-white/55 dark:bg-[#01141C]/65">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#123342] bg-slate-50/90 dark:bg-[#011822]/90 text-xs font-semibold tracking-tight text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 pl-4 pr-4">{t('colMember')}</th>
                      <th className="py-2.5 pr-4">{t('colMonth')}</th>
                      <th className="py-2.5 pr-4">{t('colBankTx')}</th>
                      <th className="py-2.5 pr-4 text-right">{t('colAmount')}</th>
                      <th className="py-2.5 pr-4">{t('colStatus')}</th>
                      <th className="py-2.5 pr-4 text-right">{t('colActions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#123342]/75 text-sm">
                    {filtered.map((item) => {
                      const isExpanded = expandedId === item.id;
                      const txNumber =
                        item.decryptedDetails?.referenceId || item.maskedReference;
                      return (
                        <tr key={item.id} className="group hover:bg-slate-50/80 dark:hover:bg-[#042331]/65 transition-colors">
                          <td colSpan={6} className="px-4 py-0">
                            <div className="grid grid-cols-12 items-center py-3 gap-2">
                              <div className="col-span-12 sm:col-span-3 pr-2">
                                {onViewMemberProfile ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewMemberProfile(item.userId)}
                                    className="font-medium text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline truncate block text-left cursor-pointer"
                                  >
                                    {item.memberName}
                                  </button>
                                ) : (
                                  <div className="font-medium text-slate-900 dark:text-white truncate">
                                    {item.memberName}
                                  </div>
                                )}
                                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                  {item.memberCode}
                                </div>
                              </div>

                              <div className="col-span-4 sm:col-span-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                                {formatBillingMonth(item.billingMonth)}
                              </div>

                              <div className="col-span-8 sm:col-span-3 text-xs text-slate-600 dark:text-slate-400">
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {item.providerName}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span className="uppercase">{item.channel}</span>
                                <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                  Tx #{txNumber}
                                </div>
                                {item.settlementChannel === 'p2p' && (
                                  <div className="text-xs font-medium text-sky-700 dark:text-sky-400 truncate">
                                    P2P → {item.p2pRecipientName || '—'}
                                    {item.p2pTargetApplicationId || item.p2pTargetLoanId
                                      ? ` (${item.p2pTargetApplicationId || item.p2pTargetLoanId})`
                                      : ''}
                                  </div>
                                )}
                              </div>

                              <div className="col-span-4 sm:col-span-1 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                                {formatMoney(item.amount, ccy)}
                              </div>

                              <div className="col-span-4 sm:col-span-2 sm:pl-3">
                                <StatusText status={item.status} />
                              </div>

                              <div className="col-span-4 sm:col-span-1 flex items-center justify-end gap-1.5">
                                {item.status === 'awaiting_recipient_ack' &&
                                  item.p2pRecipientUserId === user.id && (
                                    <>
                                      <button
                                        type="button"
                                        title={t('p2pConfirmReceiptBtn')}
                                        disabled={modalBusy}
                                        onClick={() => confirmP2pAck(item, 'acknowledge')}
                                        className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all duration-200 cursor-pointer disabled:opacity-50"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title={t('p2pDisputeShortBtn')}
                                        disabled={modalBusy}
                                        onClick={() => confirmP2pAck(item, 'dispute')}
                                        className="p-1.5 rounded-md border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-600 hover:text-white transition-all duration-200 cursor-pointer disabled:opacity-50"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                {isReviewer &&
                                  item.status === 'pending' &&
                                  item.settlementChannel !== 'p2p' &&
                                  (canConfirmCentral && (isAdmin || item.userId !== user.id) ? (
                                    <>
                                      <button
                                        type="button"
                                        title={t('approveTooltip')}
                                        disabled={modalBusy}
                                        onClick={() => confirmReview(item, 'approved')}
                                        className="p-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs hover:shadow-sm transition-all duration-200 cursor-pointer disabled:opacity-50"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title={t('denyTooltip')}
                                        disabled={modalBusy}
                                        onClick={() => confirmReview(item, 'rejected')}
                                        className="p-1.5 rounded-md border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 text-red-700 dark:text-red-400 hover:bg-red-600 hover:text-white hover:border-red-600 dark:hover:bg-red-600 dark:hover:text-white transition-all duration-200 cursor-pointer disabled:opacity-50"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  ) : (
                                    <span
                                      title={
                                        canConfirmCentral
                                          ? t('peerReviewTitle')
                                          : hasDesignatedSmsReceiver
                                            ? `${t('smsReceiverConfirmOnlyShort')}${smsReceiverMemberName ? ` (${smsReceiverMemberName})` : ''}`
                                            : t('accountsConfirmOnlyShort')
                                      }
                                      className="text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap"
                                    >
                                      {canConfirmCentral
                                        ? t('peerReviewShort')
                                        : hasDesignatedSmsReceiver
                                          ? t('smsReceiverOnlyTag')
                                          : t('accountsOnlyTag')}
                                    </span>
                                  ))}
                                <button
                                  type="button"
                                  onClick={() => setExpandedId(isExpanded ? null : item.id)}
                                  className="px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  {isExpanded ? t('hide') : t('crypto')}
                                </button>
                              </div>
                            </div>

                            {item.status === 'rejected' && (
                              <div className="mb-2.5 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/75 dark:bg-red-950/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="text-red-800 dark:text-red-300">
                                  <span className="font-semibold">
                                    {t('deniedByPrefix', { name: item.reviewerName || t('managerFallback') })}
                                  </span>{' '}
                                  <span>{item.reviewNote || t('correctionFallback')}</span>
                                </div>
                                {!isAdmin && item.userId === user.id && (
                                  <button
                                    type="button"
                                    onClick={() => handlePrefillForCorrection(item)}
                                    className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                                  >
                                    {t('fixResubmit')}
                                  </button>
                                )}
                              </div>
                            )}

                            <AnimatePresence initial={false}>
                              {isExpanded && (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  transition={{ duration: 0.2 }}
                                  className="overflow-hidden mb-3 p-3.5 rounded-lg bg-teal-50/55 dark:bg-[#01141C]/85 text-xs space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-teal-800 dark:text-teal-200">
                                      <Shield className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                                      <span>{t('authorizedPayload')}</span>
                                    </span>
                                    <span className="font-mono">
                                      {t('submittedAtPrefix', { date: formatDateTime(item.submittedAt) })}
                                    </span>
                                  </div>

                                  {item.decryptedDetails ? (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 font-mono">
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400 block">{t('detailTxNumber')}</span>
                                        <span className="text-slate-900 dark:text-white">
                                          {item.decryptedDetails.referenceId}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400 block">{t('detailSenderAccount')}</span>
                                        <span className="text-slate-900 dark:text-white">
                                          {item.decryptedDetails.senderAccount}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-slate-500 dark:text-slate-400 block">{t('notes')}</span>
                                        <span className="text-slate-900 dark:text-white font-sans">
                                          {item.decryptedDetails.notes || '—'}
                                        </span>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-slate-500 dark:text-slate-400 italic">
                                      {t('decryptedRestricted')}
                                    </div>
                                  )}

                                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-500 dark:text-slate-400 break-all space-y-1">
                                    <div>
                                      AES-256-GCM Ciphertext: {item.encryptedDetails.ciphertext.slice(0, 72)}… (IV: {item.encryptedDetails.iv.slice(0, 12)}…)
                                    </div>
                                    <div>SHA-256 Entry Hash: {shortHash(item.entryHash)}</div>
                                    {item.batchGroupId && (
                                      <div className="text-teal-700 dark:text-teal-400">
                                        {t('advanceBatchId', { id: item.batchGroupId })}
                                      </div>
                                    )}
                                    {item.receiptAiSummary && (
                                      <div className="font-sans text-emerald-700 dark:text-emerald-400">
                                        {t('aiVerification', { summary: item.receiptAiSummary })}
                                      </div>
                                    )}
                                    {toSafeHref(item.receiptPhotoUrl) && (
                                      <div className="pt-1 font-sans">
                                        <a
                                          href={toSafeHref(item.receiptPhotoUrl)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400 font-medium hover:underline"
                                        >
                                          <span>
                                            {isPdfFileUrl(item.receiptPhotoUrl)
                                              ? t('openReceiptPdf')
                                              : t('openTransferReceipt')}
                                          </span>
                                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                        </a>
                                      </div>
                                    )}
                                    {item.reviewerName && (
                                      <div className="font-sans text-slate-600 dark:text-slate-300">
                                        {t('reviewedByOnLine', {
                                          name: item.reviewerName,
                                          date: formatDateTime(item.reviewedAt),
                                          note: item.reviewNote || '',
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
      </motion.section>

      {mounted &&
        !isAdmin &&
        createPortal(
          <AnimatePresence>
            {depositModalOpen && (
              <div
                className="fixed inset-0 z-[70] flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pt-[max(1.5rem,env(safe-area-inset-top))] sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] overflow-y-auto"
                role="dialog"
                aria-modal="true"
                aria-labelledby="submit-capital-deposit-modal-title"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => setDepositModalOpen(false)}
                  className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
                  aria-hidden="true"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.97, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97, y: 10 }}
                  transition={{ duration: 0.18 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-10 w-full max-w-xl bg-white/96 dark:bg-[#021923]/96 backdrop-blur-xl border border-slate-200/85 dark:border-[#123342] ring-1 ring-inset ring-white/80 dark:ring-white/[0.06] rounded-2xl shadow-[0_24px_60px_-16px_rgba(15,23,42,0.3)] dark:shadow-[0_24px_60px_-16px_rgba(0,0,0,0.75)] overflow-hidden my-auto max-h-[90vh] flex flex-col"
                >
                  <div className="px-5 sm:px-6 py-4 border-b border-slate-200/80 dark:border-[#123342] bg-slate-50/70 dark:bg-[#01141C]/80 flex items-start justify-between gap-4 shrink-0">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        <span className="inline-flex items-center gap-1">
                          <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span>{t('aesEnvelope')}</span>
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="font-mono">{user.memberCode}</span>
                      </div>
                      <h2
                        id="submit-capital-deposit-modal-title"
                        className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white"
                      >
                        {t('submitCapitalDeposit')}
                      </h2>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDepositModalOpen(false)}
                      aria-label={tCommon('closeDialog')}
                      className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <form onSubmit={handleSubmit} className="px-5 sm:px-6 py-5 overflow-y-auto space-y-4">
                    {prefillBanner && (
                      <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs sm:text-[13px] text-amber-900 dark:text-amber-200 space-y-0.5">
                        <div className="font-semibold">{t('prefilledTitle')}</div>
                        <p className="text-amber-800 dark:text-amber-300 leading-relaxed">{prefillBanner}</p>
                      </div>
                    )}

                    <div className="p-3.5 rounded-xl border border-dashed border-slate-200 dark:border-[#163948] bg-slate-50/70 dark:bg-[#01141C]/75 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          <span>{t('slipProofLabel')}</span>
                        </span>
                        {receiptPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setReceiptPhotoUrl('');
                              setReceiptAiResult(null);
                              setReceiptNotice(null);
                            }}
                            className="text-xs text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                          >
                            {t('clear')}
                          </button>
                        )}
                      </div>

                      <label className="w-full py-2.5 px-3 rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#021E2A] hover:border-emerald-400 text-[13px] font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-2 cursor-pointer transition-colors">
                        <FileImage className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        <span>
                          {scanningReceipt
                            ? t('uploadingScanning')
                            : receiptPhotoUrl
                              ? t('replaceReceipt')
                              : t('uploadAutoFill')}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
                          disabled={scanningReceipt}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleReceiptUploadAndScan(file);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>

                      {receiptNotice && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 leading-relaxed">
                          {receiptNotice}
                        </p>
                      )}
                      {toSafeHref(receiptPhotoUrl) && (
                        <a
                          href={toSafeHref(receiptPhotoUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
                        >
                          {isPdfFileUrl(receiptPhotoUrl) ? (
                            <>
                              <FileText className="w-3 h-3" aria-hidden="true" />
                              <span>{t('viewSlipPdf')}</span>
                            </>
                          ) : (
                            <span>{t('viewSlipImage')}</span>
                          )}
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t('primaryMonth')}
                        </label>
                        <input
                          type="month"
                          required
                          value={billingMonth}
                          onChange={(e) => {
                            const next = e.target.value;
                            setBillingMonth(next);
                            if (!advanceMode) {
                              setAdvanceMonths([next]);
                            }
                          }}
                          className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#01131B] focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                        />
                      </div>

                      <div>
                        <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {effectiveBillingMonths.length > 1
                            ? t('totalMonthsAmount', { count: effectiveBillingMonths.length, ccy })
                            : t('amountWithCcy', { ccy })}
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={amount}
                          onChange={(e) => {
                            amountEditedRef.current = true;
                            setAmount(e.target.value);
                          }}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#01131B] focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={advanceMode}
                            disabled={Boolean(activeP2pAssignment)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAdvanceMode(checked);
                              if (!checked) {
                                setAdvanceMonths([billingMonth]);
                              } else if (unpaidDueMonths.length > 1) {
                                const months = unpaidDueMonths.map((d) => d.billingMonth);
                                setBillingMonth(months[0]);
                                setAdvanceMonths(months);
                              } else {
                                setAdvanceMonths([billingMonth, shiftBillingMonth(billingMonth, 1)]);
                              }
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-300 dark:border-[#163948] dark:bg-[#01131B] text-emerald-600 focus:ring-emerald-600/30 cursor-pointer disabled:opacity-50"
                          />
                          <span>{t('payMultipleAdvance')}</span>
                        </label>
                        {!activeP2pAssignment && unpaidDueMonths.length > 1 && (
                          <button
                            type="button"
                            onClick={selectAllUnpaidMonths}
                            className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/80 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100/80 cursor-pointer"
                          >
                            {t('selectAllDueMonthsBtn', {
                              count: unpaidDueMonths.length,
                            })}
                          </button>
                        )}
                      </div>

                      <AnimatePresence initial={false}>
                        {advanceMode && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden p-2.5 rounded-xl border border-teal-200/80 dark:border-teal-900/50 bg-teal-50/45 dark:bg-teal-950/25 space-y-2"
                          >
                            <div className="grid grid-cols-3 gap-1.5">
                              {selectableAdvanceMonthOptions.map((m) => {
                                const active = effectiveBillingMonths.includes(m);
                                const isPrimary = m === billingMonth;
                                return (
                                  <button
                                    key={m}
                                    type="button"
                                    disabled={isPrimary || Boolean(activeP2pAssignment)}
                                    onClick={() => toggleAdvanceMonth(m)}
                                    className={`px-2 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer disabled:cursor-default ${
                                      active
                                        ? 'bg-emerald-600 text-white font-medium shadow-2xs'
                                        : 'bg-white dark:bg-[#021E2A] border border-slate-200 dark:border-[#163948] text-slate-600 dark:text-slate-300 hover:border-teal-400'
                                    }`}
                                  >
                                    {m}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-teal-800 dark:text-teal-300">
                              {(() => {
                                const remMap = new Map<string, number>();
                                for (const m of selectionDueStats.perMonth) {
                                  const cap =
                                    settlementChannel === 'central_account' &&
                                    selectionDueStats.totalOpenP2p > 0
                                      ? m.remainingCentralPayable
                                      : m.remainingBeforeP2p > 0
                                        ? m.remainingBeforeP2p
                                        : m.target;
                                  remMap.set(m.billingMonth, cap);
                                }
                                const split = allocateContributionAmountFifo(
                                  Number(amount) || 0,
                                  effectiveBillingMonths,
                                  remMap
                                );
                                return split
                                  .map(
                                    (s) =>
                                      `${formatBillingMonth(s.billingMonth)}: ${formatMoney(s.amount, ccy)}`
                                  )
                                  .join(' · ');
                              })()}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <div className="space-y-2.5">
                      <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300">
                        {t('settlementChannelLabel')}
                      </label>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-[#01141C]/90 rounded-xl border border-slate-200/75 dark:border-[#123342]/90">
                        <button
                          type="button"
                          onClick={() => {
                            setSettlementChannel('central_account');
                            if (!activeP2pAssignment) {
                              amountEditedRef.current = false;
                            }
                          }}
                          className={`py-1.5 px-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                            settlementChannel === 'central_account'
                              ? 'bg-white dark:bg-[#052735] text-slate-900 dark:text-white shadow-xs ring-1 ring-emerald-500/25'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {t('settlementCentralLabel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSettlementChannel('p2p');
                            if (!activeP2pAssignment) {
                              amountEditedRef.current = false;
                            }
                          }}
                          className={`py-1.5 px-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                            settlementChannel === 'p2p'
                              ? 'bg-white dark:bg-[#052735] text-slate-900 dark:text-white shadow-xs ring-1 ring-sky-500/30'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {t('settlementP2pLabel')}
                        </button>
                      </div>

                      {settlementChannel === 'central_account' && (
                        <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/55 dark:bg-emerald-950/25 text-xs space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                              <span>{t('centralAccountHeading')}</span>
                            </span>
                            {isCentralAccountConfigured(config?.centralAccount) &&
                              config?.centralAccount?.accountNumber && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const num = config.centralAccount?.accountNumber || '';
                                    if (!num) return;
                                    navigator.clipboard?.writeText(num).catch(() => {});
                                    setCopiedAccountKey('central-account');
                                    toast.success(t('centralAccountCopiedTitle'), num);
                                    window.setTimeout(() => {
                                      setCopiedAccountKey((prev) =>
                                        prev === 'central-account' ? null : prev
                                      );
                                    }, 2000);
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                  {copiedAccountKey === 'central-account' ? (
                                    <Check className="w-3 h-3" aria-hidden="true" />
                                  ) : (
                                    <Copy className="w-3 h-3" aria-hidden="true" />
                                  )}
                                  <span>{t('centralAccountCopyBtn')}</span>
                                </button>
                              )}
                          </div>
                          {isCentralAccountConfigured(config?.centralAccount) &&
                          config?.centralAccount ? (
                            <div className="space-y-0.5 text-slate-700 dark:text-slate-300">
                              <div className="font-medium text-slate-900 dark:text-white">
                                {(config.centralAccount.channel || 'bank').toUpperCase()}
                                {config.centralAccount.bankOrProvider
                                  ? ` · ${config.centralAccount.bankOrProvider}`
                                  : ''}
                              </div>
                              {config.centralAccount.accountName && (
                                <div>
                                  {t('centralAccountNameLabel')}:{' '}
                                  <span className="font-medium">{config.centralAccount.accountName}</span>
                                </div>
                              )}
                              {config.centralAccount.accountNumber && (
                                <div className="font-mono">
                                  {t('centralAccountNumberLabel')}:{' '}
                                  <span className="font-semibold text-slate-900 dark:text-white">
                                    {config.centralAccount.accountNumber}
                                  </span>
                                </div>
                              )}
                              {(config.centralAccount.branch || config.centralAccount.routingNumber) && (
                                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                                  {config.centralAccount.branch
                                    ? `${t('centralAccountBranchLabel')}: ${config.centralAccount.branch}`
                                    : ''}
                                  {config.centralAccount.branch && config.centralAccount.routingNumber
                                    ? ' · '
                                    : ''}
                                  {config.centralAccount.routingNumber
                                    ? `${t('centralAccountRoutingLabel')}: ${config.centralAccount.routingNumber}`
                                    : ''}
                                </div>
                              )}
                              {config.centralAccount.instructions && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 pt-1">
                                  {config.centralAccount.instructions}
                                </p>
                              )}
                            </div>
                          ) : (
                            <div className="text-amber-800 dark:text-amber-300 space-y-0.5">
                              <div className="font-semibold">{t('centralAccountNotSet')}</div>
                              <p className="text-[11px] opacity-90">
                                {t('centralAccountNotSetHint')}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {settlementChannel === 'central_account' &&
                        selectionDueStats.totalOpenP2p > 0 && (
                          <div
                            className={`p-2.5 rounded-xl border text-xs ${
                              selectionDueStats.totalRemainingCentral <= 0
                                ? 'border-amber-300 dark:border-amber-800 bg-amber-50/85 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200'
                                : 'border-sky-200 dark:border-sky-800 bg-sky-50/75 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200'
                            }`}
                          >
                            {selectionDueStats.totalRemainingCentral <= 0
                              ? t('p2pReservedMonthDesc')
                              : t('p2pPartialCentralMonthInfo', {
                                  assigned: formatMoney(selectionDueStats.totalOpenP2p, ccy),
                                  central: formatMoney(
                                    selectionDueStats.totalRemainingCentral,
                                    ccy
                                  ),
                                })}
                          </div>
                        )}

                      {settlementChannel === 'p2p' && (
                        <div className="p-3 rounded-xl border border-sky-200/85 dark:border-sky-900/60 bg-sky-50/75 dark:bg-sky-950/30 space-y-2.5">
                          {activeP2pAssignment && (
                            <div className="p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/85 dark:bg-emerald-950/40 text-xs space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                                  {t('activeDirectiveLinkedTitle')}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveP2pAssignmentId(null)}
                                  className="text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                                >
                                  {t('detachDirectiveBtn')}
                                </button>
                              </div>
                              <div className="font-mono text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center gap-2">
                                <span>
                                  {activeP2pAssignment.recipientName} ({activeP2pAssignment.recipientCode}) ·{' '}
                                  {formatMoney(activeP2pAssignment.assignedAmount, ccy)} ·{' '}
                                  {activeP2pAssignment.recipientProvider || '—'} ·{' '}
                                  {activeP2pAssignment.recipientAccountFull ||
                                    activeP2pAssignment.recipientAccountMasked ||
                                    '—'}
                                </span>
                                {(activeP2pAssignment.recipientAccountFull ||
                                  activeP2pAssignment.recipientAccountMasked) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyP2pAccount(
                                        activeP2pAssignment.recipientAccountFull ||
                                          activeP2pAssignment.recipientAccountMasked ||
                                          '',
                                        `modal-contrib-${activeP2pAssignment.id}`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/90 dark:bg-[#021923] border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-sans cursor-pointer"
                                  >
                                    <Copy className="w-3 h-3" aria-hidden="true" />
                                    <span>
                                      {copiedAccountKey === `modal-contrib-${activeP2pAssignment.id}`
                                        ? t('copiedShort')
                                        : t('copyAccountBtn')}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {myAssignedP2pContributions.length > 0 && !activeP2pAssignment && (
                            <div className="p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-white/80 dark:bg-[#01131B] text-xs space-y-1.5">
                              <div className="font-semibold text-emerald-800 dark:text-emerald-300">
                                {t('attachAssignedDirectiveLabel')}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {myAssignedP2pContributions.map((dir) => (
                                  <button
                                    key={dir.id}
                                    type="button"
                                    onClick={() => openDepositForP2pDirective(dir)}
                                    className="px-2.5 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 font-medium hover:bg-emerald-100/70 cursor-pointer"
                                  >
                                    {dir.recipientName} · {formatMoney(dir.assignedAmount, ccy)}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <label className="block text-xs font-semibold text-sky-900 dark:text-sky-200">
                            {t('p2pTargetSelectLabel')}
                          </label>
                          {loadingP2pTargets ? (
                            <p className="text-xs text-sky-700 dark:text-sky-300">{t('loadingP2pTargets')}</p>
                          ) : p2pTargets.length === 0 && !activeP2pAssignment ? (
                            <p className="text-xs text-amber-800 dark:text-amber-300">{t('noP2pTargetsAvailable')}</p>
                          ) : (
                            <>
                              <select
                                value={p2pTargetLoanId}
                                onChange={(e) => {
                                  const nextLoanId = e.target.value;
                                  setP2pTargetLoanId(nextLoanId);
                                  if (
                                    activeP2pAssignment &&
                                    activeP2pAssignment.targetLoanId !== nextLoanId
                                  ) {
                                    setActiveP2pAssignmentId(null);
                                  }
                                }}
                                className="w-full px-3 py-2 text-xs rounded-xl border border-sky-200 dark:border-sky-800 bg-white dark:bg-[#01131B] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                              >
                                {activeP2pAssignment &&
                                  !p2pTargets.some(
                                    (item) => item.loanId === activeP2pAssignment.targetLoanId
                                  ) && (
                                    <option value={activeP2pAssignment.targetLoanId}>
                                      {activeP2pAssignment.recipientName} ({activeP2pAssignment.recipientCode}) ·{' '}
                                      {activeP2pAssignment.targetApplicationId || activeP2pAssignment.targetLoanId} ·{' '}
                                      {formatMoney(activeP2pAssignment.assignedAmount, ccy)}
                                    </option>
                                  )}
                                {p2pTargets.map((target) => {
                                  const rem =
                                    target.remainingAssignableAmount ?? target.remainingToFund;
                                  return (
                                    <option
                                      key={target.loanId}
                                      value={target.loanId}
                                      disabled={!activeP2pAssignment && rem <= 0}
                                    >
                                      {target.borrowerName} ({target.borrowerCode}) ·{' '}
                                      {target.applicationId || target.loanId} · {t('remainingShort')}{' '}
                                      {formatMoney(rem, ccy)}
                                    </option>
                                  );
                                })}
                              </select>
                              {(() => {
                                const activeTarget = p2pTargets.find(
                                  (target) => target.loanId === p2pTargetLoanId
                                );
                                if (!activeTarget) return null;
                                return (
                                  <div className="text-xs font-mono text-sky-900 dark:text-sky-200 space-y-0.5">
                                    <div>
                                      {t('p2pSendToAccount')}:{' '}
                                      <strong>
                                        {activeTarget.payoutChannel.toUpperCase()} · {activeTarget.provider} ·{' '}
                                        {activeTarget.disbursementAccount || activeTarget.accountMasked}
                                      </strong>
                                    </div>
                                    <p className="font-sans text-sky-800 dark:text-sky-300">
                                      {t('p2pAckDelayHint')}
                                    </p>
                                  </div>
                                );
                              })()}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t('paymentChannel')}
                      </label>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100/90 dark:bg-[#01141C]/90 rounded-xl border border-slate-200/75 dark:border-[#123342]/90">
                        <button
                          type="button"
                          onClick={() => {
                            setChannel('mfs');
                            setProviderName(MFS_PROVIDERS[0]);
                          }}
                          className={`relative py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                            channel === 'mfs'
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {channel === 'mfs' && (
                            <motion.span
                              layoutId="contrib-channel-pill"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-white dark:bg-[#052735] shadow-xs ring-1 ring-emerald-500/25"
                            />
                          )}
                          <span className="relative z-10">{t('mfsWallet')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setChannel('bank');
                            setProviderName(BANK_PROVIDERS[0]);
                          }}
                          className={`relative py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                            channel === 'bank'
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {channel === 'bank' && (
                            <motion.span
                              layoutId="contrib-channel-pill"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-white dark:bg-[#052735] shadow-xs ring-1 ring-emerald-500/25"
                            />
                          )}
                          <span className="relative z-10">{t('bdBankTransfer')}</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {channel === 'mfs' ? t('mfsWalletProvider') : t('bdBankName')}
                      </label>
                      <ProviderSelect
                        options={channel === 'mfs' ? MFS_PROVIDERS : BANK_PROVIDERS}
                        value={providerName}
                        onChange={setProviderName}
                        placeholder={
                          channel === 'mfs'
                            ? t('searchMfsWallet')
                            : t('searchAllBdBanks', { count: BANK_PROVIDERS.length })
                        }
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {channel === 'mfs' ? t('senderMobileLabel') : t('senderAccountRouting')}
                      </label>
                      <input
                        ref={senderInputRef}
                        type="text"
                        required
                        value={senderAccount}
                        onChange={(e) => setSenderAccount(e.target.value)}
                        placeholder={channel === 'mfs' ? '017XX-XXXXXX' : '2050-XXXX-XXXX'}
                        className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#01131B] focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {channel === 'mfs' ? t('txNumberMfs') : t('txNumberBank')}
                      </label>
                      <input
                        type="text"
                        required
                        value={referenceId}
                        onChange={(e) => setReferenceId(e.target.value)}
                        placeholder={channel === 'mfs' ? 'e.g. BKX9984120A' : 'e.g. IBBL-BEFTN-8821'}
                        className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#01131B] focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                      />
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('optionalNote')}
                      </label>
                      <input
                        type="text"
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={t('optionalNotePlaceholder')}
                        className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#01131B] focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
                      />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-200/80 dark:border-[#123342]">
                      <button
                        type="button"
                        onClick={() => setDepositModalOpen(false)}
                        className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        {tCommon('cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={modalBusy}
                        className="py-2.5 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-700/20 hover:shadow-md transition-all duration-150 active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        <span>{t('reviewSubmitBtn')}</span>
                      </button>
                    </div>
                  </form>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      <ActionModal
        open={Boolean(modal)}
        mode={modal?.mode || 'notice'}
        tone={modal?.tone || 'emerald'}
        title={modal?.title || ''}
        description={modal?.description || ''}
        details={modal?.details}
        confirmLabel={modal?.mode === 'confirm' ? modal.confirmLabel : tCommon('okGotIt')}
        inputLabel={modal?.mode === 'confirm' ? modal.inputLabel : undefined}
        inputPlaceholder={modal?.mode === 'confirm' ? modal.inputPlaceholder : undefined}
        inputRequired={modal?.mode === 'confirm' ? modal.inputRequired : false}
        inputMultiline={modal?.mode === 'confirm' ? modal.inputMultiline : false}
        busy={modalBusy}
        onConfirm={modal?.mode === 'confirm' ? runConfirmedModal : undefined}
        onClose={() => {
          if (!modalBusy) setModal(null);
        }}
      />
    </div>
  );
}
