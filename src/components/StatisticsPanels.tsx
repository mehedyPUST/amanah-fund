'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  HandCoins,
  Layers,
  Scale,
  Target,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  Bar as RechartsBar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Skeleton from 'react-loading-skeleton';
import { useTranslations } from 'next-intl';
import type {
  DashboardOverview,
  DashboardSectionId,
  FundConfig,
  LoanUrgencyLevel,
} from '../types/coop.ts';
import { formatBillingMonth, formatMoney } from '../utils/format.ts';
import {
  safePct,
  type CollectionClearanceStats,
  type ExecutiveStats,
  type LoanPortfolioStats,
} from '../utils/statisticsAnalytics.ts';
import { useCoopSession } from './AppProviders.tsx';

function formatAxisCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return String(value);
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string;
  currency: FundConfig['currency'];
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
  }>;
}

function StatsChartTooltip({ active, payload, label, currency }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-white/95 dark:bg-[#021923]/96 backdrop-blur-xl border border-slate-200/85 dark:border-[#163948] rounded-xl px-3.5 py-2.5 shadow-lg text-xs space-y-1.5">
      <div className="font-semibold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-1">
        {label}
      </div>
      <div className="space-y-1">
        {payload.map((entry) => (
          <div key={entry.name} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="w-2 h-2 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color || '#059669' }}
                aria-hidden="true"
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {formatMoney(Number(entry.value || 0), currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatisticsExecutiveKpis({
  stats,
  monthLabel,
  currency,
  loading,
}: {
  stats: ExecutiveStats;
  monthLabel: string;
  currency: FundConfig['currency'];
  loading: boolean;
}) {
  const t = useTranslations('Statistics.kpi');

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="amanah-card-slate backdrop-blur-xl border rounded-2xl p-4 space-y-2.5"
          >
            <Skeleton width="58%" height={12} />
            <Skeleton width="72%" height={28} />
            <Skeleton width="82%" height={12} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <div className="amanah-card-emerald backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.42)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
            {t('liquidityLabel')}
          </span>
          <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
        </div>
        <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
          {formatMoney(stats.availableLiquidity, currency)}
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
          {t('liquiditySub', {
            central: formatMoney(stats.centralBalance, currency),
            pct: stats.liquidityUtilizationPct,
          })}
        </div>
      </div>

      <div className="amanah-card-teal backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.42)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-teal-800 dark:text-teal-300 truncate">
            {t('collectionLabel', { month: monthLabel })}
          </span>
          <TrendingUp className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
            {stats.thisMonthCombinedPct}%
          </span>
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {formatMoney(stats.thisMonthCombinedCollected, currency)}
          </span>
        </div>
        <div className="space-y-1.5">
          <div className="h-1.5 w-full rounded-full bg-teal-500/15 overflow-hidden" aria-hidden="true">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all duration-300"
              style={{ width: `${stats.thisMonthCombinedPct}%` }}
            />
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {t('collectionSub', {
              savings: stats.thisMonthContribPct,
              kisti: stats.thisMonthInstallmentPct,
            })}
          </div>
        </div>
      </div>

      <div
        className={`${
          stats.overdueInstallmentsCount > 0 ? 'amanah-card-rose' : 'amanah-card-amber'
        } backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.42)]`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-xs font-medium ${
              stats.overdueInstallmentsCount > 0
                ? 'text-rose-800 dark:text-rose-300'
                : 'text-amber-800 dark:text-amber-300'
            }`}
          >
            {t('recoveryLabel')}
          </span>
          {stats.overdueInstallmentsCount > 0 ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
          ) : (
            <HandCoins className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          )}
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
            {stats.loanRecoveryPct}%
          </span>
          <span
            className={`text-xs font-medium font-mono tabular-nums ${
              stats.overdueInstallmentsCount > 0
                ? 'text-rose-700 dark:text-rose-300'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {stats.overdueInstallmentsCount > 0
              ? t('overdueAlert', { count: stats.overdueInstallmentsCount })
              : t('allCurrent')}
          </span>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
          {t('recoverySub', { amount: formatMoney(stats.activeLoansOutstanding, currency) })}
        </div>
      </div>

      <div className="amanah-card-sky backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)] dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.42)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-sky-800 dark:text-sky-300">
            {t('participationLabel')}
          </span>
          <UserCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight">
            {stats.clearedMembersCount}/{stats.totalClearanceMembersCount}
          </span>
          <span className="text-xs font-mono tabular-nums text-sky-700 dark:text-sky-300">
            ({stats.clearancePct}%)
          </span>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
          {stats.personalStanding
            ? t('yourRankSub', {
                rank: stats.personalStanding.rank,
                streak: stats.personalStanding.currentStreakMonths,
              })
            : t('participationSub', { pct: stats.avgConsistencyPct })}
        </div>
      </div>
    </div>
  );
}

export function FundSourcesAndCapacitySection({
  overview,
  currency,
  isReviewer,
  loading,
  onNavigate,
}: {
  overview: DashboardOverview | null;
  currency: FundConfig['currency'];
  isReviewer: boolean;
  loading: boolean;
  onNavigate: (section: DashboardSectionId) => void;
}) {
  const tPools = useTranslations('Statistics.pools');
  const tCap = useTranslations('Statistics.capacity');

  const fundSources = overview?.treasury.fundSources;
  const liquidityPlan = overview?.treasury.monthlyLiquidityPlan;
  const activeMonthKey = liquidityPlan?.monthKey || overview?.treasury.thisMonthKey || '';
  const monthLabel = activeMonthKey ? formatBillingMonth(activeMonthKey) : '—';

  const savingsInflow = fundSources?.monthlyContributionsInflow ?? 0;
  const savingsDisbursed = fundSources?.monthlyContributionsDisbursed ?? 0;
  const savingsAvailable = fundSources?.monthlyContributionsAvailable ?? 0;
  const savingsUsedPct = safePct(savingsDisbursed, savingsInflow);

  const refundsInflow = fundSources?.installmentRefundsInflow ?? 0;
  const refundsDisbursed = fundSources?.installmentRefundsDisbursed ?? 0;
  const refundsAvailable = fundSources?.installmentRefundsAvailable ?? 0;
  const refundsUsedPct = safePct(refundsDisbursed, refundsInflow);

  const hasPoolData =
    savingsInflow > 0 ||
    refundsInflow > 0 ||
    (fundSources?.centralOwnReserveDisbursed ?? 0) > 0 ||
    (fundSources?.p2pDirectSettledTotal ?? 0) > 0 ||
    (fundSources?.p2pPendingAckAmount ?? 0) > 0;

  const urgencyLabel = (level: LoanUrgencyLevel) => {
    if (level === 'emergency') return tCap('urgencyEmergency');
    if (level === 'high') return tCap('urgencyHigh');
    return tCap('urgencyNormal');
  };

  if (loading && !overview) {
    return (
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <div className="xl:col-span-7 amanah-card-emerald border rounded-2xl p-5 space-y-4">
          <Skeleton width={220} height={18} />
          <Skeleton height={54} borderRadius={10} />
          <Skeleton height={54} borderRadius={10} />
          <Skeleton height={44} borderRadius={10} />
        </div>
        <div className="xl:col-span-5 amanah-card-amber border rounded-2xl p-5 space-y-4">
          <Skeleton width={210} height={18} />
          <Skeleton height={64} borderRadius={10} />
          <Skeleton height={92} borderRadius={10} />
        </div>
      </div>
    );
  }

  const priorityItems = (liquidityPlan?.priorityQueue ?? []).slice(0, 4);
  const shortfall = liquidityPlan?.shortfallAmount ?? 0;
  const deferredCount = liquidityPlan?.deferredLoansCount ?? overview?.treasury.deferredLoansCount ?? 0;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
      {/* Left: Separated Fund Sources */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="xl:col-span-7 amanah-card-emerald backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-5 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{tPools('eyebrow')}</span>
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              {tPools('title')}
            </h3>
          </div>

          {!hasPoolData ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center border-t border-slate-100 dark:border-slate-800">
              {tPools('noPoolData')}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {/* Monthly Savings Pool */}
              <div className="py-4 space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tPools('savingsTitle')}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                    {tPools('availableLabel')}: {formatMoney(savingsAvailable, currency)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-emerald-500/15 overflow-hidden" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-all duration-300"
                    style={{ width: `${savingsUsedPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {tPools('inflowLabel')}:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {formatMoney(savingsInflow, currency)}
                    </strong>
                  </span>
                  <span>
                    {tPools('disbursedLabel')}:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {formatMoney(savingsDisbursed, currency)} ({savingsUsedPct}%)
                    </strong>
                  </span>
                </div>
              </div>

              {/* Installment Refunds Pool */}
              <div className="py-4 space-y-2.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tPools('refundTitle')}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-400 font-semibold">
                    {tPools('availableLabel')}: {formatMoney(refundsAvailable, currency)}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-teal-500/15 overflow-hidden" aria-hidden="true">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-teal-600 to-sky-500 transition-all duration-300"
                    style={{ width: `${refundsUsedPct}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    {tPools('inflowLabel')}:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {formatMoney(refundsInflow, currency)}
                    </strong>
                  </span>
                  <span>
                    {tPools('disbursedLabel')}:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {formatMoney(refundsDisbursed, currency)} ({refundsUsedPct}%)
                    </strong>
                  </span>
                </div>
              </div>

              {/* Central Reserve & P2P Summary Row */}
              <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {tPools('centralCash')}
                  </div>
                  <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatMoney(fundSources?.centralAccountCashBalance ?? 0, currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {tPools('reserveDisbursed')}
                  </div>
                  <div className="mt-1 text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {formatMoney(fundSources?.centralOwnReserveDisbursed ?? 0, currency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {tPools('p2pTitle')}
                  </div>
                  <div className="mt-1 text-base font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
                    {formatMoney(fundSources?.p2pDirectSettledTotal ?? 0, currency)}
                  </div>
                  {(fundSources?.p2pPendingAckCount ?? 0) > 0 && (
                    <div className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                      {tPools('p2pPending', { count: fundSources?.p2pPendingAckCount ?? 0 })} ·{' '}
                      {formatMoney(fundSources?.p2pPendingAckAmount ?? 0, currency)}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </motion.section>

      {/* Right: Monthly Qard Hasan Capacity & Priority Queue */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24 }}
        className="xl:col-span-5 amanah-card-amber backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-amber-700 dark:text-amber-400">
                <Scale className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tCap('eyebrow')}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {tCap('title', { month: monthLabel })}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(isReviewer ? 'committee-desk' : 'qard-hasan')}
              className="text-xs font-medium text-amber-800 dark:text-amber-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{isReviewer ? tCap('openDesk') : tCap('openLoans')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tCap('collectionPool')}
              </div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatMoney(liquidityPlan?.monthlyTotalCollection ?? 0, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tCap('disbursedSoFar')}
              </div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatMoney(liquidityPlan?.monthlyDisbursedSoFar ?? 0, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tCap('remainingCapacity')}
              </div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
                {formatMoney(liquidityPlan?.monthlyRemainingCapacity ?? 0, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {tCap('queuedDemand')}
              </div>
              <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                {formatMoney(liquidityPlan?.queuedApprovedDemand ?? 0, currency)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span
              className={`font-medium font-mono tabular-nums ${
                shortfall > 0
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {shortfall > 0
                ? tCap('shortfallLabel', { amount: formatMoney(shortfall, currency) })
                : tCap('surplusLabel')}
            </span>
            {deferredCount > 0 && (
              <span className="text-amber-800 dark:text-amber-300 font-medium font-mono tabular-nums">
                {tCap('deferredNotice', { count: deferredCount })}
              </span>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {tCap('priorityQueueTitle')}
            </div>
            {priorityItems.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                {tCap('emptyQueue')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {priorityItems.map((item) => (
                  <div
                    key={item.loanId}
                    className="py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-white truncate">
                        {item.borrowerName}{' '}
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {item.borrowerCode}
                        </span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span>{urgencyLabel(item.urgencyLevel)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            item.recommendedAction === 'allocate_this_month'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-medium'
                          }
                        >
                          {item.recommendedAction === 'allocate_this_month'
                            ? tCap('actionAllocate')
                            : tCap('actionDefer')}
                        </span>
                      </div>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                      {formatMoney(item.amount, currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </motion.section>
    </div>
  );
}

export function LoanPortfolioAnalyticsSection({
  portfolio,
  currency,
  loading,
}: {
  portfolio: LoanPortfolioStats;
  currency: FundConfig['currency'];
  loading: boolean;
}) {
  const t = useTranslations('Statistics.loans');

  const stageLabels: Record<string, string> = {
    active: t('stageActive'),
    repaid: t('stageRepaid'),
    awaiting_disbursement: t('stageAwaiting'),
    in_review: t('stageInReview'),
    deferred: t('stageDeferred'),
    declined: t('stageDeclined'),
  };

  const stageColors: Record<string, string> = {
    active: 'bg-emerald-600',
    repaid: 'bg-teal-500',
    awaiting_disbursement: 'bg-sky-500',
    in_review: 'bg-amber-500',
    deferred: 'bg-orange-500',
    declined: 'bg-rose-500',
  };

  const urgencyLabels: Record<LoanUrgencyLevel, string> = {
    emergency: 'Emergency',
    high: 'High',
    normal: 'Normal',
  };
  const tCap = useTranslations('Statistics.capacity');
  urgencyLabels.emergency = tCap('urgencyEmergency');
  urgencyLabels.high = tCap('urgencyHigh');
  urgencyLabels.normal = tCap('urgencyNormal');

  const sourceTotal = portfolio.sourceAllocationTotals.totalAllocated;
  const savingsShare = safePct(portfolio.sourceAllocationTotals.fromMonthlyContributions, sourceTotal);
  const refundsShare = safePct(portfolio.sourceAllocationTotals.fromInstallmentRefunds, sourceTotal);
  const reserveShare =
    sourceTotal > 0 ? Math.max(0, 100 - savingsShare - refundsShare) : 0;

  if (loading) {
    return (
      <section className="amanah-card-slate border rounded-2xl p-5 sm:p-6 space-y-4">
        <Skeleton width={230} height={18} />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} height={48} borderRadius={10} />
          ))}
        </div>
        <Skeleton height={160} borderRadius={12} />
      </section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="amanah-card-slate backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
          <HandCoins className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('eyebrow')}</span>
        </div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('title')}</h3>
      </div>

      {portfolio.totalRequests === 0 ? (
        <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
          {t('emptyLoans')}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t('avgLoan')}</div>
              <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatMoney(portfolio.avgLoanAmount, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">{t('avgTenure')}</div>
              <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {t('monthsUnit', { count: portfolio.avgTenureMonths })}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('activeBorrowers')}
              </div>
              <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {portfolio.activeCount}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {t('totalRequests')}
              </div>
              <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {portfolio.totalRequests}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
            {/* Application Pipeline */}
            <div className="lg:col-span-6 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                {t('stageTitle')}
              </h4>
              <div className="space-y-3">
                {portfolio.stages.map((stage) => (
                  <div key={stage.key} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {stageLabels[stage.key]}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <strong className="text-slate-900 dark:text-white">{stage.count}</strong> ·{' '}
                        {formatMoney(stage.amount, currency)} ({stage.sharePct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          stageColors[stage.key] || 'bg-emerald-600'
                        }`}
                        style={{ width: `${stage.count > 0 ? Math.max(3, stage.sharePct) : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Channel Mix, Source Split, Urgency & Installments */}
            <div className="lg:col-span-6 space-y-5 lg:border-l lg:border-slate-100 lg:dark:border-slate-800 lg:pl-6">
              {/* Settlement Channel Mix */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('settlementTitle')}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" aria-hidden="true">
                  {portfolio.settlementMix.centralAmount + portfolio.settlementMix.p2pAmount > 0 && (
                    <>
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${portfolio.settlementMix.centralPct}%` }}
                      />
                      <div
                        className="h-full bg-sky-500 transition-all duration-300"
                        style={{ width: `${portfolio.settlementMix.p2pPct}%` }}
                      />
                    </>
                  )}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  <span>
                    {t('centralChannel')}:{' '}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {portfolio.settlementMix.centralPct}%
                    </strong>{' '}
                    ({portfolio.settlementMix.centralCount})
                  </span>
                  <span>
                    {t('p2pChannel')}:{' '}
                    <strong className="text-sky-700 dark:text-sky-400">
                      {portfolio.settlementMix.p2pPct}%
                    </strong>{' '}
                    ({portfolio.settlementMix.p2pCount})
                  </span>
                </div>
              </div>

              {/* Allocated Source Split */}
              {sourceTotal > 0 && (
                <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('sourceMixTitle')}
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" aria-hidden="true">
                    <div className="h-full bg-emerald-500" style={{ width: `${savingsShare}%` }} />
                    <div className="h-full bg-teal-500" style={{ width: `${refundsShare}%` }} />
                    <div className="h-full bg-amber-500" style={{ width: `${reserveShare}%` }} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>
                      {t('sourceSavings')}: {savingsShare}%
                    </span>
                    <span>
                      {t('sourceRefunds')}: {refundsShare}%
                    </span>
                    <span>
                      {t('sourceReserve')}: {reserveShare}%
                    </span>
                  </div>
                </div>
              )}

              {/* Urgency Mix */}
              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('urgencyTitle')}
                </div>
                <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                  {portfolio.urgencyMix.map((item) => (
                    <div key={item.level}>
                      <div className="text-slate-500 dark:text-slate-400">
                        {urgencyLabels[item.level]}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                        {item.count}{' '}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          ({item.sharePct}%)
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Installment Repayment Health */}
              <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t('installmentTitle')}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {t('onTimePct', { pct: portfolio.installmentHealth.onTimePaidPct })}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('instPaid')}</span>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {portfolio.installmentHealth.paidCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-600 dark:text-slate-300 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('instScheduled')}</span>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {portfolio.installmentHealth.scheduledCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('instVerifying')}</span>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white mt-0.5">
                      {portfolio.installmentHealth.inVerificationCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-rose-700 dark:text-rose-400 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('instOverdue')}</span>
                    </div>
                    <div className="font-bold text-rose-700 dark:text-rose-300 mt-0.5">
                      {portfolio.installmentHealth.overdueCount}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </motion.section>
  );
}

export function CollectionAndClearanceSection({
  stats,
  monthLabel,
  currency,
  loading,
  onSubmitSavings,
}: {
  stats: CollectionClearanceStats;
  monthLabel: string;
  currency: FundConfig['currency'];
  loading: boolean;
  onSubmitSavings?: () => void;
}) {
  const t = useTranslations('Statistics.collection');
  const { darkMode, theme } = useCoopSession();
  const isClassic = theme === 'classic';
  const primaryBar = isClassic ? '#f85606' : '#059669';
  const axisFill = darkMode ? '#94a3b8' : isClassic ? '#5c6370' : '#475569';
  const gridStroke = darkMode ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 116, 139, 0.16)';
  const [chartMounted, setChartMounted] = useState(false);

  useEffect(() => {
    setChartMounted(true);
  }, []);

  if (loading) {
    return (
      <section className="amanah-card-teal border rounded-2xl p-5 sm:p-6 space-y-4">
        <Skeleton width={240} height={18} />
        <Skeleton height={240} borderRadius={10} />
      </section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="amanah-card-teal backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-5 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
            <Target className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('eyebrow')}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('title')}</h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
          <span>
            {t('avgAttainment')}:{' '}
            <strong className="text-teal-700 dark:text-teal-300">{stats.avgAttainmentPct}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t('monthsMet', {
              met: stats.monthsMetTargetCount,
              total: stats.monthlyTargetPoints.length,
            })}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800 items-start">
        <div className="xl:col-span-8 min-w-0">
          {stats.monthlyTargetPoints.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center gap-3 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl px-4">
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('noCollectionData')}</p>
              {onSubmitSavings && (
                <button
                  type="button"
                  onClick={onSubmitSavings}
                  className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{t('openContributions')}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : (
            <div className="h-56 sm:h-64 w-full min-w-0">
              {chartMounted ? (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={stats.monthlyTargetPoints}
                    margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridStroke} />
                    <XAxis
                      dataKey="monthLabel"
                      tick={{ fontSize: 12, fill: axisFill }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatAxisCompact}
                      tick={{ fontSize: 12, fill: axisFill }}
                      axisLine={false}
                      tickLine={false}
                      width={46}
                    />
                    <Tooltip content={<StatsChartTooltip currency={currency} />} />
                    <Legend
                      wrapperStyle={{
                        fontSize: '12px',
                        paddingTop: '8px',
                        color: darkMode ? '#cbd5e1' : '#334155',
                      }}
                    />
                    <RechartsBar
                      dataKey="collected"
                      name={t('seriesCollected')}
                      fill={primaryBar}
                      radius={[4, 4, 0, 0]}
                      barSize={26}
                    />
                    <Line
                      type="monotone"
                      dataKey="target"
                      name={t('seriesTarget')}
                      stroke="#0f766e"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={{ r: 3, fill: '#0f766e' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton height="100%" borderRadius={10} />
              )}
            </div>
          )}
        </div>

        {/* This Month Clearance Breakdown */}
        <div className="xl:col-span-4 space-y-4 xl:border-l xl:border-slate-100 xl:dark:border-slate-800 xl:pl-6">
          <div className="space-y-1">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('clearanceTitle', { month: monthLabel })}
            </h4>
            <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {t('membersUnit', { count: stats.totalMembers })}
            </p>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex" aria-hidden="true">
            {stats.totalMembers > 0 && (
              <>
                <div
                  className="h-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${stats.clearedPct}%` }}
                />
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${stats.pendingPct}%` }}
                />
                <div
                  className="h-full bg-rose-400 transition-all duration-300"
                  style={{ width: `${stats.duePct}%` }}
                />
              </>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {t('cleared')}
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {stats.clearedCount} ({stats.clearedPct}%)
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-medium text-amber-700 dark:text-amber-400">
                {t('pending')}
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {stats.pendingCount} ({stats.pendingPct}%)
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="font-medium text-rose-700 dark:text-rose-400">{t('due')}</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                {stats.dueCount} ({stats.duePct}%)
              </span>
            </div>
          </div>

          {onSubmitSavings && (
            <button
              type="button"
              onClick={onSubmitSavings}
              className="text-xs font-medium text-teal-700 dark:text-teal-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{t('openContributions')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </motion.section>
  );
}

export function PersonalBenchmarkCard({
  stats,
  currency,
  onOpenMyAmanah,
}: {
  stats: ExecutiveStats;
  currency: FundConfig['currency'];
  onOpenMyAmanah?: () => void;
}) {
  const t = useTranslations('Statistics.benchmark');
  const standing = stats.personalStanding;
  if (!standing) return null;

  const isAboveAvg = standing.vsAvgSavingsDelta >= 0;

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="amanah-card-sky backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400">
            <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('eyebrow')}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">{t('title')}</h3>
        </div>
        {onOpenMyAmanah && (
          <button
            type="button"
            onClick={onOpenMyAmanah}
            className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{t('openMyAmanah')}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('yourSavings')}</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatMoney(standing.totalContributed, currency)}
          </div>
          <div
            className={`text-xs font-mono tabular-nums mt-0.5 ${
              isAboveAvg
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {isAboveAvg
              ? t('aboveAvg', { amount: formatMoney(standing.vsAvgSavingsDelta, currency) })
              : t('belowAvg', { amount: formatMoney(Math.abs(standing.vsAvgSavingsDelta), currency) })}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('poolShare')}</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-sky-700 dark:text-sky-400">
            {standing.poolSharePct}%
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {t('rankOf', { rank: standing.rank, total: standing.totalMembers })}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('consistency')}</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {standing.consistencyScore}%
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {t('avgConsistency', { pct: stats.avgConsistencyPct })}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{t('streak')}</div>
          <div className="mt-0.5 text-lg font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
            {t('streakMonths', { count: standing.currentStreakMonths })}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
            {t('coopAvg', { amount: formatMoney(stats.avgMemberSavings, currency) })}
          </div>
        </div>
      </div>
    </motion.section>
  );
}
