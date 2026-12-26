'use client';

import { ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig } from '../../types/cooperative.ts';
import { formatMoney } from '../../utils/format.ts';

interface ZakatEstimatorCardProps {
  netAmanahAmount: number;
  currency?: FundConfig['currency'];
}

export function ZakatEstimatorCard({
  netAmanahAmount,
  currency = 'BDT',
}: ZakatEstimatorCardProps) {
  const t = useTranslations('Dashboard.zakatEstimator');
  const safeNet = Math.max(0, netAmanahAmount);
  const estimatedZakat = safeNet * 0.025;

  return (
    <div className="rounded-2xl border border-emerald-700/18 dark:border-[#13aa52]/28 classic:border-[#f85606]/20 bg-white/85 dark:bg-[#042330]/75 classic:bg-white p-4 sm:p-5 space-y-3.5 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white classic:text-[#212121]">
            <ShieldCheck
              className="w-4 h-4 text-emerald-700 dark:text-[#71f6a8] classic:text-[#f85606] shrink-0"
              aria-hidden="true"
            />
            <span>{t('title')}</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 classic:text-[#5c534e]">
            {t('subtitle')}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200/80 dark:border-[#163948] classic:border-[#f85606]/16 bg-slate-50/75 dark:bg-[#001824]/60 classic:bg-[#fffaf6] p-3.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 classic:text-[#6e5c52]">
            {t('netAmanahLabel')}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white classic:text-[#212121] mt-0.5">
            {formatMoney(safeNet, currency)}
          </div>
        </div>

        <div className="rounded-xl border border-emerald-700/18 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-emerald-50/75 dark:bg-[#0b3329]/55 classic:bg-[#fff3eb] p-3.5">
          <div className="text-[11px] font-medium text-emerald-800 dark:text-[#71f6a8] classic:text-[#b43900]">
            {t('estimatedZakatLabel')}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-emerald-950 dark:text-white classic:text-[#2b1408] mt-0.5">
            {formatMoney(estimatedZakat, currency)}
          </div>
        </div>
      </div>

      <p className="text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400 classic:text-[#6e5c52]">
        {safeNet > 0 ? t('hawlNote') : t('zeroBalanceNote')}
      </p>
    </div>
  );
}
