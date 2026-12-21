'use client';

import { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { useLocale } from 'next-intl';

interface NavbarTodayDateProps {
  className?: string;
}

function formatDhakaToday(locale: string): string {
  const isBn = locale === 'bn';
  const now = new Date();
  const weekday = new Intl.DateTimeFormat(isBn ? 'bn-BD' : 'en-GB', {
    weekday: 'long',
    timeZone: 'Asia/Dhaka',
  }).format(now);
  const datePart = new Intl.DateTimeFormat(isBn ? 'bn-BD' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  }).format(now);
  return `${weekday}, ${datePart}`;
}

export function NavbarTodayDate({ className = '' }: NavbarTodayDateProps) {
  const locale = useLocale();
  const [label, setLabel] = useState<string>('');

  useEffect(() => {
    const update = () => setLabel(formatDhakaToday(locale));
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [locale]);

  if (!label) return null;

  return (
    <div
      className={`items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 tabular-nums select-none ${className}`}
      aria-label={label}
    >
      <CalendarDays
        className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
        aria-hidden="true"
      />
      <span>{label}</span>
      <span
        aria-hidden="true"
        className="ml-1 h-4 w-px bg-slate-200 dark:bg-[#1c4b5e]"
      />
    </div>
  );
}
