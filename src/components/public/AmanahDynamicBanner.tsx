'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, ShieldCheck, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { FundConfig } from '../../types/cooperative.ts';

export interface AmanahDynamicBannerProps {
  /** Dynamic cooperative fund title (falls back to localized default) */
  fundName?: string;
  /** Dynamic monthly contribution per share */
  monthlyContributionAmount?: number;
  /** Dynamic currency code */
  currency?: FundConfig['currency'];
  /** Dynamic maximum members / shares cap */
  maxMembersCap?: number;
  /** Dynamic quorum threshold numerator (e.g. 3 for 75%) */
  voteThresholdNumerator?: number;
  /** Dynamic quorum threshold denominator (e.g. 4 for 75%) */
  voteThresholdDenominator?: number;
  /** Dynamic project start ISO date (YYYY-MM-DD) */
  projectStartDate?: string;
  /** Dynamic maturity ISO date (YYYY-MM-DD) */
  maturityDate?: string;
  /** Optional dynamic headline override */
  headline?: string;
  /** Optional dynamic Bangla/secondary line override */
  subtitlePrimary?: string;
  /** Optional dynamic English/tertiary line override */
  subtitleSecondary?: string;
  /** Optional dynamic admission/official notice line rendered inside the banner */
  badgeText?: string;
  /** Optional interactive action buttons/links rendered inside the banner footer */
  actions?: React.ReactNode;
  /** Optional extra container class */
  className?: string;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

function toLocaleDigits(value: string | number, locale: string): string {
  const str = String(value);
  if (locale !== 'bn') return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

function formatLocaleAmount(
  amount: number,
  currency: FundConfig['currency'],
  locale: string
): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
  const localizedNumber = toLocaleDigits(formatted, locale);
  if (currency === 'BDT') {
    return locale === 'bn' ? `${localizedNumber} টাকা` : `৳${localizedNumber}`;
  }
  const symbolMap: Record<Exclude<FundConfig['currency'], 'BDT'>, string> = {
    USD: '$',
    MYR: 'RM ',
    GBP: '£',
  };
  return `${symbolMap[currency]}${localizedNumber}`;
}

function parseYear(isoDate?: string): number | null {
  if (!isoDate) return null;
  const m = isoDate.match(/^(\d{4})/);
  if (!m) return null;
  const yr = Number(m[1]);
  return Number.isFinite(yr) && yr > 1900 && yr < 2200 ? yr : null;
}

function computeTimelineProgress(startIso?: string, endIso?: string): number {
  const startMs = startIso ? Date.parse(startIso) : NaN;
  const endMs = endIso ? Date.parse(endIso) : NaN;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 0;
  }
  const nowMs = Date.now();
  const raw = ((nowMs - startMs) / (endMs - startMs)) * 100;
  return Math.max(0, Math.min(100, raw));
}

