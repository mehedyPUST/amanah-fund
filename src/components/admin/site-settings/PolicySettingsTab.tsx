'use client';

import type { FormEvent, RefObject } from 'react';
import Skeleton from 'react-loading-skeleton';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CheckCircle2,
  Coins,
  Landmark,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Vote,
  Wallet,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  CentralAccountConfig,
  FundConfig,
  MonthlyContributionRateEntry,
} from '../../../types/cooperative.ts';
import { api } from '../../../utils/api.ts';
import {
  formatCentralAccountSummary,
  isCentralAccountConfigured,
  sanitizeCentralAccountConfig,
} from '../../../utils/centralAccount.ts';
import {
  computeContributionRateReviewStatus,
  isValidYearMonth,
  resolveMonthlyContributionTarget,
} from '../../../utils/contributionSchedule.ts';
import { formatBillingMonth, formatMoney, formatShortDate } from '../../../utils/format.ts';
import { DateInput } from '../../forms/DateInput.tsx';
import {
  settingsGlassCardBase,
  settingsInputCls,
  settingsInputMonoCls,
  settingsInsetPanelCls,
  settingsLabelCls,
  type SettingsModalState,
} from './types.ts';

interface PolicySettingsTabProps {
  config: FundConfig | null;
  loading: boolean;
  isDirty: boolean;
  modalBusy: boolean;
  currentMonthYm: string;
  nextMonthYm: string;
  activeMembersCount: number;
  previewQuorumNum: number;
  previewQuorumDen: number;
  previewRequiredVotes: number;
  identityGroupRef: RefObject<HTMLElement | null>;
  monthlyGroupRef: RefObject<HTMLElement | null>;
  lendingGroupRef: RefObject<HTMLElement | null>;
  centralGroupRef: RefObject<HTMLElement | null>;
  monthlyRateInputRef: RefObject<HTMLInputElement | null>;
  // Form values
  fundName: string;
  setFundName: (v: string) => void;
  currency: FundConfig['currency'];
  setCurrency: (v: FundConfig['currency']) => void;
  projectStartDate: string;
  setProjectStartDate: (v: string) => void;
  membershipIntakeDeadline: string;
  setMembershipIntakeDeadline: (v: string) => void;
  maturityDate: string;
  setMaturityDate: (v: string) => void;
  maxMembersCap: string;
  setMaxMembersCap: (v: string) => void;
  registrationFeeAmount: string;
  setRegistrationFeeAmount: (v: string) => void;
  halalThesis: string;
  setHalalThesis: (v: string) => void;
  rewritingThesis: boolean;
  setRewritingThesis: (v: boolean) => void;
  monthlyContributionAmount: string;
  setMonthlyContributionAmount: (v: string) => void;
  monthlyContributionEffectiveMonth: string;
  setMonthlyContributionEffectiveMonth: (v: string) => void;
  monthlyContributionSchedule: MonthlyContributionRateEntry[];
  setMonthlyContributionSchedule: (v: MonthlyContributionRateEntry[]) => void;
  monthlyDueDay: string;
  setMonthlyDueDay: (v: string) => void;
  contributionReviewIntervalMonths: string;
  setContributionReviewIntervalMonths: (v: string) => void;
  reviewDecisionMode: 'kept' | 'changed';
  setReviewDecisionMode: (v: 'kept' | 'changed') => void;
  reviewDraftAmount: string;
  setReviewDraftAmount: (v: string) => void;
  reviewDraftEffectiveMonth: string;
  setReviewDraftEffectiveMonth: (v: string) => void;
  reviewDraftNote: string;
  setReviewDraftNote: (v: string) => void;
  reviewNotifyMembers: boolean;
  setReviewNotifyMembers: (v: boolean) => void;
  monthlyReportAutoEmail: boolean;
  setMonthlyReportAutoEmail: (v: boolean) => void;
  maxLoanAmount: string;
  setMaxLoanAmount: (v: string) => void;
  maxInstallmentMonths: string;
  setMaxInstallmentMonths: (v: string) => void;
  loanSavingsCapPct: string;
  setLoanSavingsCapPct: (v: string) => void;
  voteThresholdNumerator: string;
  setVoteThresholdNumerator: (v: string) => void;
  voteThresholdDenominator: string;
  setVoteThresholdDenominator: (v: string) => void;
  centralAccountDraft: CentralAccountConfig;
  setCentralAccountDraft: (
    updater: CentralAccountConfig | ((prev: CentralAccountConfig) => CentralAccountConfig)
  ) => void;
  // Handlers
  onSubmit: (e: FormEvent) => void;
  onDiscard: () => void;
  onRecordRateReview: () => void;
  onShowModal: (next: SettingsModalState) => void;
}

