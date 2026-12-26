'use client';

import Skeleton from 'react-loading-skeleton';
import { AlertTriangle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { DashboardOverview, FundConfig, LoanRequest } from '../../../types/cooperative.ts';
import { formatBillingMonth, formatMoney } from '../../../utils/format.ts';

interface CollectionGoalProgressBannerProps {
  treasury: DashboardOverview['treasury'] | null;
  currentMonthKey: string;
  currency: FundConfig['currency'];
  loading: boolean;
  modalBusy: boolean;
  returnableToShuraLoans: LoanRequest[];
  shuraAcceptedThisMonthLoans: LoanRequest[];
  thisMonthSavingsTarget: number;
  thisMonthKistiTarget: number;
  thisMonthCollectionGoal: number;
  shuraAcceptedTotalDemand: number;
  collectionGoalOverage: number;
  collectionGoalRemaining: number;
  collectionGoalUsagePct: number;
  onReturnLoansToShura: (loans: LoanRequest[]) => void;
}

export function CollectionGoalProgressBanner({
  treasury,
  currentMonthKey,
  currency: ccy,
  loading,
  modalBusy,
  returnableToShuraLoans,
  shuraAcceptedThisMonthLoans,
  thisMonthSavingsTarget,
  thisMonthKistiTarget,
  thisMonthCollectionGoal,
  shuraAcceptedTotalDemand,
  collectionGoalOverage,
  collectionGoalRemaining,
  collectionGoalUsagePct,
  onReturnLoansToShura,
}: CollectionGoalProgressBannerProps) {
  const t = useTranslations('ManagerDesk');

  return (
    <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      <div className="px-4 py-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="space-y-0.5">
          <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
            {t('monthCollectionGoalTitle', {
              month: formatBillingMonth(treasury?.thisMonthKey || currentMonthKey),
            })}
          </h3>
          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {t('goalCollectedSoFar', {
              savings: formatMoney(treasury?.thisMonthContributionCollected ?? 0, ccy),
              kisti: formatMoney(treasury?.thisMonthHasanInstallmentCollected ?? 0, ccy),
            })}
          </p>
        </div>
        {returnableToShuraLoans.length > 0 && collectionGoalOverage > 0 && (
          <button
            type="button"
            disabled={modalBusy}
            onClick={() => onReturnLoansToShura(returnableToShuraLoans)}
            className="min-h-[38px] sm:min-h-[34px] px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors whitespace-nowrap"
          >
            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('returnAllToShuraBtn')}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-slate-200/80 dark:border-slate-800 divide-y lg:divide-y-0 divide-slate-200/80 dark:divide-slate-800">
        <div className="px-4 py-3.5 sm:px-6 border-r border-slate-200/80 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('goalMonthlySavingsLabel')}
          </div>
          <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {loading ? <Skeleton width={76} height={22} /> : formatMoney(thisMonthSavingsTarget, ccy)}
          </div>
        </div>
        <div className="px-4 py-3.5 sm:px-6 lg:border-r border-slate-200/80 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('goalQardInstallmentsLabel')}
          </div>
          <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {loading ? <Skeleton width={76} height={22} /> : formatMoney(thisMonthKistiTarget, ccy)}
          </div>
        </div>
        <div className="px-4 py-3.5 sm:px-6 border-r border-slate-200/80 dark:border-slate-800">
          <div className="text-xs text-emerald-700 dark:text-emerald-400">
            {t('goalTotalTargetLabel')}
          </div>
          <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {loading ? <Skeleton width={76} height={22} /> : formatMoney(thisMonthCollectionGoal, ccy)}
          </div>
        </div>
        <div className="px-4 py-3.5 sm:px-6">
          <div
            className={`text-xs ${
              collectionGoalOverage > 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            {t('goalShuraAcceptedLabel', { count: shuraAcceptedThisMonthLoans.length })}
          </div>
          <div
            className={`mt-1 text-base sm:text-lg font-bold font-mono tabular-nums ${
              collectionGoalOverage > 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            {loading ? <Skeleton width={76} height={22} /> : formatMoney(shuraAcceptedTotalDemand, ccy)}
          </div>
        </div>
      </div>

      <div className="px-4 py-3.5 sm:px-6 space-y-2 bg-slate-50/40 dark:bg-slate-950/30">
        <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              collectionGoalOverage > 0 ? 'bg-rose-500' : 'bg-emerald-600 dark:bg-emerald-500'
            }`}
            style={{ width: `${collectionGoalUsagePct}%` }}
          />
        </div>
        <p
          className={`text-xs ${
            collectionGoalOverage > 0
              ? 'text-amber-800 dark:text-amber-300 font-medium'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          {collectionGoalOverage > 0
            ? t('goalOverTargetWarning', { amount: formatMoney(collectionGoalOverage, ccy) })
            : t('goalWithinTargetNote', { remaining: formatMoney(collectionGoalRemaining, ccy) })}
        </p>
      </div>
    </section>
  );
}