/** Theme-aware Islamic geometric star rosette + corner lattice SVG background */
function GeometricPatternBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Theme-aware layered gradient background matching the full site canvas */}
      <div className="absolute inset-0 bg-[linear-gradient(128deg,#f2fbf7_0%,#e2f4ec_48%,#d1ede1_100%)] dark:bg-[linear-gradient(128deg,#001118_0%,#002535_50%,#02362a_100%)] classic:bg-[linear-gradient(128deg,#fffdfc_0%,#fff4eb_48%,#ffe8d7_100%)] transition-colors duration-300" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_80%_at_20%_35%,rgba(16,185,129,0.16)_0%,transparent_66%),radial-gradient(ellipse_60%_70%_at_90%_10%,rgba(212,170,72,0.14)_0%,transparent_65%)] dark:bg-[radial-gradient(ellipse_75%_85%_at_24%_38%,rgba(19,170,82,0.18)_0%,transparent_68%)] classic:bg-[radial-gradient(ellipse_70%_80%_at_20%_35%,rgba(248,86,6,0.11)_0%,transparent_66%),radial-gradient(ellipse_60%_70%_at_90%_15%,rgba(255,159,109,0.16)_0%,transparent_65%)] transition-colors duration-300" />

      {/* Top-right geometric rosette */}
      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="absolute -top-24 -right-20 w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] opacity-[0.18] dark:opacity-[0.22] classic:opacity-[0.16] text-[#047857] dark:text-[#71f6a8] classic:text-[#e04800]"
      >
        <g stroke="currentColor" strokeWidth="1.2">
          <rect x="78" y="78" width="204" height="204" />
          <rect x="78" y="78" width="204" height="204" transform="rotate(45 180 180)" />
          <rect x="108" y="108" width="144" height="144" />
          <rect x="108" y="108" width="144" height="144" transform="rotate(45 180 180)" />
          <circle cx="180" cy="180" r="144" strokeDasharray="3 5" />
          <circle cx="180" cy="180" r="102" />
          <circle cx="180" cy="180" r="48" />
          <path d="M180 20 L205 155 L340 180 L205 205 L180 340 L155 205 L20 180 L155 155 Z" />
          <path
            d="M180 20 L205 155 L340 180 L205 205 L180 340 L155 205 L20 180 L155 155 Z"
            transform="rotate(45 180 180)"
          />
        </g>
      </svg>

      {/* Bottom-center-right subtle rosette peeking behind summary card */}
      <svg
        viewBox="0 0 300 300"
        fill="none"
        className="absolute -bottom-24 left-[36%] w-[240px] h-[240px] sm:w-[320px] sm:h-[320px] opacity-[0.14] dark:opacity-[0.18] classic:opacity-[0.13] text-[#b8892b] dark:text-[#71f6a8] classic:text-[#f85606]"
      >
        <g stroke="currentColor" strokeWidth="1.15">
          <rect x="65" y="65" width="170" height="170" />
          <rect x="65" y="65" width="170" height="170" transform="rotate(45 150 150)" />
          <rect x="92" y="92" width="116" height="116" />
          <rect x="92" y="92" width="116" height="116" transform="rotate(45 150 150)" />
          <circle cx="150" cy="150" r="120" />
          <circle cx="150" cy="150" r="42" />
          <path d="M150 18 L170 130 L282 150 L170 170 L150 282 L130 170 L18 150 L130 130 Z" />
        </g>
      </svg>

      {/* Fine geometric corner lattice bottom-left */}
      <svg
        viewBox="0 0 260 120"
        fill="none"
        className="hidden sm:block absolute bottom-0 left-0 w-[230px] h-[106px] opacity-[0.16] dark:opacity-[0.2] classic:opacity-[0.14] text-[#047857] dark:text-[#71f6a8] classic:text-[#e04800]"
      >
        <defs>
          <pattern
            id="amanahBannerLatticeBL"
            width="44"
            height="44"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M22 0 L44 22 L22 44 L0 22 Z M0 0 L44 44 M44 0 L0 44"
              stroke="currentColor"
              strokeWidth="0.9"
            />
            <rect
              x="12"
              y="12"
              width="20"
              height="20"
              stroke="currentColor"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <path
          d="M0 120 L0 24 L26 24 L26 74 L260 74 L260 120 Z"
          fill="url(#amanahBannerLatticeBL)"
        />
        <path d="M0 24 L26 24 L26 74 L260 74" stroke="currentColor" strokeWidth="1.2" />
      </svg>

      {/* Fine geometric corner lattice bottom-right */}
      <svg
        viewBox="0 0 360 120"
        fill="none"
        className="hidden sm:block absolute bottom-0 right-0 w-[300px] h-[100px] opacity-[0.18] dark:opacity-[0.22] classic:opacity-[0.15] text-[#047857] dark:text-[#71f6a8] classic:text-[#e04800]"
      >
        <defs>
          <pattern
            id="amanahBannerLatticeBR"
            width="44"
            height="44"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M22 0 L44 22 L22 44 L0 22 Z M0 0 L44 44 M44 0 L0 44"
              stroke="currentColor"
              strokeWidth="0.9"
            />
            <rect
              x="12"
              y="12"
              width="20"
              height="20"
              stroke="currentColor"
              strokeWidth="0.7"
            />
          </pattern>
        </defs>
        <path
          d="M360 120 L360 16 L332 16 L332 76 L0 76 L0 120 Z"
          fill="url(#amanahBannerLatticeBR)"
        />
        <path d="M360 16 L332 16 L332 76 L0 76" stroke="currentColor" strokeWidth="1.2" />
      </svg>
    </div>
  );
}

