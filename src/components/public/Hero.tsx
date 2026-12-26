'use client';

import Link from 'next/link';
import { ArrowRight, Building2, HandCoins, LayoutDashboard, ShieldCheck, TrendingUp } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { FundConfig } from '../../types/cooperative.ts';
import { useCoopSession } from '../layout/AppProviders.tsx';
import { MotionCard } from '../layout/MotionCard.tsx';
import { AmanahDynamicBanner } from './AmanahDynamicBanner.tsx';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

function toLocaleDigits(value: string | number, locale: string): string {
  const str = String(value);
  if (locale !== 'bn') return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

function formatLocaleCurrency(
  amount: number,
  currency: FundConfig['currency'],
  locale: string
): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
  const localized = toLocaleDigits(formatted, locale);
  if (currency === 'BDT') return `৳${localized}`;
  const symbols: Record<Exclude<FundConfig['currency'], 'BDT'>, string> = {
    USD: '$',
    MYR: 'RM ',
    GBP: '£',
  };
  return `${symbols[currency]}${localized}`;
}

function computeTermYears(startIso?: string, endIso?: string): number {
  const startMatch = startIso?.match(/^(\d{4})/);
  const endMatch = endIso?.match(/^(\d{4})/);
  if (startMatch && endMatch) {
    const diff = Number(endMatch[1]) - Number(startMatch[1]);
    if (diff >= 1 && diff <= 50) return diff;
  }
  return 10;
}

export interface PublicHeroFundTerms {
  fundName?: string;
  monthlyContributionAmount?: number;
  maxLoanAmount?: number;
  maxInstallmentMonths?: number;
  currency?: FundConfig['currency'];
  maxMembersCap?: number;
  voteThresholdNumerator?: number;
  voteThresholdDenominator?: number;
  projectStartDate?: string;
  maturityDate?: string;
  monthlyDueDay?: number;
}

