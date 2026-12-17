'use client';

import { Flame, Moon, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { ThemePreference } from '../types/coop.ts';
import { useCoopSession } from './AppProviders.tsx';

interface ThemeSwitcherProps {
  /** 'segmented' renders Light | Dark | Classic with labels; 'icons' renders a compact 3-icon pill; 'cycle' renders a single button cycling through themes */
  variant?: 'segmented' | 'icons' | 'cycle';
  /** Unique layoutId prefix so multiple switchers on screen don't collide in motion */
  layoutId?: string;
  /** Stretch segmented options evenly across available width */
  fullWidth?: boolean;
  className?: string;
}

const THEME_ORDER: ThemePreference[] = ['light', 'dark', 'classic'];

export function ThemeSwitcher({
  variant = 'segmented',
  layoutId = 'amanah-theme-pill',
  fullWidth = false,
  className = '',
}: ThemeSwitcherProps) {
  const { theme, setTheme } = useCoopSession();
  const tCommon = useTranslations('Common');

  const options: Array<{
    id: ThemePreference;
    shortLabel: string;
    fullLabel: string;
    switchLabel: string;
    Icon: typeof Sun;
    activeIconClass: string;
    idleIconClass: string;
  }> = [
    {
      id: 'light',
      shortLabel: tCommon('themeLightShort'),
      fullLabel: tCommon('lightMode'),
      switchLabel: tCommon('switchToLight'),
      Icon: Sun,
      activeIconClass: 'text-amber-300',
      idleIconClass: 'text-amber-500 dark:text-amber-400',
    },
    {
      id: 'dark',
      shortLabel: tCommon('themeDarkShort'),
      fullLabel: tCommon('darkMode'),
      switchLabel: tCommon('switchToDark'),
      Icon: Moon,
      activeIconClass: 'text-[#00ED64]',
      idleIconClass: 'text-slate-600 dark:text-slate-300',
    },
    {
      id: 'classic',
      shortLabel: tCommon('themeClassicShort'),
      fullLabel: tCommon('classicMode'),
      switchLabel: tCommon('switchToClassic'),
      Icon: Flame,
      activeIconClass: 'text-white',
      idleIconClass: 'text-[#F85606]',
    },
  ];

  if (variant === 'cycle') {
    const currentIndex = THEME_ORDER.indexOf(theme);
    const nextTheme = THEME_ORDER[(currentIndex + 1) % THEME_ORDER.length];
    const currentOpt = options.find((opt) => opt.id === theme) || options[0];
    const nextOpt = options.find((opt) => opt.id === nextTheme) || options[1];
    const CurrentIcon = currentOpt.Icon;

    return (
      <button
        type="button"
        onClick={() => setTheme(nextTheme)}
        title={`${currentOpt.fullLabel} · ${nextOpt.switchLabel}`}
        aria-label={nextOpt.switchLabel}
        className={`inline-flex w-9 h-9 rounded-xl border border-slate-200/85 dark:border-[#163948] classic:border-[#f85606]/35 bg-white/90 dark:bg-[#02232D] classic:bg-white text-slate-700 dark:text-slate-200 hover:bg-emerald-50/75 dark:hover:bg-[#00684A]/25 classic:hover:bg-[#fff3eb] hover:border-emerald-300/80 dark:hover:border-[#00ED64]/50 classic:hover:border-[#f85606]/60 active:scale-95 shadow-2xs transition-all items-center justify-center cursor-pointer shrink-0 ${className}`}
      >
        <CurrentIcon
          className={`w-4 h-4 shrink-0 ${
            theme === 'classic'
              ? 'text-[#F85606]'
              : theme === 'dark'
                ? 'text-amber-400'
                : 'text-emerald-700'
          }`}
          aria-hidden="true"
        />
      </button>
    );
  }

  const isIconsOnly = variant === 'icons';

  return (
    <div
      role="group"
      aria-label={tCommon('selectTheme')}
      className={`${
        fullWidth ? 'grid grid-cols-3 w-full' : 'inline-flex items-center'
      } p-0.5 rounded-xl border border-slate-200/85 dark:border-[#163948] classic:border-[#e5e7eb] bg-slate-100/85 dark:bg-[#00151F]/80 classic:bg-[#f5f5f5] shrink-0 ${className}`}
    >
      {options.map((opt) => {
        const active = theme === opt.id;
        const Icon = opt.Icon;
        const activePillBg =
          opt.id === 'classic'
            ? 'bg-gradient-to-r from-[#F85606] to-[#D94400] border border-[#ff702e]/60 shadow-xs shadow-[#F85606]/25'
            : opt.id === 'dark'
              ? 'bg-gradient-to-r from-[#00543c] to-[#00684a] border border-[#00ED64]/45 shadow-xs'
              : 'bg-gradient-to-r from-emerald-600 to-teal-600 border border-emerald-500/70 shadow-xs';

        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            title={opt.fullLabel}
            aria-label={opt.switchLabel}
            data-no-haptic={active ? 'true' : undefined}
            onClick={() => {
              if (!active) setTheme(opt.id);
            }}
            className={`relative ${
              isIconsOnly ? 'w-8 h-7 px-0' : 'h-7 px-2.5 gap-1'
            } rounded-lg text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center justify-center ${
              active
                ? 'text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 classic:text-[#424242] hover:text-slate-900 dark:hover:text-white classic:hover:text-[#F85606]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className={`absolute inset-0 rounded-lg ${activePillBg}`}
                aria-hidden="true"
              />
            )}
            <Icon
              className={`relative z-10 w-3.5 h-3.5 shrink-0 ${
                active ? opt.activeIconClass : opt.idleIconClass
              }`}
              aria-hidden="true"
            />
            {!isIconsOnly && (
              <span className="relative z-10 leading-none truncate">{opt.shortLabel}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
