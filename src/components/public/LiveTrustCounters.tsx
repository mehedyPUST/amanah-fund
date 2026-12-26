'use client';

import { BookOpenCheck, CalendarRange, CheckCircle2, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { MotionCard } from '../layout/MotionCard.tsx';

export interface LiveTrustCountersProps {
  activeMembersCount: number;
  maxMembersCap: number;
  repaidLoansCount: number;
  charterArticlesCount?: number;
  maturityYear: number;
  termYears: number;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

function toLocaleDigits(value: string | number, locale: string): string {
  const str = String(value);
  if (locale !== 'bn') return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

/**
 * Privacy-safe aggregate trust bar exposing only non-PII cooperative counters
 * (no member names, contacts, or personal balances).
 */
export function LiveTrustCounters({
  activeMembersCount,
  maxMembersCap,
  repaidLoansCount,
  charterArticlesCount = 22,
  maturityYear,
  termYears,
}: LiveTrustCountersProps) {
  const locale = useLocale();
  const t = useTranslations('Public.trustBar');

  const items = [
    {
      key: 'members',
      icon: Users,
      label: t('activeMembersLabel'),
      value: `${toLocaleDigits(activeMembersCount, locale)} / ${toLocaleDigits(maxMembersCap, locale)}`,
      sub: t('activeMembersSub', { cap: toLocaleDigits(maxMembersCap, locale) }),
    },
    {
      key: 'repaid',
      icon: CheckCircle2,
      label: t('repaidLoansLabel'),
      value: toLocaleDigits(repaidLoansCount, locale),
      sub: t('repaidLoansSub'),
    },
    {
      key: 'articles',
      icon: BookOpenCheck,
      label: t('articlesLabel'),
      value: toLocaleDigits(charterArticlesCount, locale),
      sub: t('articlesSub'),
    },
    {
      key: 'maturity',
      icon: CalendarRange,
      label: t('maturityLabel'),
      value: toLocaleDigits(maturityYear, locale),
      sub: t('maturitySub', { years: toLocaleDigits(termYears, locale) }),
    },
  ];

  return (
    <MotionCard
      as="section"
      aria-label={t('eyebrow')}
      hue="slate"
      inView
      className="rounded-2xl border backdrop-blur-xl px-4 py-4 sm:px-6 sm:py-5"
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6 lg:divide-x divide-slate-200/80 dark:divide-[#163948] classic:divide-[#f85606]/15">
        {items.map((item, idx) => {
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              className={`flex items-start gap-3 ${idx > 0 ? 'lg:pl-6' : ''}`}
            >
              <div className="w-9 h-9 rounded-xl border border-emerald-700/15 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50 dark:bg-[#042330]/80 classic:bg-[#fff5ef] flex items-center justify-center shrink-0">
                <Icon
                  className="w-4.5 h-4.5 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0 leading-snug">
                <div className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-400 classic:text-[#5c534e]">
                  {item.label}
                </div>
                <div className="font-display text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white classic:text-[#212121]">
                  {item.value}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 classic:text-[#756a63]">
                  {item.sub}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </MotionCard>
  );
}
