'use client';

import { useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle2, MapPin } from 'lucide-react';
import type { StructuredBdAddress } from '../../../types/cooperative.ts';
import { BangladeshAddressFields } from '../../forms/BangladeshAddressFields.tsx';

export interface ResidentialAddressesSectionProps {
  section3Ready: boolean;
  stepAttempted: boolean;
  issueCount: number;
  presentAddressDetails: StructuredBdAddress;
  effectivePermanentAddressDetails: StructuredBdAddress;
  sameAsPresent: boolean;
  onPresentAddressChange: (value: StructuredBdAddress) => void;
  onPermanentAddressChange: (value: StructuredBdAddress) => void;
  onSameAsPresentChange: (checked: boolean) => void;
  presentAddressError: string | null;
  permanentAddressError: string | null;
}

export function ResidentialAddressesSection({
  section3Ready,
  stepAttempted,
  issueCount,
  presentAddressDetails,
  effectivePermanentAddressDetails,
  sameAsPresent,
  onPresentAddressChange,
  onPermanentAddressChange,
  onSameAsPresentChange,
  presentAddressError,
  permanentAddressError,
}: ResidentialAddressesSectionProps) {
  const t = useTranslations('Auth.signUpPage');

  return (
    <section
      id="signup-section-3"
      className={`scroll-mt-24 rounded-2xl border border-t-4 border-t-amber-600 dark:border-t-amber-500 bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl shadow-sm overflow-hidden transition-colors ${
        stepAttempted && !section3Ready
          ? 'border-rose-300 dark:border-rose-800 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
          : 'border-slate-200/90 dark:border-slate-800/90'
      }`}
    >
      <div className="px-4 sm:px-8 py-4 sm:py-5 border-b border-amber-200/70 dark:border-amber-900/50 bg-amber-50/65 dark:bg-amber-950/25 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-amber-600/15 dark:bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
            <MapPin className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              {t('sec3')}
            </h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
              {t('sec3Sub')}
            </p>
          </div>
        </div>
        <div className="shrink-0">
          {section3Ready ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100/90 dark:bg-emerald-900/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('stepCompleted')}</span>
            </span>
          ) : stepAttempted ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap">
              <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('partIssuesBadge', { count: issueCount })}</span>
            </span>
          ) : (
            <span className="text-xs font-mono font-bold text-amber-700/75 dark:text-amber-400/80 tabular-nums">
              03 / 05
            </span>
          )}
        </div>
      </div>
      <div className="p-4 sm:p-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
          <div className="space-y-1.5">
            <BangladeshAddressFields
              title={t('presentAddress')}
              idPrefix="present-addr"
              value={presentAddressDetails}
              onChange={onPresentAddressChange}
            />
            {presentAddressError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {presentAddressError}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <BangladeshAddressFields
              title={t('permanentAddress')}
              idPrefix="permanent-addr"
              value={effectivePermanentAddressDetails}
              onChange={onPermanentAddressChange}
              disabled={sameAsPresent}
              headerRight={
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sameAsPresent}
                    onChange={(e) => onSameAsPresentChange(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-emerald-600 focus:ring-emerald-600"
                  />
                  <span>{t('sameAsPresent')}</span>
                </label>
              }
            />
            {permanentAddressError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {permanentAddressError}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
