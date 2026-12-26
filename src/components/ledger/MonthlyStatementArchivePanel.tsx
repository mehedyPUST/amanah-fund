'use client';

import { Archive, Calendar } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { formatBillingMonth } from '../../utils/format.ts';

interface MonthlyStatementArchivePanelProps {
  months: string[];
  selectedMonth: string;
  onSelectMonth: (monthKey: string) => void;
}

export function MonthlyStatementArchivePanel({
  months,
  selectedMonth,
  onSelectMonth,
}: MonthlyStatementArchivePanelProps) {
  const t = useTranslations('Dashboard.statementArchive');

  const sortedMonths = [...new Set(months)].sort((a, b) => b.localeCompare(a)).slice(0, 12);

  return (
    <div className="rounded-2xl border border-slate-200/85 dark:border-[#163948] classic:border-[#f85606]/18 bg-white/85 dark:bg-[#042330]/70 classic:bg-white p-4 sm:p-5 space-y-3 shadow-xs">
      <div className="space-y-0.5">
        <div className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white classic:text-[#212121]">
          <Archive
            className="w-4 h-4 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606] shrink-0"
            aria-hidden="true"
          />
          <span>{t('title')}</span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 classic:text-[#5c534e]">
          {t('subtitle')}
        </p>
      </div>

      {sortedMonths.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{t('noMonths')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {sortedMonths.map((monthKey) => {
            const isSelected = monthKey === selectedMonth;
            return (
              <button
                key={monthKey}
                type="button"
                onClick={() => onSelectMonth(monthKey)}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer tabular-nums ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-600 text-white dark:border-[#13aa52] dark:bg-[#13aa52] dark:text-[#00151f] classic:border-[#f85606] classic:bg-[#f85606] classic:text-white'
                    : 'border-slate-200 dark:border-[#163948] classic:border-[#f85606]/20 bg-slate-50/80 dark:bg-[#001824]/60 classic:bg-[#fff8f3] text-slate-700 dark:text-slate-200 classic:text-[#4e392f] hover:border-emerald-500/50 classic:hover:border-[#f85606]/50'
                }`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{formatBillingMonth(monthKey)}</span>
                {isSelected && (
                  <span className="sr-only"> ({t('activeBadge')})</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
