'use client';

import Skeleton from 'react-loading-skeleton';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  ReceiptText,
  RefreshCw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CoopRegisterSavingsSummary, FundConfig } from '../../../types/cooperative.ts';
import { formatBillingMonth, formatMoney, formatShortDate } from '../../../utils/format.ts';
import { StatusText } from '../../layout/StatusText.tsx';
import { registerGlassCardBase, registerInputCls, type SavingsFilterKey } from './types.ts';

interface SavingsRegisterPanelProps {
  currency: FundConfig['currency'];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  totalInMonth: number;
  approvedTotalAmount: number;
  filteredSavings: CoopRegisterSavingsSummary[];
  counts: Record<SavingsFilterKey, number>;
  statusFilter: SavingsFilterKey;
  onStatusFilterChange: (next: SavingsFilterKey) => void;
  monthFilter: string;
  onMonthFilterChange: (next: string) => void;
  monthOptions: string[];
  search: string;
  onSearchChange: (next: string) => void;
  onResetFilters: () => void;
  onSelectSavings: (entry: CoopRegisterSavingsSummary) => void;
}

const FILTER_STYLES: Record<SavingsFilterKey, string> = {
  all: 'bg-slate-800 dark:bg-slate-700 text-white border-slate-800 dark:border-slate-500/40 shadow-2xs',
  approved:
    'bg-emerald-600 dark:bg-[#00684A] text-white border-emerald-600 dark:border-[#00ED64]/35 shadow-2xs',
  pending:
    'bg-amber-600 dark:bg-amber-700 text-white border-amber-600 dark:border-amber-400/35 shadow-2xs',
  rejected:
    'bg-rose-600 dark:bg-rose-700 text-white border-rose-600 dark:border-rose-400/35 shadow-2xs',
};

