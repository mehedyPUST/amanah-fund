'use client';

import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  HandCoins,
  Info,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { queryKeys } from '../../lib/queryKeys.ts';
import type {
  CoopRegisterLoanSummary,
  CoopRegisterSavingsSummary,
  CoopRegisterTab,
  FundConfig,
} from '../../types/cooperative.ts';
import { api } from '../../utils/api.ts';
import {
  formatBillingMonth,
  formatMoney,
  formatShortDate,
  getDhakaCurrentYearMonth,
} from '../../utils/format.ts';
import { StatusText } from '../layout/StatusText.tsx';
import { LoansRegisterPanel } from './coop-register/LoansRegisterPanel.tsx';
import { RegisterDetailDrawer } from './coop-register/RegisterDetailDrawer.tsx';
import { SavingsRegisterPanel } from './coop-register/SavingsRegisterPanel.tsx';
import {
  getRepaymentPct,
  LOAN_IN_REVIEW_SET,
  LOAN_REJECTED_SET,
  registerGlassCardBase,
  type LoanFilterKey,
  type SavingsFilterKey,
} from './coop-register/types.ts';

interface CoopRegisterViewProps {
  config: FundConfig | null;
  requestedTab?: { tab: CoopRegisterTab; key: number } | null;
  onTabChange?: (tab: CoopRegisterTab) => void;
  onViewMemberProfile?: (memberId: string) => void;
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

