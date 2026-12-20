'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import { queryKeys } from '../lib/queryKeys.ts';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Briefcase,
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileSpreadsheet,
  FileText,
  HardDrive,
  HelpCircle,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Vote,
} from 'lucide-react';
import type {
  CentralAccountConfig,
  DashboardOverview,
  DashboardSectionId,
  FundConfig,
  HalalProject,
  LoanRequest,
  MobileMemberOverviewIconsConfig,
  MonthlyContributionRateEntry,
  PublicUser,
} from '../types/coop.ts';
import { api } from '../utils/api.ts';
import { subscribeRealtimeEvents } from '../utils/realtimeClient.ts';
import { toSafeHref } from '../utils/safeUrl.ts';
import {
  computeContributionRateReviewStatus,
  isValidYearMonth,
  normalizeContributionScheduleEntries,
  resolveContributionReviewIntervalMonths,
  resolveMonthlyContributionTarget,
  shiftYearMonth,
} from '../utils/contributionSchedule.ts';
import {
  formatBillingMonth,
  formatDateTime,
  formatMoney,
  formatShortDate,
  getDhakaCurrentYearMonth,
} from '../utils/format.ts';
import type { WorkspaceSessionInfo } from '../utils/googleWorkspace.ts';
import {
  areMobileOverviewConfigsEqual,
  DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS,
  sanitizeMobileMemberOverviewIcons,
} from '../utils/mobileOverviewTiles.ts';
import {
  areCentralAccountsEqual,
  formatCentralAccountSummary,
  isCentralAccountConfigured,
  sanitizeCentralAccountConfig,
} from '../utils/centralAccount.ts';
import {
  DEFAULT_PROJECT_START_DATE,
  isValidIsoDateYmd,
  resolveProjectStartDate,
} from '../utils/projectDates.ts';
import { ActionModal, type ActionModalDetailItem } from './ActionModal.tsx';
import { AdminEmailQueueView } from './AdminEmailQueueView.tsx';
import { AdminEmailTemplatesEditor } from './AdminEmailTemplatesEditor.tsx';
import { AdminFaqManager } from './AdminFaqManager.tsx';
import { DateInput } from './DateInput.tsx';
import { GoogleSheetSyncCard } from './GoogleSheetSyncCard.tsx';
import { HalalProjectsView } from './HalalProjectsView.tsx';
import { MobileOverviewIconEditor } from './MobileOverviewIconCustomizer.tsx';
import { useToast } from './ToastProvider.tsx';

export type SettingsTabId = 'policy' | 'charter' | 'faqs' | 'email' | 'integrations' | 'ventures';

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

type SettingsModalState =
  | {
      mode: 'confirm';
      tone: 'emerald' | 'amber' | 'red';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
      confirmLabel: string;
      run: () => Promise<void>;
    }
  | {
      mode: 'notice';
      tone: 'emerald' | 'amber' | 'red';
      title: string;
      description: string;
      details?: ActionModalDetailItem[];
    };