export function Hero({
  includeLifecycle = true,
  embedded = false,
  publicTerms,
}: {
  includeLifecycle?: boolean;
  embedded?: boolean;
  publicTerms?: PublicHeroFundTerms;
}) {
  const locale = useLocale();
  const { user, authChecking } = useCoopSession();
  const tHero = useTranslations('Public.hero');
  const tNav = useTranslations('Navigation');

  const currency = publicTerms?.currency || 'BDT';
  const liveMonthlyAmount =
    typeof publicTerms?.monthlyContributionAmount === 'number' &&
    publicTerms.monthlyContributionAmount > 0
      ? publicTerms.monthlyContributionAmount
      : 3000;
  const liveMaxMembers =
    typeof publicTerms?.maxMembersCap === 'number' && publicTerms.maxMembersCap > 0
      ? publicTerms.maxMembersCap
      : 20;
  const termYears = computeTermYears(publicTerms?.projectStartDate, publicTerms?.maturityDate);
  const projectedPoolAmount = liveMonthlyAmount * liveMaxMembers * termYears * 12;

  const liveMaxLoan =
    typeof publicTerms?.maxLoanAmount === 'number' && publicTerms.maxLoanAmount > 0
      ? formatLocaleCurrency(publicTerms.maxLoanAmount, currency, locale)
      : tHero('terms.ceilingValue');
  const liveMaxInstallments =
    typeof publicTerms?.maxInstallmentMonths === 'number' && publicTerms.maxInstallmentMonths > 0
      ? publicTerms.maxInstallmentMonths
      : 10;
  const liveDueDay =
    typeof publicTerms?.monthlyDueDay === 'number' && publicTerms.monthlyDueDay > 0
      ? publicTerms.monthlyDueDay
      : 10;

  const keyTerms: Array<{
    key: string;
    kicker: string;
    meta: string;
    value: string;
    sublabel: string;
    kickerClass: string;
  }> = [
    {
      key: 'ceiling',
      kicker: tHero('terms.ceilingKicker'),
      meta: tHero('terms.ceilingMeta'),
      value: liveMaxLoan,
      sublabel: tHero('terms.ceilingSub'),
      kickerClass: 'text-emerald-700 dark:text-[#00ED64] classic:text-[#c43c00]',
    },
    {
      key: 'targetPool',
      kicker: tHero('terms.targetPoolKicker'),
      meta: tHero('terms.targetPoolMeta', { years: toLocaleDigits(termYears, locale) }),
      value: formatLocaleCurrency(projectedPoolAmount, currency, locale),
      sublabel: tHero('terms.targetPoolSub'),
      kickerClass: 'text-teal-700 dark:text-teal-300 classic:text-[#9a3412]',
    },
    {
      key: 'dueDay',
      kicker: tHero('terms.dueDayKicker'),
      meta: tHero('terms.dueDayMeta'),
      value: tHero('terms.dueDayValue', { day: toLocaleDigits(liveDueDay, locale) }),
      sublabel: tHero('terms.contribSub'),
      kickerClass: 'text-emerald-700 dark:text-[#00ED64] classic:text-[#c43c00]',
    },
    {
      key: 'installments',
      kicker: tHero('terms.installmentsKicker'),
      meta: tHero('terms.installmentsMeta'),
      value: tHero('terms.installmentsValue', {
        months: toLocaleDigits(liveMaxInstallments, locale),
      }),
      sublabel: tHero('terms.installmentsSub'),
      kickerClass: 'text-slate-700 dark:text-slate-200 classic:text-[#7c2808]',
    },
  ];

  function scrollToSection(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="space-y-4 w-full">
      {/* Unified Dynamic Geometric Hero Banner: Hardcoded Background, 100% Dynamic Text, Live Terms & Actions */}
      <AmanahDynamicBanner
        fundName={publicTerms?.fundName}
        monthlyContributionAmount={publicTerms?.monthlyContributionAmount}
        currency={currency}
        maxMembersCap={publicTerms?.maxMembersCap}
        voteThresholdNumerator={publicTerms?.voteThresholdNumerator}
        voteThresholdDenominator={publicTerms?.voteThresholdDenominator}
        projectStartDate={publicTerms?.projectStartDate}
        maturityDate={publicTerms?.maturityDate}
        badgeText={tHero('officialNameBadge')}
        className="animate__animated animate__fadeIn animate__faster"
        actions={
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2.5">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link
                href={user ? '/dashboard' : '/signup-and-agreement'}
                className="group min-h-[44px] sm:min-h-[40px] px-5 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white dark:from-[#00ed64] dark:to-[#13aa52] dark:hover:from-[#71f6a8] dark:hover:to-[#13aa52] dark:text-[#00151f] classic:from-[#f85606] classic:to-[#e04800] classic:hover:from-[#e04800] classic:hover:to-[#c43c00] classic:text-white shadow-sm shadow-emerald-700/20 dark:shadow-black/25 classic:shadow-[#f85606]/25 active:scale-[0.98] transition-all duration-150 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                {user ? (
                  <>
                    <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                    <span>{tNav('dashboard')}</span>
                  </>
                ) : (
                  <>
                    <span>{tNav('joinAmanah')}</span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </>
                )}
              </Link>

              <Link
                href="/rules"
                className="min-h-[40px] px-4 py-2 rounded-xl border border-emerald-700/25 bg-white/80 hover:bg-white text-emerald-900 dark:border-[#13aa52]/40 dark:bg-[#001824]/60 dark:hover:bg-[#082b39]/85 dark:text-[#d4e0e7] classic:border-[#f85606]/30 classic:bg-white/85 classic:hover:bg-white classic:text-[#7c2808] text-sm font-medium transition-colors inline-flex items-center justify-center whitespace-nowrap shrink-0"
              >
                {tHero('readCharter')}
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              {!authChecking && user && user.status === 'active' && (
                <button
                  type="button"
                  onClick={() => scrollToSection('notice-board')}
                  className="min-h-[36px] py-1 text-sm font-medium text-emerald-900 hover:text-emerald-700 dark:text-[#d4e0e7] dark:hover:text-[#71f6a8] classic:text-[#5c2c16] classic:hover:text-[#e04800] hover:underline underline-offset-4 transition-colors inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {tHero('noticeBoard')}
                </button>
              )}

              <Link
                href="/about"
                className="min-h-[36px] py-1 text-sm font-medium text-slate-700 hover:text-emerald-700 dark:text-[#afc2ce] dark:hover:text-[#71f6a8] classic:text-[#5c534e] classic:hover:text-[#e04800] hover:underline underline-offset-4 transition-colors inline-flex items-center whitespace-nowrap shrink-0"
              >
                {tHero('readAbout')}
              </Link>
            </div>
          </div>
        }
      />

      {/* 4-Column Charter Metrics Strip (Aligned Baseline Across All Columns) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {keyTerms.map((metric, idx) => (
          <MotionCard
            key={metric.key}
            hue="slate"
            delay={0.03 * idx}
            className="backdrop-blur-xl border rounded-2xl p-4 sm:p-5 flex flex-col justify-start gap-2.5 transition-all duration-200"
          >
            <div className="flex items-baseline justify-between gap-2 text-xs sm:text-[13px]">
              <span className={`font-semibold truncate ${metric.kickerClass}`}>
                {metric.kicker}
              </span>
              <span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                {metric.meta}
              </span>
            </div>
            <div className="space-y-1">
              <div className="font-display font-mono text-lg sm:text-[26px] font-bold tracking-tight tabular-nums text-slate-900 dark:text-white leading-tight">
                {metric.value}
              </div>
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-snug sm:leading-relaxed">
                {metric.sublabel}
              </p>
            </div>
          </MotionCard>
        ))}
      </div>

      {includeLifecycle && <HeroLifecycle embedded={embedded} />}
    </div>
  );
}

export function HeroLifecycle({ embedded = false }: { embedded?: boolean }) {
  const tLife = useTranslations('Public.hero.lifecycle');

  return (
    <MotionCard
      as="section"
      id="lifecycle"
      hue="slate"
      inView
      className={`scroll-mt-2 backdrop-blur-xl border rounded-2xl transition-all duration-200 ${
        embedded ? 'p-5 sm:p-7' : 'p-5 sm:p-8'
      }`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Theme-aware aniconic Islamic capital cycle visual (zero external URLs) */}
        <div className="lg:col-span-5 flex">
          <div className="relative w-full min-h-[220px] sm:min-h-[248px] rounded-2xl overflow-hidden border border-emerald-700/18 dark:border-[#13aa52]/28 classic:border-[#f85606]/20 bg-[linear-gradient(140deg,#f1faf6_0%,#dff2ea_55%,#cbe9dc_100%)] dark:bg-[linear-gradient(140deg,#001721_0%,#032b34_56%,#05392c_100%)] classic:bg-[linear-gradient(140deg,#fffcfa_0%,#fff1e6_55%,#fde2cc_100%)] p-5 sm:p-6 flex flex-col justify-between shadow-xs transition-colors duration-300">
            {/* Subtle Islamic Rub el Hizb corner lattice */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute -top-10 -right-10 w-44 h-44 opacity-[0.14] dark:opacity-[0.2] classic:opacity-[0.14] text-emerald-700 dark:text-[#71f6a8] classic:text-[#d9480f]"
              viewBox="0 0 180 180"
              fill="none"
            >
              <g stroke="currentColor" strokeWidth="1.2">
                <rect x="40" y="40" width="100" height="100" />
                <rect x="40" y="40" width="100" height="100" transform="rotate(45 90 90)" />
                <circle cx="90" cy="90" r="68" strokeDasharray="3 4" />
                <circle cx="90" cy="90" r="24" />
              </g>
            </svg>

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wider uppercase text-emerald-800 dark:text-[#71f6a8] classic:text-[#b43900]">
                {tLife('fallbackTitle')}
              </span>
              <ShieldCheck
                className="w-5 h-5 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]"
                aria-hidden="true"
              />
            </div>

            {/* Clean two-stage visual flow diagram */}
            <div className="relative z-10 grid grid-cols-3 items-center gap-2 my-3">
              <div className="rounded-xl border border-emerald-700/18 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-white/85 dark:bg-[#042330]/80 classic:bg-white/90 p-3 flex flex-col items-center text-center gap-1.5 shadow-xs">
                <HandCoins
                  className="w-5 h-5 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]"
                  aria-hidden="true"
                />
                <span className="text-[11px] font-bold text-slate-900 dark:text-white classic:text-[#212121] leading-tight">
                  0% Qard
                </span>
              </div>

              <div className="flex flex-col items-center justify-center gap-1">
                <div className="w-full h-px bg-emerald-700/35 dark:bg-[#71f6a8]/45 classic:bg-[#f85606]/40 relative flex items-center justify-center">
                  <span className="w-7 h-7 rounded-full border border-emerald-700/25 dark:border-[#71f6a8]/35 classic:border-[#f85606]/30 bg-white dark:bg-[#001e2b] classic:bg-white flex items-center justify-center shadow-xs">
                    <Building2
                      className="w-3.5 h-3.5 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]"
                      aria-hidden="true"
                    />
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-700/18 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-white/85 dark:bg-[#042330]/80 classic:bg-white/90 p-3 flex flex-col items-center text-center gap-1.5 shadow-xs">
                <TrendingUp
                  className="w-5 h-5 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]"
                  aria-hidden="true"
                />
                <span className="text-[11px] font-bold text-slate-900 dark:text-white classic:text-[#212121] leading-tight">
                  Halal Asset
                </span>
              </div>
            </div>

            <div className="relative z-10 pt-3 border-t border-emerald-900/12 dark:border-white/12 classic:border-[#f85606]/15 space-y-0.5">
              <div className="text-xs sm:text-[13px] font-semibold text-emerald-950 dark:text-white classic:text-[#2b1408]">
                {tLife('caption')}
              </div>
              <div className="text-[11px] text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e]">
                {tLife('fallbackSubtitle')}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-center gap-5">
          <div className="space-y-1.5 animate__animated animate__fadeInUp animate__faster">
            <div className="text-[13px] font-semibold text-emerald-700 dark:text-[#00ED64] classic:text-[#c43c00]">
              {tLife('eyebrow')}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white classic:text-[#212121] text-balance">
              {tLife('heading')}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-[#163948] classic:divide-[#f85606]/15 pt-4 border-t border-slate-200/80 dark:border-[#163948] classic:border-[#f85606]/15">
            <div className="pb-4 sm:pb-0 sm:pr-6 space-y-2 animate__animated animate__fadeInUp amanah-stagger-1">
              <div className="font-mono text-[13px] font-semibold text-emerald-700 dark:text-[#00ED64] classic:text-[#c43c00]">
                {tLife('stage1Index')}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white classic:text-[#212121]">
                {tLife('stage1Title')}
              </h3>
              <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 classic:text-[#4e392f] leading-relaxed">
                {tLife('stage1Body')}
              </p>
            </div>

            <div className="pt-4 sm:pt-0 sm:pl-6 space-y-2 animate__animated animate__fadeInUp amanah-stagger-2">
              <div className="font-mono text-[13px] font-semibold text-teal-700 dark:text-teal-300 classic:text-[#9a3412]">
                {tLife('stage2Index')}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white classic:text-[#212121]">
                {tLife('stage2Title')}
              </h3>
              <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 classic:text-[#4e392f] leading-relaxed">
                {tLife('stage2Body')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </MotionCard>
  );
}
