'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronRight,
  ExternalLink,
  HandCoins,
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
          className="px-4 py-3.5 grid grid-cols-12 gap-3 items-center"
        >
          <div className="col-span-5 sm:col-span-4 space-y-1.5">
            <Skeleton height={14} width="68%" />
            <Skeleton height={11} width="42%" />
          </div>
          <div className="col-span-3 sm:col-span-2">
            <Skeleton height={14} width="78%" />
          </div>
          <div className="hidden sm:block sm:col-span-2">
            <Skeleton height={14} width="65%" />
          </div>
          <div className="hidden md:block md:col-span-2">
            <Skeleton height={12} width="82%" />
          </div>
          <div className="col-span-4 sm:col-span-2 flex justify-end">
            <Skeleton height={14} width="70%" />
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
        <div className="fixed inset-0 z-[90] flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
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
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00ED64] shrink-0 mt-0.5" aria-hidden="true" />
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

  const filteredLoans = useMemo(() => {
    const items = loansQuery.data?.items ?? [];
    const query = loanSearch.trim().toLowerCase();
    return items.filter((loan) => {
      if (loanMonthFilter !== 'all' && loan.monthKey !== loanMonthFilter) return false;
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
  }, [loansQuery.data?.items, loanMonthFilter, loanStatusFilter, loanSearch]);

  const filteredSavings = useMemo(() => {
    const items = savingsQuery.data?.items ?? [];
    const query = savingsSearch.trim().toLowerCase();
    return items.filter((row) => {
      if (savingsMonthFilter !== 'all' && row.billingMonth !== savingsMonthFilter) return false;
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
  }, [savingsQuery.data?.items, savingsMonthFilter, savingsStatusFilter, savingsSearch]);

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

  const loanFilterOptions: Array<{ key: LoanFilterKey; label: string; count?: number }> = [
    { key: 'all', label: tReg('filters.all'), count: loansQuery.data?.counts.total },
    { key: 'active', label: tReg('filters.active'), count: loansQuery.data?.counts.active },
    { key: 'repaid', label: tReg('filters.repaid'), count: loansQuery.data?.counts.repaid },
    { key: 'in_review', label: tReg('filters.in_review'), count: loansQuery.data?.counts.inReview },
    { key: 'deferred', label: tReg('filters.deferred'), count: loansQuery.data?.counts.deferred },
    { key: 'rejected', label: tReg('filters.rejected'), count: loansQuery.data?.counts.rejected },
  ];

  const savingsFilterOptions: Array<{ key: SavingsFilterKey; label: string; count?: number }> = [
    { key: 'all', label: tReg('filters.all'), count: savingsQuery.data?.counts.total },
    { key: 'approved', label: tReg('filters.approved'), count: savingsQuery.data?.counts.approved },
    { key: 'pending', label: tReg('filters.pending'), count: savingsQuery.data?.counts.pending },
    { key: 'rejected', label: tReg('filters.rejected'), count: savingsQuery.data?.counts.rejected },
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
    <div className="space-y-4">
      {/* Header & Segmented Tab Bar */}
      <section className={`${SURFACE_CLASS} p-4 sm:p-5 space-y-3.5`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {tReg('title')}
              </h2>
              <span className="text-[11px] font-medium text-emerald-700 dark:text-[#00ED64] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                {tReg('readOnlyLabel')}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              {tReg('subtitle')}
            </p>
          </div>

          <button
            type="button"
            onClick={() => activeQuery.refetch()}
            disabled={activeQuery.isFetching}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1F4A5C] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#082B39] disabled:opacity-60 transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${activeQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{activeQuery.isFetching ? tReg('refreshing') : tCommon('refresh')}</span>
          </button>
        </div>

        {/* Hairline privacy note */}
        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 pt-2.5 border-t border-slate-100 dark:border-[#163948]">
          {tReg('privacyNote')}
        </p>

        {/* Segmented tabs matching FinancialLedgerView */}
        <div className="pt-1">
          <div
            role="tablist"
            aria-label={tNav('coopRegisterTabs.tablistAria')}
            className="inline-flex w-full sm:w-auto rounded-xl border border-slate-200/90 dark:border-[#163948] bg-slate-50/90 dark:bg-[#001824] p-1 gap-1"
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
                      className="absolute inset-0 rounded-lg bg-white dark:bg-[#082B39] border border-emerald-200/80 dark:border-[#00ED64]/35 shadow-sm"
                    />
                  )}
                  <Icon className="relative z-10 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Content Panel */}
      <section
        id={`coop-register-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`coop-register-tab-${activeTab}`}
        className={`${SURFACE_CLASS} overflow-hidden`}
      >
        {/* Hairline summary strip */}
        {activeTab === 'qard-hasan' && loansQuery.data && (
          <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-[#163948] bg-slate-50/60 dark:bg-[#001824]/70 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.totalLoans')}:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {loansQuery.data.counts.total}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.activeLoans')}:{' '}
              <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {loansQuery.data.counts.active}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.repaidLoans')}:{' '}
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-[#00ED64]">
                {loansQuery.data.counts.repaid}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.inReviewLoans')}:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {loansQuery.data.counts.inReview}
              </strong>
            </span>
          </div>
        )}

        {activeTab === 'savings' && savingsQuery.data && (
          <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-[#163948] bg-slate-50/60 dark:bg-[#001824]/70 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.totalSavingsEntries')}:{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {savingsQuery.data.counts.total}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.approvedSavings')}:{' '}
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-[#00ED64]">
                {savingsQuery.data.counts.approved}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.pendingSavings')}:{' '}
              <strong className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {savingsQuery.data.counts.pending}
              </strong>
            </span>
            <span className="text-slate-600 dark:text-slate-400">
              {tReg('summary.approvedTotalAmount')}:{' '}
              <strong className="font-mono tabular-nums text-emerald-700 dark:text-[#00ED64]">
                {formatMoney(savingsQuery.data.counts.totalApprovedAmount, currency)}
              </strong>
            </span>
          </div>
        )}

        {/* Filter & Search Toolbar */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-[#163948] space-y-2.5">
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                className="w-full h-9 pl-9 pr-8 rounded-lg border border-slate-200 dark:border-[#1F4A5C] bg-white dark:bg-[#001824] text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
              {(activeTab === 'qard-hasan' ? loanSearch : savingsSearch) && (
                <button
                  type="button"
                  onClick={() =>
                    activeTab === 'qard-hasan' ? setLoanSearch('') : setSavingsSearch('')
                  }
                  aria-label={tReg('filters.clearSearch')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="coop-register-month-filter"
                className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap"
              >
                {tReg('filters.monthLabel')}
              </label>
              <select
                id="coop-register-month-filter"
                value={activeTab === 'qard-hasan' ? loanMonthFilter : savingsMonthFilter}
                onChange={(e) =>
                  activeTab === 'qard-hasan'
                    ? setLoanMonthFilter(e.target.value)
                    : setSavingsMonthFilter(e.target.value)
                }
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-[#1F4A5C] bg-white dark:bg-[#001824] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 cursor-pointer"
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
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
              {activeTab === 'qard-hasan'
                ? loanFilterOptions.map((opt) => {
                    const selected = loanStatusFilter === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setLoanStatusFilter(opt.key)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-[#023430] dark:border-[#00ED64]/45 dark:text-[#00ED64]'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-[#001E2B] dark:border-[#163948] dark:text-slate-300 dark:hover:bg-[#082B39]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {typeof opt.count === 'number' && (
                          <span className="font-mono tabular-nums text-[11px] opacity-80">
                            {opt.count}
                          </span>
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
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-[#023430] dark:border-[#00ED64]/45 dark:text-[#00ED64]'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-[#001E2B] dark:border-[#163948] dark:text-slate-300 dark:hover:bg-[#082B39]'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {typeof opt.count === 'number' && (
                          <span className="font-mono tabular-nums text-[11px] opacity-80">
                            {opt.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
            </div>

            {!activeQuery.isLoading && !activeQuery.isError && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
                {tReg('filters.showingCount', {
                  shown: activeTab === 'qard-hasan' ? filteredLoans.length : filteredSavings.length,
                  total:
                    activeTab === 'qard-hasan'
                      ? (loansQuery.data?.items.length ?? 0)
                      : (savingsQuery.data?.items.length ?? 0),
                })}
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
                      className="w-full px-4 py-3.5 text-left hover:bg-slate-50/90 dark:hover:bg-[#082B39]/60 transition-colors cursor-pointer space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {loan.borrowerName}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {loan.borrowerCode} · {loan.applicationId}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                            {formatMoney(loan.amount, currency)}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatShortDate(loan.requestedAt)}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <StatusText status={loan.status} />
                        <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {tReg('table.repaid')}: {formatMoney(loan.totalRepaid, currency)}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-[#082B39] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 dark:bg-[#00ED64]"
                          style={{ width: `${pct}%` }}
                        />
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

              {/* Mobile Compact Rows */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-[#163948]">
                {filteredSavings.map((row) => {
                  const channelLabel =
                    row.settlementChannel === 'p2p'
                      ? tReg('table.p2pChannel')
                      : tReg('table.centralChannel');
                  return (
                    <button
                      key={row.id}
                      type="button"
                      onClick={() => setSelectedSavings(row)}
                      className="w-full px-4 py-3.5 text-left hover:bg-slate-50/90 dark:hover:bg-[#082B39]/60 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {row.memberName}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.memberCode} · {formatBillingMonth(row.billingMonth)}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00ED64]">
                            {formatMoney(row.amount, currency)}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.maskedReference}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <StatusText status={row.status} />
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {row.providerName} · {channelLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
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
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.monthlyInstallment')}</dt>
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

            {/* Approval & Disbursement Summary (Masked) */}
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

            {/* Installments Schedule */}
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