function formatUptime(
  seconds: number,
  t: (key: 'uptimeDays' | 'uptimeHours' | 'uptimeMins', values?: Record<string, number>) => string
): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return t('uptimeDays', { d, h, m });
  if (h > 0) return t('uptimeHours', { h, m });
  return t('uptimeMins', { m: Math.max(1, m) });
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
  const monthlyGroupRef = useRef<HTMLDivElement | null>(null);
  const monthlyRateInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
      if (requestedTab.tab === 'policy' && requestedTab.focus === 'monthly-contribution') {
        const timer = window.setTimeout(() => {
          monthlyGroupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          monthlyRateInputRef.current?.focus();
        }, 120);
        return () => window.clearTimeout(timer);
      }
    }
  }, [requestedTab]);

  // Policy form fields
  const [fundName, setFundName] = useState(
    config?.fundName || t('defaultFundName')
  );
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
  const [mobileMemberOverviewIcons, setMobileMemberOverviewIcons] =
    useState<MobileMemberOverviewIconsConfig>(
      () =>
        sanitizeMobileMemberOverviewIcons(config?.mobileMemberOverviewIcons, {
          allowManagerTiles: false,
        }) ?? DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS
    );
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

  // System Health Diagnostics (TanStack Query CSR)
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
    setMonthlyContributionSchedule(normalizeContributionScheduleEntries(cfg.monthlyContributionSchedule));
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
    setMobileMemberOverviewIcons(
      sanitizeMobileMemberOverviewIcons(cfg.mobileMemberOverviewIcons, {
        allowManagerTiles: false,
      }) ?? DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS
    );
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
    if (config) {
      syncFormFromConfig(config);
    }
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
                { label: t('mediaSyncDetailStatus'), value: purgeReport.imageKitStatus.toUpperCase() },
                {
                  label: t('mediaSyncDetailRefs'),
                  value: t('mediaSyncDetailRefsValue', {
                    total: purgeReport.totalReferences,
                    imagekit: purgeReport.imagekitReferences,
                    local: purgeReport.localVaultReferences,
                    imgbb: purgeReport.imgbbReferences,
                  }),
                },
                { label: t('mediaSyncDetailMigrated'), value: String(purgeReport.migratedLocalCount) },
                { label: t('mediaSyncDetailPhotoDrift'), value: String(purgeReport.repairedPhotoDriftCount) },
                { label: t('mediaSyncDetailRemoteFiles'), value: String(purgeReport.imagekitFilesCount) },
                { label: t('mediaSyncDetailPurged'), value: String(purgeReport.purgedOrphansCount) },
                { label: t('mediaSyncDetailOrphans'), value: String(purgeReport.orphanedFilesCount) },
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
      Number(contributionReviewIntervalMonths) !== resolveContributionReviewIntervalMonths(config) ||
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
      !areMobileOverviewConfigsEqual(
        mobileMemberOverviewIcons,
        config.mobileMemberOverviewIcons ?? DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS
      ) ||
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
    mobileMemberOverviewIcons,
    centralAccountDraft,
  ]);

  const activeMembersCount =
    overview?.treasury.activeMembersCount ?? systemStatus?.totals.activeMembers ?? 0;
  const previewQuorumNum = Math.max(1, Math.min(10, Math.floor(Number(voteThresholdNumerator) || 3)));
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

    if (!isValidIsoDateYmd(projectStartDate) || !isValidIsoDateYmd(maturityDate) || projectStartDate > maturityDate) {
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
        {
          label: t('detailMobileIcons'),
          value: t('mobileIconsSummary', {
            services: mobileMemberOverviewIcons.services.length,
            more: mobileMemberOverviewIcons.more.length,
          }),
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
          ...(rateWasEdited
            ? { monthlyContributionEffectiveMonth: effectiveYmClean }
            : {}),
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
          mobileMemberOverviewIcons,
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
          {
            label: t('labelEffectiveFromMonth'),
            value: formatBillingMonth(effYmClean),
          },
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
        { label: t('detailActiveRecipients'), value: t('memberCount', { count: activeMembersCount }) },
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
        { label: t('detailDueDayRule'), value: t('dueDayRuleValue', { day: config?.monthlyDueDay ?? 10 }) },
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

    const isPdf =
      file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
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
        { label: t('detailCurrentFile'), value: config.constitutionPdfName || 'cooperative-constitution.pdf' },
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
          toast.warning(
            t('constitutionRemovedTitle'),
            t('constitutionRemovedDesc')
          );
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
  }> = [
    {
      id: 'policy',
      label: t('tabs.policy'),
      Icon: Settings,
      badge: isDirty ? t('unsavedBadge') : undefined,
      isUnsaved: isDirty,
    },
    { id: 'charter', label: t('tabs.charter'), Icon: FileText },
    { id: 'faqs', label: t('tabs.faqs'), Icon: HelpCircle },
    {
      id: 'email',
      label: t('tabs.email'),
      Icon: Mail,
      badge: queueAttentionCount > 0 ? queueAttentionCount : undefined,
    },
    { id: 'integrations', label: t('tabs.integrations'), Icon: Server },
    {
      id: 'ventures',
      label: t('tabs.ventures'),
      Icon: Briefcase,
      badge: projects.length > 0 ? projects.length : undefined,
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      {/* Header & Quick Cross-Navigation */}
      <section className="amanah-card-emerald backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
              <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('headerEyebrow')}</span>
              {config?.updatedAt && (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {t('updatedMeta', { date: formatDateTime(config.updatedAt), by: config.updatedBy })}
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
              {config?.fundName || t('headingFallback')}
            </h2>
          </div>

          {onNavigateSection && (
            <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 overflow-x-auto no-scrollbar max-w-full pb-0.5 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateSection('committee-desk')}
                className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/60 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <span>{t('navGovernanceDesk')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('site-activity')}
                className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/60 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Activity className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <span>{t('navSiteActivity')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab Bar */}
        <div className="flex flex-nowrap sm:flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/75 overflow-x-auto no-scrollbar max-w-full">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-emerald-800 dark:text-emerald-200'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="site-settings-tab-pill"
                    transition={{ type: 'spring', bounce: 0.18, duration: 0.35 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-slate-900 ring-1 ring-emerald-500/20 shadow-xs"
                  />
                )}
                <tab.Icon className="w-3.5 h-3.5 relative z-10 shrink-0" aria-hidden="true" />
                <span className="relative z-10">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`relative z-10 px-1.5 py-0.5 rounded text-xs font-mono ${
                      tab.isUnsaved
                        ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -3 }}
          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
        >
      {/* TAB 1: POLICY & LIMITS */}
      {isAdmin && activeTab === 'policy' && (
        <section className="bg-white/95 dark:bg-slate-900/92 border border-slate-200/85 dark:border-slate-800/85 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          {loading && !config ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="space-y-1.5">
                  <Skeleton width={120} height={12} />
                  <Skeleton height={38} borderRadius={8} />
                </div>
              ))}
            </div>
          ) : (
            <form onSubmit={handleSavePolicy} className="space-y-5">
              {/* Group 1: Identity, Timeline & Capacity */}
              <div className="space-y-3">
                <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('group1Title')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('group1Desc')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="sm:col-span-2 lg:col-span-2">
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelFundName')}
                    </label>
                    <input
                      type="text"
                      required
                      value={fundName}
                      onChange={(e) => setFundName(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelCurrency')}
                    </label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as FundConfig['currency'])}
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    >
                      <option value="BDT">{t('currencyOptions.BDT')}</option>
                      <option value="USD">{t('currencyOptions.USD')}</option>
                      <option value="MYR">{t('currencyOptions.MYR')}</option>
                      <option value="GBP">{t('currencyOptions.GBP')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelProjectStartDate')}
                    </label>
                    <DateInput
                      required
                      value={projectStartDate}
                      onChange={setProjectStartDate}
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                    <p className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-400">
                      {t('helperProjectStartDate')}
                    </p>
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelIntakeDeadline')}
                    </label>
                    <DateInput
                      required
                      value={membershipIntakeDeadline}
                      onChange={setMembershipIntakeDeadline}
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelMaturityDate')}
                    </label>
                    <DateInput
                      required
                      value={maturityDate}
                      onChange={setMaturityDate}
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelMaxMembers')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      required
                      value={maxMembersCap}
                      onChange={(e) => setMaxMembersCap(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelJoinFee', { currency: ccy })}
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={registrationFeeAmount}
                      onChange={(e) => setRegistrationFeeAmount(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                      {t('labelInvestmentMandate')}
                    </label>
                    <button
                      type="button"
                      disabled={rewritingThesis || !halalThesis.trim()}
                      onClick={async () => {
                        setRewritingThesis(true);
                        try {
                          const res = await api.rewriteWithAi({
                            context: 'investment_thesis',
                            text: halalThesis,
                            tone: 'formal',
                          });
                          if (res.result.rewrittenText) {
                            setHalalThesis(res.result.rewrittenText);
                          }
                        } catch (err) {
                          setModal({
                            mode: 'notice',
                            tone: 'red',
                            title: t('aiRewriteUnavailableTitle'),
                            description:
                              err instanceof Error ? err.message : t('aiRewriteUnavailableDesc'),
                          });
                        } finally {
                          setRewritingThesis(false);
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline cursor-pointer disabled:opacity-45"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      <span>{rewritingThesis ? t('polishing') : t('aiPolish')}</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={halalThesis}
                    onChange={(e) => setHalalThesis(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                  />
                </div>
              </div>

              {/* Group 2: Monthly Contributions & Reporting Schedule */}
              <div ref={monthlyGroupRef} className="space-y-3.5 scroll-mt-24">
                <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('group2Title')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t('group2Desc')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelMonthlyTarget', { currency: ccy })}
                    </label>
                    <input
                      ref={monthlyRateInputRef}
                      type="number"
                      min={100}
                      required
                      value={monthlyContributionAmount}
                      onChange={(e) => setMonthlyContributionAmount(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                        {t('labelEffectiveFromMonth')}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setMonthlyContributionEffectiveMonth(currentMonthYm)}
                          className={`px-1.5 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            monthlyContributionEffectiveMonth === currentMonthYm
                              ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {t('presetThisMonth')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMonthlyContributionEffectiveMonth(nextMonthYm)}
                          className={`px-1.5 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            monthlyContributionEffectiveMonth === nextMonthYm
                              ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {t('presetNextMonth')}
                        </button>
                      </div>
                    </div>
                    <input
                      type="month"
                      value={monthlyContributionEffectiveMonth}
                      onChange={(e) => setMonthlyContributionEffectiveMonth(e.target.value)}
                      aria-label={t('labelEffectiveFromMonth')}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelDueDay')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={28}
                      required
                      value={monthlyDueDay}
                      onChange={(e) => setMonthlyDueDay(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelReviewIntervalMonths')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      required
                      value={contributionReviewIntervalMonths}
                      onChange={(e) => setContributionReviewIntervalMonths(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>
                </div>

                {/* Non-retroactive protection notice + Schedule history */}
                {(() => {
                  const activeSavedRate = config
                    ? resolveMonthlyContributionTarget(config, currentMonthYm)
                    : 3000;
                  const typedRateNum = Number(monthlyContributionAmount);
                  const hasRateDraft = Number.isFinite(typedRateNum) && typedRateNum > 0 && typedRateNum !== activeSavedRate;
                  const effYm = isValidYearMonth(monthlyContributionEffectiveMonth)
                    ? monthlyContributionEffectiveMonth
                    : currentMonthYm;
                  return (
                    <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 p-3 space-y-2.5 text-xs">
                      <div className="flex items-start gap-2 text-emerald-900 dark:text-emerald-200">
                        <Calendar className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold">
                            {hasRateDraft
                              ? t('rateChangePreviewTitle', {
                                  from: formatMoney(activeSavedRate, ccy),
                                  to: formatMoney(typedRateNum, ccy),
                                  month: formatBillingMonth(effYm),
                                })
                              : t('historicalProtectionTitle')}
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {t('historicalProtectionBody', {
                              month: formatBillingMonth(effYm),
                              prevRate: formatMoney(activeSavedRate, ccy),
                            })}
                          </p>
                        </div>
                      </div>

                      {monthlyContributionSchedule.length > 0 && (
                        <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-900/50 space-y-1.5">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            {t('rateScheduleHeading')}
                          </div>
                          <div className="divide-y divide-emerald-200/50 dark:divide-emerald-900/40">
                            {monthlyContributionSchedule.map((entry, idx) => {
                              const isFuture = entry.effectiveFromMonth > currentMonthYm;
                              const isCurrentActive =
                                !isFuture &&
                                !monthlyContributionSchedule.some(
                                  (other) =>
                                    other.effectiveFromMonth > entry.effectiveFromMonth &&
                                    other.effectiveFromMonth <= currentMonthYm
                                );
                              const statusText = isFuture
                                ? t('rateTierScheduled')
                                : isCurrentActive
                                  ? t('rateTierActive')
                                  : t('rateTierHistorical');
                              return (
                                <div
                                  key={entry.effectiveFromMonth}
                                  className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                                      {formatBillingMonth(entry.effectiveFromMonth)} →
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                                      {formatMoney(entry.amount, ccy)}
                                    </span>
                                    <span
                                      className={`text-xs font-medium ${
                                        isFuture
                                          ? 'text-amber-700 dark:text-amber-300'
                                          : isCurrentActive
                                            ? 'text-emerald-700 dark:text-emerald-400'
                                            : 'text-slate-500 dark:text-slate-400'
                                      }`}
                                    >
                                      · {statusText}
                                    </span>
                                  </div>
                                  {monthlyContributionSchedule.length > 1 && idx > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const remaining = monthlyContributionSchedule.filter(
                                          (item) =>
                                            item.effectiveFromMonth !== entry.effectiveFromMonth
                                        );
                                        setMonthlyContributionSchedule(remaining);
                                        const nextActive = resolveMonthlyContributionTarget(
                                          {
                                            monthlyContributionAmount:
                                              remaining[0]?.amount ?? activeSavedRate,
                                            monthlyContributionSchedule: remaining,
                                          },
                                          currentMonthYm
                                        );
                                        setMonthlyContributionAmount(String(nextActive));
                                      }}
                                      className="text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer whitespace-nowrap"
                                    >
                                      {t('removeScheduleTier')}
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Periodic (6-Month) Contribution Rate Review — Keep Unchanged or Update */}
                <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-[13px] font-semibold text-slate-900 dark:text-white">
                          {t('rateReviewHeading', { months: rateReviewStatus.intervalMonths })}
                        </h4>
                        <span
                          className={`text-xs font-semibold ${
                            rateReviewStatus.status === 'due'
                              ? 'text-amber-700 dark:text-amber-300'
                              : rateReviewStatus.status === 'reviewed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          ·{' '}
                          {rateReviewStatus.status === 'due'
                            ? t('rateReviewStatusDue', {
                                month: formatBillingMonth(rateReviewStatus.activeCycleMonth),
                              })
                            : rateReviewStatus.status === 'reviewed'
                              ? rateReviewStatus.currentCycleReview?.decision === 'changed'
                                ? t('rateReviewStatusReviewedChanged', {
                                    month: formatBillingMonth(rateReviewStatus.activeCycleMonth),
                                    amount: formatMoney(
                                      rateReviewStatus.currentCycleReview.newAmount,
                                      ccy
                                    ),
                                  })
                                : t('rateReviewStatusReviewedKept', {
                                    month: formatBillingMonth(rateReviewStatus.activeCycleMonth),
                                    amount: formatMoney(rateReviewStatus.currentMonthlyRate, ccy),
                                  })
                              : t('rateReviewStatusUpcoming', {
                                  month: formatBillingMonth(rateReviewStatus.nextReviewMonth),
                                })}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('rateReviewSubline', {
                          start: formatBillingMonth(rateReviewStatus.periodStartMonth),
                          end: formatBillingMonth(rateReviewStatus.periodEndMonth),
                          next: formatBillingMonth(rateReviewStatus.nextReviewMonth),
                        })}
                      </p>
                    </div>

                    <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950/60 self-start">
                      <button
                        type="button"
                        onClick={() => setReviewDecisionMode('kept')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          reviewDecisionMode === 'kept'
                            ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t('rateReviewOptionKeep', {
                          amount: formatMoney(rateReviewStatus.currentMonthlyRate, ccy),
                        })}
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewDecisionMode('changed')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          reviewDecisionMode === 'changed'
                            ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t('rateReviewOptionChange')}
                      </button>
                    </div>
                  </div>

                  {reviewDecisionMode === 'changed' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t('rateReviewNewRateLabel', { currency: ccy })}
                        </label>
                        <input
                          type="number"
                          min={100}
                          value={reviewDraftAmount}
                          onChange={(e) => setReviewDraftAmount(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                            {t('labelEffectiveFromMonth')}
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setReviewDraftEffectiveMonth(currentMonthYm)}
                              className={`px-1.5 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                                reviewDraftEffectiveMonth === currentMonthYm
                                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t('presetThisMonth')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReviewDraftEffectiveMonth(nextMonthYm)}
                              className={`px-1.5 py-0.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                                reviewDraftEffectiveMonth === nextMonthYm
                                  ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t('presetNextMonth')}
                            </button>
                          </div>
                        </div>
                        <input
                          type="month"
                          value={reviewDraftEffectiveMonth}
                          onChange={(e) => setReviewDraftEffectiveMonth(e.target.value)}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="text"
                      maxLength={500}
                      value={reviewDraftNote}
                      onChange={(e) => setReviewDraftNote(e.target.value)}
                      placeholder={t('rateReviewNotePlaceholder')}
                      aria-label={t('rateReviewNoteLabel')}
                      className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={reviewNotifyMembers}
                        onChange={(e) => setReviewNotifyMembers(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-emerald-600 focus:ring-emerald-600"
                      />
                      <span>{t('rateReviewNotifyCheckbox')}</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleRecordRateReview}
                      className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {reviewDecisionMode === 'kept'
                        ? t('rateReviewRecordKeepBtn')
                        : t('rateReviewRecordChangeBtn')}
                    </button>
                  </div>

                  {rateReviewStatus.reviews.length > 0 && (
                    <div className="pt-2 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {rateReviewStatus.reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                {formatBillingMonth(rev.cycleMonth)}
                              </span>
                              <span
                                className={`font-semibold ${
                                  rev.decision === 'changed'
                                    ? 'text-teal-700 dark:text-teal-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {rev.decision === 'changed'
                                  ? t('rateReviewHistoryChanged', {
                                      from: formatMoney(rev.previousAmount, ccy),
                                      to: formatMoney(rev.newAmount, ccy),
                                      effective: formatBillingMonth(rev.effectiveFromMonth),
                                    })
                                  : t('rateReviewHistoryKept', {
                                      amount: formatMoney(rev.previousAmount, ccy),
                                    })}
                              </span>
                            </div>
                            {rev.note && (
                              <p className="text-slate-500 dark:text-slate-400 truncate max-w-xl">
                                {rev.note}
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {rev.reviewedByName} · {formatShortDate(rev.reviewedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <label className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={monthlyReportAutoEmail}
                      onChange={(e) => setMonthlyReportAutoEmail(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>{t('autoEmailCheckbox')}</span>
                  </label>
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {t('lastEmailed', { month: config?.lastMonthlyPdfSentMonth || t('noneYet') })}
                  </span>
                </div>
              </div>

              {/* Group 3: Qard Hasan Lending & Governance Voting */}
              <div className="space-y-3">
                <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('group3Title')}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelMaxLoanCap', { currency: ccy })}
                    </label>
                    <input
                      type="number"
                      min={500}
                      required
                      value={maxLoanAmount}
                      onChange={(e) => setMaxLoanAmount(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelMaxMonths')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={36}
                      required
                      value={maxInstallmentMonths}
                      onChange={(e) => setMaxInstallmentMonths(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('labelLoanSavingsCapPct')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={loanSavingsCapPct}
                      onChange={(e) => setLoanSavingsCapPct(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                    />
                  </div>

                  {/* Voting Quorum Fraction */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                        {t('labelQuorumRatio')}
                      </label>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            [1, 2],
                            [2, 3],
                            [3, 4],
                          ] as const
                        ).map(([num, den]) => (
                          <button
                            key={`${num}/${den}`}
                            type="button"
                            onClick={() => {
                              setVoteThresholdNumerator(String(num));
                              setVoteThresholdDenominator(String(den));
                            }}
                            className={`px-1.5 py-0.5 rounded text-xs font-mono border cursor-pointer transition-colors ${
                              Number(voteThresholdNumerator) === num &&
                              Number(voteThresholdDenominator) === den
                                ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-emerald-300 dark:hover:border-emerald-700'
                            }`}
                          >
                            {num}/{den}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={10}
                        required
                        aria-label={t('quorumNumeratorAria')}
                        value={voteThresholdNumerator}
                        onChange={(e) => setVoteThresholdNumerator(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                      />
                      <span className="text-slate-400 dark:text-slate-600 font-mono text-sm">/</span>
                      <input
                        type="number"
                        min={1}
                        max={10}
                        required
                        aria-label={t('quorumDenominatorAria')}
                        value={voteThresholdDenominator}
                        onChange={(e) => setVoteThresholdDenominator(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                      />
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-emerald-50/65 dark:bg-emerald-950/25 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                  <Vote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t('quorumSummary', {
                      ratio: `${previewQuorumNum}/${previewQuorumDen}`,
                      active: activeMembersCount,
                      required: previewRequiredVotes,
                    })}
                  </span>
                </div>
              </div>

              {/* Group 4: Central Account Payment Details */}
              <div className="space-y-3">
                <div className="border-b border-slate-100 dark:border-slate-800 pb-2 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
                      <span>{t('centralAccountGroupTitle')}</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t('centralAccountGroupDesc')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        isCentralAccountConfigured(centralAccountDraft)
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {isCentralAccountConfigured(centralAccountDraft)
                        ? t('centralAccountConfiguredBadge')
                        : t('centralAccountNotSetBadge')}
                    </span>
                    {isCentralAccountConfigured(centralAccountDraft) && (
                      <button
                        type="button"
                        onClick={() =>
                          setCentralAccountDraft({
                            channel: 'bank',
                            bankOrProvider: '',
                            accountName: '',
                            accountNumber: '',
                            branch: '',
                            routingNumber: '',
                            instructions: '',
                          })
                        }
                        className="text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                      >
                        {t('centralAccountClearBtn')}
                      </button>
                    )}
                  </div>
                </div>

                {!isCentralAccountConfigured(centralAccountDraft) && (
                  <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/75 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{t('centralAccountNotSetNotice')}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountChannelLabel')}
                    </label>
                    <select
                      value={centralAccountDraft.channel || 'bank'}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          channel: e.target.value === 'mfs' ? 'mfs' : 'bank',
                        }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    >
                      <option value="bank">{t('centralAccountChannelBank')}</option>
                      <option value="mfs">{t('centralAccountChannelMfs')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountProviderLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder={t('centralAccountProviderPlaceholder')}
                      value={centralAccountDraft.bankOrProvider || ''}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          bankOrProvider: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountNameLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder={t('centralAccountNamePlaceholder')}
                      value={centralAccountDraft.accountName || ''}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          accountName: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountNumberLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      placeholder={t('centralAccountNumberPlaceholder')}
                      value={centralAccountDraft.accountNumber || ''}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          accountNumber: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountBranchLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder={t('centralAccountBranchPlaceholder')}
                      value={centralAccountDraft.branch || ''}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          branch: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountRoutingLabel')}
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      placeholder={t('centralAccountRoutingPlaceholder')}
                      value={centralAccountDraft.routingNumber || ''}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          routingNumber: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('centralAccountInstructionsLabel')}
                    </label>
                    <textarea
                      rows={2}
                      maxLength={500}
                      placeholder={t('centralAccountInstructionsPlaceholder')}
                      value={centralAccountDraft.instructions || ''}
                      onChange={(e) =>
                        setCentralAccountDraft((prev) => ({
                          ...prev,
                          instructions: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                    />
                  </div>
                </div>
              </div>

              {/* Group 5: Default Member Mobile Overview Icons */}
              <div className="space-y-3">
                <div className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('group5Title')}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t('group5Desc')}
                  </p>
                </div>

                <div className="pt-1">
                  <MobileOverviewIconEditor
                    value={mobileMemberOverviewIcons}
                    onChange={setMobileMemberOverviewIcons}
                    allowManagerTiles={false}
                    onReset={() =>
                      setMobileMemberOverviewIcons(DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS)
                    }
                    disableReset={areMobileOverviewConfigsEqual(
                      mobileMemberOverviewIcons,
                      DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS
                    )}
                  />
                </div>
              </div>

              {/* Save / Discard Footer */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs">
                  {isDirty ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('unsavedChangesNotice')}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span>{t('allMatchedNotice')}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-end gap-2">
                  {isDirty && config && (
                    <button
                      type="button"
                      onClick={() => syncFormFromConfig(config)}
                      className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('discardChanges')}</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={modalBusy}
                    className="min-h-[44px] sm:min-h-0 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {t('savePolicyBtn')}
                  </button>
                </div>
              </div>
            </form>
          )}
        </section>
      )}

      {/* TAB 2: CHARTER, STATEMENTS & EXPORTS */}
      {isAdmin && activeTab === 'charter' && (
        <div className="space-y-4">
          {/* Constitution PDF Section */}
          <section className="amanah-card-emerald backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t('charterEyebrow')}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {t('charterHeading')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('charterDesc')}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <label
                  htmlFor="constitution-semantic-title"
                  className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t('labelDocTitle')}
                </label>
                <input
                  id="constitution-semantic-title"
                  type="text"
                  value={constitutionTitle}
                  onChange={(e) => setConstitutionTitle(e.target.value)}
                  placeholder={t('placeholderDocTitle')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={constitutionFileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleConstitutionFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={constitutionBusy || modalBusy}
                  onClick={() => constitutionFileInputRef.current?.click()}
                  className="flex-1 sm:flex-none min-h-[44px] sm:min-h-0 justify-center px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {config?.constitutionPdfUrl ? t('uploadReplacementPdf') : t('uploadConstitutionPdf')}
                  </span>
                </button>
                {config?.constitutionPdfUrl && (
                  <button
                    type="button"
                    disabled={constitutionBusy || modalBusy}
                    onClick={confirmRemoveConstitutionPdf}
                    className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/80 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tCommon('remove')}</span>
                  </button>
                )}
              </div>
            </div>

            {config?.constitutionPdfUrl ? (
              <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/25 p-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      <span className="truncate font-mono">
                        {config.constitutionPdfName || 'cooperative-constitution.pdf'}
                      </span>
                    </div>
                    <p className="text-xs text-emerald-800/85 dark:text-emerald-300/85">
                      {config.constitutionUploadedAt
                        ? t('publishedDate', { date: formatShortDate(config.constitutionUploadedAt) })
                        : t('publishedOnly')}
                      {config.constitutionUploadedBy
                        ? t('publishedBy', { name: config.constitutionUploadedBy })
                        : ''}
                    </p>
                  </div>

                  <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
                    <button
                      type="button"
                      onClick={() => setShowConstitutionPreview((v) => !v)}
                      className="min-h-[40px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      {showConstitutionPreview ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('hidePreview')}</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('preview')}</span>
                        </>
                      )}
                    </button>
                    <a
                      href={toSafeHref(config.constitutionPdfUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 whitespace-nowrap transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('open')}</span>
                    </a>
                    <a
                      href={toSafeHref(config.constitutionPdfUrl)}
                      download={config.constitutionPdfName || 'cooperative-constitution.pdf'}
                      className="min-h-[40px] sm:min-h-0 justify-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{tCommon('download')}</span>
                    </a>
                  </div>
                </div>

                <AnimatePresence>
                  {showConstitutionPreview && toSafeHref(config.constitutionPdfUrl) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950"
                    >
                      <iframe
                        src={toSafeHref(config.constitutionPdfUrl)}
                        title={t('iframePreviewTitle')}
                        className="w-full h-72 sm:h-[460px]"
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/55 dark:bg-slate-950/35 text-xs text-slate-600 dark:text-slate-400">
                {t('noConstitutionPdf')}
              </div>
            )}
          </section>

          {/* Monthly Statements & Billing Reminders */}
          <section className="amanah-card-teal backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('monthlyStatementsTitle')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('monthlyStatementsDesc')}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label htmlFor="report-month-picker" className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {t('monthLabel')}
                </label>
                <input
                  id="report-month-picker"
                  type="month"
                  value={reportMonth}
                  onChange={(e) => setReportMonth(e.target.value)}
                  className="px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/25"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={handleDownloadMonthlyPdf}
                className="min-h-[44px] px-4 py-3 rounded-xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/60 hover:border-teal-400 dark:hover:border-teal-700 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 flex items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
              >
                <span>{t('downloadMonthlyPdf', { month: reportMonth })}</span>
                <Download className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={modalBusy}
                onClick={handleConfirmEmailMonthlyPdf}
                className="min-h-[44px] px-4 py-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/30 flex items-center justify-between gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 cursor-pointer transition-colors disabled:opacity-50"
              >
                <span>{t('emailPdfMembers')}</span>
                <Send className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={modalBusy}
                onClick={handleConfirmSendReminders}
                className="min-h-[44px] px-4 py-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 hover:bg-amber-100/70 dark:hover:bg-amber-900/30 flex items-center justify-between gap-2 text-xs font-medium text-amber-800 dark:text-amber-300 cursor-pointer transition-colors disabled:opacity-50"
              >
                <span>{t('dispatchBillingReminders')}</span>
                <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Regulatory CSV Exports & Full JSON Vault Backup */}
          <section className="bg-white/95 dark:bg-slate-900/92 border border-slate-200/85 dark:border-slate-800/85 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('csvBackupTitle')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('csvBackupDesc')}
                </p>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
              {(
                [
                  { id: 'contributions', label: t('csvContributions') },
                  { id: 'loans', label: t('csvLoans') },
                  { id: 'members', label: t('csvMembers') },
                  { id: 'audit', label: t('csvAudit') },
                ] as const
              ).map((rep) => (
                <button
                  key={rep.id}
                  type="button"
                  onClick={() => downloadCsvReport(rep.id)}
                  className="min-h-[44px] px-3 sm:px-3.5 py-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/60 dark:bg-slate-950/60 hover:border-teal-400 dark:hover:border-teal-700 hover:bg-teal-50/50 dark:hover:bg-teal-950/20 transition-all duration-150 flex items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer text-left"
                >
                  <span>{rep.label}</span>
                  <Download className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
                </button>
              ))}

              <a
                href={api.getBackupJsonUrl()}
                download
                className="col-span-2 lg:col-span-1 min-h-[44px] px-3.5 py-2.5 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/30 hover:bg-teal-100/80 dark:hover:bg-teal-900/40 transition-colors flex items-center justify-between text-xs font-medium text-teal-700 dark:text-teal-300"
              >
                <span>{t('fullJsonBackup')}</span>
                <FileArchive className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: EMAIL & TEMPLATES */}
      {isAdmin && activeTab === 'email' && (
        <div className="space-y-4">
          <section className="amanah-card-amber backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                <Mail className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <span>
                  {systemStatus?.smtp.configured
                    ? t('smtpDeliveryActive', {
                        host: systemStatus.smtp.host || '',
                        port: systemStatus.smtp.port || '',
                      })
                    : t('smtpDeliveryUnconfigured')}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {systemStatus
                  ? t('emailQueueStats', {
                      sent: systemStatus.smtp.queueStats.sent,
                      pending:
                        systemStatus.smtp.queueStats.pending + systemStatus.smtp.queueStats.retrying,
                      failed: systemStatus.smtp.queueStats.failed,
                    })
                  : t('emailTemplatesHint')}
              </p>
            </div>
          </section>

          <AdminEmailQueueView onRefreshWorkspace={onRefresh} />

          <AdminEmailTemplatesEditor
            config={config}
            adminEmail={user.email}
            onRefresh={onRefresh}
          />
        </div>
      )}

      {/* TAB 4: INTEGRATIONS & SYSTEM HEALTH */}
      {isAdmin && activeTab === 'integrations' && (
        <div className="space-y-4">
          <section className="border-0 bg-transparent p-0 shadow-none ring-0 backdrop-blur-none rounded-none lg:amanah-card-teal lg:backdrop-blur-xl lg:border lg:ring-1 lg:ring-inset lg:ring-white/75 lg:dark:ring-white/5 lg:rounded-2xl lg:p-6 lg:shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] lg:dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)] space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {t('integrationsTitle')}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('integrationsDesc')}
                </p>
              </div>
              <button
                type="button"
                disabled={loadingStatus}
                onClick={() => void fetchSystemStatus()}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/60 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{t('refreshStatus')}</span>
              </button>
            </div>

            {!systemStatus ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} height={78} borderRadius={10} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {/* Storage Engine */}
                <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Database
                        className={`w-3.5 h-3.5 ${
                          systemStatus.storageEngine === 'mongodb_atlas'
                            ? 'text-emerald-600'
                            : systemStatus.storageReason === 'connection_failed'
                              ? 'text-red-600'
                              : 'text-amber-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{t('cardVaultTitle')}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                        systemStatus.storageEngine === 'mongodb_atlas'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : systemStatus.storageReason === 'connection_failed'
                            ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {systemStatus.storageEngine === 'mongodb_atlas'
                        ? t('statusOnline')
                        : systemStatus.storageReason === 'connection_failed'
                          ? t('statusConnectionError')
                          : t('statusLocalFallback')}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {systemStatus.storageEngine === 'mongodb_atlas'
                      ? t('storageMongo')
                      : t('storageLocal')}
                  </div>
                  {systemStatus.storageEngine !== 'mongodb_atlas' && (
                    <div
                      className={`text-[11px] leading-snug ${
                        systemStatus.storageReason === 'connection_failed'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {systemStatus.storageReason === 'connection_failed'
                        ? t('storageConnectionFailedHint', {
                            code: systemStatus.connectionErrorCode || 'CONNECTION_ERROR',
                          })
                        : t('storageLocalHint')}
                    </div>
                  )}
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {t('storageTotals', {
                      savings: systemStatus.totals.contributionsCount,
                      loans: systemStatus.totals.loansCount,
                      audits: systemStatus.totals.auditLogsCount,
                    })}
                  </div>
                </div>

                {/* Encryption */}
                <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                      <span>{t('cardEncryptionTitle')}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                        systemStatus.encryption.mode === 'custom_aes256'
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : systemStatus.encryption.mode === 'jwt_derived'
                            ? 'bg-teal-500/10 text-teal-700 dark:text-teal-300'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {systemStatus.encryption.mode === 'custom_aes256'
                        ? t('encDedicated')
                        : systemStatus.encryption.mode === 'jwt_derived'
                          ? t('encJwt')
                          : t('encDev')}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {systemStatus.encryption.configured
                      ? t('encProdConfigured')
                      : t('encSetKey')}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t('encDesc')}
                  </div>
                </div>

                {/* SMTP Email */}
                <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                      <span>{t('cardSmtpTitle')}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                        systemStatus.smtp.configured
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {systemStatus.smtp.configured ? t('statusConfigured') : t('statusUnconfigured')}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {systemStatus.smtp.host
                      ? `${systemStatus.smtp.host}:${systemStatus.smtp.port}`
                      : t('noSmtpHost')}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                    {t('smtpQueueMeta', {
                      sent: systemStatus.smtp.queueStats.sent,
                      failed: systemStatus.smtp.queueStats.failed,
                    })}
                  </div>
                </div>

                {/* Media Storage */}
                {(() => {
                  const media = systemStatus.mediaStorage;
                  const ikStatus = media.imageKitStatus;
                  const badgeClass =
                    ikStatus === 'connected'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : ikStatus === 'auth_failed' || ikStatus === 'unreachable'
                        ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                        : ikStatus === 'partial_config' || media.provider === 'local_vault'
                          ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                          : 'bg-teal-500/10 text-teal-700 dark:text-teal-300';
                  const badgeLabel =
                    ikStatus === 'connected'
                      ? t('mediaStatusConnected')
                      : ikStatus === 'auth_failed'
                        ? t('mediaStatusAuthFailed')
                        : ikStatus === 'partial_config'
                          ? t('mediaStatusPartialConfig')
                          : ikStatus === 'unreachable'
                            ? t('mediaStatusUnreachable')
                            : media.provider.toUpperCase();
                  return (
                    <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1.5">
                          <HardDrive className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                          <span>{t('cardMediaTitle')}</span>
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-xs font-mono ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        {media.provider === 'imagekit'
                          ? t('mediaImageKit')
                          : media.provider === 'imgbb'
                            ? t('mediaImgbb')
                            : t('mediaLocal')}
                      </div>
                      {(ikStatus === 'auth_failed' || ikStatus === 'unreachable') && (
                        <div className="text-[11px] leading-snug text-red-600 dark:text-red-400">
                          {media.imageKitError || t('mediaAuthFailedHint')}
                        </div>
                      )}
                      {ikStatus === 'partial_config' && (
                        <div className="text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                          {t('mediaPartialConfigHint')}
                        </div>
                      )}
                      {media.endpointMismatch && (
                        <div className="text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                          {t('mediaEndpointMismatchHint', {
                            expected: media.detectedEndpointOrigin || '',
                          })}
                        </div>
                      )}
                      {ikStatus === 'connected' && (media.mediaAudit?.localVaultCount || 0) > 0 && (
                        <div className="text-[11px] leading-snug text-amber-700 dark:text-amber-300">
                          {t('mediaLocalPendingSyncHint', {
                            count: media.mediaAudit?.localVaultCount || 0,
                          })}
                        </div>
                      )}
                      {media.mediaAudit && (
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {t('mediaAuditCounts', {
                            imagekit: media.mediaAudit.imagekitCount,
                            local: media.mediaAudit.localVaultCount,
                            imgbb: media.mediaAudit.imgbbCount,
                          })}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                          {media.folder
                            ? t('mediaFolder', { folder: media.folder })
                            : t('mediaFolderUnset')}
                        </div>
                        <button
                          type="button"
                          onClick={handleSyncMedia}
                          disabled={syncingMedia}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-teal-200 dark:border-teal-800/80 bg-teal-50/70 dark:bg-teal-950/40 text-[11px] font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-100/80 dark:hover:bg-teal-900/50 disabled:opacity-50 shrink-0 transition-colors"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${syncingMedia ? 'animate-spin' : ''}`}
                            aria-hidden="true"
                          />
                          <span>
                            {syncingMedia ? t('mediaSyncingButton') : t('mediaSyncButton')}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Gemini Receipt AI */}
                <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>{t('cardGeminiTitle')}</span>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                        systemStatus.geminiAi.configured
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-500/10 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {systemStatus.geminiAi.configured ? t('statusReady') : t('statusOff')}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {systemStatus.geminiAi.configured
                      ? t('geminiActive')
                      : t('geminiNotSet')}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {t('modelLabel', { model: systemStatus.geminiAi.model })}
                  </div>
                </div>

                {/* Groq AI (Rewrite & Spam Shield) */}
                {systemStatus.groqAi && (
                  <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                        <span>{t('cardGroqTitle')}</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                          systemStatus.groqAi.configured
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {systemStatus.groqAi.configured ? t('statusReady') : t('statusOff')}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">
                      {systemStatus.groqAi.configured
                        ? t('groqActive')
                        : t('groqNotSet')}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                      {t('modelLabel', { model: systemStatus.groqAi.model })}
                    </div>
                  </div>
                )}

                {/* Server Runtime */}
                <div className="p-4 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 bg-white/60 dark:bg-slate-950/55 shadow-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-teal-600" aria-hidden="true" />
                      <span>{t('cardRuntimeTitle')}</span>
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-xs font-mono bg-teal-500/10 text-teal-700 dark:text-teal-300">
                      {systemStatus.runtime.nodeVersion}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('runtimeMembers', {
                      active: systemStatus.totals.activeMembers,
                      pending: systemStatus.totals.pendingMembers,
                    })}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {t('processUptime', { uptime: formatUptime(systemStatus.runtime.uptimeSeconds, t) })}
                  </div>
                </div>
              </div>
            )}
          </section>

          <GoogleSheetSyncCard
            config={config}
            workspace={workspace}
            connectingGoogle={connectingGoogle}
            onConnectGoogle={onConnectGoogle}
            onDisconnectGoogle={onDisconnectGoogle}
            onSynced={onRefresh}
          />
        </div>
      )}

      {/* TAB 2B: FAQ MANAGER */}
      {isAdmin && activeTab === 'faqs' && <AdminFaqManager />}

      {/* TAB 5: HALAL VENTURES */}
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
