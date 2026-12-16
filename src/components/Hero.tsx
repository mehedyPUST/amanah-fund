'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, HandCoins, LayoutDashboard } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig } from '../types/coop.ts';
import { formatMoney } from '../utils/format.ts';
import { AmanahLogo } from './AmanahLogo.tsx';
import { useCoopSession } from './AppProviders.tsx';
import { MotionCard } from './MotionCard.tsx';

export interface PublicHeroFundTerms {
  monthlyContributionAmount?: number;
  maxLoanAmount?: number;
  maxInstallmentMonths?: number;
  currency?: FundConfig['currency'];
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
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const currency = publicTerms?.currency || 'BDT';
  const liveMaxLoan =
    typeof publicTerms?.maxLoanAmount === 'number' && publicTerms.maxLoanAmount > 0
      ? formatMoney(publicTerms.maxLoanAmount, currency)
      : tHero('terms.ceilingValue');
  const liveMonthlyContrib =
    typeof publicTerms?.monthlyContributionAmount === 'number' &&
    publicTerms.monthlyContributionAmount > 0
      ? formatMoney(publicTerms.monthlyContributionAmount, currency)
      : tHero('terms.contribValue');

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
      key: 'contrib',
      kicker: tHero('terms.contribKicker'),
      meta: tHero('terms.contribMeta'),
      value: liveMonthlyContrib,
      sublabel: tHero('terms.contribSub'),
      kickerClass: 'text-teal-700 dark:text-teal-300',
    },
    {
      key: 'quorum',
      kicker: tHero('terms.quorumKicker'),
      meta: tHero('terms.quorumMeta'),
      value: tHero('terms.quorumValue'),
      sublabel: tHero('terms.quorumSub'),
      kickerClass: 'text-emerald-700 dark:text-[#00ED64]',
    },
    {
      key: 'term',
      kicker: tHero('terms.termKicker'),
      meta: tHero('terms.termMeta'),
      value: tHero('terms.termValue'),
      sublabel: tHero('terms.termSub'),
      kickerClass: 'text-slate-700 dark:text-slate-200',
    },
  ];

  function scrollToSection(sectionId: string) {
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="space-y-4 w-full">
      {/* Asymmetric 2-Column Split Hero: Editorial Authority Left, Balanced Architectural Visual Right */}
      <MotionCard
        as="section"
        hue="slate"
        className="backdrop-blur-xl border ring-1 ring-inset ring-white/80 dark:ring-[#00ED64]/10 rounded-2xl p-5 sm:p-7 lg:p-9 transition-all duration-200 overflow-hidden"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Column: Typography, Value Proposition & Single Primary CTA */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6 min-w-0 py-0.5">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 font-medium animate__animated animate__fadeInDown animate__faster">
                <span className="font-semibold text-emerald-700 dark:text-[#00ED64]">
                  {tHero('kickerTreasury')}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                  ·
                </span>
                <span className="font-mono tabular-nums">{tHero('kickerCharter')}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                  ·
                </span>
                <span>{tHero('kickerCap')}</span>
              </div>

              <h1 className="text-[1.85rem] sm:text-[2.45rem] lg:text-[clamp(2.2rem,3.3vw,3.1rem)] font-bold tracking-[-0.025em] text-slate-900 dark:text-white leading-[1.12] text-balance max-w-2xl animate__animated animate__fadeInUp amanah-stagger-1">
                {tHero('headline')}
              </h1>

              <p className="text-[15px] sm:text-base text-slate-600 dark:text-slate-300 leading-[1.7] max-w-2xl animate__animated animate__fadeInUp amanah-stagger-2">
                {tHero('subheadline', { monthlyAmount: liveMonthlyContrib })}
              </p>

              <p className="text-xs sm:text-[13px] font-medium text-emerald-700 dark:text-emerald-300/95 animate__animated animate__fadeInUp amanah-stagger-2">
                {tHero('officialNameBadge')}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-x-4 gap-y-3 pt-5 border-t border-slate-200/80 dark:border-[#163948] animate__animated animate__fadeInUp amanah-stagger-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href={user ? '/dashboard' : '/signup-and-agreement'}
                  className={`group min-h-[48px] sm:min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-semibold active:scale-[0.98] transition-all duration-150 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 ${
                    user
                      ? 'bg-gradient-to-r from-emerald-500 to-emerald-700 hover:from-emerald-600 hover:to-emerald-800 dark:from-[#00ED64] dark:to-[#05875C] dark:hover:from-[#7DFFB3] dark:hover:to-[#13AA52] text-white dark:text-[#00151F] shadow-lg shadow-emerald-600/40 ring-2 ring-emerald-200 dark:ring-[#00ED64]/70'
                      : 'bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 dark:from-[#00684A] dark:to-[#05875C] dark:hover:from-[#05875C] dark:hover:to-[#13AA52] text-white shadow-sm shadow-emerald-600/20'
                  }`}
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
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300/90 dark:border-[#1c4b5e] bg-white dark:bg-[#00151F]/80 hover:bg-slate-50 dark:hover:bg-[#082B39] text-slate-800 dark:text-slate-100 text-sm font-medium transition-colors inline-flex items-center justify-center whitespace-nowrap shrink-0"
                >
                  {tHero('readCharter')}
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {!authChecking && user && user.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => scrollToSection('notice-board')}
                    className="min-h-[36px] py-1 text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-[#00ED64] hover:underline underline-offset-4 transition-colors inline-flex items-center whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {tHero('noticeBoard')}
                  </button>
                )}

                {!user && (
                  <Link
                    href="/login"
                    className="min-h-[36px] py-1 text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-[#00ED64] hover:underline underline-offset-4 transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                  >
                    {tNav('signIn')}
                  </Link>
                )}

                <Link
                  href="/about"
                  className="min-h-[36px] py-1 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-[#00ED64] hover:underline underline-offset-4 transition-colors inline-flex items-center whitespace-nowrap shrink-0"
                >
                  {tHero('readAbout')}
                </Link>
              </div>
            </div>
          </div>

          {/* Right Column: Full-Height Architectural Photography Frame */}
          <div className="lg:col-span-5 flex animate__animated animate__fadeIn animate__faster">
            <div className="relative w-full aspect-[16/10] sm:aspect-[16/9] lg:aspect-auto lg:h-full min-h-[240px] sm:min-h-[290px] lg:min-h-[340px] rounded-xl overflow-hidden border border-slate-200/85 dark:border-[#163948] ring-1 ring-inset ring-white/25 dark:ring-white/10 bg-slate-100 dark:bg-[#00151F] shadow-[0_14px_32px_-16px_rgba(15,23,42,0.22)]">
              {heroImgFailed ? (
                <div className="w-full h-full p-6 bg-gradient-to-br from-emerald-950/10 via-slate-100 to-teal-950/10 dark:from-emerald-950/40 dark:via-slate-900 dark:to-slate-950 flex flex-col items-center justify-center text-center gap-3">
                  <AmanahLogo size="lg" decorative className="shadow-md" />
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {tHero('fallbackTitle')}
                  </div>
                  <div className="text-[13px] text-slate-500 dark:text-slate-400">
                    {tHero('fallbackSubtitle')}
                  </div>
                </div>
              ) : (
                <>
                  <img
                    src="https://i.ibb.co.com/cc8kRKR3/Qard-Hasan-Banking-can-be-an-alternative.png"
                    alt={tHero('fallbackTitle')}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-x-0 bottom-0 px-4 py-3.5 sm:px-5 sm:py-4 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-transparent">
                    <div className="space-y-1">
                      <div className="text-xs font-mono tabular-nums text-emerald-300/95">
                        {tHero('kickerCharter')} · {tHero('terms.quorumValue')}
                      </div>
                      <p className="text-xs sm:text-[13px] text-white/95 font-medium leading-snug">
                        {tHero('bannerCaption')}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </MotionCard>

      {/* 4-Column Charter Metrics Strip (Aligned Baseline Across All Columns) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        {keyTerms.map((metric, idx) => (
          <MotionCard
            key={metric.key}
            hue="slate"
            delay={0.03 * idx}
            className="backdrop-blur-xl border ring-1 ring-inset ring-white/80 dark:ring-white/5 rounded-2xl p-4 sm:p-5 flex flex-col justify-start gap-2.5 transition-all duration-200"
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
  const slides = [
    'https://miro.medium.com/v2/1*m-SggRQCFQnJv3TL65I6zQ.jpeg',
    'https://i.ibb.co.com/S4dSNDDf/Gemini-Generated-Image-78977406ad2fca69.jpg',
  ];
  const [slideIndex, setSlideIndex] = useState(0);
  const [slidesFailed, setSlidesFailed] = useState(false);

  useEffect(() => {
    if (slidesFailed) return;
    const timer = window.setInterval(() => {
      setSlideIndex((current) => (current + 1) % slides.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [slidesFailed, slides.length]);

  return (
    <MotionCard
      as="section"
      id="lifecycle"
      hue="slate"
      inView
      className={`scroll-mt-2 backdrop-blur-xl border ring-1 ring-inset ring-white/80 dark:ring-white/5 rounded-2xl transition-all duration-200 ${
        embedded ? 'p-5 sm:p-7' : 'p-5 sm:p-8'
      }`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        <div className="lg:col-span-5 flex">
          <div className="relative w-full aspect-[16/10] lg:aspect-auto lg:h-full min-h-[220px] sm:min-h-[250px] rounded-xl overflow-hidden border border-slate-200/85 dark:border-[#163948] ring-1 ring-inset ring-white/25 dark:ring-white/10 bg-slate-100 dark:bg-[#00151F] shadow-sm">
            {slidesFailed ? (
              <div className="w-full h-full p-6 bg-gradient-to-br from-emerald-500/10 via-slate-100 to-transparent dark:via-slate-900 flex flex-col items-center justify-center text-center gap-2">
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
                {slides.map((src, index) => (
                  <img
                    key={src}
                    src={src}
                    alt={tLife('caption')}
                    referrerPolicy="no-referrer"
                    onError={() => setSlidesFailed(true)}
                    className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700 ${
                      index === slideIndex ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                ))}
                <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 bg-gradient-to-t from-slate-950/88 via-slate-950/45 to-transparent flex items-end justify-between gap-3">
                  <span className="text-[13px] font-medium text-white/95">
                    {tLife('caption')}
                  </span>
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {slides.map((src, index) => (
                      <span
                        key={src}
                        className={`h-1.5 rounded-full transition-all ${
                          index === slideIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                        }`}
                      />
                    ))}
                  </div>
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