export function AmanahDynamicBanner({
  fundName,
  monthlyContributionAmount = 3000,
  currency = 'BDT',
  maxMembersCap = 20,
  voteThresholdNumerator = 3,
  voteThresholdDenominator = 4,
  projectStartDate = '2027-01-01',
  maturityDate = '2036-12-31',
  headline,
  subtitlePrimary,
  subtitleSecondary,
  badgeText,
  actions,
  className = '',
}: AmanahDynamicBannerProps) {
  const locale = useLocale();
  const tBanner = useTranslations('Public.hero.banner');
  const [logoFailed, setLogoFailed] = useState(false);

  const computed = useMemo(() => {
    const startYear = parseYear(projectStartDate) ?? 2027;
    const endYear = parseYear(maturityDate) ?? 2036;
    const visionTag = `VISION-${String(endYear).slice(-2)}`;
    const safeDenom = voteThresholdDenominator > 0 ? voteThresholdDenominator : 4;
    const safeNum = voteThresholdNumerator > 0 ? voteThresholdNumerator : 3;
    const votePct = Math.round((safeNum / safeDenom) * 100);
    const liveProgress = computeTimelineProgress(projectStartDate, maturityDate);
    // Keep a subtle visible gold indicator bar even prior to start date (reflecting active setup phase)
    const visualProgress = liveProgress > 0 ? liveProgress : 12;

    return {
      startYearText: toLocaleDigits(startYear, locale),
      endYearText: toLocaleDigits(endYear, locale),
      visionTag,
      votePctText: toLocaleDigits(votePct, locale),
      monthlyFormatted: formatLocaleAmount(monthlyContributionAmount, currency, locale),
      maxMembersText: toLocaleDigits(maxMembersCap, locale),
      progressPct: Math.round(visualProgress),
      rawProgressPct: Math.round(liveProgress),
    };
  }, [
    currency,
    locale,
    maturityDate,
    maxMembersCap,
    monthlyContributionAmount,
    projectStartDate,
    voteThresholdDenominator,
    voteThresholdNumerator,
  ]);

  const displayHeadline = headline || tBanner('headline');
  const displaySubtitle =
    badgeText || subtitlePrimary || subtitleSecondary || fundName || tBanner('subtitlePrimary');

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-emerald-700/20 dark:border-[#13aa52]/28 classic:border-[#f85606]/22 shadow-[0_12px_32px_-16px_rgba(4,120,87,0.18)] dark:shadow-[0_18px_44px_-18px_rgba(0,0,0,0.72)] classic:shadow-[0_12px_30px_-16px_rgba(248,86,6,0.18)] text-slate-900 dark:text-white classic:text-[#212121] transition-colors duration-300 ${className}`}
    >
      <GeometricPatternBackground />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch p-6 sm:p-8 lg:px-10 lg:py-9">
        {/* Left Column: Clean Brand Mark, Display Headline, Single Concise Line & Actions */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-6 min-w-0">
          <div className="space-y-6">
            {/* Minimal Brand Lockup */}
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-[#047857] dark:bg-emerald-900/60 dark:border dark:border-[#13aa52]/30 classic:bg-[#f85606] shadow-sm shadow-emerald-900/15 classic:shadow-[#f85606]/25 flex items-center justify-center shrink-0 p-1.5">
                {!logoFailed ? (
                  <img
                    src="/brand-logo-white.png"
                    alt={tBanner('brandAlt')}
                    onError={() => setLogoFailed(true)}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="font-bold text-base text-white">أ</span>
                )}
              </span>
              <div className="min-w-0">
                <div className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white classic:text-[#212121] leading-tight">
                  {tBanner('brandName')}
                </div>
                <div className="text-xs sm:text-[13px] font-medium text-emerald-700 dark:text-[#71f6a8] classic:text-[#c43c00] leading-snug">
                  {tBanner('brandSubtitle')}
                </div>
              </div>
            </div>

            {/* Display Headline & Single Supporting Line */}
            <div className="space-y-3">
              <h1 className="font-display text-[1.7rem] sm:text-[2.2rem] xl:text-[2.55rem] font-extrabold leading-[1.22] tracking-[-0.015em] text-[#064e3b] dark:text-[#71f6a8] classic:text-[#2b1408] text-balance max-w-2xl">
                {displayHeadline}
              </h1>
              <p className="text-sm sm:text-[15px] font-medium text-slate-700 dark:text-[#d4e0e7] classic:text-[#4e392f] leading-relaxed max-w-xl">
                {displaySubtitle}
              </p>
            </div>
          </div>

          {/* Integrated Action Row */}
          {actions && (
            <div className="pt-5 border-t border-emerald-900/12 dark:border-white/12 classic:border-[#f85606]/15">
              {actions}
            </div>
          )}
        </div>

        {/* Right Column: Translucent Theme-Aware Project Summary Glass Card */}
        <div className="lg:col-span-5 flex lg:justify-end">
          <div className="w-full max-w-md lg:max-w-none rounded-2xl border border-emerald-700/18 dark:border-[#13aa52]/28 classic:border-[#f85606]/20 bg-white/80 dark:bg-[#042330]/72 classic:bg-white/85 backdrop-blur-md p-5 sm:p-6 shadow-[0_12px_30px_-16px_rgba(4,120,87,0.16)] dark:shadow-[0_14px_34px_-16px_rgba(0,0,0,0.45)] classic:shadow-[0_12px_28px_-16px_rgba(248,86,6,0.14)] flex flex-col gap-0 transition-colors duration-300">
            {/* Summary Header */}
            <div className="pb-3.5 border-b border-emerald-900/10 dark:border-white/15 classic:border-[#f85606]/14 flex items-center justify-between gap-2">
              <h2 className="text-[13px] sm:text-sm font-semibold tracking-wide text-emerald-800 dark:text-[#71f6a8] classic:text-[#c43c00]">
                {tBanner('summaryHeading')}
              </h2>
            </div>

            {/* Metric Row 1: Monthly Savings */}
            <div className="py-4 border-b border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-start gap-3.5">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                <CalendarDays className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.7} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e] leading-snug">
                  {tBanner('monthlyLabel')}
                </div>
                <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white classic:text-[#212121] leading-tight tabular-nums">
                  {tBanner('monthlyValue', { amount: computed.monthlyFormatted })}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#829eae] classic:text-[#756a63] leading-snug">
                  {tBanner('monthlySub')}
                </div>
              </div>
            </div>

            {/* Metric Row 2: Members & Shares */}
            <div className="py-4 border-b border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-start gap-3.5">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                <Users className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.7} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e] leading-snug">
                  {tBanner('membersLabel')}
                </div>
                <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white classic:text-[#212121] leading-tight tabular-nums">
                  {tBanner('membersValue', { count: computed.maxMembersText })}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#829eae] classic:text-[#756a63] leading-snug">
                  {tBanner('membersSub')}
                </div>
              </div>
            </div>

            {/* Metric Row 3: Qard Hasan */}
            <div className="py-4 flex items-start gap-3.5">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.7} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e] leading-snug">
                  {tBanner('qardLabel')}
                </div>
                <div className="text-base sm:text-lg font-bold text-slate-900 dark:text-white classic:text-[#212121] leading-tight tabular-nums">
                  {tBanner('qardValue', { pct: computed.votePctText })}
                </div>
                <div className="text-xs text-slate-500 dark:text-[#829eae] classic:text-[#756a63] leading-snug">
                  {tBanner('qardSub')}
                </div>
              </div>
            </div>

            {/* Bottom Dynamic Vision Progress Bar */}
            <div className="pt-3.5 border-t border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-center gap-3">
              <span className="text-xs font-semibold text-emerald-800 dark:text-[#71f6a8] classic:text-[#c43c00] whitespace-nowrap shrink-0 tabular-nums">
                {computed.visionTag} ({computed.startYearText} - {computed.endYearText})
              </span>
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={computed.rawProgressPct}
                aria-label={tBanner('progressAria', {
                  vision: computed.visionTag,
                  pct: computed.rawProgressPct,
                })}
                className="flex-1 h-2 rounded-full bg-emerald-900/12 dark:bg-white/15 classic:bg-[#f85606]/14 overflow-hidden"
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-500 dark:from-[#13aa52] dark:to-[#00ed64] classic:from-[#f85606] classic:to-[#ff8c42] transition-all duration-500"
                  style={{ width: `${computed.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
