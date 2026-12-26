'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import {
  Activity,
  ArrowUpRight,
  Briefcase,
  ClipboardCheck,
  FileText,
  Mail,
  Server,
  Settings,
} from 'lucide-react';
import { queryKeys } from '../../lib/queryKeys.ts';
import type {
  CentralAccountConfig,
  DashboardOverview,
  DashboardSectionId,
  FundConfig,
  HalalProject,
  LoanRequest,
  MonthlyContributionRateEntry,
  PublicUser,
} from '../../types/cooperative.ts';
import { api } from '../../utils/api.ts';
import { subscribeRealtimeEvents } from '../../utils/realtimeClient.ts';
import {
  computeContributionRateReviewStatus,
  isValidYearMonth,
  normalizeContributionScheduleEntries,
  resolveContributionReviewIntervalMonths,
  resolveMonthlyContributionTarget,
  shiftYearMonth,
} from '../../utils/contributionSchedule.ts';
import {
  formatBillingMonth,
  formatDateTime,
  formatMoney,
  formatShortDate,
  getDhakaCurrentYearMonth,
} from '../../utils/format.ts';
import type { WorkspaceSessionInfo } from '../../utils/googleWorkspace.ts';
import {
  areCentralAccountsEqual,
  formatCentralAccountSummary,
  sanitizeCentralAccountConfig,
} from '../../utils/centralAccount.ts';
import {
  DEFAULT_PROJECT_START_DATE,
  isValidIsoDateYmd,
  resolveProjectStartDate,
} from '../../utils/projectDates.ts';
import { ActionModal, type ActionModalDetailItem } from '../forms/ActionModal.tsx';
import { AdminEmailQueueView } from './AdminEmailQueueView.tsx';
import { AdminEmailTemplatesEditor } from './AdminEmailTemplatesEditor.tsx';
import { HalalProjectsView } from '../loans/HalalProjectsView.tsx';
import { useToast } from '../layout/ToastProvider.tsx';
import { CharterExportsTab } from './site-settings/CharterExportsTab.tsx';
import { IntegrationsHealthTab } from './site-settings/IntegrationsHealthTab.tsx';
import { PolicySettingsTab } from './site-settings/PolicySettingsTab.tsx';
import {
  settingsGlassCardBase,
  type PolicyAnchorId,
  type SettingsModalState,
  type SettingsTabId,
} from './site-settings/types.ts';

export type { SettingsTabId };

interface AdminSiteSettingsViewProps {
  overview: DashboardOverview | null;
  config: FundConfig | null;
  user: PublicUser;
  loans?: LoanRequest[];
  projects: HalalProject[];
  loading: boolean;
  workspace: WorkspaceSessionInfo;
  connectingGoogle: boolean;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onNavigateSection?: (section: DashboardSectionId) => void;
  requestedTab?: { tab: SettingsTabId; focus?: 'monthly-contribution'; key: number } | null;
}

