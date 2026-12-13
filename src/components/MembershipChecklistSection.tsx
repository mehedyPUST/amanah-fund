'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  FileCheck2,
  Info,
  Landmark,
  MapPin,
  UserCheck,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useCoopSession } from './AppProviders.tsx';
import { MotionCard, type CardHue } from './MotionCard.tsx';

interface ChecklistSectionItem {
  key: string;
  num: string;
  title: string;
  summary: string;
  items: string[];
  Icon: LucideIcon;
  hue: CardHue;
  iconBoxClass: string;
  checkColorClass: string;
  gridSpanClass: string;
}

export function MembershipChecklistSection({
  embedded = true,
  variant = 'home',
}: {
  embedded?: boolean;
  variant?: 'home' | 'compact';
}) {
  const { user } = useCoopSession();
  const t = useTranslations('Public.applicationChecklist');
  const [compactOpen, setCompactOpen] = useState(false);

  const readItems = (key: string): string[] => {
    try {
      const val = t.raw(key);
      return Array.isArray(val) ? val.map((item) => String(item)) : [];
    } catch {
      return [];
    }
  };

  const sections: ChecklistSectionItem[] = [
    {
      key: 's1',
      num: t('s1Num'),
      title: t('s1Title'),
      summary: t('s1Summary'),
      items: readItems('s1Items'),
      Icon: UserCheck,
      hue: 'emerald',
      iconBoxClass:
        'bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-md shadow-emerald-500/20',
      checkColorClass: 'text-emerald-600 dark:text-[#00ED64]',
      gridSpanClass: 'lg:col-span-3',
    },
    {
      key: 's2',
      num: t('s2Num'),
      title: t('s2Title'),
      summary: t('s2Summary'),
      items: readItems('s2Items'),
      Icon: Landmark,
      hue: 'sky',
      iconBoxClass:
        'bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-md shadow-blue-500/20',
      checkColorClass: 'text-blue-600 dark:text-blue-400',
      gridSpanClass: 'lg:col-span-3',
    },
    {
      key: 's3',
      num: t('s3Num'),
      title: t('s3Title'),
      summary: t('s3Summary'),
      items: readItems('s3Items'),
      Icon: MapPin,
      hue: 'teal',
      iconBoxClass:
        'bg-gradient-to-br from-teal-500 to-teal-600 text-white shadow-md shadow-teal-500/20',
      checkColorClass: 'text-teal-600 dark:text-teal-400',
      gridSpanClass: 'lg:col-span-2',
    },
    {
      key: 's4',
      num: t('s4Num'),
      title: t('s4Title'),
      summary: t('s4Summary'),
      items: readItems('s4Items'),
      Icon: FileCheck2,
      hue: 'violet',
      iconBoxClass:
        'bg-gradient-to-br from-purple-500 to-purple-600 text-white shadow-md shadow-purple-500/20',
      checkColorClass: 'text-purple-600 dark:text-purple-400',
      gridSpanClass: 'lg:col-span-2',
    },
    {
      key: 's5',
      num: t('s5Num'),
      title: t('s5Title'),
      summary: t('s5Summary'),
      items: readItems('s5Items'),
      Icon: Users,
      hue: 'amber',
      iconBoxClass:
        'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-amber-500/20',
      checkColorClass: 'text-amber-600 dark:text-amber-400',
      gridSpanClass: 'md:col-span-2 lg:col-span-2',
    },
  ];

  if (variant === 'compact') {
    return (
      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/45 dark:bg-emerald-950/20 overflow-hidden">
        <button
          type="button"
          aria-expanded={compactOpen}
          onClick={() => setCompactOpen((prev) => !prev)}
          className="w-full min-h-[48px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-emerald-50/75 dark:hover:bg-emerald-950/35 transition-colors cursor-pointer"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <ClipboardCheck
              className="w-4 h-4 text-emerald-700 dark:text-[#00ED64] shrink-0 mt-0.5 sm:mt-0"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-white">
                {t('compactTitle')}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                {t('compactSubtitle')}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-[#00ED64] whitespace-nowrap shrink-0">
            <span>{compactOpen ? t('compactHide') : t('compactShow')}</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform duration-150 ${compactOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </span>
        </button>

        <AnimatePresence initial={false}>
          {compactOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18 }}
              className="overflow-hidden border-t border-emerald-200/70 dark:border-emerald-900/50"
            >
              <div className="p-4 sm:p-5 space-y-3.5 bg-white/75 dark:bg-slate-950/55">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {sections.map((sec) => {
                    const Icon = sec.Icon;
                    return (
                      <div
                        key={sec.key}
                        className="p-3.5 rounded-xl border border-slate-200/85 dark:border-slate-800 bg-white/90 dark:bg-slate-900/75 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${sec.checkColorClass}`} aria-hidden="true" />
                            <h3 className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                              {sec.title}
                            </h3>
                          </div>
                          <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {sec.num}
                          </span>
                        </div>
                        <ul className="space-y-1.5">
                          {sec.items.map((item, idx) => (
                            <li
                              key={`${sec.key}-compact-${idx}`}
                              className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                            >
                              <CheckCircle2
                                className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${sec.checkColorClass}`}
                                aria-hidden="true"
                              />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-start gap-2.5 pt-2.5 border-t border-slate-200/75 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <Info
                    className="w-4 h-4 text-emerald-700 dark:text-[#00ED64] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p>
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      {t('tipTitle')}
                    </strong>{' '}
                    {t('tipBody')}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div
      className={`w-full text-slate-900 dark:text-slate-100 ${
        embedded
          ? 'bg-gradient-to-b from-white/98 to-emerald-50/25 dark:from-[#02232D]/96 dark:to-[#001E2B]/98 backdrop-blur-xl border border-slate-200/85 dark:border-[#163948] ring-1 ring-inset ring-white/75 dark:ring-[#00ED64]/10 rounded-2xl shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,10,15,0.68)] p-5 sm:p-7'
          : ''
      }`}
    >
      <div className="space-y-6">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 pb-4 border-b border-slate-200/75 dark:border-[#163948]">
          <div className="max-w-2xl space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-emerald-700 dark:text-[#00ED64]">
              <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
              <span>{t('eyebrow')}</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              {t('heading')}
            </h2>
            <p className="text-sm sm:text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed">
              {t('subheading')}
            </p>
          </div>
          <span className="font-mono text-xs sm:text-[13px] tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
            {t('meta')}
          </span>
        </div>

        {/* 5-Section Asymmetric Checklist Bento Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
          {sections.map((sec, idx) => {
            const Icon = sec.Icon;
            return (
              <MotionCard
                key={sec.key}
                hue={sec.hue}
                delay={idx * 0.03}
                inView
                className={`rounded-2xl backdrop-blur-xl border ring-1 ring-inset ring-white/70 dark:ring-white/5 p-5 flex flex-col justify-between gap-4 transition-all duration-200 ${sec.gridSpanClass}`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl shadow-2xs flex items-center justify-center shrink-0 ${sec.iconBoxClass}`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                          {sec.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                          {sec.summary}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-[13px] font-semibold tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {sec.num}
                    </span>
                  </div>

                  <ul className="pt-3 border-t border-slate-200/75 dark:border-slate-800/80 space-y-2">
                    {sec.items.map((item, itemIdx) => (
                      <li
                        key={`${sec.key}-item-${itemIdx}`}
                        className="flex items-start gap-2 text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed"
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 mt-1 ${sec.checkColorClass}`}
                          aria-hidden="true"
                        />
                        <span className="tabular-nums">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </MotionCard>
            );
          })}
        </div>

        {/* Footer Note & Action */}
        <div className="pt-4 border-t border-slate-200/75 dark:border-[#163948] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
            <Info
              className="w-4 h-4 text-emerald-700 dark:text-[#00ED64] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <p>
              <strong className="font-semibold text-slate-900 dark:text-white">
                {t('tipTitle')}
              </strong>{' '}
              {t('tipBody')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              href="/rules"
              className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white/95 dark:bg-slate-950/75 text-[13px] font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-[0.98] transition-all inline-flex items-center justify-center whitespace-nowrap shrink-0"
            >
              {t('ctaSecondary')}
            </Link>
            <Link
              href={user ? '/dashboard' : '/signup-and-agreement'}
              className="group min-h-[44px] sm:min-h-0 px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 dark:from-[#00684A] dark:to-[#05875C] dark:hover:from-[#05875C] dark:hover:to-[#13AA52] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm shadow-emerald-600/20 active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
            >
              <span>{user ? t('ctaLoggedIn') : t('ctaPrimary')}</span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
