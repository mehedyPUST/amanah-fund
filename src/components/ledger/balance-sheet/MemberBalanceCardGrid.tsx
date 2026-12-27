'use client';

import { AlertCircle, ArrowRight, CheckCircle2, Clock, Search, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig, MonthlySheetData, MonthlySheetMemberRow } from '../../../types/cooperative.ts';
import { formatMoney, round2 } from '../../../utils/format.ts';
import { SheetMemberAvatar } from './helpers.tsx';

export type MemberBalanceCardFilter = 'all' | 'paid' | 'due' | 'qard' | 'neg-net';

export interface MemberBalanceCardGridProps {
  sheet: MonthlySheetData;
  rows: MonthlySheetMemberRow[];
  cardRows: MonthlySheetMemberRow[];
  currentUserId?: string;
  currency: FundConfig['currency'];
  shortMonthLabel: string;
  monthlyTarget: number;
  collectionRatePct: number;
  filterCounts: {
    all: number;
    paid: number;
    due: number;
    qardHasan: number;
    negNetCount: number;
  };
  searchQuery: string;
  activeFilter: MemberBalanceCardFilter;
  isFullScreen: boolean;
  onSearchChange: (value: string) => void;
  onFilterChange: (filter: MemberBalanceCardFilter) => void;
  onInspectMember: (userId: string) => void;
  onViewMemberProfile?: (userId: string) => void;
  onExitFullScreen: () => void;
}

