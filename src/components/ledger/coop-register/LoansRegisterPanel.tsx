'use client';

import Skeleton from 'react-loading-skeleton';
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  Clock,
  RefreshCw,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CoopRegisterLoanSummary, FundConfig } from '../../../types/cooperative.ts';
import { formatBillingMonth, formatMoney, formatShortDate } from '../../../utils/format.ts';
import { StatusText } from '../../layout/StatusText.tsx';
import {
  getRepaymentPct,
  registerGlassCardBase,
  registerInputCls,
  type LoanFilterKey,
} from './types.ts';

interface LoansRegisterPanelProps {
  currency: FundConfig['currency'];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  totalInMonth: number;
  filteredLoans: CoopRegisterLoanSummary[];
  counts: Record<LoanFilterKey, number>;
  statusFilter: LoanFilterKey;
  onStatusFilterChange: (next: LoanFilterKey) => void;
  monthFilter: string;
  onMonthFilterChange: (next: string) => void;
  monthOptions: string[];
  search: string;
  onSearchChange: (next: string) => void;
  onResetFilters: () => void;
  onSelectLoan: (loan: CoopRegisterLoanSummary) => void;
}

const FILTER_STYLES: Record<LoanFilterKey, string> = {
  all: 'bg-slate-800 dark:bg-slate-700 text-white border-slate-800 dark:border-slate-500/40 shadow-2xs',
  active:
    'bg-emerald-600 dark:bg-[#00684A] text-white border-emerald-600 dark:border-[#00ED64]/35 shadow-2xs',
  repaid:
    'bg-teal-600 dark:bg-teal-700 text-white border-teal-600 dark:border-teal-400/35 shadow-2xs',
  in_review:
    'bg-amber-600 dark:bg-amber-700 text-white border-amber-600 dark:border-amber-400/35 shadow-2xs',
  deferred:
    'bg-violet-600 dark:bg-violet-700 text-white border-violet-600 dark:border-violet-400/35 shadow-2xs',
  rejected:
    'bg-rose-600 dark:bg-rose-700 text-white border-rose-600 dark:border-rose-400/35 shadow-2xs',
};