export function AdminSiteSettingsView({
  overview,
  config,
  user,
  projects,
  loading,
  workspace,
  connectingGoogle,
  onConnectGoogle,
  onDisconnectGoogle,
  onRefresh,
  onNavigateSection,
  requestedTab,
}: AdminSiteSettingsViewProps) {
  const t = useTranslations('Admin.siteSettings');
  const tCommon = useTranslations('Common');
  const toast = useToast();
  const isAdmin = user.role === 'admin';
  const ccy = config?.currency || 'BDT';

  const [activeTab, setActiveTab] = useState<SettingsTabId>('policy');
  const [activePolicyAnchor, setActivePolicyAnchor] = useState<PolicyAnchorId>('identity');
  const identityGroupRef = useRef<HTMLElement | null>(null);
  const monthlyGroupRef = useRef<HTMLElement | null>(null);
  const lendingGroupRef = useRef<HTMLElement | null>(null);
  const centralGroupRef = useRef<HTMLElement | null>(null);
  const monthlyRateInputRef = useRef<HTMLInputElement | null>(null);

  const scrollToPolicyAnchor = useCallback((anchor: PolicyAnchorId) => {
    setActivePolicyAnchor(anchor);
    setActiveTab('policy');
    const refMap = {
      identity: identityGroupRef,
      contributions: monthlyGroupRef,
      lending: lendingGroupRef,
      central: centralGroupRef,
    };
    window.setTimeout(() => {
      refMap[anchor].current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  }, []);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab === 'faqs' ? 'charter' : requestedTab.tab);
      if (requestedTab.tab === 'policy' && requestedTab.focus === 'monthly-contribution') {
        setActivePolicyAnchor('contributions');
        const timer = window.setTimeout(() => {
          monthlyGroupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          monthlyRateInputRef.current?.focus();
        }, 120);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [requestedTab]);

  // Policy form state
  const [fundName, setFundName] = useState(config?.fundName || t('defaultFundName'));
  const [currency, setCurrency] = useState<FundConfig['currency']>(config?.currency || 'BDT');
  const [projectStartDate, setProjectStartDate] = useState(
    config?.projectStartDate || DEFAULT_PROJECT_START_DATE
  );
  const [maturityDate, setMaturityDate] = useState(config?.maturityDate || '2036-12-31');
  const [membershipIntakeDeadline, setMembershipIntakeDeadline] = useState(
    config?.membershipIntakeDeadline || '2027-07-31'
  );
  const currentMonthYm = useMemo(() => getDhakaCurrentYearMonth().monthKey, []);
  const nextMonthYm = useMemo(() => shiftYearMonth(currentMonthYm, 1), [currentMonthYm]);
  const [monthlyContributionAmount, setMonthlyContributionAmount] = useState(
    String(config?.monthlyContributionAmount ?? 3000)
  );
  const [monthlyContributionEffectiveMonth, setMonthlyContributionEffectiveMonth] = useState(
    () => getDhakaCurrentYearMonth().monthKey
  );
  const [monthlyContributionSchedule, setMonthlyContributionSchedule] = useState<
    MonthlyContributionRateEntry[]
  >(() => normalizeContributionScheduleEntries(config?.monthlyContributionSchedule));
  const [contributionReviewIntervalMonths, setContributionReviewIntervalMonths] = useState(
    String(resolveContributionReviewIntervalMonths(config))
  );
  const [reviewDecisionMode, setReviewDecisionMode] = useState<'kept' | 'changed'>('kept');
  const [reviewDraftAmount, setReviewDraftAmount] = useState(
    String(config?.monthlyContributionAmount ?? 3000)
  );
  const [reviewDraftEffectiveMonth, setReviewDraftEffectiveMonth] = useState(
    () => getDhakaCurrentYearMonth().monthKey
  );
  const [reviewDraftNote, setReviewDraftNote] = useState('');
  const [reviewNotifyMembers, setReviewNotifyMembers] = useState(true);
  const [maxLoanAmount, setMaxLoanAmount] = useState(String(config?.maxLoanAmount ?? 50000));
  const [maxInstallmentMonths, setMaxInstallmentMonths] = useState(
    String(config?.maxInstallmentMonths ?? 10)
  );
  const [loanSavingsCapPct, setLoanSavingsCapPct] = useState(
    String(config?.loanSavingsCapPct ?? 75)
  );
  const [maxMembersCap, setMaxMembersCap] = useState(String(config?.maxMembersCap ?? 20));
  const [monthlyDueDay, setMonthlyDueDay] = useState(String(config?.monthlyDueDay ?? 10));
  const [registrationFeeAmount, setRegistrationFeeAmount] = useState(
    String(config?.registrationFeeAmount ?? 200)
  );
  const [voteThresholdNumerator, setVoteThresholdNumerator] = useState(
    String(config?.voteThresholdNumerator ?? 3)
  );
  const [voteThresholdDenominator, setVoteThresholdDenominator] = useState(
    String(config?.voteThresholdDenominator ?? 4)
  );
  const [monthlyReportAutoEmail, setMonthlyReportAutoEmail] = useState<boolean>(
    config?.monthlyReportAutoEmail ?? true
  );
  const [halalThesis, setHalalThesis] = useState(config?.halalInvestmentThesis || '');
  const [centralAccountDraft, setCentralAccountDraft] = useState<CentralAccountConfig>(() => ({
    channel: config?.centralAccount?.channel || 'bank',
    bankOrProvider: config?.centralAccount?.bankOrProvider || '',
    accountName: config?.centralAccount?.accountName || '',
    accountNumber: config?.centralAccount?.accountNumber || '',
    branch: config?.centralAccount?.branch || '',
    routingNumber: config?.centralAccount?.routingNumber || '',
    instructions: config?.centralAccount?.instructions || '',
  }));

  // Charter & Compliance state
  const [constitutionTitle, setConstitutionTitle] = useState(() => t('defaultConstitutionTitle'));
  const [constitutionBusy, setConstitutionBusy] = useState(false);
  const [showConstitutionPreview, setShowConstitutionPreview] = useState(false);
  const constitutionFileInputRef = useRef<HTMLInputElement>(null);
  const [rewritingThesis, setRewritingThesis] = useState(false);
  const [reportMonth, setReportMonth] = useState(() => getDhakaCurrentYearMonth().monthKey);

  const queryClient = useQueryClient();

  const systemStatusQuery = useQuery({
    queryKey: queryKeys.admin.systemStatus(),
    queryFn: () => api.getAdminSystemStatus(),
    enabled: isAdmin,
    staleTime: 30_000,
  });
  const systemStatus = systemStatusQuery.data ?? null;
  const loadingStatus = systemStatusQuery.isFetching;

  const [syncingMedia, setSyncingMedia] = useState(false);
  const [modal, setModal] = useState<SettingsModalState | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const tRef = useRef(t);
  tRef.current = t;

  const syncFormFromConfig = useCallback((cfg: FundConfig) => {
    const activeYm = getDhakaCurrentYearMonth().monthKey;
    const resolvedCurrentRate = resolveMonthlyContributionTarget(cfg, activeYm);
    setFundName(cfg.fundName || tRef.current('defaultFundName'));
    setCurrency(cfg.currency);
    setProjectStartDate(resolveProjectStartDate(cfg));
    setMaturityDate(cfg.maturityDate);
    setMembershipIntakeDeadline(cfg.membershipIntakeDeadline || '2027-07-31');
    setMonthlyContributionAmount(String(resolvedCurrentRate));
    setMonthlyContributionEffectiveMonth(activeYm);
    setMonthlyContributionSchedule(
      normalizeContributionScheduleEntries(cfg.monthlyContributionSchedule)
    );
    setContributionReviewIntervalMonths(String(resolveContributionReviewIntervalMonths(cfg)));
    setReviewDraftAmount(String(resolvedCurrentRate));
    setReviewDraftEffectiveMonth(activeYm);
    setMaxLoanAmount(String(cfg.maxLoanAmount));
    setMaxInstallmentMonths(String(cfg.maxInstallmentMonths));
    setLoanSavingsCapPct(String(cfg.loanSavingsCapPct ?? 75));
    setMaxMembersCap(String(cfg.maxMembersCap ?? 20));
    setMonthlyDueDay(String(cfg.monthlyDueDay ?? 10));
    setRegistrationFeeAmount(String(cfg.registrationFeeAmount ?? 200));
    setVoteThresholdNumerator(String(cfg.voteThresholdNumerator ?? 3));
    setVoteThresholdDenominator(String(cfg.voteThresholdDenominator ?? 4));
    setMonthlyReportAutoEmail(cfg.monthlyReportAutoEmail ?? true);
    setHalalThesis(cfg.halalInvestmentThesis);
    setCentralAccountDraft({
      channel: cfg.centralAccount?.channel || 'bank',
      bankOrProvider: cfg.centralAccount?.bankOrProvider || '',
      accountName: cfg.centralAccount?.accountName || '',
      accountNumber: cfg.centralAccount?.accountNumber || '',
      branch: cfg.centralAccount?.branch || '',
      routingNumber: cfg.centralAccount?.routingNumber || '',
      instructions: cfg.centralAccount?.instructions || '',
    });
  }, []);

  useEffect(() => {
    if (config) syncFormFromConfig(config);
  }, [config, syncFormFromConfig]);

  const fetchSystemStatus = useCallback(async () => {
    if (!isAdmin) return;
    await systemStatusQuery.refetch();
  }, [isAdmin, systemStatusQuery]);

  const handleSyncMedia = useCallback(async () => {
    if (!isAdmin || syncingMedia) return;
    setSyncingMedia(true);
    try {
      const report = await api.syncImageKitMedia({ purgeOrphans: false });
      await Promise.all([systemStatusQuery.refetch(), onRefresh()]);
      const details: ActionModalDetailItem[] = [
        { label: t('mediaSyncDetailStatus'), value: report.imageKitStatus.toUpperCase() },
        {
          label: t('mediaSyncDetailRefs'),
          value: t('mediaSyncDetailRefsValue', {
            total: report.totalReferences,
            imagekit: report.imagekitReferences,
            local: report.localVaultReferences,
            imgbb: report.imgbbReferences,
          }),
        },
        { label: t('mediaSyncDetailMigrated'), value: String(report.migratedLocalCount) },
        { label: t('mediaSyncDetailPhotoDrift'), value: String(report.repairedPhotoDriftCount) },
        { label: t('mediaSyncDetailRemoteFiles'), value: String(report.imagekitFilesCount) },
        { label: t('mediaSyncDetailOrphans'), value: String(report.orphanedFilesCount) },
      ];
      if (report.missingLocalCount > 0) {
        details.push({
          label: t('mediaSyncDetailMissingLocal'),
          value: String(report.missingLocalCount),
        });
      }

      if (report.orphanedFilesCount > 0 && report.imageKitStatus === 'connected') {
        setModal({
          mode: 'confirm',
          tone: 'amber',
          title: t('mediaSyncReportTitle'),
          description: t('mediaSyncOrphansConfirmDesc', { orphans: report.orphanedFilesCount }),
          details,
          confirmLabel: t('mediaSyncPurgeOrphansBtn', { count: report.orphanedFilesCount }),
          run: async () => {
            const purgeReport = await api.syncImageKitMedia({ purgeOrphans: true });
            await Promise.all([systemStatusQuery.refetch(), onRefresh()]);
            toast.success(t('mediaSyncToastSuccess'));
            setModal({
              mode: 'notice',
              tone: 'emerald',
              title: t('mediaSyncReportTitle'),
              description: t('mediaSyncReportDesc'),
              details: [
                {
                  label: t('mediaSyncDetailStatus'),
                  value: purgeReport.imageKitStatus.toUpperCase(),
                },
                {
                  label: t('mediaSyncDetailRefs'),
                  value: t('mediaSyncDetailRefsValue', {
                    total: purgeReport.totalReferences,
                    imagekit: purgeReport.imagekitReferences,
                    local: purgeReport.localVaultReferences,
                    imgbb: purgeReport.imgbbReferences,
                  }),
                },
                {
                  label: t('mediaSyncDetailMigrated'),
                  value: String(purgeReport.migratedLocalCount),
                },
                {
                  label: t('mediaSyncDetailPhotoDrift'),
                  value: String(purgeReport.repairedPhotoDriftCount),
                },
                {
                  label: t('mediaSyncDetailRemoteFiles'),
                  value: String(purgeReport.imagekitFilesCount),
                },
                {
                  label: t('mediaSyncDetailPurged'),
                  value: String(purgeReport.purgedOrphansCount),
                },
                {
                  label: t('mediaSyncDetailOrphans'),
                  value: String(purgeReport.orphanedFilesCount),
                },
              ],
            });
          },
        });
      } else {
        toast.success(t('mediaSyncToastSuccess'));
        setModal({
          mode: 'notice',
          tone: report.imageKitStatus === 'connected' ? 'emerald' : 'amber',
          title: t('mediaSyncReportTitle'),
          description: report.imageKitError || t('mediaSyncReportDesc'),
          details,
        });
      }
    } catch (err) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('actionFailed'),
        description: err instanceof Error ? err.message : t('unexpectedError'),
      });
    } finally {
      setSyncingMedia(false);
    }
  }, [isAdmin, onRefresh, syncingMedia, systemStatusQuery, t, toast]);

  useEffect(() => {
    if (!isAdmin) return;
    const handleSync = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.systemStatus() });
    };
    window.addEventListener('amanah:refresh', handleSync);
    const unsubscribe = subscribeRealtimeEvents({
      'config:updated': handleSync,
      'members:updated': handleSync,
    });
    return () => {
      window.removeEventListener('amanah:refresh', handleSync);
      unsubscribe();
    };
  }, [isAdmin, queryClient]);

  const savedScheduleNormalized = useMemo(
    () => normalizeContributionScheduleEntries(config?.monthlyContributionSchedule),
    [config?.monthlyContributionSchedule]
  );

  const isDirty = useMemo(() => {
    if (!config) return false;
    const savedActiveRate = resolveMonthlyContributionTarget(config, currentMonthYm);
    const scheduleChanged =
      JSON.stringify(monthlyContributionSchedule) !== JSON.stringify(savedScheduleNormalized);
    return (
      fundName.trim() !== (config.fundName || '').trim() ||
      currency !== config.currency ||
      projectStartDate !== resolveProjectStartDate(config) ||
      maturityDate !== config.maturityDate ||
      membershipIntakeDeadline !== (config.membershipIntakeDeadline || '2027-07-31') ||
      Number(monthlyContributionAmount) !== savedActiveRate ||
      scheduleChanged ||
      Number(contributionReviewIntervalMonths) !==
        resolveContributionReviewIntervalMonths(config) ||
      Number(maxLoanAmount) !== config.maxLoanAmount ||
      Number(maxInstallmentMonths) !== config.maxInstallmentMonths ||
      Number(loanSavingsCapPct) !== (config.loanSavingsCapPct ?? 75) ||
      Number(maxMembersCap) !== (config.maxMembersCap ?? 20) ||
      Number(monthlyDueDay) !== (config.monthlyDueDay ?? 10) ||
      Number(registrationFeeAmount) !== (config.registrationFeeAmount ?? 200) ||
      Number(voteThresholdNumerator) !== (config.voteThresholdNumerator ?? 3) ||
      Number(voteThresholdDenominator) !== (config.voteThresholdDenominator ?? 4) ||
      monthlyReportAutoEmail !== (config.monthlyReportAutoEmail ?? true) ||
      halalThesis.trim() !== (config.halalInvestmentThesis || '').trim() ||
      !areCentralAccountsEqual(centralAccountDraft, config.centralAccount)
    );
  }, [
    config,
    currentMonthYm,
    fundName,
    currency,
    projectStartDate,
    maturityDate,
    membershipIntakeDeadline,
    monthlyContributionAmount,
    monthlyContributionSchedule,
    savedScheduleNormalized,
    contributionReviewIntervalMonths,
    maxLoanAmount,
    maxInstallmentMonths,
    loanSavingsCapPct,
    maxMembersCap,
    monthlyDueDay,
    registrationFeeAmount,
    voteThresholdNumerator,
    voteThresholdDenominator,
    monthlyReportAutoEmail,
    halalThesis,
    centralAccountDraft,
  ]);

  const activeMembersCount =
    overview?.treasury.activeMembersCount ?? systemStatus?.totals.activeMembers ?? 0;
  const previewQuorumNum = Math.max(
    1,
    Math.min(10, Math.floor(Number(voteThresholdNumerator) || 3))
  );
  const previewQuorumDen = Math.max(
    previewQuorumNum,
    Math.min(10, Math.floor(Number(voteThresholdDenominator) || 4))
  );
  const previewRequiredVotes =
    activeMembersCount > 0
      ? Math.max(1, Math.ceil((activeMembersCount * previewQuorumNum) / previewQuorumDen))
      : 1;

  async function runConfirmedModal() {
    if (!modal || modal.mode !== 'confirm') return;
    setModalBusy(true);
    try {
      await modal.run();
    } catch (err) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('actionFailed'),
        description: err instanceof Error ? err.message : t('unexpectedError'),
      });
    } finally {
      setModalBusy(false);
    }
  }

  function handleSavePolicy(e: FormEvent) {
    e.preventDefault();
    const quorumNum = Math.floor(Number(voteThresholdNumerator));
    const quorumDen = Math.floor(Number(voteThresholdDenominator));

    if (
      !Number.isInteger(quorumNum) ||
      !Number.isInteger(quorumDen) ||
      quorumNum < 1 ||
      quorumDen < 1 ||
      quorumNum > quorumDen ||
      quorumDen > 10
    ) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('invalidQuorumTitle'),
        description: t('invalidQuorumDesc'),
      });
      return;
    }

    if (
      !isValidIsoDateYmd(projectStartDate) ||
      !isValidIsoDateYmd(maturityDate) ||
      projectStartDate > maturityDate
    ) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('invalidProjectStartTitle'),
        description: t('invalidProjectStartDesc'),
      });
      return;
    }

    const nextMonthlyNum = Number(monthlyContributionAmount);
    if (!Number.isFinite(nextMonthlyNum) || nextMonthlyNum < 100) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('invalidMonthlyRateTitle'),
        description: t('invalidMonthlyRateDesc'),
      });
      return;
    }

    const reviewIntervalNum = Math.floor(Number(contributionReviewIntervalMonths));
    if (!Number.isInteger(reviewIntervalNum) || reviewIntervalNum < 1 || reviewIntervalNum > 24) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('invalidReviewIntervalTitle'),
        description: t('invalidReviewIntervalDesc'),
      });
      return;
    }

    const effectiveYmClean = isValidYearMonth(monthlyContributionEffectiveMonth)
      ? monthlyContributionEffectiveMonth.trim()
      : currentMonthYm;
    const savedRateAtCurrent = config
      ? resolveMonthlyContributionTarget(config, currentMonthYm)
      : 3000;
    const rateWasEdited = nextMonthlyNum !== savedRateAtCurrent;

    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('confirmPolicyTitle'),
      description: t('confirmPolicyDesc'),
      details: [
        { label: t('detailCoopName'), value: fundName.trim() },
        {
          label: t('detailCurrencyTarget'),
          value: rateWasEdited
            ? `${monthlyContributionAmount} ${currency} (${t('effectiveFromBadge', {
                month: formatBillingMonth(effectiveYmClean),
              })})`
            : `${monthlyContributionAmount} ${currency}`,
        },
        ...(rateWasEdited
          ? [
              {
                label: t('detailHistoricalProtection'),
                value: t('historicalProtectionDetail', {
                  month: formatBillingMonth(effectiveYmClean),
                }),
              },
            ]
          : []),
        {
          label: t('detailMaxLoanCap'),
          value: t('maxLoanMonthsValue', {
            amount: maxLoanAmount,
            currency,
            months: maxInstallmentMonths,
          }),
        },
        {
          label: t('detailQuorumRule'),
          value: t('quorumMembersValue', {
            num: quorumNum,
            den: quorumDen,
            req: previewRequiredVotes,
            total: Math.max(1, activeMembersCount),
          }),
        },
        { label: t('detailProjectStartDate'), value: formatShortDate(projectStartDate) },
        {
          label: t('detailIntakeMaturity'),
          value: `${formatShortDate(membershipIntakeDeadline)} → ${formatShortDate(maturityDate)}`,
        },
        {
          label: t('detailMonthlyAutoEmail'),
          value: monthlyReportAutoEmail ? t('enabled') : t('disabled'),
        },
        {
          label: t('detailCentralAccount'),
          value:
            formatCentralAccountSummary(sanitizeCentralAccountConfig(centralAccountDraft)) ||
            t('centralAccountNotSetBadge'),
        },
      ],
      confirmLabel: t('confirmSavePolicyBtn'),
      run: async () => {
        const sanitizedCentral = sanitizeCentralAccountConfig(centralAccountDraft);
        await api.updateConfig({
          fundName,
          currency,
          projectStartDate,
          maturityDate,
          membershipIntakeDeadline,
          monthlyContributionAmount: nextMonthlyNum,
          ...(rateWasEdited ? { monthlyContributionEffectiveMonth: effectiveYmClean } : {}),
          monthlyContributionSchedule,
          contributionReviewIntervalMonths: reviewIntervalNum,
          maxLoanAmount: Number(maxLoanAmount),
          maxInstallmentMonths: Number(maxInstallmentMonths),
          loanSavingsCapPct: Number(loanSavingsCapPct),
          maxMembersCap: Number(maxMembersCap),
          monthlyDueDay: Number(monthlyDueDay),
          registrationFeeAmount: Number(registrationFeeAmount),
          voteThresholdNumerator: quorumNum,
          voteThresholdDenominator: quorumDen,
          monthlyReportAutoEmail,
          halalInvestmentThesis: halalThesis,
          centralAccount: sanitizedCentral ?? null,
        });
        setModal(null);
        await Promise.all([onRefresh(), fetchSystemStatus()]);
        toast.success(
          t('policySavedTitle'),
          t('policySavedDesc', {
            name: fundName.trim(),
            num: quorumNum,
            den: quorumDen,
          })
        );
      },
    });
  }

  const rateReviewStatus = useMemo(
    () => computeContributionRateReviewStatus(config),
    [config]
  );

  function handleRecordRateReview() {
    const activeRate = rateReviewStatus.currentMonthlyRate;
    const effYmClean = isValidYearMonth(reviewDraftEffectiveMonth)
      ? reviewDraftEffectiveMonth.trim()
      : currentMonthYm;
    const targetCycleMonth = rateReviewStatus.activeCycleMonth;
    const cleanNote = reviewDraftNote.trim() || undefined;

    if (reviewDecisionMode === 'changed') {
      const nextAmt = Number(reviewDraftAmount);
      if (!Number.isFinite(nextAmt) || nextAmt < 100 || nextAmt > 10_000_000) {
        setModal({
          mode: 'notice',
          tone: 'red',
          title: t('invalidMonthlyRateTitle'),
          description: t('invalidMonthlyRateDesc'),
        });
        return;
      }
      const baselineAtEffective = config
        ? resolveMonthlyContributionTarget(config, effYmClean)
        : activeRate;
      if (Math.round(nextAmt * 100) / 100 === baselineAtEffective) {
        setModal({
          mode: 'notice',
          tone: 'amber',
          title: t('rateReviewSameAmountTitle'),
          description: t('rateReviewSameAmountDesc'),
        });
        return;
      }

      setModal({
        mode: 'confirm',
        tone: 'emerald',
        title: t('rateReviewConfirmChangeTitle', {
          month: formatBillingMonth(targetCycleMonth),
        }),
        description: t('rateReviewConfirmChangeDesc', {
          from: formatMoney(activeRate, ccy),
          to: formatMoney(nextAmt, ccy),
          effectiveMonth: formatBillingMonth(effYmClean),
        }),
        details: [
          {
            label: t('rateReviewDetailCycle'),
            value: `${formatBillingMonth(rateReviewStatus.periodStartMonth)} – ${formatBillingMonth(rateReviewStatus.periodEndMonth)}`,
          },
          {
            label: t('rateReviewDetailDecision'),
            value: t('rateReviewOutcomeChangedValue', {
              from: formatMoney(activeRate, ccy),
              to: formatMoney(nextAmt, ccy),
            }),
          },
          { label: t('labelEffectiveFromMonth'), value: formatBillingMonth(effYmClean) },
          {
            label: t('detailHistoricalProtection'),
            value: t('historicalProtectionDetail', {
              month: formatBillingMonth(effYmClean),
            }),
          },
          {
            label: t('rateReviewDetailNotify'),
            value: reviewNotifyMembers ? t('enabled') : t('disabled'),
          },
        ],
        confirmLabel: t('rateReviewConfirmBtn'),
        run: async () => {
          await api.recordContributionRateReview({
            decision: 'changed',
            cycleMonth: targetCycleMonth,
            newAmount: nextAmt,
            effectiveFromMonth: effYmClean,
            note: cleanNote,
            notifyMembers: reviewNotifyMembers,
          });
          setReviewDraftNote('');
          setModal(null);
          await Promise.all([onRefresh(), fetchSystemStatus()]);
          toast.success(
            t('rateReviewRecordedTitle'),
            t('rateReviewRecordedChangedDesc', {
              month: formatBillingMonth(targetCycleMonth),
              amount: formatMoney(nextAmt, ccy),
              effectiveMonth: formatBillingMonth(effYmClean),
            })
          );
        },
      });
      return;
    }

    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('rateReviewConfirmKeepTitle', {
        month: formatBillingMonth(targetCycleMonth),
      }),
      description: t('rateReviewConfirmKeepDesc', {
        amount: formatMoney(activeRate, ccy),
      }),
      details: [
        {
          label: t('rateReviewDetailCycle'),
          value: `${formatBillingMonth(rateReviewStatus.periodStartMonth)} – ${formatBillingMonth(rateReviewStatus.periodEndMonth)}`,
        },
        {
          label: t('rateReviewDetailDecision'),
          value: t('rateReviewOutcomeKeptValue', {
            amount: formatMoney(activeRate, ccy),
          }),
        },
        {
          label: t('rateReviewDetailNext'),
          value: formatBillingMonth(
            shiftYearMonth(targetCycleMonth, rateReviewStatus.intervalMonths)
          ),
        },
        {
          label: t('rateReviewDetailNotify'),
          value: reviewNotifyMembers ? t('enabled') : t('disabled'),
        },
      ],
      confirmLabel: t('rateReviewConfirmBtn'),
      run: async () => {
        await api.recordContributionRateReview({
          decision: 'kept',
          cycleMonth: targetCycleMonth,
          note: cleanNote,
          notifyMembers: reviewNotifyMembers,
        });
        setReviewDraftNote('');
        setModal(null);
        await Promise.all([onRefresh(), fetchSystemStatus()]);
        toast.success(
          t('rateReviewRecordedTitle'),
          t('rateReviewRecordedKeptDesc', {
            month: formatBillingMonth(targetCycleMonth),
            amount: formatMoney(activeRate, ccy),
          })
        );
      },
    });
  }

  function downloadCsvReport(type: 'contributions' | 'loans' | 'members' | 'audit') {
    window.location.assign(api.getCsvReportExportUrl(type));
  }

  function handleDownloadMonthlyPdf() {
    window.location.assign(api.getMonthlyPdfDownloadUrl(reportMonth));
  }

  function handleConfirmEmailMonthlyPdf() {
    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: t('confirmEmailPdfTitle', { month: reportMonth }),
      description: t('confirmEmailPdfDesc'),
      details: [
        { label: t('detailBillingMonth'), value: reportMonth },
        {
          label: t('detailActiveRecipients'),
          value: t('memberCount', { count: activeMembersCount }),
        },
        {
          label: t('detailSmtpStatus'),
          value: systemStatus?.smtp.configured
            ? t('smtpReady', { host: systemStatus.smtp.host || '' })
            : t('smtpNotConfigured'),
        },
      ],
      confirmLabel: t('confirmSendEmailPdfBtn'),
      run: async () => {
        const res = await api.emailMonthlyPdfSummary(reportMonth);
        await Promise.all([onRefresh(), fetchSystemStatus()]);
        setModal({
          mode: 'notice',
          tone: res.ok ? 'emerald' : res.skipped ? 'amber' : 'red',
          title: res.ok
            ? t('pdfDispatchedTitle')
            : res.skipped
              ? t('pdfSkippedTitle')
              : t('pdfPartialTitle'),
          description: res.ok
            ? t('pdfDispatchedDesc', {
                month: reportMonth,
                sent: res.sentCount,
                total: res.totalRecipients ?? res.totalMembers,
              })
            : res.reason ||
              t('pdfPartialDesc', {
                sent: res.sentCount,
                failed: res.failedCount,
              }),
        });
      },
    });
  }

  function handleConfirmSendReminders() {
    setModal({
      mode: 'confirm',
      tone: 'amber',
      title: t('confirmRemindersTitle', { month: reportMonth }),
      description: t('confirmRemindersDesc'),
      details: [
        { label: t('detailTargetMonth'), value: reportMonth },
        {
          label: t('detailDueDayRule'),
          value: t('dueDayRuleValue', { day: config?.monthlyDueDay ?? 10 }),
        },
      ],
      confirmLabel: t('confirmRemindersBtn'),
      run: async () => {
        const res = await api.sendReminders(reportMonth);
        setModal(null);
        await onRefresh();
        toast.success(
          t('remindersDoneTitle'),
          res.createdCount > 0
            ? t('remindersCreatedDesc', { count: res.createdCount, month: reportMonth })
            : t('remindersUpToDateDesc', { month: reportMonth })
        );
      },
    });
  }

  function handleConstitutionFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('invalidFileTypeTitle'),
        description: t('invalidFileTypeDesc'),
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setModal({
        mode: 'notice',
        tone: 'red',
        title: t('fileTooLargeTitle'),
        description: t('fileTooLargeDesc'),
      });
      return;
    }

    const sizeLabel =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;

    setModal({
      mode: 'confirm',
      tone: 'emerald',
      title: config?.constitutionPdfUrl
        ? t('confirmReplaceConstitution')
        : t('confirmPublishConstitution'),
      description: t('confirmConstitutionDesc'),
      details: [
        { label: t('detailSelectedFile'), value: file.name },
        { label: t('detailFileSize'), value: sizeLabel },
        { label: t('detailSemanticTitle'), value: constitutionTitle.trim() || file.name },
      ],
      confirmLabel: t('confirmUploadPdfBtn'),
      run: async () => {
        setConstitutionBusy(true);
        try {
          const uploaded = await api.uploadConstitutionPdf(
            file,
            constitutionTitle.trim() || file.name
          );
          setModal(null);
          await Promise.all([
            onRefresh(),
            queryClient.invalidateQueries({ queryKey: queryKeys.public.constitution() }),
          ]);
          toast.success(
            t('constitutionPublishedTitle'),
            t('constitutionPublishedDesc', {
              name: uploaded.constitutionPdfName || '',
              provider: uploaded.provider,
            })
          );
        } finally {
          setConstitutionBusy(false);
        }
      },
    });
  }

  function confirmRemoveConstitutionPdf() {
    if (!config?.constitutionPdfUrl) return;
    setModal({
      mode: 'confirm',
      tone: 'red',
      title: t('confirmRemoveConstitutionTitle'),
      description: t('confirmRemoveConstitutionDesc'),
      details: [
        {
          label: t('detailCurrentFile'),
          value: config.constitutionPdfName || 'Cooperative-Constitution.pdf',
        },
      ],
      confirmLabel: t('confirmRemoveConstitutionBtn'),
      run: async () => {
        setConstitutionBusy(true);
        try {
          await api.removeConstitutionPdf();
          setShowConstitutionPreview(false);
          setModal(null);
          await Promise.all([
            onRefresh(),
            queryClient.invalidateQueries({ queryKey: queryKeys.public.constitution() }),
          ]);
          toast.warning(t('constitutionRemovedTitle'), t('constitutionRemovedDesc'));
        } finally {
          setConstitutionBusy(false);
        }
      },
    });
  }

  const queueAttentionCount =
    (systemStatus?.smtp.queueStats.pending ?? 0) +
    (systemStatus?.smtp.queueStats.retrying ?? 0) +
    (systemStatus?.smtp.queueStats.failed ?? 0);

  const tabs: Array<{
    id: SettingsTabId;
    label: string;
    Icon: typeof Settings;
    badge?: string | number;
    isUnsaved?: boolean;
    activeClass: string;
    anchorDotClass: string;
  }> = [
    {
      id: 'policy',
      label: t('tabs.policy'),
      Icon: Settings,
      badge: isDirty ? t('unsavedBadge') : undefined,
      isUnsaved: isDirty,
      activeClass:
        'bg-emerald-600 dark:bg-[#00684A] text-white border-emerald-600 dark:border-[#00ED64]/35 shadow-sm shadow-emerald-700/20',
      anchorDotClass: 'text-emerald-700 dark:text-[#00ED64]',
    },
    {
      id: 'charter',
      label: t('tabs.charter'),
      Icon: FileText,
      activeClass:
        'bg-teal-600 dark:bg-teal-700 text-white border-teal-600 dark:border-teal-400/35 shadow-sm shadow-teal-700/20',
      anchorDotClass: 'text-teal-700 dark:text-teal-400',
    },
    {
      id: 'email',
      label: t('tabs.email'),
      Icon: Mail,
      badge: queueAttentionCount > 0 ? queueAttentionCount : undefined,
      activeClass:
        'bg-sky-600 dark:bg-sky-700 text-white border-sky-600 dark:border-sky-400/35 shadow-sm shadow-sky-700/20',
      anchorDotClass: 'text-sky-700 dark:text-sky-400',
    },
    {
      id: 'integrations',
      label: t('tabs.integrations'),
      Icon: Server,
      activeClass:
        'bg-violet-600 dark:bg-violet-700 text-white border-violet-600 dark:border-violet-400/35 shadow-sm shadow-violet-700/20',
      anchorDotClass: 'text-violet-700 dark:text-violet-400',
    },
    {
      id: 'ventures',
      label: t('tabs.ventures'),
      Icon: Briefcase,
      badge: projects.length > 0 ? projects.length : undefined,
      activeClass:
        'bg-amber-600 dark:bg-amber-700 text-white border-amber-600 dark:border-amber-400/35 shadow-sm shadow-amber-700/20',
      anchorDotClass: 'text-amber-700 dark:text-amber-400',
    },
  ];

  const policyAnchors: Array<{ id: PolicyAnchorId; label: string; activeCls: string }> = [
    {
      id: 'identity',
      label: t('group1Title'),
      activeCls:
        'bg-emerald-100/80 dark:bg-[#023430]/80 text-emerald-900 dark:text-[#00ED64] font-semibold',
    },
    {
      id: 'contributions',
      label: t('group2Title'),
      activeCls:
        'bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 font-semibold',
    },
    {
      id: 'lending',
      label: t('group3Title'),
      activeCls:
        'bg-sky-100/80 dark:bg-sky-950/50 text-sky-900 dark:text-sky-300 font-semibold',
    },
    {
      id: 'central',
      label: t('centralAccountGroupTitle'),
      activeCls:
        'bg-teal-100/80 dark:bg-teal-950/50 text-teal-900 dark:text-teal-300 font-semibold',
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4 sm:space-y-5 pb-6"
    >
      {/* Tinted Hero Context Banner */}
      <header
        className={`${settingsGlassCardBase} amanah-card-emerald p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-emerald-100/90 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
            <Settings className="w-5 h-5 text-emerald-700 dark:text-[#00ED64]" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-bold text-emerald-700 dark:text-[#00ED64]">
                {t('headerEyebrow')}
              </span>
              {config?.updatedAt && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="tabular-nums truncate">
                    {t('updatedMeta', {
                      date: formatDateTime(config.updatedAt),
                      by: config.updatedBy,
                    })}
                  </span>
                </>
              )}
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {config?.fundName || t('headingFallback')}
            </h2>
          </div>
        </div>

        {onNavigateSection && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-13 sm:pl-0">
            <button
              type="button"
              onClick={() => onNavigateSection('committee-desk')}
              className="min-h-[38px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-emerald-200/80 dark:border-[#0B5340] bg-white/85 dark:bg-[#001A24]/85 hover:bg-white dark:hover:bg-[#032c38] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00ED64]" aria-hidden="true" />
              <span>{t('navGovernanceDesk')}</span>
              <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigateSection('site-activity')}
              className="min-h-[38px] sm:min-h-[36px] px-3 py-1.5 rounded-xl border border-emerald-200/80 dark:border-[#0B5340] bg-white/85 dark:bg-[#001A24]/85 hover:bg-white dark:hover:bg-[#032c38] inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shadow-2xs"
            >
              <Activity className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
              <span>{t('navSiteActivity')}</span>
              <ArrowUpRight className="w-3 h-3 opacity-60" aria-hidden="true" />
            </button>
          </div>
        )}
      </header>

      {/* Mobile / Tablet Color-Coded Scrollable Tab Strip */}
      <div className="lg:hidden flex flex-nowrap gap-2 overflow-x-auto no-scrollbar max-w-full pb-1">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? tab.activeClass
                  : 'amanah-card-slate text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <tab.Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`text-[11px] font-mono tabular-nums font-bold ${
                    active
                      ? 'text-white/90'
                      : tab.isUnsaved
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab.isUnsaved ? '•' : tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Desktop Split-Rail Console */}
      <div className="lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6 items-start">
        {/* Sticky Tinted Left Navigation Rail (Desktop) */}
        <aside
          className={`hidden lg:block sticky top-6 self-start ${settingsGlassCardBase} amanah-card-slate p-3 space-y-4`}
        >
          <nav aria-label={t('headerEyebrow')} className="space-y-1">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <div key={tab.id}>
                  <button
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`w-full px-3 py-2.5 rounded-xl border text-[13px] font-semibold inline-flex items-center justify-between gap-2 transition-all cursor-pointer text-left ${
                      active
                        ? tab.activeClass
                        : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-[#052c38] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 min-w-0">
                      <tab.Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    {tab.badge !== undefined && (
                      <span
                        className={`text-[11px] font-mono tabular-nums font-bold shrink-0 ${
                          active
                            ? 'text-white/90'
                            : tab.isUnsaved
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tab.isUnsaved ? t('unsavedBadge') : tab.badge}
                      </span>
                    )}
                  </button>

                  {tab.id === 'policy' && activeTab === 'policy' && (
                    <div className="mt-1.5 ml-3 pl-2.5 border-l border-slate-200/90 dark:border-[#163948] space-y-0.5 mb-2">
                      {policyAnchors.map((anchor) => {
                        const isCurrent = activePolicyAnchor === anchor.id;
                        return (
                          <button
                            key={anchor.id}
                            type="button"
                            onClick={() => scrollToPolicyAnchor(anchor.id)}
                            className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer truncate ${
                              isCurrent
                                ? anchor.activeCls
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-[#052c38]/50'
                            }`}
                          >
                            {anchor.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Compact Live Policy Snapshot */}
          {config && (
            <div className="pt-3.5 border-t border-slate-200/80 dark:border-[#163948] px-2 space-y-2 text-xs">
              <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {t('tabs.policy')}
              </div>
              <dl className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400 truncate">
                    {t('labelDueDay')}
                  </dt>
                  <dd className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-300 shrink-0">
                    {monthlyDueDay}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400 truncate">
                    {t('labelQuorumRatio')}
                  </dt>
                  <dd className="font-mono tabular-nums font-bold text-violet-700 dark:text-violet-300 shrink-0">
                    {previewQuorumNum}/{previewQuorumDen}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400 truncate">
                    {t('labelMaxMembers')}
                  </dt>
                  <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-[#00ED64] shrink-0">
                    {maxMembersCap}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </aside>

        {/* Main Content Column */}
        <div className="min-w-0">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            >
              {isAdmin && activeTab === 'policy' && (
                <PolicySettingsTab
                  config={config}
                  loading={loading}
                  isDirty={isDirty}
                  modalBusy={modalBusy}
                  currentMonthYm={currentMonthYm}
                  nextMonthYm={nextMonthYm}
                  activeMembersCount={activeMembersCount}
                  previewQuorumNum={previewQuorumNum}
                  previewQuorumDen={previewQuorumDen}
                  previewRequiredVotes={previewRequiredVotes}
                  identityGroupRef={identityGroupRef}
                  monthlyGroupRef={monthlyGroupRef}
                  lendingGroupRef={lendingGroupRef}
                  centralGroupRef={centralGroupRef}
                  monthlyRateInputRef={monthlyRateInputRef}
                  fundName={fundName}
                  setFundName={setFundName}
                  currency={currency}
                  setCurrency={setCurrency}
                  projectStartDate={projectStartDate}
                  setProjectStartDate={setProjectStartDate}
                  membershipIntakeDeadline={membershipIntakeDeadline}
                  setMembershipIntakeDeadline={setMembershipIntakeDeadline}
                  maturityDate={maturityDate}
                  setMaturityDate={setMaturityDate}
                  maxMembersCap={maxMembersCap}
                  setMaxMembersCap={setMaxMembersCap}
                  registrationFeeAmount={registrationFeeAmount}
                  setRegistrationFeeAmount={setRegistrationFeeAmount}
                  halalThesis={halalThesis}
                  setHalalThesis={setHalalThesis}
                  rewritingThesis={rewritingThesis}
                  setRewritingThesis={setRewritingThesis}
                  monthlyContributionAmount={monthlyContributionAmount}
                  setMonthlyContributionAmount={setMonthlyContributionAmount}
                  monthlyContributionEffectiveMonth={monthlyContributionEffectiveMonth}
                  setMonthlyContributionEffectiveMonth={setMonthlyContributionEffectiveMonth}
                  monthlyContributionSchedule={monthlyContributionSchedule}
                  setMonthlyContributionSchedule={setMonthlyContributionSchedule}
                  monthlyDueDay={monthlyDueDay}
                  setMonthlyDueDay={setMonthlyDueDay}
                  contributionReviewIntervalMonths={contributionReviewIntervalMonths}
                  setContributionReviewIntervalMonths={setContributionReviewIntervalMonths}
                  reviewDecisionMode={reviewDecisionMode}
                  setReviewDecisionMode={setReviewDecisionMode}
                  reviewDraftAmount={reviewDraftAmount}
                  setReviewDraftAmount={setReviewDraftAmount}
                  reviewDraftEffectiveMonth={reviewDraftEffectiveMonth}
                  setReviewDraftEffectiveMonth={setReviewDraftEffectiveMonth}
                  reviewDraftNote={reviewDraftNote}
                  setReviewDraftNote={setReviewDraftNote}
                  reviewNotifyMembers={reviewNotifyMembers}
                  setReviewNotifyMembers={setReviewNotifyMembers}
                  monthlyReportAutoEmail={monthlyReportAutoEmail}
                  setMonthlyReportAutoEmail={setMonthlyReportAutoEmail}
                  maxLoanAmount={maxLoanAmount}
                  setMaxLoanAmount={setMaxLoanAmount}
                  maxInstallmentMonths={maxInstallmentMonths}
                  setMaxInstallmentMonths={setMaxInstallmentMonths}
                  loanSavingsCapPct={loanSavingsCapPct}
                  setLoanSavingsCapPct={setLoanSavingsCapPct}
                  voteThresholdNumerator={voteThresholdNumerator}
                  setVoteThresholdNumerator={setVoteThresholdNumerator}
                  voteThresholdDenominator={voteThresholdDenominator}
                  setVoteThresholdDenominator={setVoteThresholdDenominator}
                  centralAccountDraft={centralAccountDraft}
                  setCentralAccountDraft={setCentralAccountDraft}
                  onSubmit={handleSavePolicy}
                  onDiscard={() => config && syncFormFromConfig(config)}
                  onRecordRateReview={handleRecordRateReview}
                  onShowModal={setModal}
                />
              )}

              {isAdmin && activeTab === 'charter' && (
                <CharterExportsTab
                  config={config}
                  constitutionTitle={constitutionTitle}
                  setConstitutionTitle={setConstitutionTitle}
                  constitutionBusy={constitutionBusy}
                  modalBusy={modalBusy}
                  showConstitutionPreview={showConstitutionPreview}
                  setShowConstitutionPreview={setShowConstitutionPreview}
                  constitutionFileInputRef={constitutionFileInputRef}
                  reportMonth={reportMonth}
                  setReportMonth={setReportMonth}
                  onConstitutionFileSelected={handleConstitutionFileSelected}
                  onConfirmRemoveConstitutionPdf={confirmRemoveConstitutionPdf}
                  onDownloadMonthlyPdf={handleDownloadMonthlyPdf}
                  onConfirmEmailMonthlyPdf={handleConfirmEmailMonthlyPdf}
                  onConfirmSendReminders={handleConfirmSendReminders}
                  onDownloadCsvReport={downloadCsvReport}
                />
              )}

              {isAdmin && activeTab === 'email' && (
                <div className="space-y-4 sm:space-y-5">
                  <div
                    className={`${settingsGlassCardBase} ${
                      systemStatus?.smtp.configured ? 'amanah-card-sky' : 'amanah-card-amber'
                    } p-4 sm:p-5 flex items-center gap-3`}
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        systemStatus?.smtp.configured
                          ? 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-200/80 dark:border-sky-800/70 text-sky-700 dark:text-sky-400'
                          : 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/70 text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      <Mail className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[13px] sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                        {systemStatus?.smtp.configured
                          ? t('smtpDeliveryActive', {
                              host: systemStatus.smtp.host || '',
                              port: systemStatus.smtp.port || '',
                            })
                          : t('smtpDeliveryUnconfigured')}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {systemStatus
                          ? t('emailQueueStats', {
                              sent: systemStatus.smtp.queueStats.sent,
                              pending:
                                systemStatus.smtp.queueStats.pending +
                                systemStatus.smtp.queueStats.retrying,
                              failed: systemStatus.smtp.queueStats.failed,
                            })
                          : t('emailTemplatesHint')}
                      </p>
                    </div>
                  </div>

                  <AdminEmailQueueView onRefreshWorkspace={onRefresh} />

                  <AdminEmailTemplatesEditor
                    config={config}
                    adminEmail={user.email}
                    onRefresh={onRefresh}
                  />
                </div>
              )}

              {isAdmin && activeTab === 'integrations' && (
                <IntegrationsHealthTab
                  config={config}
                  systemStatus={systemStatus}
                  loadingStatus={loadingStatus}
                  syncingMedia={syncingMedia}
                  workspace={workspace}
                  connectingGoogle={connectingGoogle}
                  onRefreshStatus={() => void fetchSystemStatus()}
                  onSyncMedia={() => void handleSyncMedia()}
                  onConnectGoogle={onConnectGoogle}
                  onDisconnectGoogle={onDisconnectGoogle}
                  onRefreshAll={onRefresh}
                />
              )}

              {isAdmin && activeTab === 'ventures' && (
                <HalalProjectsView
                  projects={projects}
                  overview={overview}
                  user={user}
                  loading={loading}
                  onRefresh={onRefresh}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      <ActionModal
        open={Boolean(modal)}
        mode={modal?.mode || 'notice'}
        tone={modal?.tone || 'emerald'}
        title={modal?.title || ''}
        description={modal?.description || ''}
        details={modal?.details}
        confirmLabel={modal?.mode === 'confirm' ? modal.confirmLabel : tCommon('okGotIt')}
        busy={modalBusy}
        onConfirm={modal?.mode === 'confirm' ? runConfirmedModal : undefined}
        onClose={() => {
          if (!modalBusy) setModal(null);
        }}
      />
    </motion.div>
  );
}