export function PolicySettingsTab({
  config,
  loading,
  isDirty,
  modalBusy,
  currentMonthYm,
  nextMonthYm,
  activeMembersCount,
  previewQuorumNum,
  previewQuorumDen,
  previewRequiredVotes,
  identityGroupRef,
  monthlyGroupRef,
  lendingGroupRef,
  centralGroupRef,
  monthlyRateInputRef,
  fundName,
  setFundName,
  currency,
  setCurrency,
  projectStartDate,
  setProjectStartDate,
  membershipIntakeDeadline,
  setMembershipIntakeDeadline,
  maturityDate,
  setMaturityDate,
  maxMembersCap,
  setMaxMembersCap,
  registrationFeeAmount,
  setRegistrationFeeAmount,
  halalThesis,
  setHalalThesis,
  rewritingThesis,
  setRewritingThesis,
  monthlyContributionAmount,
  setMonthlyContributionAmount,
  monthlyContributionEffectiveMonth,
  setMonthlyContributionEffectiveMonth,
  monthlyContributionSchedule,
  setMonthlyContributionSchedule,
  monthlyDueDay,
  setMonthlyDueDay,
  contributionReviewIntervalMonths,
  setContributionReviewIntervalMonths,
  reviewDecisionMode,
  setReviewDecisionMode,
  reviewDraftAmount,
  setReviewDraftAmount,
  reviewDraftEffectiveMonth,
  setReviewDraftEffectiveMonth,
  reviewDraftNote,
  setReviewDraftNote,
  reviewNotifyMembers,
  setReviewNotifyMembers,
  monthlyReportAutoEmail,
  setMonthlyReportAutoEmail,
  maxLoanAmount,
  setMaxLoanAmount,
  maxInstallmentMonths,
  setMaxInstallmentMonths,
  loanSavingsCapPct,
  setLoanSavingsCapPct,
  voteThresholdNumerator,
  setVoteThresholdNumerator,
  voteThresholdDenominator,
  setVoteThresholdDenominator,
  centralAccountDraft,
  setCentralAccountDraft,
  onSubmit,
  onDiscard,
  onRecordRateReview,
  onShowModal,
}: PolicySettingsTabProps) {
  const t = useTranslations('Admin.siteSettings');
  const ccy = config?.currency || 'BDT';
  const rateReviewStatus = computeContributionRateReviewStatus(config);
  const centralConfigured = isCentralAccountConfigured(centralAccountDraft);

  const parsedMonthlyPreview = Number(monthlyContributionAmount);
  const parsedMaxLoanPreview = Number(maxLoanAmount);
  const snapshotMonthly =
    Number.isFinite(parsedMonthlyPreview) && parsedMonthlyPreview > 0
      ? formatMoney(parsedMonthlyPreview, currency)
      : '—';
  const snapshotMaxLoan =
    Number.isFinite(parsedMaxLoanPreview) && parsedMaxLoanPreview > 0
      ? formatMoney(parsedMaxLoanPreview, currency)
      : '—';

  if (loading && !config) {
    return (
      <div className={`${settingsGlassCardBase} amanah-card-slate p-5 sm:p-6`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <Skeleton width={120} height={12} />
              <Skeleton height={40} borderRadius={12} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  const activeSavedRate = config ? resolveMonthlyContributionTarget(config, currentMonthYm) : 3000;
  const typedRateNum = Number(monthlyContributionAmount);
  const hasRateDraft =
    Number.isFinite(typedRateNum) && typedRateNum > 0 && typedRateNum !== activeSavedRate;
  const effYm = isValidYearMonth(monthlyContributionEffectiveMonth)
    ? monthlyContributionEffectiveMonth
    : currentMonthYm;

  return (
    <form onSubmit={onSubmit} className="space-y-4 sm:space-y-5">
      {/* 4 Separate Semantic Live Rules KPI Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${settingsGlassCardBase} amanah-card-emerald p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-emerald-900/80 dark:text-emerald-200/85 truncate">
              {t('labelMonthlyTarget', { currency })}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-emerald-100/90 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-700 dark:text-[#00ED64]" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
            {snapshotMonthly}
          </div>
        </div>

        <div className={`${settingsGlassCardBase} amanah-card-amber p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-amber-900/80 dark:text-amber-200/85 truncate">
              {t('labelDueDay')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-amber-100/90 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
            {monthlyDueDay}
          </div>
        </div>

        <div className={`${settingsGlassCardBase} amanah-card-sky p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-sky-900/80 dark:text-sky-200/85 truncate">
              {t('labelMaxLoanCap', { currency })}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-sky-100/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 flex items-center justify-center shrink-0">
              <Landmark className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            </span>
          </div>
          <div className="font-mono tabular-nums text-base sm:text-xl font-bold text-slate-900 dark:text-white truncate">
            {snapshotMaxLoan}
          </div>
        </div>

        <div className={`${settingsGlassCardBase} amanah-card-violet p-3.5 sm:p-4 space-y-2`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold text-violet-900/80 dark:text-violet-200/85 truncate">
              {t('labelQuorumRatio')}
            </span>
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-[10px] bg-violet-100/90 dark:bg-violet-950/60 border border-violet-200/80 dark:border-violet-800/70 flex items-center justify-center shrink-0">
              <Vote className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-700 dark:text-violet-400" aria-hidden="true" />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-mono tabular-nums text-base sm:text-xl font-bold text-violet-800 dark:text-violet-300">
              {previewQuorumNum}/{previewQuorumDen}
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              ({previewRequiredVotes}/{Math.max(1, activeMembersCount)})
            </span>
          </div>
        </div>
      </div>

      {/* 01. Identity, Timeline & Capacity */}
      <section
        ref={identityGroupRef}
        className={`${settingsGlassCardBase} amanah-card-emerald p-4 sm:p-6 scroll-mt-24 space-y-5`}
      >
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-emerald-100/90 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-[#00ED64]" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-mono tabular-nums font-bold text-emerald-700 dark:text-[#00ED64]">
              01
            </div>
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
              {t('group1Title')}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
              {t('group1Desc')}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <div className="sm:col-span-2">
              <label className={settingsLabelCls}>{t('labelFundName')}</label>
              <input
                type="text"
                required
                value={fundName}
                onChange={(e) => setFundName(e.target.value)}
                className={settingsInputCls}
              />
            </div>

            <div>
              <label className={settingsLabelCls}>{t('labelCurrency')}</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as FundConfig['currency'])}
                className={settingsInputCls}
              >
                <option value="BDT">{t('currencyOptions.BDT')}</option>
                <option value="USD">{t('currencyOptions.USD')}</option>
                <option value="MYR">{t('currencyOptions.MYR')}</option>
                <option value="GBP">{t('currencyOptions.GBP')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <div>
              <label className={settingsLabelCls}>{t('labelProjectStartDate')}</label>
              <DateInput
                required
                value={projectStartDate}
                onChange={setProjectStartDate}
                className={settingsInputMonoCls}
              />
              <p className="mt-1 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {t('helperProjectStartDate')}
              </p>
            </div>

            <div>
              <label className={settingsLabelCls}>{t('labelIntakeDeadline')}</label>
              <DateInput
                required
                value={membershipIntakeDeadline}
                onChange={setMembershipIntakeDeadline}
                className={settingsInputMonoCls}
              />
            </div>

            <div>
              <label className={settingsLabelCls}>{t('labelMaturityDate')}</label>
              <DateInput
                required
                value={maturityDate}
                onChange={setMaturityDate}
                className={settingsInputMonoCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div>
              <label className={settingsLabelCls}>{t('labelMaxMembers')}</label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={maxMembersCap}
                onChange={(e) => setMaxMembersCap(e.target.value)}
                className={settingsInputMonoCls}
              />
            </div>

            <div>
              <label className={settingsLabelCls}>{t('labelJoinFee', { currency: ccy })}</label>
              <input
                type="number"
                min={0}
                required
                value={registrationFeeAmount}
                onChange={(e) => setRegistrationFeeAmount(e.target.value)}
                className={settingsInputMonoCls}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-[12.5px] sm:text-[13px] font-semibold text-slate-700 dark:text-slate-200">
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
                    onShowModal({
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
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] text-xs font-semibold text-emerald-700 dark:text-[#00ED64] hover:bg-emerald-50 dark:hover:bg-[#03443d] transition-colors cursor-pointer disabled:opacity-45"
              >
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                <span>{rewritingThesis ? t('polishing') : t('aiPolish')}</span>
              </button>
            </div>
            <textarea
              rows={3}
              value={halalThesis}
              onChange={(e) => setHalalThesis(e.target.value)}
              className={settingsInputCls}
            />
          </div>
        </div>
      </section>

      {/* 02. Monthly Contributions, Schedule & Periodic Review */}
      <section
        ref={monthlyGroupRef}
        className={`${settingsGlassCardBase} amanah-card-amber p-4 sm:p-6 scroll-mt-24 space-y-5`}
      >
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-amber-100/90 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0 mt-0.5">
            <Coins className="w-4 h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
              02
            </div>
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
              {t('group2Title')}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
              {t('group2Desc')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
          <div>
            <label className={settingsLabelCls}>{t('labelMonthlyTarget', { currency: ccy })}</label>
            <input
              ref={monthlyRateInputRef}
              type="number"
              min={100}
              required
              value={monthlyContributionAmount}
              onChange={(e) => setMonthlyContributionAmount(e.target.value)}
              className={settingsInputMonoCls}
            />
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="block text-[12.5px] sm:text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                {t('labelEffectiveFromMonth')}
              </label>
              <div className="inline-flex rounded-lg p-0.5 bg-white/80 dark:bg-[#001A24] border border-amber-200/75 dark:border-[#1c4456]">
                <button
                  type="button"
                  onClick={() => setMonthlyContributionEffectiveMonth(currentMonthYm)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    monthlyContributionEffectiveMonth === currentMonthYm
                      ? 'bg-amber-600 dark:bg-amber-700 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t('presetThisMonth')}
                </button>
                <button
                  type="button"
                  onClick={() => setMonthlyContributionEffectiveMonth(nextMonthYm)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    monthlyContributionEffectiveMonth === nextMonthYm
                      ? 'bg-amber-600 dark:bg-amber-700 text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
              className={settingsInputMonoCls}
            />
          </div>

          <div>
            <label className={settingsLabelCls}>{t('labelDueDay')}</label>
            <input
              type="number"
              min={1}
              max={28}
              required
              value={monthlyDueDay}
              onChange={(e) => setMonthlyDueDay(e.target.value)}
              className={settingsInputMonoCls}
            />
          </div>

          <div>
            <label className={settingsLabelCls}>{t('labelReviewIntervalMonths')}</label>
            <input
              type="number"
              min={1}
              max={24}
              required
              value={contributionReviewIntervalMonths}
              onChange={(e) => setContributionReviewIntervalMonths(e.target.value)}
              className={settingsInputMonoCls}
            />
          </div>
        </div>

        {/* Non-retroactive protection notice + Schedule history */}
        <div className={`${settingsInsetPanelCls} p-3.5 sm:p-4 space-y-3 text-xs`}>
          <div className="flex items-start gap-2.5">
            <Calendar
              className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400"
              aria-hidden="true"
            />
            <div className="space-y-0.5 min-w-0">
              <div className="font-semibold text-slate-900 dark:text-white">
                {hasRateDraft
                  ? t('rateChangePreviewTitle', {
                      from: formatMoney(activeSavedRate, ccy),
                      to: formatMoney(typedRateNum, ccy),
                      month: formatBillingMonth(effYm),
                    })
                  : t('historicalProtectionTitle')}
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                {t('historicalProtectionBody', {
                  month: formatBillingMonth(effYm),
                  prevRate: formatMoney(activeSavedRate, ccy),
                })}
              </p>
            </div>
          </div>

          {monthlyContributionSchedule.length > 0 && (
            <div className="pt-3 border-t border-slate-200/75 dark:border-[#163948] space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t('rateScheduleHeading')}
              </div>
              <div className="divide-y divide-slate-200/60 dark:divide-[#163948]/80">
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
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {formatBillingMonth(entry.effectiveFromMonth)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          →
                        </span>
                        <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-[#00ED64]">
                          {formatMoney(entry.amount, ccy)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span
                          className={`font-semibold ${
                            isFuture
                              ? 'text-amber-700 dark:text-amber-300'
                              : isCurrentActive
                                ? 'text-emerald-700 dark:text-[#00ED64]'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {statusText}
                        </span>
                      </div>
                      {monthlyContributionSchedule.length > 1 && idx > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const remaining = monthlyContributionSchedule.filter(
                              (item) => item.effectiveFromMonth !== entry.effectiveFromMonth
                            );
                            setMonthlyContributionSchedule(remaining);
                            const nextActive = resolveMonthlyContributionTarget(
                              {
                                monthlyContributionAmount: remaining[0]?.amount ?? activeSavedRate,
                                monthlyContributionSchedule: remaining,
                              },
                              currentMonthYm
                            );
                            setMonthlyContributionAmount(String(nextActive));
                          }}
                          className="text-xs font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer whitespace-nowrap"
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

        {/* Periodic Rate Review */}
        <div className={`${settingsInsetPanelCls} p-3.5 sm:p-4 space-y-3.5`}>
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h4 className="text-[13px] font-bold text-slate-900 dark:text-white">
                  {t('rateReviewHeading', { months: rateReviewStatus.intervalMonths })}
                </h4>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600 text-xs">
                  ·
                </span>
                <span
                  className={`text-xs font-semibold ${
                    rateReviewStatus.status === 'due'
                      ? 'text-amber-700 dark:text-amber-300'
                      : rateReviewStatus.status === 'reviewed'
                        ? 'text-emerald-700 dark:text-[#00ED64]'
                        : 'text-teal-700 dark:text-teal-400'
                  }`}
                >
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

            <div className="inline-flex rounded-xl p-1 bg-slate-100/90 dark:bg-[#00141C] border border-slate-200/80 dark:border-[#163948] self-start shrink-0 max-w-full overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setReviewDecisionMode('kept')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  reviewDecisionMode === 'kept'
                    ? 'bg-amber-600 dark:bg-amber-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('rateReviewOptionKeep', {
                  amount: formatMoney(rateReviewStatus.currentMonthlyRate, ccy),
                })}
              </button>
              <button
                type="button"
                onClick={() => setReviewDecisionMode('changed')}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  reviewDecisionMode === 'changed'
                    ? 'bg-amber-600 dark:bg-amber-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t('rateReviewOptionChange')}
              </button>
            </div>
          </div>

          {reviewDecisionMode === 'changed' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('rateReviewNewRateLabel', { currency: ccy })}
                </label>
                <input
                  type="number"
                  min={100}
                  value={reviewDraftAmount}
                  onChange={(e) => setReviewDraftAmount(e.target.value)}
                  className={settingsInputMonoCls}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('labelEffectiveFromMonth')}
                  </label>
                  <div className="inline-flex rounded-lg p-0.5 bg-slate-100 dark:bg-[#00141C] border border-slate-200/80 dark:border-[#163948]">
                    <button
                      type="button"
                      onClick={() => setReviewDraftEffectiveMonth(currentMonthYm)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        reviewDraftEffectiveMonth === currentMonthYm
                          ? 'bg-amber-600 text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {t('presetThisMonth')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewDraftEffectiveMonth(nextMonthYm)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        reviewDraftEffectiveMonth === nextMonthYm
                          ? 'bg-amber-600 text-white shadow-2xs'
                          : 'text-slate-500 dark:text-slate-400'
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
                  className={settingsInputMonoCls}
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
              className={`flex-1 min-w-0 ${settingsInputCls} text-xs`}
            />
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={reviewNotifyMembers}
                onChange={(e) => setReviewNotifyMembers(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 dark:bg-[#001E2B]"
              />
              <span>{t('rateReviewNotifyCheckbox')}</span>
            </label>
            <button
              type="button"
              onClick={onRecordRateReview}
              className="min-h-[42px] sm:min-h-[38px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 dark:bg-amber-700 dark:hover:bg-amber-600 text-white text-xs font-semibold shadow-sm shadow-amber-700/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {reviewDecisionMode === 'kept'
                ? t('rateReviewRecordKeepBtn')
                : t('rateReviewRecordChangeBtn')}
            </button>
          </div>

          {rateReviewStatus.reviews.length > 0 && (
            <div className="pt-2 divide-y divide-slate-200/60 dark:divide-[#163948] text-xs">
              {rateReviewStatus.reviews.map((rev) => (
                <div
                  key={rev.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {formatBillingMonth(rev.cycleMonth)}
                      </span>
                      <span
                        className={`font-semibold ${
                          rev.decision === 'changed'
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-emerald-700 dark:text-[#00ED64]'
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
                  <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                    {rev.reviewedByName} · {formatShortDate(rev.reviewedAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-2.5 font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={monthlyReportAutoEmail}
              onChange={(e) => setMonthlyReportAutoEmail(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 dark:bg-[#001E2B]"
            />
            <span>{t('autoEmailCheckbox')}</span>
          </label>
          <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
            {t('lastEmailed', {
              month: config?.lastMonthlyPdfSentMonth || t('noneYet'),
            })}
          </span>
        </div>
      </section>

      {/* 03. Qard Hasan Lending & Governance Voting */}
      <section
        ref={lendingGroupRef}
        className={`${settingsGlassCardBase} amanah-card-sky p-4 sm:p-6 scroll-mt-24 space-y-5`}
      >
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-sky-100/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 flex items-center justify-center shrink-0 mt-0.5">
            <Vote className="w-4 h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] font-mono tabular-nums font-bold text-sky-700 dark:text-sky-400">
              03
            </div>
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
              {t('group3Title')}
            </h3>
          </div>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
            <div>
              <label className={settingsLabelCls}>{t('labelMaxLoanCap', { currency: ccy })}</label>
              <input
                type="number"
                min={500}
                required
                value={maxLoanAmount}
                onChange={(e) => setMaxLoanAmount(e.target.value)}
                className={settingsInputMonoCls}
              />
            </div>

            <div>
              <label className={settingsLabelCls}>{t('labelMaxMonths')}</label>
              <input
                type="number"
                min={1}
                max={36}
                required
                value={maxInstallmentMonths}
                onChange={(e) => setMaxInstallmentMonths(e.target.value)}
                className={settingsInputMonoCls}
              />
            </div>

            <div>
              <label className={settingsLabelCls}>{t('labelLoanSavingsCapPct')}</label>
              <input
                type="number"
                min={0}
                max={100}
                required
                value={loanSavingsCapPct}
                onChange={(e) => setLoanSavingsCapPct(e.target.value)}
                className={settingsInputMonoCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,240px)_1fr] gap-3.5 sm:gap-4 items-end">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-[12.5px] sm:text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                  {t('labelQuorumRatio')}
                </label>
                <div className="inline-flex rounded-lg p-0.5 bg-white/80 dark:bg-[#001A24] border border-sky-200/75 dark:border-[#1c4456]">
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
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono cursor-pointer transition-colors ${
                        Number(voteThresholdNumerator) === num &&
                        Number(voteThresholdDenominator) === den
                          ? 'bg-sky-600 dark:bg-sky-700 text-white font-semibold shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
                  className={`${settingsInputMonoCls} text-center`}
                />
                <span className="text-slate-400 dark:text-slate-500 font-mono text-sm font-bold">
                  /
                </span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  aria-label={t('quorumDenominatorAria')}
                  value={voteThresholdDenominator}
                  onChange={(e) => setVoteThresholdDenominator(e.target.value)}
                  className={`${settingsInputMonoCls} text-center`}
                />
              </div>
            </div>

            <div className={`${settingsInsetPanelCls} px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-medium text-sky-900 dark:text-sky-200`}>
              <Vote className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <span>
                {t('quorumSummary', {
                  ratio: `${previewQuorumNum}/${previewQuorumDen}`,
                  active: activeMembersCount,
                  required: previewRequiredVotes,
                })}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 04. Central Account Payment Details */}
      <section
        ref={centralGroupRef}
        className={`${settingsGlassCardBase} ${
          centralConfigured ? 'amanah-card-teal' : 'amanah-card-rose'
        } p-4 sm:p-6 scroll-mt-24 space-y-5`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                centralConfigured
                  ? 'bg-teal-100/90 dark:bg-teal-950/60 border-teal-200/80 dark:border-teal-800/70'
                  : 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-200/80 dark:border-rose-800/70'
              }`}
            >
              <Landmark
                className={`w-4 h-4 ${
                  centralConfigured
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0 space-y-0.5">
              <div
                className={`text-[11px] font-mono tabular-nums font-bold ${
                  centralConfigured
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                04
              </div>
              <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
                {t('centralAccountGroupTitle')}
              </h3>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
                {t('centralAccountGroupDesc')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs shrink-0 pl-12 sm:pl-0">
            <span
              className={`font-semibold ${
                centralConfigured
                  ? 'text-teal-800 dark:text-teal-300'
                  : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {centralConfigured
                ? t('centralAccountConfiguredBadge')
                : t('centralAccountNotSetBadge')}
            </span>
            {centralConfigured && (
              <>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                  ·
                </span>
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
                  className="font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  {t('centralAccountClearBtn')}
                </button>
              </>
            )}
          </div>
        </div>

        {!centralConfigured && (
          <div className={`${settingsInsetPanelCls} px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200 flex items-start gap-2`}>
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <span>{t('centralAccountNotSetNotice')}</span>
          </div>
        )}

        {/* Channel Segmented Selector */}
        <div>
          <span className={settingsLabelCls}>{t('centralAccountChannelLabel')}</span>
          <div className="inline-flex rounded-xl p-1 bg-white/80 dark:bg-[#001A24] border border-slate-200/85 dark:border-[#1c4456]">
            <button
              type="button"
              onClick={() =>
                setCentralAccountDraft((prev) => ({ ...prev, channel: 'bank' }))
              }
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                (centralAccountDraft.channel || 'bank') === 'bank'
                  ? 'bg-teal-600 dark:bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('centralAccountChannelBank')}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setCentralAccountDraft((prev) => ({ ...prev, channel: 'mfs' }))
              }
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                centralAccountDraft.channel === 'mfs'
                  ? 'bg-teal-600 dark:bg-teal-700 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('centralAccountChannelMfs')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
          <div>
            <label className={settingsLabelCls}>{t('centralAccountProviderLabel')}</label>
            <input
              type="text"
              maxLength={120}
              placeholder={t('centralAccountProviderPlaceholder')}
              value={centralAccountDraft.bankOrProvider || ''}
              onChange={(e) =>
                setCentralAccountDraft((prev) => ({ ...prev, bankOrProvider: e.target.value }))
              }
              className={settingsInputCls}
            />
          </div>

          <div>
            <label className={settingsLabelCls}>{t('centralAccountNameLabel')}</label>
            <input
              type="text"
              maxLength={120}
              placeholder={t('centralAccountNamePlaceholder')}
              value={centralAccountDraft.accountName || ''}
              onChange={(e) =>
                setCentralAccountDraft((prev) => ({ ...prev, accountName: e.target.value }))
              }
              className={settingsInputCls}
            />
          </div>

          <div>
            <label className={settingsLabelCls}>{t('centralAccountNumberLabel')}</label>
            <input
              type="text"
              maxLength={80}
              placeholder={t('centralAccountNumberPlaceholder')}
              value={centralAccountDraft.accountNumber || ''}
              onChange={(e) =>
                setCentralAccountDraft((prev) => ({ ...prev, accountNumber: e.target.value }))
              }
              className={settingsInputMonoCls}
            />
          </div>

          <div>
            <label className={settingsLabelCls}>{t('centralAccountBranchLabel')}</label>
            <input
              type="text"
              maxLength={120}
              placeholder={t('centralAccountBranchPlaceholder')}
              value={centralAccountDraft.branch || ''}
              onChange={(e) =>
                setCentralAccountDraft((prev) => ({ ...prev, branch: e.target.value }))
              }
              className={settingsInputCls}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={settingsLabelCls}>{t('centralAccountRoutingLabel')}</label>
            <input
              type="text"
              maxLength={40}
              placeholder={t('centralAccountRoutingPlaceholder')}
              value={centralAccountDraft.routingNumber || ''}
              onChange={(e) =>
                setCentralAccountDraft((prev) => ({ ...prev, routingNumber: e.target.value }))
              }
              className={settingsInputMonoCls}
            />
          </div>

          <div className="sm:col-span-2">
            <label className={settingsLabelCls}>{t('centralAccountInstructionsLabel')}</label>
            <textarea
              rows={2}
              maxLength={500}
              placeholder={t('centralAccountInstructionsPlaceholder')}
              value={centralAccountDraft.instructions || ''}
              onChange={(e) =>
                setCentralAccountDraft((prev) => ({ ...prev, instructions: e.target.value }))
              }
              className={settingsInputCls}
            />
          </div>
        </div>

        {centralConfigured && (
          <div className={`${settingsInsetPanelCls} px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-200`}>
            <Building2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
            <span className="truncate font-mono tabular-nums font-semibold">
              {formatCentralAccountSummary(sanitizeCentralAccountConfig(centralAccountDraft))}
            </span>
          </div>
        )}
      </section>

      {/* Sticky Save / Discard Action Bar */}
      <div
        className={`${settingsGlassCardBase} px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${
          isDirty
            ? 'amanah-card-amber sticky bottom-4 z-20 shadow-[0_16px_38px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_18px_42px_-12px_rgba(0,0,0,0.72)]'
            : 'amanah-card-emerald'
        }`}
      >
        <div className="text-xs">
          {isDirty ? (
            <span className="inline-flex items-center gap-2 font-semibold text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('unsavedChangesNotice')}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#00ED64] shrink-0" aria-hidden="true" />
              <span>{t('allMatchedNotice')}</span>
            </span>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
          {isDirty && config && (
            <button
              type="button"
              onClick={onDiscard}
              className="min-h-[44px] sm:min-h-[40px] justify-center px-4 py-2 rounded-xl border border-amber-300/80 dark:border-amber-700/70 bg-white/90 dark:bg-[#001E2B] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#082B39] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('discardChanges')}</span>
            </button>
          )}
          <button
            type="submit"
            disabled={modalBusy}
            className="min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-[#00684A] dark:hover:bg-[#02805b] text-white text-xs font-bold shadow-sm shadow-emerald-700/25 transition-all active:scale-[0.98] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {t('savePolicyBtn')}
          </button>
        </div>
      </div>
    </form>
  );
}
