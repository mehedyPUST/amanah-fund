'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, HandCoins, LayoutDashboard } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig } from '../../types/cooperative.ts';
import { formatMoney } from '../../utils/format.ts';
import { useCoopSession } from '../layout/AppProviders.tsx';
import { MotionCard } from '../layout/MotionCard.tsx';
import { AmanahDynamicBanner } from './AmanahDynamicBanner.tsx';

const LIFECYCLE_IMAGE_URL =
  'https://i.ibb.co.com/S4dSNDDf/Gemini-Generated-Image-78977406ad2fca69.jpg';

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
  const { user, authChecking } = useCoopSession();
  const tHero = useTranslations('Public.hero');
  const tNav = useTranslations('Navigation');

  const currency = publicTerms?.currency || 'BDT';
  const liveMaxLoan =
    typeof publicTerms?.maxLoanAmount === 'number' && publicTerms.maxLoanAmount > 0
      ? formatMoney(publicTerms.maxLoanAmount, currency)
      : tHero('terms.ceilingValue');
  const liveVotePct =
    typeof publicTerms?.voteThresholdNumerator === 'number' &&
    typeof publicTerms?.voteThresholdDenominator === 'number' &&
    publicTerms.voteThresholdDenominator > 0
      ? Math.round((publicTerms.voteThresholdNumerator / publicTerms.voteThresholdDenominator) * 100)
      : 75;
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
      kickerClass: 'text-emerald-700 dark:text-[#00ED64]',
    },
    {
      key: 'quorum',
      kicker: tHero('terms.quorumKicker'),
      meta: tHero('terms.quorumMeta'),
      value: tHero('terms.quorumDynamicValue', { pct: liveVotePct }),
      sublabel: tHero('terms.quorumSub'),
      kickerClass: 'text-teal-700 dark:text-teal-300',
    },
    {
      key: 'dueDay',
      kicker: tHero('terms.dueDayKicker'),
      meta: tHero('terms.dueDayMeta'),
      value: tHero('terms.dueDayValue', { day: liveDueDay }),
      sublabel: tHero('terms.contribSub'),
      kickerClass: 'text-emerald-700 dark:text-[#00ED64]',
    },
    {
      key: 'installments',
      kicker: tHero('terms.installmentsKicker'),
      meta: tHero('terms.installmentsMeta'),
      value: tHero('terms.installmentsValue', { months: liveMaxInstallments }),
      sublabel: tHero('terms.installmentsSub'),
      kickerClass: 'text-slate-700 dark:text-slate-200',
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

              {!user && (
                <Link
                  href="/login"
                  className="min-h-[36px] py-1 text-sm font-medium text-emerald-900 hover:text-emerald-700 dark:text-[#d4e0e7] dark:hover:text-[#71f6a8] classic:text-[#5c2c16] classic:hover:text-[#e04800] hover:underline underline-offset-4 transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                >
                  {tNav('signIn')}
                </Link>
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
  const [lifecycleImgFailed, setLifecycleImgFailed] = useState(false);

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
        <div className="lg:col-span-5 flex">
          <div className="relative w-full aspect-[16/10] lg:aspect-auto lg:h-full min-h-[220px] sm:min-h-[250px] rounded-xl overflow-hidden border border-slate-200/85 dark:border-[#163948] bg-slate-100 dark:bg-[#00151F] shadow-xs">
            {lifecycleImgFailed ? (
              <div className="w-full h-full p-6 bg-gradient-to-br from-emerald-500/12 via-emerald-50/70 to-transparent dark:from-emerald-950/45 dark:via-[#02232D] dark:to-transparent flex flex-col items-center justify-center text-center gap-2">
                <HandCoins className="w-9 h-9 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {tLife('fallbackTitle')}
                </div>
                <div className="text-[13px] text-slate-500 dark:text-slate-400">
                  {tLife('fallbackSubtitle')}
                </div>
              </div>
            ) : (
              <>
                <img
                  src={LIFECYCLE_IMAGE_URL}
                  alt={tLife('caption')}
                  onError={() => setLifecycleImgFailed(true)}
                  className="w-full h-full object-cover object-center"
                />
                <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 bg-gradient-to-t from-slate-950/88 via-slate-950/45 to-transparent flex items-end justify-between gap-3">
                  <span className="text-[13px] font-medium text-white/95">
                    {tLife('caption')}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-7 flex flex-col justify-center gap-5">
          <div className="space-y-1.5 animate__animated animate__fadeInUp animate__faster">
            <div className="text-[13px] font-semibold text-emerald-700 dark:text-[#00ED64]">
              {tLife('eyebrow')}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {tLife('heading')}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-[#163948] pt-4 border-t border-slate-200/80 dark:border-[#163948]">
            <div className="pb-4 sm:pb-0 sm:pr-6 space-y-2 animate__animated animate__fadeInUp amanah-stagger-1">
              <div className="font-mono text-[13px] font-semibold text-emerald-700 dark:text-[#00ED64]">
                {tLife('stage1Index')}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {tLife('stage1Title')}
              </h3>
              <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {tLife('stage1Body')}
              </p>
            </div>

            <div className="pt-4 sm:pt-0 sm:pl-6 space-y-2 animate__animated animate__fadeInUp amanah-stagger-2">
              <div className="font-mono text-[13px] font-semibold text-teal-700 dark:text-teal-300">
                {tLife('stage2Index')}
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                {tLife('stage2Title')}
              </h3>
              <p className="text-sm sm:text-[15px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {tLife('stage2Body')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </MotionCard>
  );
}
