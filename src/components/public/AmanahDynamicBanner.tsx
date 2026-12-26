'use client';

import { useMemo, useState } from 'react';
import { CalendarDays, ShieldCheck, TrendingUp, Users } from 'lucide-react';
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

/** Theme-aware aniconic Islamic architectural & geometric background (no humans or animals) */
function GeometricPatternBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Theme-aware layered gradient background harmonized with the full site canvas */}
      <div className="absolute inset-0 bg-[linear-gradient(132deg,#f2fbf7_0%,#e0f3ea_48%,#cbeadd_100%)] dark:bg-[linear-gradient(132deg,#001118_0%,#002332_52%,#02362a_100%)] classic:bg-[linear-gradient(132deg,#fffdfc_0%,#fff3e8_48%,#fde5d1_100%)] transition-colors duration-300" />

      {/* Soft celestial & lantern ambient glows */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_62%_75%_at_18%_28%,rgba(16,185,129,0.16)_0%,transparent_66%),radial-gradient(ellipse_52%_60%_at_58%_10%,rgba(212,170,72,0.18)_0%,transparent_64%),radial-gradient(ellipse_48%_55%_at_90%_85%,rgba(4,120,87,0.14)_0%,transparent_68%)] dark:bg-[radial-gradient(ellipse_65%_78%_at_20%_32%,rgba(19,170,82,0.18)_0%,transparent_68%),radial-gradient(ellipse_46%_54%_at_58%_12%,rgba(229,193,93,0.14)_0%,transparent_64%),radial-gradient(ellipse_45%_55%_at_86%_82%,rgba(113,246,168,0.12)_0%,transparent_68%)] classic:bg-[radial-gradient(ellipse_62%_75%_at_18%_28%,rgba(248,86,6,0.11)_0%,transparent_66%),radial-gradient(ellipse_50%_58%_at_58%_10%,rgba(217,119,6,0.15)_0%,transparent_64%),radial-gradient(ellipse_48%_55%_at_90%_85%,rgba(248,86,6,0.1)_0%,transparent_68%)] transition-colors duration-300" />

      {/* Full-canvas subtle mashrabiya / Rub el Hizb 8-pointed star tile pattern */}
      <svg
        className="absolute inset-0 w-full h-full opacity-[0.07] dark:opacity-[0.085] classic:opacity-[0.065] text-[#047857] dark:text-[#71f6a8] classic:text-[#c2410c]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="amanahMashrabiyaTile"
            width="64"
            height="64"
            patternUnits="userSpaceOnUse"
          >
            {/* Outer diamond */}
            <path d="M32 0 L64 32 L32 64 L0 32 Z" stroke="currentColor" strokeWidth="0.65" fill="none" />
            {/* 8-pointed Rub el Hizb star */}
            <rect x="18" y="18" width="28" height="28" stroke="currentColor" strokeWidth="0.65" fill="none" />
            <rect
              x="18"
              y="18"
              width="28"
              height="28"
              transform="rotate(45 32 32)"
              stroke="currentColor"
              strokeWidth="0.65"
              fill="none"
            />
            <circle cx="32" cy="32" r="4.5" stroke="currentColor" strokeWidth="0.6" fill="none" />
            {/* Corner connectors */}
            <circle cx="0" cy="0" r="3" stroke="currentColor" strokeWidth="0.55" fill="none" />
            <circle cx="64" cy="0" r="3" stroke="currentColor" strokeWidth="0.55" fill="none" />
            <circle cx="0" cy="64" r="3" stroke="currentColor" strokeWidth="0.55" fill="none" />
            <circle cx="64" cy="64" r="3" stroke="currentColor" strokeWidth="0.55" fill="none" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#amanahMashrabiyaTile)" />
      </svg>

      {/* Ornate pointed Islamic (mihrab / ogee) arch framing the center-left horizon */}
      <svg
        viewBox="0 0 920 420"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="absolute inset-0 w-full h-full opacity-[0.13] dark:opacity-[0.17] classic:opacity-[0.12] text-[#047857] dark:text-[#71f6a8] classic:text-[#b45309]"
      >
        {/* Outer monumental pointed arch */}
        <path
          d="M110 420 L110 220 C110 112 225 60 320 22 C415 60 530 112 530 220 L530 420"
          stroke="currentColor"
          strokeWidth="1.25"
        />
        {/* Inner parallel arch filigree */}
        <path
          d="M128 420 L128 224 C128 128 234 78 320 44 C406 78 512 128 512 224 L512 420"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeDasharray="4 4"
        />
        {/* Subtle spandrel arabesque curves above the arch */}
        <path
          d="M90 120 Q150 95 190 48 Q245 20 320 12 Q395 20 450 48 Q490 95 550 120"
          stroke="currentColor"
          strokeWidth="0.8"
        />
        {/* Arch keystone diamond finial */}
        <path
          d="M320 14 L326 22 L320 30 L314 22 Z"
          fill="currentColor"
        />
        {/* Secondary delicate side arch peeking near right card edge */}
        <path
          d="M620 420 L620 215 C620 128 702 82 772 52 C842 82 924 128 924 215 L924 420"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
      </svg>

      {/* Top-right 12-pointed Islamic girih rosette medallion */}
      <svg
        viewBox="0 0 360 360"
        fill="none"
        className="absolute -top-24 -right-20 w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] opacity-[0.16] dark:opacity-[0.22] classic:opacity-[0.14] text-[#047857] dark:text-[#71f6a8] classic:text-[#d9480f]"
      >
        <g stroke="currentColor" strokeWidth="1.15">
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
          <circle cx="180" cy="180" r="18" />
        </g>
      </svg>

      {/* Delicate crescent moon (Hilal) & small 8-pointed stars floating in upper sky */}
      <svg
        viewBox="0 0 180 130"
        fill="none"
        className="hidden sm:block absolute top-2 left-[40%] lg:left-[42%] w-[140px] h-[102px] opacity-[0.3] dark:opacity-[0.42] classic:opacity-[0.28] text-[#b8892b] dark:text-[#e5c15d] classic:text-[#d97706]"
      >
        <defs>
          <mask id="amanahSkyHilalMask">
            <rect width="180" height="130" fill="white" />
            <circle cx="101" cy="40" r="21" fill="black" />
          </mask>
        </defs>
        {/* Crisp mathematically exact crescent moon */}
        <circle cx="92" cy="46" r="24" fill="currentColor" mask="url(#amanahSkyHilalMask)" />
        {/* Companion 8-pointed star */}
        <path
          d="M111 26 L113.2 31.8 L119 34 L113.2 36.2 L111 42 L108.8 36.2 L103 34 L108.8 31.8 Z"
          fill="currentColor"
        />
        {/* Distant twinkling micro-stars */}
        <path
          d="M44 42 L45.6 46.4 L50 48 L45.6 49.6 L44 54 L42.4 49.6 L38 48 L42.4 46.4 Z"
          fill="currentColor"
          opacity="0.72"
        />
        <circle cx="148" cy="22" r="1.8" fill="currentColor" opacity="0.68" />
        <circle cx="28" cy="70" r="1.4" fill="currentColor" opacity="0.58" />
        <circle cx="140" cy="72" r="1.5" fill="currentColor" opacity="0.52" />
      </svg>

      {/* Suspended geometric Islamic lanterns (Fanous) in the open gap above center */}
      <svg
        viewBox="0 0 200 180"
        fill="none"
        className="hidden md:block absolute top-0 left-[49%] lg:left-[50.5%] w-[150px] h-[135px] opacity-[0.26] dark:opacity-[0.38] classic:opacity-[0.24] text-[#b8892b] dark:text-[#e5c15d] classic:text-[#c2410c]"
      >
        {/* Tall lantern (left) */}
        <g stroke="currentColor" strokeWidth="1.2">
          <line x1="56" y1="0" x2="56" y2="50" />
          <circle cx="56" cy="53" r="3" fill="currentColor" />
          <path d="M47 60 Q56 50 65 60 Z" fill="currentColor" opacity="0.55" />
          <path d="M42 61 L70 61 L74 86 L56 101 L38 86 Z" fill="currentColor" opacity="0.16" />
          <path d="M42 61 L70 61 L74 86 L56 101 L38 86 Z" />
          {/* Inner lancet arch window */}
          <path d="M50 86 L50 72 Q56 64 62 72 L62 86" strokeWidth="1" />
          <line x1="56" y1="61" x2="56" y2="101" strokeWidth="0.9" opacity="0.7" />
          <circle cx="56" cy="79" r="4.2" fill="currentColor" opacity="0.55" />
          {/* Bottom tassel finial */}
          <line x1="56" y1="101" x2="56" y2="112" />
          <path d="M56 111 L59.5 116 L56 121 L52.5 116 Z" fill="currentColor" />
        </g>

        {/* Smaller lantern (right) */}
        <g stroke="currentColor" strokeWidth="1.05" opacity="0.82">
          <line x1="126" y1="0" x2="126" y2="30" />
          <circle cx="126" cy="32.5" r="2.4" fill="currentColor" />
          <path d="M119 38 Q126 30 133 38 Z" fill="currentColor" opacity="0.5" />
          <path d="M116 39 L136 39 L139 56 L126 67 L113 56 Z" fill="currentColor" opacity="0.14" />
          <path d="M116 39 L136 39 L139 56 L126 67 L113 56 Z" />
          <circle cx="126" cy="51" r="3" fill="currentColor" opacity="0.5" />
          <line x1="126" y1="67" x2="126" y2="75" />
          <circle cx="126" cy="77" r="2" fill="currentColor" />
        </g>
      </svg>

      {/* Soft serene mosque domes & slender minarets skyline along bottom horizon (pure architecture) */}
      <svg
        viewBox="0 0 1200 220"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
        className="absolute bottom-0 inset-x-0 w-full h-[155px] sm:h-[195px] opacity-[0.12] dark:opacity-[0.19] classic:opacity-[0.11] text-[#047857] dark:text-[#71f6a8] classic:text-[#b45309]"
      >
        <defs>
          <mask id="amanahDomeFinialsMask">
            <rect width="1200" height="220" fill="white" />
            <circle cx="144" cy="96" r="3.6" fill="black" />
            <circle cx="372.6" cy="23" r="5.3" fill="black" />
            <circle cx="838" cy="76" r="3.9" fill="black" />
          </mask>
        </defs>
        <g fill="currentColor" mask="url(#amanahDomeFinialsMask)">
          {/* Far left slender minaret */}
          <rect x="66" y="72" width="12" height="148" />
          <rect x="62" y="96" width="20" height="4" rx="1" />
          <path d="M66 72 L72 48 L78 72 Z" />
          <circle cx="72" cy="44" r="2.2" />

          {/* Far left low arcade & dome */}
          <rect x="86" y="168" width="110" height="52" />
          <path d="M108 168 C108 138 132 124 142 114 C152 124 176 138 176 168 Z" />
          <line x1="142" y1="104" x2="142" y2="115" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="142" cy="98" r="4.5" />

          {/* Center-left Grand Mosque complex */}
          <rect x="240" y="150" width="260" height="70" />
          {/* Left twin minaret */}
          <rect x="220" y="54" width="16" height="166" />
          <rect x="215" y="84" width="26" height="5" rx="1" />
          <rect x="217" y="122" width="22" height="4" rx="1" />
          <path d="M220 54 L228 24 L236 54 Z" />
          <circle cx="228" cy="20" r="2.5" />

          {/* Right twin minaret */}
          <rect x="504" y="58" width="16" height="162" />
          <rect x="499" y="88" width="26" height="5" rx="1" />
          <rect x="501" y="125" width="22" height="4" rx="1" />
          <path d="M504 58 L512 28 L520 58 Z" />
          <circle cx="512" cy="24" r="2.5" />

          {/* Side secondary domes */}
          <path d="M254 150 C254 126 274 114 282 106 C290 114 310 126 310 150 Z" />
          <path d="M430 150 C430 126 450 114 458 106 C466 114 486 126 486 150 Z" />

          {/* Monumental central onion dome */}
          <path d="M302 152 C292 108 336 74 370 50 C404 74 448 108 438 152 Z" />
          {/* Drum collar */}
          <rect x="314" y="144" width="112" height="10" />
          {/* Crescent finial on central dome */}
          <line x1="370" y1="36" x2="370" y2="52" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="370" cy="43" r="3" />
          <circle cx="370" cy="26" r="6.5" />

          {/* Subtle connecting low courtyard wall across center */}
          <rect x="520" y="182" width="160" height="38" />
          <rect x="0" y="188" width="1200" height="32" opacity="0.55" />

          {/* Soft right-side mosque silhouette peeking below summary card */}
          <rect x="740" y="164" width="210" height="56" />
          <path d="M786 164 C786 128 820 110 836 96 C852 110 886 128 886 164 Z" />
          <line x1="836" y1="84" x2="836" y2="97" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="836" cy="78" r="4.8" />
          <rect x="970" y="96" width="14" height="124" />
          <rect x="966" y="120" width="22" height="4" rx="1" />
          <path d="M970 96 L977 72 L984 96 Z" />
          <circle cx="977" cy="68" r="2.2" />

          {/* Subtle small arched dome far right */}
          <path d="M1045 188 C1045 154 1072 138 1084 128 C1096 138 1123 154 1123 188 Z" />
          <rect x="1144" y="122" width="10" height="98" />
          <path d="M1144 122 L1149 102 L1154 122 Z" />
        </g>

        {/* Delicate glowing arched doorways cut into silhouette via crisp faint outline */}
        <g
          className="text-white/55 dark:text-[#001e2b]/65 classic:text-[#fff5ec]/65"
          fill="currentColor"
        >
          <path d="M352 220 L352 186 Q370 162 388 186 L388 220 Z" />
          <path d="M318 220 L318 194 Q329 178 340 194 L340 220 Z" />
          <path d="M400 220 L400 194 Q411 178 422 194 L422 220 Z" />
          <path d="M270 220 L270 196 Q280 182 290 196 L290 220 Z" />
          <path d="M450 220 L450 196 Q460 182 470 196 L470 220 Z" />
          <path d="M132 220 L132 198 Q142 184 152 198 L152 220 Z" />
          <path d="M824 220 L824 192 Q836 175 848 192 L848 220 Z" />
        </g>
      </svg>

      {/* Bottom edge fine geometric border trim */}
      <svg
        className="hidden sm:block absolute bottom-0 inset-x-0 w-full h-[14px] opacity-[0.2] dark:opacity-[0.24] classic:opacity-[0.18] text-[#b8892b] dark:text-[#71f6a8] classic:text-[#d9480f]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="amanahBorderTrim"
            width="28"
            height="14"
            patternUnits="userSpaceOnUse"
          >
            <path d="M0 14 L14 2 L28 14" stroke="currentColor" strokeWidth="0.9" fill="none" />
            <path d="M14 5 L17 9 L14 13 L11 9 Z" fill="currentColor" opacity="0.65" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#amanahBorderTrim)" />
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
    const visionTag = tBanner('visionTag', {
      year: toLocaleDigits(String(endYear).slice(-2), locale),
    });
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
    tBanner,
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

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-10 items-center p-5 sm:p-7 lg:px-9 lg:py-7">
        {/* Left Column: Symmetrical Center-Aligned Brand Mark, 3-Line Headline, Supporting Line & Actions */}
        <div className="flex flex-col items-center justify-center text-center gap-4 min-w-0">
          <div className="flex flex-col items-center gap-4">
            {/* Minimal Brand Lockup */}
            <div className="flex items-center justify-center gap-3 min-w-0">
              <span className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#047857] dark:bg-gradient-to-br dark:from-[#065f46] dark:to-[#042f2e] dark:ring-1 dark:ring-[#13aa52]/35 classic:bg-[#f85606] shadow-sm shadow-emerald-900/15 classic:shadow-[#f85606]/25 flex items-center justify-center shrink-0 overflow-hidden transition-colors duration-300">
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
              <div className="min-w-0 text-left">
                <div className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white classic:text-[#212121] leading-tight">
                  {tBanner('brandName')}
                </div>
                <div className="text-xs sm:text-[13px] font-medium text-emerald-700 dark:text-[#71f6a8] classic:text-[#c43c00] leading-snug">
                  {tBanner('brandSubtitle')}
                </div>
              </div>
            </div>

            {/* Display Headline & Single Supporting Line */}
            <div className="space-y-2.5 flex flex-col items-center">
              <h1 className="font-display text-[1.65rem] sm:text-[2.1rem] xl:text-[2.4rem] font-extrabold leading-[1.18] tracking-[-0.015em] text-[#064e3b] dark:text-[#71f6a8] classic:text-[#2b1408] whitespace-pre-line text-center max-w-xl">
                {displayHeadline}
              </h1>
              <p className="text-sm sm:text-[14.5px] font-medium text-slate-700 dark:text-[#d4e0e7] classic:text-[#4e392f] leading-relaxed text-center max-w-lg">
                {displaySubtitle}
              </p>
            </div>
          </div>

          {/* Integrated Centered Action Row */}
          {actions && (
            <div className="w-full max-w-lg pt-4 border-t border-emerald-900/12 dark:border-white/12 classic:border-[#f85606]/15 flex justify-center">
              {actions}
            </div>
          )}
        </div>

        {/* Right Column: Compact Translucent Theme-Aware Project Summary Glass Card */}
        <div className="flex justify-center lg:justify-end">
          <div className="w-full max-w-md lg:max-w-[470px] rounded-2xl border border-emerald-700/18 dark:border-[#13aa52]/28 classic:border-[#f85606]/20 bg-white/80 dark:bg-[#042330]/72 classic:bg-white/85 backdrop-blur-md p-4 sm:px-5 sm:py-4 shadow-[0_12px_30px_-16px_rgba(4,120,87,0.16)] dark:shadow-[0_14px_34px_-16px_rgba(0,0,0,0.45)] classic:shadow-[0_12px_28px_-16px_rgba(248,86,6,0.14)] flex flex-col justify-between gap-0 transition-colors duration-300">
            {/* Summary Header */}
            <div className="pb-2 border-b border-emerald-900/10 dark:border-white/15 classic:border-[#f85606]/14 flex items-center justify-between gap-2">
              <h2 className="text-xs sm:text-[13px] font-semibold tracking-wide text-emerald-800 dark:text-[#71f6a8] classic:text-[#c43c00]">
                {tBanner('summaryHeading')}
              </h2>
            </div>

            {/* Compact Metric Rows */}
            <div className="flex flex-col flex-1 justify-center">
              {/* Metric Row 1: Monthly Savings */}
              <div className="py-2 border-b border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                  <CalendarDays className="w-4 h-4 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e]">
                    {tBanner('monthlyLabel')}
                  </div>
                  <div className="text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 dark:text-white classic:text-[#212121] tabular-nums">
                    {tBanner('monthlyValue', { amount: computed.monthlyFormatted })}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-[#829eae] classic:text-[#756a63]">
                    {tBanner('monthlySub')}
                  </div>
                </div>
              </div>

              {/* Metric Row 2: Members & Shares */}
              <div className="py-2 border-b border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e]">
                    {tBanner('membersLabel')}
                  </div>
                  <div className="text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 dark:text-white classic:text-[#212121] tabular-nums">
                    {tBanner('membersValue', { count: computed.maxMembersText })}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-[#829eae] classic:text-[#756a63]">
                    {tBanner('membersSub')}
                  </div>
                </div>
              </div>

              {/* Metric Row 3: Qard Hasan */}
              <div className="py-2 border-b border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e]">
                    {tBanner('qardLabel')}
                  </div>
                  <div className="text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 dark:text-white classic:text-[#212121] tabular-nums">
                    {tBanner('qardValue', { pct: computed.votePctText })}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-[#829eae] classic:text-[#756a63]">
                    {tBanner('qardSub')}
                  </div>
                </div>
              </div>

              {/* Metric Row 4: Halal Investment by Dynamic Member Quorum */}
              <div className="py-2 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#001824]/60 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                  <TrendingUp className="w-4 h-4 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]" strokeWidth={1.75} aria-hidden="true" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-[10.5px] sm:text-[11px] text-slate-600 dark:text-[#afc2ce] classic:text-[#5c534e]">
                    {tBanner('investLabel')}
                  </div>
                  <div className="text-[13.5px] sm:text-[14.5px] font-bold text-slate-900 dark:text-white classic:text-[#212121] tabular-nums">
                    {tBanner('investValue', { pct: computed.votePctText })}
                  </div>
                  <div className="text-[10.5px] text-slate-500 dark:text-[#829eae] classic:text-[#756a63]">
                    {tBanner('investSub')}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Dynamic Vision Progress Bar */}
            <div className="pt-2.5 border-t border-emerald-900/10 dark:border-white/12 classic:border-[#f85606]/12 flex items-center gap-2.5">
              <span className="text-[11px] sm:text-xs font-semibold text-emerald-800 dark:text-[#71f6a8] classic:text-[#c43c00] whitespace-nowrap shrink-0 tabular-nums">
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
                className="flex-1 h-1.5 rounded-full bg-emerald-900/12 dark:bg-white/15 classic:bg-[#f85606]/14 overflow-hidden"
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