export function MemberBalanceCardGrid({
  sheet,
  rows,
  cardRows,
  currentUserId,
  currency: ccy,
  shortMonthLabel,
  monthlyTarget,
  collectionRatePct,
  filterCounts,
  searchQuery,
  activeFilter,
  isFullScreen,
  onSearchChange,
  onFilterChange,
  onInspectMember,
  onViewMemberProfile,
  onExitFullScreen,
}: MemberBalanceCardGridProps) {
  const t = useTranslations('MonthlySheet');

  return (
    <div
      className={`${
        isFullScreen
          ? 'flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 pb-4 pt-2.5'
          : 'px-0 md:px-3 pb-3 md:pb-4 md:pt-3'
      }`}
    >
      {/* Compact Period Totals Strip + Search + Status Filter */}
      <div className="p-3 sm:p-3.5 space-y-2.5 sm:space-y-3 rounded-2xl border border-slate-200/85 dark:border-slate-800/90 bg-white/95 dark:bg-slate-950/90">
        <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
          <div className="min-w-0 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-2 sm:px-3">
            <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">{shortMonthLabel} </span>
              {t('mobileCardsCollected')}
            </div>
            <div className="font-mono tabular-nums font-extrabold text-[15px] sm:text-base leading-tight text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
              {formatMoney(sheet.thisMonthOnly.contributionAmount, ccy)}
            </div>
            <div className="text-[11px] font-medium font-mono tabular-nums leading-tight text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {collectionRatePct}% · {filterCounts.paid}/{rows.length}
            </div>
          </div>
          <div className="min-w-0 rounded-xl bg-slate-50/90 dark:bg-slate-900/55 px-2.5 py-2 sm:px-3">
            <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
              {t('colClosingSavings')}
            </div>
            <div className="font-mono tabular-nums font-extrabold text-[15px] sm:text-base leading-tight text-slate-900 dark:text-slate-100 mt-0.5 truncate">
              {formatMoney(sheet.thisMonthSummary.contributionAmount, ccy)}
            </div>
            <div className="text-[11px] font-medium font-mono tabular-nums leading-tight text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {t('mobileCardsTargetPerMember', { amount: formatMoney(monthlyTarget, ccy) })}
            </div>
          </div>
          <div className="min-w-0 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 px-2.5 py-2 sm:px-3">
            <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
              {t('colClosingDue')}
            </div>
            <div className="font-mono tabular-nums font-extrabold text-[15px] sm:text-base leading-tight text-amber-700 dark:text-amber-400 mt-0.5 truncate">
              {formatMoney(sheet.thisMonthSummary.dueHasanaAmount, ccy)}
            </div>
            <div className="text-[11px] font-medium font-mono tabular-nums leading-tight text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {t('repaidShort', { amount: formatMoney(sheet.thisMonthRepaidAmount, ccy) })}
            </div>
          </div>
        </div>

        {/* Search + filters: stacked on phone, single toolbar row from sm up */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchAria')}
              className="w-full min-h-[40px] pl-8 pr-8 py-1.5 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label={t('clearSearchAria')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:shrink-0">
            {(
              [
                { id: 'all', label: t('filterAll', { count: filterCounts.all }) },
                { id: 'paid', label: t('filterPaid', { count: filterCounts.paid }) },
                { id: 'due', label: t('filterDue', { count: filterCounts.due }) },
                {
                  id: 'qard',
                  label: t('filterQardHasan', { count: filterCounts.qardHasan }),
                },
                ...(filterCounts.negNetCount > 0
                  ? [
                      {
                        id: 'neg-net' as const,
                        label: `${t('sheetFilterNegNet')} (${filterCounts.negNetCount})`,
                      },
                    ]
                  : []),
              ] as Array<{ id: MemberBalanceCardFilter; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onFilterChange(item.id)}
                className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFilter === item.id
                    ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-700 dark:border-emerald-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Adaptive card grid: 1 col phone · 2 col tablet/desktop · 3 col ultra-wide only */}
      <div className="pt-2.5 sm:pt-3 pb-1 grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-2.5 sm:gap-3.5 [grid-auto-rows:1fr]">
        {cardRows.length === 0 ? (
          <div className="sm:col-span-2 2xl:col-span-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 p-8 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {t('emptyTitle')}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t('emptyDesc')}</p>
          </div>
        ) : (
          cardRows.map((row) => {
            const isSelfRow = Boolean(currentUserId && row.userId === currentUserId);
            const statusMeta =
              row.contributionStatus === 'paid'
                ? {
                    label: t('statusPaid'),
                    cls: 'text-emerald-700 dark:text-emerald-400',
                    Icon: CheckCircle2,
                  }
                : row.contributionStatus === 'partial'
                  ? {
                      label: t('statusPartial'),
                      cls: 'text-amber-700 dark:text-amber-400',
                      Icon: Clock,
                    }
                  : row.contributionStatus === 'pending'
                    ? {
                        label: t('statusPending'),
                        cls: 'text-amber-700 dark:text-amber-400',
                        Icon: Clock,
                      }
                    : {
                        label: t('statusDue'),
                        cls: 'text-rose-700 dark:text-rose-400',
                        Icon: AlertCircle,
                      };
            const StatusIcon = statusMeta.Icon;

            const totalContrib = row.thisMonthSummary.contributionAmount;
            const dueQardHasan = row.thisMonthSummary.dueHasanaAmount;
            const netAmanahBalance =
              typeof row.netAmanahBalance === 'number'
                ? row.netAmanahBalance
                : round2(totalContrib - dueQardHasan);

            const contribPaidThisMonth = row.thisMonth.contributionAmount;
            const contribDueThisMonth = Math.max(
              0,
              round2(row.contributionTarget - contribPaidThisMonth)
            );

            const instStatus =
              row.thisMonthInstallmentStatus ??
              (row.installmentDueThisMonth > 0
                ? 'due'
                : row.thisMonth.repaidAmount > 0
                  ? 'paid'
                  : 'none');
            const instPaid = row.thisMonthInstallmentPaid ?? row.thisMonth.repaidAmount ?? 0;
            const instDue = row.thisMonthInstallmentDue ?? row.installmentDueThisMonth ?? 0;

            const overallQardDueCount =
              row.overallQardDueMonths ?? (row.installmentDueThisMonth > 0 ? 1 : 0);
            const overallContribDueCount =
              row.overallContributionDueMonths ?? (row.contributionStatus === 'paid' ? 0 : 1);
            const overallContribDueAmt =
              row.overallContributionDueAmount ?? contribDueThisMonth;

            return (
              <article
                key={row.userId}
                className={`h-full flex flex-col rounded-2xl border p-3.5 sm:p-4 space-y-3 shadow-[0_2px_12px_-6px_rgba(15,23,42,0.1)] transition-colors ${
                  isSelfRow
                    ? 'border-emerald-300/90 dark:border-emerald-700/70 bg-emerald-50/35 dark:bg-emerald-950/20'
                    : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-emerald-300/70 dark:hover:border-emerald-700/50'
                }`}
              >
                {/* Header: Avatar + Name + Code + Clean Typographic Status */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="shrink-0">
                      {onViewMemberProfile ? (
                        <button
                          type="button"
                          onClick={() => {
                            onExitFullScreen();
                            onViewMemberProfile(row.userId);
                          }}
                          aria-label={`${row.name} — ${t('clickToVisitProfile')}`}
                          className="block rounded-full cursor-pointer hover:ring-2 hover:ring-emerald-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 transition-shadow"
                        >
                          <SheetMemberAvatar
                            key={row.photoUrl || 'init'}
                            name={row.name}
                            photoUrl={row.photoUrl}
                            size="md"
                          />
                        </button>
                      ) : (
                        <SheetMemberAvatar
                          key={row.photoUrl || 'init'}
                          name={row.name}
                          photoUrl={row.photoUrl}
                          size="md"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectMember(row.userId)}
                      className="min-w-0 text-left cursor-pointer group/name"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[15px] font-bold leading-snug tracking-tight text-slate-900 dark:text-slate-50 group-hover/name:text-emerald-700 dark:group-hover/name:text-emerald-400 truncate">
                          {row.serialNo}. {row.name}
                        </span>
                        {isSelfRow && (
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                            · {t('youBadge')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-medium font-mono text-slate-500 dark:text-slate-400 truncate">
                        {row.memberCode}
                        {row.mobile && row.mobile !== '—' ? ` · ${row.mobile}` : ''}
                      </div>
                    </button>
                  </div>

                  <div
                    className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap shrink-0 pt-0.5 ${statusMeta.cls}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{statusMeta.label}</span>
                  </div>
                </div>

                {/* Primary Balances: Total Contribution, Due Qard Hasan, Net Amanah Balance */}
                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardTotalContribution')}
                    </div>
                    <div className="font-mono tabular-nums font-extrabold text-base leading-tight text-slate-900 dark:text-slate-50 mt-1 truncate">
                      {formatMoney(totalContrib, ccy)}
                    </div>
                    <div className="text-[11px] font-normal font-mono tabular-nums leading-tight text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {t('openingShort')}: {formatMoney(row.previousSummary.contributionAmount, ccy)}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardDueQardHasan')}
                    </div>
                    <div
                      className={`font-mono tabular-nums font-extrabold text-base leading-tight mt-1 truncate ${
                        dueQardHasan > 0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatMoney(dueQardHasan, ccy)}
                    </div>
                    <div className="text-[11px] font-normal font-mono tabular-nums leading-tight text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {row.thisMonth.repaidAmount > 0
                        ? t('repaidShort', { amount: formatMoney(row.thisMonth.repaidAmount, ccy) })
                        : row.thisMonth.qardHasanAmount > 0
                          ? `${t('drawnShort')}: ${formatMoney(row.thisMonth.qardHasanAmount, ccy)}`
                          : t('noneDash')}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardNetAmanahBalance')}
                    </div>
                    <div
                      className={`font-mono tabular-nums font-extrabold text-base leading-tight mt-1 truncate ${
                        netAmanahBalance > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : netAmanahBalance < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {netAmanahBalance < 0
                        ? `−${formatMoney(Math.abs(netAmanahBalance), ccy)}`
                        : formatMoney(netAmanahBalance, ccy)}
                    </div>
                    <div className="text-[11px] font-normal leading-tight text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {t('cardNetFormulaHint')}
                    </div>
                  </div>
                </div>

                {/* 2x2 Monthly & Overall Status Matrix */}
                <div className="grid grid-cols-2 gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
                  {/* This Month Contribution - Due / Paid */}
                  <div className="rounded-xl bg-slate-50/85 dark:bg-slate-900/55 px-2.5 py-2 min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardThisMonthContrib', { month: shortMonthLabel })}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1 min-w-0 text-xs">
                      {row.contributionStatus === 'paid' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 truncate">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusPaid')} · {formatMoney(contribPaidThisMonth, ccy)}
                          </span>
                        </span>
                      ) : row.contributionStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400 truncate">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusPending')} · {formatMoney(row.contributionPendingAmount || row.contributionTarget, ccy)}
                          </span>
                        </span>
                      ) : row.contributionStatus === 'partial' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400 truncate">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusDue')} · {formatMoney(contribDueThisMonth, ccy)}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-400 truncate">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusDue')} · {formatMoney(contribDueThisMonth || row.contributionTarget, ccy)}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* This Month Qard Hasan Installment - Due / Paid */}
                  <div className="rounded-xl bg-slate-50/85 dark:bg-slate-900/55 px-2.5 py-2 min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardThisMonthQardInst', { month: shortMonthLabel })}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1 min-w-0 text-xs">
                      {instStatus === 'paid' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 truncate">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusPaid')}
                            {instPaid > 0 ? ` · ${formatMoney(instPaid, ccy)}` : ''}
                          </span>
                        </span>
                      ) : instStatus === 'pending' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400 truncate">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusPending')}
                            {instDue > 0 ? ` · ${formatMoney(instDue, ccy)}` : ''}
                          </span>
                        </span>
                      ) : instStatus === 'due' || instStatus === 'partial' ? (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-400 truncate">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('statusDue')}
                            {instDue > 0 ? ` · ${formatMoney(instDue, ccy)}` : ''}
                          </span>
                        </span>
                      ) : (
                        <span className="font-medium text-slate-500 dark:text-slate-400 truncate">
                          {t('noInstallmentThisMonth')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Overall Contribution - Number of Due or Clear */}
                  <div className="rounded-xl bg-slate-50/85 dark:bg-slate-900/55 px-2.5 py-2 min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardOverallContrib')}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1 min-w-0 text-xs">
                      {overallContribDueCount === 0 ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 truncate">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('statusClear')}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-400 truncate">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('dueCountMonths', { count: overallContribDueCount })}
                            {overallContribDueAmt > 0
                              ? ` · ${formatMoney(overallContribDueAmt, ccy)}`
                              : ''}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Overall Qard Hasan - Number of Due or Clear */}
                  <div className="rounded-xl bg-slate-50/85 dark:bg-slate-900/55 px-2.5 py-2 min-w-0">
                    <div className="text-[11px] font-medium leading-tight text-slate-500 dark:text-slate-400 truncate">
                      {t('cardOverallQard')}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1 min-w-0 text-xs">
                      {overallQardDueCount === 0 ? (
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 truncate">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('statusClear')}</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-400 truncate">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            {t('dueCountInstallments', { count: overallQardDueCount })}
                            {row.installmentDueThisMonth > 0
                              ? ` · ${formatMoney(row.installmentDueThisMonth, ccy)}`
                              : ''}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Footer: Target/Qard Note + Inspect Details Button */}
                <div className="mt-auto flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-[11px] font-medium font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate min-w-0">
                    {row.previousSummary.qardHasanAmount > 0
                      ? `${t('prevQardShort')}: ${formatMoney(row.previousSummary.qardHasanAmount, ccy)}`
                      : t('showingCardSummary', { month: shortMonthLabel })}
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectMember(row.userId)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{t('inspectDetailsBtn')}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
