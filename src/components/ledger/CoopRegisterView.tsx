'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  ExternalLink,
  HandCoins,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import { queryKeys } from '../../lib/queryKeys.ts';
import type {
  CoopRegisterLoanSummary,
  CoopRegisterSavingsSummary,
  CoopRegisterTab,
  FundConfig,
  LoanRequest,
} from '../../types/cooperative.ts';
import { api } from '../../utils/api.ts';
import {
  formatBillingMonth,
  formatMoney,
  formatShortDate,
  getDhakaCurrentYearMonth,
} from '../../utils/format.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../../utils/modalLock.ts';
import { StatusText } from '../layout/StatusText.tsx';

type LoanFilterKey = 'all' | 'active' | 'repaid' | 'in_review' | 'deferred' | 'rejected';
type SavingsFilterKey = 'all' | 'approved' | 'pending' | 'rejected';

const LOAN_IN_REVIEW_SET = new Set<LoanRequest['status']>([
  'pending_manager_review',
  'pending_shura_review',
  'pending_vote',
  'pending_accounts_decision',
  'approved_pending_disbursement',
]);

const LOAN_REJECTED_SET = new Set<LoanRequest['status']>(['rejected', 'shura_declined']);

const SURFACE_CLASS =
  'bg-white/95 dark:bg-[#001E2B]/92 backdrop-blur-xl border border-slate-200/85 dark:border-[#163948] rounded-2xl';

interface CoopRegisterViewProps {
  config: FundConfig | null;
  requestedTab?: { tab: CoopRegisterTab; key: number } | null;
  onTabChange?: (tab: CoopRegisterTab) => void;
  onViewMemberProfile?: (memberId: string) => void;
}

function getRepaymentPct(loan: CoopRegisterLoanSummary): number {
  if (!loan.amount || loan.amount <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((loan.totalRepaid / loan.amount) * 100)));
}

