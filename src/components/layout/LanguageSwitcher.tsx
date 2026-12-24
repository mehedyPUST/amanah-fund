'use client';

import { Languages } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { AppLocale } from '../../i18n/config.ts';
import { useCoopSession } from './AppProviders.tsx';

interface LanguageSwitcherProps {
  /** 'segmented' renders English | বাংলা; 'compact' renders a single toggle button matching ThemeSwitcher */
  variant?: 'segmented' | 'compact';
  /** Optional tone for dark/emerald surfaces such as mobile welcome headers */
  surface?: 'default' | 'inverted';
  /** Stretch compact toggle across full container width */
  fullWidth?: boolean;
  /** Show subtle 2-dot toggle indicator matching ThemeSwitcher */
  showDots?: boolean;
  /** Unique layoutId prefix so multiple switchers on screen don't collide in motion */
  layoutId?: string;
  className?: string;
}

const LOCALE_ORDER: AppLocale[] = ['bn', 'en'];

export function LanguageSwitcher({
  variant = 'segmented',
  surface = 'default',
  fullWidth = false,
  showDots = false,
  layoutId = 'amanah-lang-pill',
  className = '',
}: LanguageSwitcherProps) {
  const { locale, setLocale } = useCoopSession();
  const t = useTranslations('Common');
  const hasBaseDisplayClass = /(?:^|\s)(hidden|flex|inline-flex|block|inline-block|grid)(?:\s|$)/.test(
    className
  );
  const baseDisplayClass = hasBaseDisplayClass ? '' : 'inline-flex';

  if (variant === 'compact') {
    const nextLocale: AppLocale = locale === 'en' ? 'bn' : 'en';
    const currentLabel = showDots
      ? locale === 'bn'
        ? 'বাংলা'
        : 'English'
      : nextLocale === 'bn'
        ? 'বাংলা'
        : 'EN';
    const hasCustomHeight = /(?:^|\s)h-/.test(className);
    const hasCustomPaddingX = /(?:^|\s)px-/.test(className);
    const hasCustomTextSize = /(?:^|\s)text-(?:xs|sm|base|lg|\[)/.test(className);
    const hasCustomGap = /(?:^|\s)gap-/.test(className);
    return (
      <button
        type="button"
        onClick={() => setLocale(nextLocale)}
        title={t('switchLanguage')}
        aria-label={t('switchLanguage')}
        className={`${fullWidth ? 'w-full justify-between' : 'justify-center'} ${baseDisplayClass} items-center ${
          hasCustomGap ? '' : showDots ? 'gap-2' : 'gap-1.5'
        } ${hasCustomHeight ? '' : 'h-9'} ${
          hasCustomPaddingX ? '' : showDots ? 'px-3' : 'px-2.5'
        } ${
          hasCustomTextSize ? '' : 'text-xs'
        } rounded-xl border font-medium active:scale-[0.98] shadow-2xs dark:shadow-none transition-all cursor-pointer whitespace-nowrap shrink-0 ${
          surface === 'inverted'
            ? 'border-white/25 bg-white/15 hover:bg-white/25 text-white'
            : 'border-slate-200/85 dark:border-[#163948] classic:border-[#e5e7eb] bg-white/90 dark:bg-[#001E2B] classic:bg-white text-slate-700 dark:text-slate-200 classic:text-[#212121] hover:bg-emerald-50/75 dark:hover:bg-[#023430] classic:hover:bg-[#fff3eb] hover:border-emerald-300/80 dark:hover:border-[#00ED64]/45 classic:hover:border-[#f85606]/55'
        } ${className}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <Languages
            className={`w-3.5 h-3.5 shrink-0 ${
              surface === 'inverted'
                ? 'text-emerald-100'
                : 'text-emerald-600 dark:text-[#00ED64] classic:text-[#F85606]'
            }`}
            aria-hidden="true"
          />
          <span
            lang={showDots ? locale : nextLocale}
            className="truncate"
          >
            {currentLabel}
          </span>
        </span>

        {showDots && (
          <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
            {LOCALE_ORDER.map((id) => {
              const active = id === locale;
              return (
                <span
                  key={id}
                  className={`w-1.5 h-1.5 rounded-full transition-all duration-150 ${
                    active
                      ? 'bg-emerald-600 dark:bg-[#00ED64] classic:bg-[#F85606] scale-110'
                      : 'bg-slate-300 dark:bg-slate-600 classic:bg-slate-300'
                  }`}
                />
              );
            })}
          </span>
        )}
      </button>
    );
  }

  const options: Array<{ id: AppLocale; label: string }> = [
    { id: 'bn', label: 'বাংলা' },
    { id: 'en', label: 'English' },
  ];

  return (
    <div
      role="group"
      aria-label={t('switchLanguage')}
      className={`${baseDisplayClass} items-center p-0.5 rounded-xl border shrink-0 ${
        surface === 'inverted'
          ? 'border-white/25 bg-white/12'
          : 'border-slate-200/85 dark:border-slate-700/85 bg-slate-100/85 dark:bg-slate-950/75'
      } ${className}`}
    >
      {options.map((opt) => {
        const active = locale === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            data-no-haptic={active ? 'true' : undefined}
            onClick={() => {
              if (!active) setLocale(opt.id);
            }}
            className={`relative px-2.5 h-7 rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center ${
              surface === 'inverted'
                ? active
                  ? 'text-emerald-950 font-semibold'
                  : 'text-white/85 hover:text-white'
                  : active
                    ? 'text-white font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={layoutId}
                  transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                  className={`absolute inset-0 rounded-lg shadow-xs ${
                    surface === 'inverted'
                      ? 'bg-white'
                      : 'bg-gradient-to-r from-emerald-600 to-emerald-700 classic:from-[#F85606] classic:to-[#D94400] border border-emerald-500/70 classic:border-[#ff702e]/60'
                  }`}
                  aria-hidden="true"
                />
            )}
            <span lang={opt.id} className="relative z-10 leading-none">
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