export function LoansRegisterPanel({
  currency,
  isLoading,
  isError,
  error,
  onRetry,
  totalInMonth,
  filteredLoans,
  counts,
  statusFilter,
  onStatusFilterChange,
  monthFilter,
  onMonthFilterChange,
  monthOptions,
  search,
  onSearchChange,
  onResetFilters,
  onSelectLoan,
}: LoansRegisterPanelProps) {
  const tReg = useTranslations('CoopRegister');
  const tCommon = useTranslations('Common');

  const filterOptions: Array<{ key: LoanFilterKey; label: string; count: number }> = [
    { key: 'all', label: tReg('filters.all'), count: counts.all },
    { key: 'active', label: tReg('filters.active'), count: counts.active },
    { key: 'repaid', label: tReg('filters.repaid'), count: counts.repaid },
    { key: 'in_review', label: tReg('filters.in_review'), count: counts.in_review },
    { key: 'deferred', label: tReg('filters.deferred'), count: counts.deferred },
    { key: 'rejected', label: tReg('filters.rejected'), count: counts.rejected },
  ];

  const hasFilters = statusFilter !== 'all' || monthFilter !== 'all' || Boolean(search.trim());

  return (
    <div className="space-y-4">
      {/* 4 Separate Semantic KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${registerGlassCardBase} amanah-card-sky p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-sky-900/80 dark:text-sky-200/85 truncate">
              {tReg('summary.totalLoans')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-sky-100/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 flex items-center justify-center shrink-0">
              <ScrollText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.all}
          </div>
        </div>

        <div className={`${registerGlassCardBase} amanah-card-emerald p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-emerald-900/80 dark:text-emerald-200/85 truncate">
              {tReg('summary.activeLoans')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-emerald-100/90 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] flex items-center justify-center shrink-0">
              <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-[#00ED64]" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-emerald-700 dark:text-[#00ED64]">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.active}
          </div>
        </div>

        <div className={`${registerGlassCardBase} amanah-card-teal p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-teal-900/80 dark:text-teal-200/85 truncate">
              {tReg('summary.repaidLoans')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-teal-100/90 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/70 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-teal-700 dark:text-teal-300">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.repaid}
          </div>
        </div>

        <div className={`${registerGlassCardBase} amanah-card-amber p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-amber-900/80 dark:text-amber-200/85 truncate">
              {tReg('summary.inReviewLoans')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-amber-100/90 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-300">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.in_review}
          </div>
        </div>
      </div>

      {/* Main Tinted Glass Register Card */}
      <section className={`${registerGlassCardBase} amanah-card-sky overflow-hidden`}>
        {/* Filter Toolbar */}
        <div className="p-3.5 sm:p-4 border-b border-sky-200/55 dark:border-[#163948] bg-white/45 dark:bg-slate-950/25 space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={tReg('filters.searchLoansPlaceholder')}
                className={`${registerInputCls} pl-9 pr-8`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label={tReg('filters.clearSearch')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <select
              id="coop-register-month-filter"
              aria-label={tReg('filters.monthLabel')}
              value={monthFilter}
              onChange={(e) => onMonthFilterChange(e.target.value)}
              className={`${registerInputCls} w-auto max-w-[140px] sm:max-w-[170px] font-semibold cursor-pointer shrink-0`}
            >
              <option value="all">{tReg('filters.allMonths')}</option>
              {monthOptions.map((month) => (
                <option key={month} value={month}>
                  {formatBillingMonth(month)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0 pb-0.5">
              {filterOptions.map((opt) => {
                const selected = statusFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onStatusFilterChange(opt.key)}
                    className={`min-h-[34px] sm:min-h-[30px] inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11.5px] sm:text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                      selected
                        ? FILTER_STYLES[opt.key]
                        : 'bg-white/80 dark:bg-[#001A24]/75 border-slate-200/85 dark:border-[#1c4456] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#082B39]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {!isLoading && (
                      <span
                        className={`font-mono tabular-nums ${
                          selected ? 'text-white/85' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!isLoading && !isError && (
              <span className="hidden sm:inline text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {tReg('filters.showingCount', {
                  shown: filteredLoans.length,
                  total: totalInMonth,
                })}
              </span>
            )}
          </div>
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="divide-y divide-slate-200/50 dark:divide-[#163948]" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3.5 grid grid-cols-12 gap-3 items-center">
                <div className="col-span-7 sm:col-span-4 space-y-1.5">
                  <Skeleton height={13} width="68%" />
                  <Skeleton height={10} width="45%" />
                </div>
                <div className="hidden sm:block sm:col-span-2">
                  <Skeleton height={13} width="72%" />
                </div>
                <div className="hidden md:block md:col-span-4">
                  <Skeleton height={11} width="80%" />
                </div>
                <div className="col-span-5 sm:col-span-2 flex justify-end">
                  <Skeleton height={13} width="68%" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Error */}
        {!isLoading && isError && (
          <div className="px-5 py-10 text-center space-y-3">
            <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
              {tReg('loadErrorTitle')}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              {error instanceof Error ? error.message : tReg('loadErrorFallback')}
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white shadow-sm cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tCommon('retry')}</span>
            </button>
          </div>
        )}

        {/* Empty */}
        {!isLoading && !isError && filteredLoans.length === 0 && (
          <div className="px-5 py-12 text-center space-y-2.5">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {tReg('empty.loansTitle')}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tReg('empty.loansSubtitle')}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-1 min-h-[38px] inline-flex items-center px-4 py-1.5 rounded-xl text-xs font-semibold border border-sky-200 dark:border-[#1F4A5C] bg-white/85 dark:bg-[#001A24] text-sky-800 dark:text-sky-300 hover:bg-white cursor-pointer"
              >
                {tCommon('resetFilters')}
              </button>
            )}
          </div>
        )}

        {/* Populated Desktop Table & Mobile Ledger Rows */}
        {!isLoading && !isError && filteredLoans.length > 0 && (
          <>
            <div className="hidden md:block overflow-x-auto bg-white/65 dark:bg-[#001821]/45">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-sky-200/55 dark:border-[#163948] bg-sky-50/55 dark:bg-[#001A24]/60 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    <th className="px-4 py-3">{tReg('table.member')}</th>
                    <th className="px-3 py-3">{tReg('table.applicationId')}</th>
                    <th className="px-3 py-3 text-right">{tReg('table.amount')}</th>
                    <th className="px-3 py-3 text-right">{tReg('table.repaid')}</th>
                    <th className="px-3 py-3 text-right">{tReg('table.remaining')}</th>
                    <th className="px-3 py-3 w-36">{tReg('table.progress')}</th>
                    <th className="px-3 py-3">{tReg('table.status')}</th>
                    <th className="px-4 py-3 text-right">{tReg('table.requestedDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/55 dark:divide-[#163948] text-xs">
                  {filteredLoans.map((loan) => {
                    const pct = getRepaymentPct(loan);
                    return (
                      <tr
                        key={loan.id}
                        onClick={() => onSelectLoan(loan)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectLoan(loan);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        className="hover:bg-sky-50/65 dark:hover:bg-[#082B39]/65 focus:outline-none focus:bg-sky-50 dark:focus:bg-[#023430]/50 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]">
                            {loan.borrowerName}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {loan.borrowerCode}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono tabular-nums font-medium text-sky-800 dark:text-sky-300 whitespace-nowrap">
                          {loan.applicationId}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white whitespace-nowrap">
                          {formatMoney(loan.amount, currency)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-[#00ED64] whitespace-nowrap">
                          {formatMoney(loan.totalRepaid, currency)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {formatMoney(loan.remainingBalance, currency)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="space-y-1">
                            <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-[#082B39] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 dark:from-sky-400 dark:to-[#00ED64] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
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

            {/* Mobile Clean Ledger Rows */}
            <div className="md:hidden divide-y divide-sky-200/45 dark:divide-[#163948] bg-white/60 dark:bg-[#001821]/40">
              {filteredLoans.map((loan) => {
                const pct = getRepaymentPct(loan);
                return (
                  <button
                    key={loan.id}
                    type="button"
                    onClick={() => onSelectLoan(loan)}
                    className="w-full min-h-[44px] px-4 py-3 text-left hover:bg-sky-50/75 dark:hover:bg-[#082B39]/60 active:bg-sky-100/60 transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-bold text-slate-900 dark:text-white truncate">
                        {loan.borrowerName}
                      </span>
                      <span className="text-[13.5px] font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
                        {formatMoney(loan.amount, currency)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                        {loan.borrowerCode} · {loan.applicationId}
                      </span>
                      <StatusText status={loan.status} />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-200/80 dark:bg-[#082B39] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 dark:from-sky-400 dark:to-[#00ED64]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10.5px] font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                        {pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