function RegisterSkeletonRows() {
  return (
    <div className="divide-y divide-slate-100 dark:divide-[#163948]" aria-busy="true">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="px-3.5 sm:px-4 py-3 grid grid-cols-12 gap-3 items-center"
        >
          <div className="col-span-7 sm:col-span-4 space-y-1.5">
            <Skeleton height={13} width="68%" />
            <Skeleton height={10} width="45%" />
          </div>
          <div className="hidden sm:block sm:col-span-2">
            <Skeleton height={13} width="72%" />
          </div>
          <div className="hidden md:block md:col-span-2">
            <Skeleton height={11} width="80%" />
          </div>
          <div className="hidden md:block md:col-span-2">
            <Skeleton height={11} width="75%" />
          </div>
          <div className="col-span-5 sm:col-span-2 flex justify-end">
            <Skeleton height={13} width="68%" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface RegisterDetailDrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  closeAriaLabel: string;
  privacyFooter: string;
  viewProfileLabel?: string;
  onViewProfile?: () => void;
  children: React.ReactNode;
}

function RegisterDetailDrawer({
  open,
  title,
  onClose,
  closeAriaLabel,
  privacyFooter,
  viewProfileLabel,
  onViewProfile,
  children,
}: RegisterDetailDrawerProps) {
  const modalTokenRef = useRef<symbol | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const token = Symbol('coop-register-drawer');
    modalTokenRef.current = token;
    const unregister = registerTopModal(token);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopModal(token)) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregister();
      modalTokenRef.current = null;
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.button
            type="button"
            aria-label={closeAriaLabel}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] cursor-pointer"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-lg h-full bg-white dark:bg-[#001E2B] border-l border-slate-200/90 dark:border-[#163948] shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-[#163948] flex items-center justify-between gap-3 shrink-0">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeAriaLabel}
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#1F4A5C] text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[#082B39] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {children}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-[#163948] bg-slate-50/70 dark:bg-[#001824] shrink-0 space-y-3">
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400 flex items-start gap-2">
                <ShieldCheck
                  className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00ED64] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{privacyFooter}</span>
              </p>
              <div className="flex items-center justify-end gap-2">
                {onViewProfile && viewProfileLabel && (
                  <button
                    type="button"
                    onClick={onViewProfile}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-[#00ED64] dark:hover:bg-[#19f474] dark:text-[#001E2B] transition-colors cursor-pointer"
                  >
                    <span>{viewProfileLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1F4A5C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#082B39] transition-colors cursor-pointer"
                >
                  {closeAriaLabel}
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export function CoopRegisterView({
  config,
  requestedTab,
  onTabChange,
  onViewMemberProfile,
}: CoopRegisterViewProps) {
  const tNav = useTranslations('Navigation');
  const tReg = useTranslations('CoopRegister');
  const tCommon = useTranslations('Common');

  const currentMonthKey = useMemo(() => getDhakaCurrentYearMonth().monthKey, []);
  const [activeTab, setActiveTab] = useState<CoopRegisterTab>(
    requestedTab?.tab ?? 'qard-hasan'
  );
  const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);
  const [loanStatusFilter, setLoanStatusFilter] = useState<LoanFilterKey>('all');
  const [loanMonthFilter, setLoanMonthFilter] = useState<string>(currentMonthKey);
  const [loanSearch, setLoanSearch] = useState('');
  const [savingsStatusFilter, setSavingsStatusFilter] = useState<SavingsFilterKey>('all');
  const [savingsMonthFilter, setSavingsMonthFilter] = useState<string>(currentMonthKey);
  const [savingsSearch, setSavingsSearch] = useState('');
  const [selectedLoan, setSelectedLoan] = useState<CoopRegisterLoanSummary | null>(null);
  const [selectedSavings, setSelectedSavings] = useState<CoopRegisterSavingsSummary | null>(null);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab?.tab, requestedTab?.key]);

  const loansQuery = useQuery({
    queryKey: queryKeys.dashboard.coopRegisterLoans(),
    queryFn: () => api.getCoopRegisterLoans(),
    enabled: activeTab === 'qard-hasan',
    staleTime: 30_000,
  });

  const savingsQuery = useQuery({
    queryKey: queryKeys.dashboard.coopRegisterSavings(),
    queryFn: () => api.getCoopRegisterSavings(),
    enabled: activeTab === 'savings',
    staleTime: 30_000,
  });

  const currency =
    (activeTab === 'qard-hasan' ? loansQuery.data?.currency : savingsQuery.data?.currency) ??
    config?.currency ??
    'BDT';

  const handleSelectTab = (tab: CoopRegisterTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const monthFilteredLoans = useMemo(() => {
    const items = loansQuery.data?.items ?? [];
    if (loanMonthFilter === 'all') return items;
    return items.filter((loan) => loan.monthKey === loanMonthFilter);
  }, [loansQuery.data?.items, loanMonthFilter]);

  const filteredLoans = useMemo(() => {
    const query = loanSearch.trim().toLowerCase();
    return monthFilteredLoans.filter((loan) => {
      if (loanStatusFilter === 'active' && loan.status !== 'active') return false;
      if (loanStatusFilter === 'repaid' && loan.status !== 'repaid') return false;
      if (loanStatusFilter === 'in_review' && !LOAN_IN_REVIEW_SET.has(loan.status)) return false;
      if (loanStatusFilter === 'deferred' && loan.status !== 'deferred_next_month') return false;
      if (loanStatusFilter === 'rejected' && !LOAN_REJECTED_SET.has(loan.status)) return false;
      if (!query) return true;
      return (
        loan.borrowerName.toLowerCase().includes(query) ||
        loan.borrowerCode.toLowerCase().includes(query) ||
        loan.applicationId.toLowerCase().includes(query) ||
        loan.purpose.toLowerCase().includes(query)
      );
    });
  }, [monthFilteredLoans, loanStatusFilter, loanSearch]);

  const monthFilteredSavings = useMemo(() => {
    const items = savingsQuery.data?.items ?? [];
    if (savingsMonthFilter === 'all') return items;
    return items.filter((row) => row.billingMonth === savingsMonthFilter);
  }, [savingsQuery.data?.items, savingsMonthFilter]);

  const filteredSavings = useMemo(() => {
    const query = savingsSearch.trim().toLowerCase();
    return monthFilteredSavings.filter((row) => {
      if (savingsStatusFilter === 'approved' && row.status !== 'approved') return false;
      if (
        savingsStatusFilter === 'pending' &&
        row.status !== 'pending' &&
        row.status !== 'awaiting_recipient_ack'
      ) {
        return false;
      }
      if (savingsStatusFilter === 'rejected' && row.status !== 'rejected') return false;
      if (!query) return true;
      return (
        row.memberName.toLowerCase().includes(query) ||
        row.memberCode.toLowerCase().includes(query) ||
        row.maskedReference.toLowerCase().includes(query) ||
        row.providerName.toLowerCase().includes(query)
      );
    });
  }, [monthFilteredSavings, savingsStatusFilter, savingsSearch]);

  const savingsApprovedTotalForMonth = useMemo(
    () =>
      monthFilteredSavings
        .filter((r) => r.status === 'approved')
        .reduce((sum, r) => sum + r.amount, 0),
    [monthFilteredSavings]
  );

  const loanCounts = useMemo(
    () => ({
      all: monthFilteredLoans.length,
      active: monthFilteredLoans.filter((l) => l.status === 'active').length,
      repaid: monthFilteredLoans.filter((l) => l.status === 'repaid').length,
      in_review: monthFilteredLoans.filter((l) => LOAN_IN_REVIEW_SET.has(l.status)).length,
      deferred: monthFilteredLoans.filter((l) => l.status === 'deferred_next_month').length,
      rejected: monthFilteredLoans.filter((l) => LOAN_REJECTED_SET.has(l.status)).length,
    }),
    [monthFilteredLoans]
  );

  const savingsCounts = useMemo(
    () => ({
      all: monthFilteredSavings.length,
      approved: monthFilteredSavings.filter((c) => c.status === 'approved').length,
      pending: monthFilteredSavings.filter(
        (c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack'
      ).length,
      rejected: monthFilteredSavings.filter((c) => c.status === 'rejected').length,
    }),
    [monthFilteredSavings]
  );

  const loanMonthOptions = useMemo(() => {
    const months = new Set(loansQuery.data?.availableMonths ?? []);
    months.add(currentMonthKey);
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [loansQuery.data?.availableMonths, currentMonthKey]);

  const savingsMonthOptions = useMemo(() => {
    const months = new Set(savingsQuery.data?.availableMonths ?? []);
    months.add(currentMonthKey);
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [savingsQuery.data?.availableMonths, currentMonthKey]);

  const tabs = useMemo(
    () => [
      {
        id: 'qard-hasan' as const,
        label: tNav('coopRegisterTabs.qardHasan'),
        Icon: HandCoins,
      },
      {
        id: 'savings' as const,
        label: tNav('coopRegisterTabs.savings'),
        Icon: Wallet,
      },
    ],
    [tNav]
  );

  const loanFilterOptions: Array<{ key: LoanFilterKey; label: string; count: number }> = [
    { key: 'all', label: tReg('filters.all'), count: loanCounts.all },
    { key: 'active', label: tReg('filters.active'), count: loanCounts.active },
    { key: 'repaid', label: tReg('filters.repaid'), count: loanCounts.repaid },
    { key: 'in_review', label: tReg('filters.in_review'), count: loanCounts.in_review },
    { key: 'deferred', label: tReg('filters.deferred'), count: loanCounts.deferred },
    { key: 'rejected', label: tReg('filters.rejected'), count: loanCounts.rejected },
  ];

  const savingsFilterOptions: Array<{ key: SavingsFilterKey; label: string; count: number }> = [
    { key: 'all', label: tReg('filters.all'), count: savingsCounts.all },
    { key: 'approved', label: tReg('filters.approved'), count: savingsCounts.approved },
    { key: 'pending', label: tReg('filters.pending'), count: savingsCounts.pending },
    { key: 'rejected', label: tReg('filters.rejected'), count: savingsCounts.rejected },
  ];

  const activeQuery = activeTab === 'qard-hasan' ? loansQuery : savingsQuery;

  const resetLoanFilters = () => {
    setLoanStatusFilter('all');
    setLoanMonthFilter('all');
    setLoanSearch('');
  };

  const resetSavingsFilters = () => {
    setSavingsStatusFilter('all');
    setSavingsMonthFilter('all');
    setSavingsSearch('');
  };

  return (
    <div className="space-y-3">
      {/* Compact single-row tab & utility bar */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={tNav('coopRegisterTabs.tablistAria')}
          className="inline-flex flex-1 sm:flex-none rounded-xl border border-slate-200/90 dark:border-[#163948] bg-white/80 dark:bg-[#001824] p-1 gap-1"
        >
          {tabs.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                id={`coop-register-tab-${id}`}
                role="tab"
                type="button"
                aria-selected={active}
                aria-controls={`coop-register-panel-${id}`}
                onClick={() => handleSelectTab(id)}
                className={`relative flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-800 dark:text-[#00ED64]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="coop-register-active-tab"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-emerald-50/90 dark:bg-[#082B39] border border-emerald-200/90 dark:border-[#00ED64]/35 shadow-sm"
                  />
                )}
                <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeTab === 'savings' && savingsQuery.data && (
            <span
              title={tReg('summary.approvedTotalAmount')}
              className="hidden sm:inline-flex items-center px-2.5 h-9 rounded-lg border border-slate-200/80 dark:border-[#163948] bg-white/80 dark:bg-[#001824] text-xs font-mono font-bold tabular-nums text-emerald-700 dark:text-[#00ED64] whitespace-nowrap"
            >
              {formatMoney(savingsApprovedTotalForMonth, currency)}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowPrivacyInfo((v) => !v)}
            aria-expanded={showPrivacyInfo}
            aria-label={tReg('readOnlyLabel')}
            title={tReg('privacyNote')}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              showPrivacyInfo
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-[#00ED64]/45 dark:bg-[#023430] dark:text-[#00ED64]'
                : 'border-slate-200/90 bg-white/85 text-slate-500 hover:text-slate-900 dark:border-[#163948] dark:bg-[#001824] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Info className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => activeQuery.refetch()}
            disabled={activeQuery.isFetching}
            aria-label={tCommon('refresh')}
            title={tCommon('refresh')}
            className="w-9 h-9 rounded-xl border border-slate-200/90 bg-white/85 text-slate-600 hover:text-slate-900 dark:border-[#163948] dark:bg-[#001824] dark:text-slate-300 dark:hover:text-white disabled:opacity-60 flex items-center justify-center transition-colors cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${activeQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Collapsible privacy note (hidden by default so main content leads) */}
      <AnimatePresence initial={false}>
        {showPrivacyInfo && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div className="px-3.5 py-2.5 rounded-xl border border-emerald-200/70 dark:border-[#0B5340] bg-emerald-50/55 dark:bg-[#023430]/45 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 flex items-start gap-2">
              <ShieldCheck
                className="w-3.5 h-3.5 text-emerald-700 dark:text-[#00ED64] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                <strong className="font-semibold text-slate-800 dark:text-white">
                  {tReg('readOnlyLabel')}
                </strong>
                {' · '}
                {tReg('privacyNote')}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Panel */}
      <section
        id={`coop-register-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`coop-register-tab-${activeTab}`}
        className={`${SURFACE_CLASS} overflow-hidden`}
      >
        {/* Compact Filter Toolbar */}
        <div className="px-3 sm:px-4 py-2.5 border-b border-slate-100 dark:border-[#163948] space-y-2">
          {/* Row 1: Search + Month Dropdown inline */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={activeTab === 'qard-hasan' ? loanSearch : savingsSearch}
                onChange={(e) =>
                  activeTab === 'qard-hasan'
                    ? setLoanSearch(e.target.value)
                    : setSavingsSearch(e.target.value)
                }
                placeholder={
                  activeTab === 'qard-hasan'
                    ? tReg('filters.searchLoansPlaceholder')
                    : tReg('filters.searchSavingsPlaceholder')
                }
                className="w-full h-9 pl-8 pr-7 rounded-lg border border-slate-200 dark:border-[#1F4A5C] bg-white dark:bg-[#001824] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
              {(activeTab === 'qard-hasan' ? loanSearch : savingsSearch) && (
                <button
                  type="button"
                  onClick={() =>
                    activeTab === 'qard-hasan' ? setLoanSearch('') : setSavingsSearch('')
                  }
                  aria-label={tReg('filters.clearSearch')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              id="coop-register-month-filter"
              aria-label={tReg('filters.monthLabel')}
              value={activeTab === 'qard-hasan' ? loanMonthFilter : savingsMonthFilter}
              onChange={(e) =>
                activeTab === 'qard-hasan'
                  ? setLoanMonthFilter(e.target.value)
                  : setSavingsMonthFilter(e.target.value)
              }
              className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-[#1F4A5C] bg-white dark:bg-[#001824] text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 cursor-pointer shrink-0 max-w-[130px] sm:max-w-[155px]"
            >
              <option value="all">{tReg('filters.allMonths')}</option>
              {(activeTab === 'qard-hasan' ? loanMonthOptions : savingsMonthOptions).map(
                (month) => (
                  <option key={month} value={month}>
                    {formatBillingMonth(month)}
                  </option>
                )
              )}
            </select>
          </div>

          {/* Row 2: Hidden-scrollbar status chips + mobile approved total */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
              {activeTab === 'qard-hasan'
                ? loanFilterOptions.map((opt) => {
                    const selected = loanStatusFilter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setLoanStatusFilter(opt.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                          selected
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-[#023430] dark:border-[#00ED64]/45 dark:text-[#00ED64]'
                            : 'bg-white border-slate-200/85 text-slate-600 hover:bg-slate-50 dark:bg-[#001E2B] dark:border-[#163948] dark:text-slate-300 dark:hover:bg-[#082B39]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {!loansQuery.isLoading && (
                          <span className="font-mono tabular-nums opacity-75">{opt.count}</span>
                        )}
                      </button>
                    );
                  })
                : savingsFilterOptions.map((opt) => {
                    const selected = savingsStatusFilter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSavingsStatusFilter(opt.key)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] sm:text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                          selected
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-[#023430] dark:border-[#00ED64]/45 dark:text-[#00ED64]'
                            : 'bg-white border-slate-200/85 text-slate-600 hover:bg-slate-50 dark:bg-[#001E2B] dark:border-[#163948] dark:text-slate-300 dark:hover:bg-[#082B39]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {!savingsQuery.isLoading && (
                          <span className="font-mono tabular-nums opacity-75">{opt.count}</span>
                        )}
                      </button>
                    );
                  })}
            </div>

            {activeTab === 'savings' && savingsQuery.data && (
              <span
                title={tReg('summary.approvedTotalAmount')}
                className="sm:hidden text-xs font-mono font-bold tabular-nums text-emerald-700 dark:text-[#00ED64] whitespace-nowrap shrink-0"
              >
                {formatMoney(savingsApprovedTotalForMonth, currency)}
              </span>
            )}
          </div>
        </div>

        {/* Loading State */}
        {activeQuery.isLoading && <RegisterSkeletonRows />}

        {/* Error State */}
        {!activeQuery.isLoading && activeQuery.isError && (
          <div className="px-5 py-10 text-center space-y-3">
            <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">
              {tReg('loadErrorTitle')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {activeQuery.error instanceof Error
                ? activeQuery.error.message
                : tReg('loadErrorFallback')}
            </p>
            <button
              type="button"
              onClick={() => activeQuery.refetch()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-[#00ED64] dark:text-[#001E2B] transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tCommon('retry')}</span>
            </button>
          </div>
        )}

        {/* Qard Hasan List */}
        {activeTab === 'qard-hasan' && !loansQuery.isLoading && !loansQuery.isError && (
          filteredLoans.length === 0 ? (
            <div className="px-5 py-12 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {tReg('empty.loansTitle')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tReg('empty.loansSubtitle')}
              </p>
              {(loanStatusFilter !== 'all' ||
                loanMonthFilter !== 'all' ||
                loanSearch.trim()) && (
                <button
                  type="button"
                  onClick={resetLoanFilters}
                  className="mt-1 inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1F4A5C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#082B39] cursor-pointer"
                >
                  {tCommon('resetFilters')}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-[#163948] text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-2.5">{tReg('table.member')}</th>
                      <th className="px-3 py-2.5">{tReg('table.applicationId')}</th>
                      <th className="px-3 py-2.5 text-right">{tReg('table.amount')}</th>
                      <th className="px-3 py-2.5 text-right">{tReg('table.repaid')}</th>
                      <th className="px-3 py-2.5 text-right">{tReg('table.remaining')}</th>
                      <th className="px-3 py-2.5 w-36">{tReg('table.progress')}</th>
                      <th className="px-3 py-2.5">{tReg('table.status')}</th>
                      <th className="px-4 py-2.5 text-right">{tReg('table.requestedDate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#163948] text-xs">
                    {filteredLoans.map((loan) => {
                      const pct = getRepaymentPct(loan);
                      return (
                        <tr
                          key={loan.id}
                          onClick={() => setSelectedLoan(loan)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedLoan(loan);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          className="hover:bg-slate-50/90 dark:hover:bg-[#082B39]/60 focus:outline-none focus:bg-emerald-50/40 dark:focus:bg-[#023430]/50 transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-white truncate max-w-[180px]">
                              {loan.borrowerName}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {loan.borrowerCode}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {loan.applicationId}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            {formatMoney(loan.amount, currency)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-[#00ED64] whitespace-nowrap">
                            {formatMoney(loan.totalRepaid, currency)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                            {formatMoney(loan.remainingBalance, currency)}
                          </td>
                          <td className="px-3 py-3">
                            <div className="space-y-1">
                              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#082B39] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500 dark:bg-[#00ED64]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                              <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {loan.installments.length > 0
                                  ? tReg('table.installmentsRatio', {
                                      paid: loan.paidInstallmentsCount,
                                      total: loan.installments.length,
                                    })
                                  : `${pct}%`}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusText status={loan.status} />
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 justify-end">
                              <span>{formatShortDate(loan.requestedAt)}</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Rows */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-[#163948]">
                {filteredLoans.map((loan) => {
                  const pct = getRepaymentPct(loan);
                  return (
                    <button
                      key={loan.id}
                      type="button"
                      onClick={() => setSelectedLoan(loan)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50/90 dark:hover:bg-[#082B39]/60 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                          {loan.borrowerName}
                        </span>
                        <span className="text-[13px] font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                          {formatMoney(loan.amount, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                          {loan.borrowerCode} · {loan.applicationId}
                        </span>
                        <StatusText status={loan.status} />
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-1 flex-1 rounded-full bg-slate-100 dark:bg-[#082B39] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500 dark:bg-[#00ED64]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {pct}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )
        )}

        {/* Savings List */}
        {activeTab === 'savings' && !savingsQuery.isLoading && !savingsQuery.isError && (
          filteredSavings.length === 0 ? (
            <div className="px-5 py-12 text-center space-y-2.5">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {tReg('empty.savingsTitle')}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tReg('empty.savingsSubtitle')}
              </p>
              {(savingsStatusFilter !== 'all' ||
                savingsMonthFilter !== 'all' ||
                savingsSearch.trim()) && (
                <button
                  type="button"
                  onClick={resetSavingsFilters}
                  className="mt-1 inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1F4A5C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#082B39] cursor-pointer"
                >
                  {tCommon('resetFilters')}
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-[#163948] text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-2.5">{tReg('table.member')}</th>
                      <th className="px-3 py-2.5">{tReg('table.month')}</th>
                      <th className="px-3 py-2.5 text-right">{tReg('table.amount')}</th>
                      <th className="px-3 py-2.5">{tReg('table.channel')}</th>
                      <th className="px-3 py-2.5">{tReg('table.reference')}</th>
                      <th className="px-3 py-2.5">{tReg('table.status')}</th>
                      <th className="px-4 py-2.5 text-right">{tReg('table.submittedDate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#163948] text-xs">
                    {filteredSavings.map((row) => {
                      const channelLabel =
                        row.settlementChannel === 'p2p'
                          ? tReg('table.p2pChannel')
                          : tReg('table.centralChannel');
                      const typeLabel =
                        row.channel === 'bank' ? tReg('table.bank') : tReg('table.mfs');
                      return (
                        <tr
                          key={row.id}
                          onClick={() => setSelectedSavings(row)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedSavings(row);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          className="hover:bg-slate-50/90 dark:hover:bg-[#082B39]/60 focus:outline-none focus:bg-emerald-50/40 dark:focus:bg-[#023430]/50 transition-colors cursor-pointer"
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900 dark:text-white truncate max-w-[180px]">
                              {row.memberName}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {row.memberCode}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                            {formatBillingMonth(row.billingMonth)}
                          </td>
                          <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-[#00ED64] whitespace-nowrap">
                            {formatMoney(row.amount, currency)}
                          </td>
                          <td className="px-3 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {typeLabel} · {row.providerName} · {channelLabel}
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {row.maskedReference}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <StatusText status={row.status} />
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 justify-end">
                              <span>{formatShortDate(row.submittedAt)}</span>
                              <ChevronRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Compact Rows (2 tight lines) */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-[#163948]">
                {filteredSavings.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSelectedSavings(row)}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50/90 dark:hover:bg-[#082B39]/60 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                        {row.memberName}
                      </span>
                      <span className="text-[13px] font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00ED64] shrink-0">
                        {formatMoney(row.amount, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                        {row.memberCode} · {row.maskedReference}
                      </span>
                      <StatusText status={row.status} />
                    </div>
                  </button>
                ))}
              </div>
            </>
          )
        )}
      </section>

      {/* Loan Detail Slide-Over Drawer */}
      <RegisterDetailDrawer
        open={Boolean(selectedLoan)}
        title={tReg('drawer.loanTitle')}
        onClose={() => setSelectedLoan(null)}
        closeAriaLabel={tReg('drawer.closeDrawer')}
        privacyFooter={tReg('drawer.privacyFooter')}
        viewProfileLabel={
          onViewMemberProfile && selectedLoan ? tReg('drawer.viewMemberProfile') : undefined
        }
        onViewProfile={
          onViewMemberProfile && selectedLoan
            ? () => {
                const targetId = selectedLoan.borrowerId;
                setSelectedLoan(null);
                onViewMemberProfile(targetId);
              }
            : undefined
        }
      >
        {selectedLoan && (
          <>
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-[#163948]">
              <div className="min-w-0 space-y-0.5">
                <div className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {selectedLoan.borrowerName}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedLoan.borrowerCode} · {selectedLoan.applicationId}
                </div>
              </div>
              <StatusText status={selectedLoan.status} />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-slate-200/80 dark:border-[#163948] p-3 bg-slate-50/70 dark:bg-[#001824]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tReg('drawer.approvedAmount')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(selectedLoan.amount, currency)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-[#163948] p-3 bg-slate-50/70 dark:bg-[#001824]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tReg('drawer.repaidAmount')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00ED64] mt-0.5">
                  {formatMoney(selectedLoan.totalRepaid, currency)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-[#163948] p-3 bg-slate-50/70 dark:bg-[#001824]">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {tReg('drawer.remainingAmount')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(selectedLoan.remainingBalance, currency)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-400">
                  {tReg('drawer.repaymentProgress')}
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {getRepaymentPct(selectedLoan)}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-[#082B39] overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 dark:bg-[#00ED64]"
                  style={{ width: `${getRepaymentPct(selectedLoan)}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs pt-2 border-t border-slate-100 dark:border-[#163948]">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">
                  {tReg('drawer.monthlyInstallment')}
                </dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(selectedLoan.monthlyInstallment, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.duration')}</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                  {tReg('drawer.monthsCount', { count: selectedLoan.installmentMonths })}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.requestedAt')}</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                  {formatShortDate(selectedLoan.requestedAt)}
                </dd>
              </div>
              {selectedLoan.approvedAt && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.approvedAt')}</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                    {formatShortDate(selectedLoan.approvedAt)}
                  </dd>
                </div>
              )}
              {selectedLoan.disbursedAt && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.disbursedAt')}</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                    {formatShortDate(selectedLoan.disbursedAt)}
                  </dd>
                </div>
              )}
              {selectedLoan.completedAt && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.completedAt')}</dt>
                  <dd className="font-mono tabular-nums text-emerald-700 dark:text-[#00ED64] mt-0.5">
                    {formatShortDate(selectedLoan.completedAt)}
                  </dd>
                </div>
              )}
              {selectedLoan.deferredToMonth && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.deferredTo')}</dt>
                  <dd className="font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                    {formatBillingMonth(selectedLoan.deferredToMonth)}
                  </dd>
                </div>
              )}
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.purpose')}</dt>
                <dd className="text-slate-800 dark:text-slate-200 mt-0.5 leading-relaxed">
                  {selectedLoan.purpose}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-[#163948]">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {tReg('drawer.approvalSummary')}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                {tReg('drawer.shuraSignatures', {
                  signed: selectedLoan.shuraVotesCount,
                  required: selectedLoan.shuraRequiredSignatures,
                  round: selectedLoan.shuraReviewRound,
                })}
              </p>
              <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">{tReg('drawer.disbursementSummary')}:</span>
                {selectedLoan.hasDisbursement ? (
                  <>
                    <span>
                      {selectedLoan.disbursementChannel === 'bank'
                        ? tReg('table.bank')
                        : selectedLoan.disbursementChannel === 'mfs'
                          ? tReg('table.mfs')
                          : tReg('table.centralChannel')}
                      {selectedLoan.disbursementProvider
                        ? ` · ${selectedLoan.disbursementProvider}`
                        : ''}
                    </span>
                    {selectedLoan.disbursementRefMasked && (
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        · {selectedLoan.disbursementRefMasked}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    {tReg('drawer.disbursementPending')}
                  </span>
                )}
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-[#163948]">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {tReg('drawer.installmentsTitle')}
              </h4>
              {selectedLoan.installments.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {tReg('drawer.noInstallments')}
                </p>
              ) : (
                <div className="rounded-xl border border-slate-200/80 dark:border-[#163948] overflow-hidden">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#001824] border-b border-slate-200/70 dark:border-[#163948] text-slate-500 dark:text-slate-400">
                        <th className="px-2.5 py-2">{tReg('drawer.installmentNum')}</th>
                        <th className="px-2 py-2">{tReg('drawer.dueDate')}</th>
                        <th className="px-2 py-2 text-right">{tReg('drawer.paidAmount')}</th>
                        <th className="px-2.5 py-2 text-right">{tReg('table.status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#163948]">
                      {selectedLoan.installments.map((inst) => (
                        <tr key={inst.installmentNumber}>
                          <td className="px-2.5 py-2 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {inst.installmentNumber}
                          </td>
                          <td className="px-2 py-2 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                            <div>{formatShortDate(inst.dueDate)}</div>
                            {inst.maskedReference && (
                              <div className="text-[10px] text-slate-400">
                                {inst.maskedReference}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-100">
                            {formatMoney(inst.paidAmount, currency)} /{' '}
                            {formatMoney(inst.amount, currency)}
                          </td>
                          <td className="px-2.5 py-2 text-right">
                            <StatusText status={inst.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </RegisterDetailDrawer>

      {/* Savings Detail Slide-Over Drawer */}
      <RegisterDetailDrawer
        open={Boolean(selectedSavings)}
        title={tReg('drawer.savingsTitle')}
        onClose={() => setSelectedSavings(null)}
        closeAriaLabel={tReg('drawer.closeDrawer')}
        privacyFooter={tReg('drawer.privacyFooter')}
        viewProfileLabel={
          onViewMemberProfile && selectedSavings ? tReg('drawer.viewMemberProfile') : undefined
        }
        onViewProfile={
          onViewMemberProfile && selectedSavings
            ? () => {
                const targetId = selectedSavings.userId;
                setSelectedSavings(null);
                onViewMemberProfile(targetId);
              }
            : undefined
        }
      >
        {selectedSavings && (
          <>
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-[#163948]">
              <div className="min-w-0 space-y-0.5">
                <div className="text-base font-bold text-slate-900 dark:text-white truncate">
                  {selectedSavings.memberName}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedSavings.memberCode}
                </div>
              </div>
              <StatusText status={selectedSavings.status} />
            </div>

            <div className="rounded-xl border border-emerald-200/80 dark:border-[#0B5340] p-4 bg-emerald-50/50 dark:bg-[#023430]/50 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs text-emerald-800 dark:text-emerald-300">
                  {tReg('drawer.billingMonth')}
                </div>
                <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatBillingMonth(selectedSavings.billingMonth)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-emerald-800 dark:text-emerald-300">
                  {tReg('table.amount')}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00ED64]">
                  {formatMoney(selectedSavings.amount, currency)}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5 text-xs pt-1">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">
                  {tReg('drawer.channelProvider')}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {selectedSavings.channel === 'bank' ? tReg('table.bank') : tReg('table.mfs')} ·{' '}
                  {selectedSavings.providerName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.settlement')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {selectedSavings.settlementChannel === 'p2p'
                    ? tReg('table.p2pChannel')
                    : tReg('table.centralChannel')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.maskedRef')}</dt>
                <dd className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedSavings.maskedReference}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.submittedAt')}</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                  {formatShortDate(selectedSavings.submittedAt)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.reviewedAt')}</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5">
                  {selectedSavings.reviewedAt
                    ? formatShortDate(selectedSavings.reviewedAt)
                    : tReg('drawer.notReviewedYet')}
                </dd>
              </div>
            </dl>
          </>
        )}
      </RegisterDetailDrawer>
    </div>
  );
}