export function SavingsRegisterPanel({
  currency,
  isLoading,
  isError,
  error,
  onRetry,
  totalInMonth,
  approvedTotalAmount,
  filteredSavings,
  counts,
  statusFilter,
  onStatusFilterChange,
  monthFilter,
  onMonthFilterChange,
  monthOptions,
  search,
  onSearchChange,
  onResetFilters,
  onSelectSavings,
}: SavingsRegisterPanelProps) {
  const tReg = useTranslations('CoopRegister');
  const tCommon = useTranslations('Common');

  const filterOptions: Array<{ key: SavingsFilterKey; label: string; count: number }> = [
    { key: 'all', label: tReg('filters.all'), count: counts.all },
    { key: 'approved', label: tReg('filters.approved'), count: counts.approved },
    { key: 'pending', label: tReg('filters.pending'), count: counts.pending },
    { key: 'rejected', label: tReg('filters.rejected'), count: counts.rejected },
  ];

  const hasFilters = statusFilter !== 'all' || monthFilter !== 'all' || Boolean(search.trim());

  return (
    <div className="space-y-4">
      {/* 4 Separate Semantic KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${registerGlassCardBase} amanah-card-emerald p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-emerald-900/80 dark:text-emerald-200/85 truncate">
              {tReg('summary.approvedTotalAmount')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-emerald-100/90 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-[#00ED64]" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-emerald-700 dark:text-[#00ED64] truncate">
            {isLoading ? (
              <Skeleton width={88} height={24} />
            ) : (
              formatMoney(approvedTotalAmount, currency)
            )}
          </div>
        </div>

        <div className={`${registerGlassCardBase} amanah-card-sky p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-sky-900/80 dark:text-sky-200/85 truncate">
              {tReg('summary.totalSavingsEntries')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-sky-100/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 flex items-center justify-center shrink-0">
              <ReceiptText className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.all}
          </div>
        </div>

        <div className={`${registerGlassCardBase} amanah-card-teal p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-teal-900/80 dark:text-teal-200/85 truncate">
              {tReg('summary.approvedSavings')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-teal-100/90 dark:bg-teal-950/60 border border-teal-200/80 dark:border-teal-800/70 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-teal-700 dark:text-teal-300">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.approved}
          </div>
        </div>

        <div className={`${registerGlassCardBase} amanah-card-amber p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-amber-900/80 dark:text-amber-200/85 truncate">
              {tReg('summary.pendingSavings')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-amber-100/90 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-amber-700 dark:text-amber-300">
            {isLoading ? <Skeleton width={40} height={26} /> : counts.pending}
          </div>
        </div>
      </div>

      {/* Main Tinted Glass Register Card */}
      <section className={`${registerGlassCardBase} amanah-card-emerald overflow-hidden`}>
        {/* Filter Toolbar */}
        <div className="p-3.5 sm:p-4 border-b border-emerald-200/55 dark:border-[#163948] bg-white/45 dark:bg-slate-950/25 space-y-2.5">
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
                placeholder={tReg('filters.searchSavingsPlaceholder')}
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
                  shown: filteredSavings.length,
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
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tCommon('retry')}</span>
            </button>
          </div>
        )}

        {/* Empty */}
        {!isLoading && !isError && filteredSavings.length === 0 && (
          <div className="px-5 py-12 text-center space-y-2.5">
            <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
              {tReg('empty.savingsTitle')}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {tReg('empty.savingsSubtitle')}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-1 min-h-[38px] inline-flex items-center px-4 py-1.5 rounded-xl text-xs font-semibold border border-emerald-200 dark:border-[#0B5340] bg-white/85 dark:bg-[#001A24] text-emerald-800 dark:text-[#00ED64] hover:bg-white cursor-pointer"
              >
                {tCommon('resetFilters')}
              </button>
            )}
          </div>
        )}

        {/* Populated Desktop Table & Mobile Ledger Rows */}
        {!isLoading && !isError && filteredSavings.length > 0 && (
          <>
            <div className="hidden md:block overflow-x-auto bg-white/65 dark:bg-[#001821]/45">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-emerald-200/55 dark:border-[#163948] bg-emerald-50/55 dark:bg-[#001A24]/60 text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                    <th className="px-4 py-3">{tReg('table.member')}</th>
                    <th className="px-3 py-3">{tReg('table.month')}</th>
                    <th className="px-3 py-3 text-right">{tReg('table.amount')}</th>
                    <th className="px-3 py-3">{tReg('table.channel')}</th>
                    <th className="px-3 py-3">{tReg('table.reference')}</th>
                    <th className="px-3 py-3">{tReg('table.status')}</th>
                    <th className="px-4 py-3 text-right">{tReg('table.submittedDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/55 dark:divide-[#163948] text-xs">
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
                        onClick={() => onSelectSavings(row)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectSavings(row);
                          }
                        }}
                        tabIndex={0}
                        role="button"
                        className="hover:bg-emerald-50/65 dark:hover:bg-[#023430]/55 focus:outline-none focus:bg-emerald-50 dark:focus:bg-[#023430]/70 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]">
                            {row.memberName}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {row.memberCode}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {formatBillingMonth(row.billingMonth)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums font-bold text-emerald-700 dark:text-[#00ED64] whitespace-nowrap">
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

            {/* Mobile Clean Ledger Rows */}
            <div className="md:hidden divide-y divide-emerald-200/45 dark:divide-[#163948] bg-white/60 dark:bg-[#001821]/40">
              {filteredSavings.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onSelectSavings(row)}
                  className="w-full min-h-[44px] px-4 py-3 text-left hover:bg-emerald-50/75 dark:hover:bg-[#023430]/55 active:bg-emerald-100/60 transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-bold text-slate-900 dark:text-white truncate">
                      {row.memberName}
                    </span>
                    <span className="text-[13.5px] font-bold font-mono tabular-nums text-emerald-700 dark:text-[#00ED64] shrink-0">
                      {formatMoney(row.amount, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                      {row.memberCode} · {row.maskedReference}
                    </span>
                    <StatusText status={row.status} />
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