  const isLoansTab = activeTab === 'qard-hasan';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4"
    >
      {/* Tinted Hero Context Banner */}
      <header
        className={`${registerGlassCardBase} ${
          isLoansTab ? 'amanah-card-sky' : 'amanah-card-emerald'
        } p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-colors`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 shadow-2xs ${
              isLoansTab
                ? 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-200/80 dark:border-sky-800/70 text-sky-700 dark:text-sky-400'
                : 'bg-emerald-100/90 dark:bg-[#023430] border-emerald-200/80 dark:border-[#0B5340] text-emerald-700 dark:text-[#00ED64]'
            }`}
          >
            <ScrollText className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white truncate">
                {tReg('title')}
              </h2>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 hidden sm:inline">
                ·
              </span>
              <span
                className={`text-[11.5px] font-semibold hidden sm:inline ${
                  isLoansTab
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-emerald-700 dark:text-[#00ED64]'
                }`}
              >
                {tReg('readOnlyLabel')}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {tReg('subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pl-13 sm:pl-0">
          <button
            type="button"
            onClick={() => setShowPrivacyInfo((v) => !v)}
            aria-expanded={showPrivacyInfo}
            aria-label={tReg('readOnlyLabel')}
            title={tReg('privacyNote')}
            className={`min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-2xs ${
              showPrivacyInfo
                ? 'border-teal-400/80 bg-teal-600 text-white dark:border-teal-400/40 dark:bg-teal-700'
                : 'border-slate-200/90 bg-white/85 text-slate-700 hover:bg-white dark:border-[#1c4456] dark:bg-[#001A24] dark:text-slate-200 dark:hover:bg-[#082B39]'
            }`}
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">{tReg('readOnlyLabel')}</span>
          </button>

          <button
            type="button"
            onClick={() => activeQuery.refetch()}
            disabled={activeQuery.isFetching}
            aria-label={tCommon('refresh')}
            title={tCommon('refresh')}
            className="min-h-[40px] sm:min-h-[38px] px-3 rounded-xl border border-slate-200/90 bg-white/85 text-slate-700 hover:bg-white dark:border-[#1c4456] dark:bg-[#001A24] dark:text-slate-200 dark:hover:bg-[#082B39] disabled:opacity-60 inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${activeQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{tCommon('refresh')}</span>
          </button>
        </div>
      </header>

      {/* Collapsible Privacy Notice */}
      <AnimatePresence initial={false}>
        {showPrivacyInfo && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div
              className={`${registerGlassCardBase} amanah-card-teal px-4 py-3 text-xs leading-relaxed text-slate-700 dark:text-slate-200 flex items-start gap-2.5`}
            >
              <ShieldCheck
                className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                <strong className="font-bold text-slate-900 dark:text-white">
                  {tReg('readOnlyLabel')}
                </strong>
                {' · '}
                {tReg('privacyNote')}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Color-Coded Tab Switcher */}
      <div
        role="tablist"
        aria-label={tNav('coopRegisterTabs.tablistAria')}
        className="grid grid-cols-2 sm:inline-flex gap-2.5 sm:gap-2"
      >
        <button
          id="coop-register-tab-qard-hasan"
          role="tab"
          type="button"
          aria-selected={isLoansTab}
          aria-controls="coop-register-panel-qard-hasan"
          onClick={() => handleSelectTab('qard-hasan')}
          className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            isLoansTab
              ? 'bg-sky-600 dark:bg-sky-700 text-white border-sky-600 dark:border-sky-400/35 shadow-sm shadow-sky-700/20'
              : 'amanah-card-slate text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <HandCoins className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tNav('coopRegisterTabs.qardHasan')}</span>
        </button>

        <button
          id="coop-register-tab-savings"
          role="tab"
          type="button"
          aria-selected={!isLoansTab}
          aria-controls="coop-register-panel-savings"
          onClick={() => handleSelectTab('savings')}
          className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            !isLoansTab
              ? 'bg-emerald-600 dark:bg-[#00684A] text-white border-emerald-600 dark:border-[#00ED64]/35 shadow-sm shadow-emerald-700/20'
              : 'amanah-card-slate text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{tNav('coopRegisterTabs.savings')}</span>
        </button>
      </div>

      {/* Active Tab Panel */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          id={`coop-register-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`coop-register-tab-${activeTab}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {isLoansTab ? (
            <LoansRegisterPanel
              currency={currency}
              isLoading={loansQuery.isLoading}
              isError={loansQuery.isError}
              error={loansQuery.error}
              onRetry={() => void loansQuery.refetch()}
              totalInMonth={monthFilteredLoans.length}
              filteredLoans={filteredLoans}
              counts={loanCounts}
              statusFilter={loanStatusFilter}
              onStatusFilterChange={setLoanStatusFilter}
              monthFilter={loanMonthFilter}
              onMonthFilterChange={setLoanMonthFilter}
              monthOptions={loanMonthOptions}
              search={loanSearch}
              onSearchChange={setLoanSearch}
              onResetFilters={resetLoanFilters}
              onSelectLoan={setSelectedLoan}
            />
          ) : (
            <SavingsRegisterPanel
              currency={currency}
              isLoading={savingsQuery.isLoading}
              isError={savingsQuery.isError}
              error={savingsQuery.error}
              onRetry={() => void savingsQuery.refetch()}
              totalInMonth={monthFilteredSavings.length}
              approvedTotalAmount={savingsApprovedTotalForMonth}
              filteredSavings={filteredSavings}
              counts={savingsCounts}
              statusFilter={savingsStatusFilter}
              onStatusFilterChange={setSavingsStatusFilter}
              monthFilter={savingsMonthFilter}
              onMonthFilterChange={setSavingsMonthFilter}
              monthOptions={savingsMonthOptions}
              search={savingsSearch}
              onSearchChange={setSavingsSearch}
              onResetFilters={resetSavingsFilters}
              onSelectSavings={setSelectedSavings}
            />
          )}
        </motion.div>
      </AnimatePresence>

      {/* Loan Detail Slide-Over Drawer */}
      <RegisterDetailDrawer
        open={Boolean(selectedLoan)}
        tone="sky"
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
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-200/75 dark:border-[#163948]">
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
              <div className="rounded-xl border border-sky-200/80 dark:border-sky-800/60 p-3 amanah-card-sky">
                <div className="text-[11px] font-semibold text-sky-900/80 dark:text-sky-200/85">
                  {tReg('drawer.approvedAmount')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(selectedLoan.amount, currency)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200/80 dark:border-[#0B5340] p-3 amanah-card-emerald">
                <div className="text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-200/85">
                  {tReg('drawer.repaidAmount')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00ED64] mt-0.5">
                  {formatMoney(selectedLoan.totalRepaid, currency)}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 p-3 amanah-card-amber">
                <div className="text-[11px] font-semibold text-amber-900/80 dark:text-amber-200/85">
                  {tReg('drawer.remainingAmount')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(selectedLoan.remainingBalance, currency)}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-400">
                  {tReg('drawer.repaymentProgress')}
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                  {getRepaymentPct(selectedLoan)}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-[#082B39] overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 dark:from-sky-400 dark:to-[#00ED64]"
                  style={{ width: `${getRepaymentPct(selectedLoan)}%` }}
                />
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs pt-3 border-t border-slate-200/75 dark:border-[#163948]">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">
                  {tReg('drawer.monthlyInstallment')}
                </dt>
                <dd className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                  {formatMoney(selectedLoan.monthlyInstallment, currency)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.duration')}</dt>
                <dd className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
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
                  <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-[#00ED64] mt-0.5">
                    {formatShortDate(selectedLoan.completedAt)}
                  </dd>
                </div>
              )}
              {selectedLoan.deferredToMonth && (
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.deferredTo')}</dt>
                  <dd className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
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

            <div className="space-y-2 pt-3 border-t border-slate-200/75 dark:border-[#163948]">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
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
                <span className="font-semibold">{tReg('drawer.disbursementSummary')}:</span>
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

            <div className="space-y-2.5 pt-3 border-t border-slate-200/75 dark:border-[#163948]">
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">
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
                      <tr className="bg-sky-50/70 dark:bg-[#001824] border-b border-slate-200/70 dark:border-[#163948] text-slate-600 dark:text-slate-400 font-semibold">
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
        tone="emerald"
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
            <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-200/75 dark:border-[#163948]">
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

            <div className="rounded-xl border border-emerald-200/80 dark:border-[#0B5340] p-4 amanah-card-emerald flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-emerald-900/80 dark:text-emerald-300">
                  {tReg('drawer.billingMonth')}
                </div>
                <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {formatBillingMonth(selectedSavings.billingMonth)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-semibold text-emerald-900/80 dark:text-emerald-300">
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
                <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedSavings.channel === 'bank' ? tReg('table.bank') : tReg('table.mfs')} ·{' '}
                  {selectedSavings.providerName}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.settlement')}</dt>
                <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedSavings.settlementChannel === 'p2p'
                    ? tReg('table.p2pChannel')
                    : tReg('table.centralChannel')}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">{tReg('drawer.maskedRef')}</dt>
                <dd className="font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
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
    </motion.div>
  );
}
