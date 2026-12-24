'use client';

import { ArrowLeft, LayoutDashboard, Lock, ShieldBan } from 'lucide-react';
import { motion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import type { AppLocale } from '../../i18n/config.ts';
import { translateRoleLabel } from '../../i18n/messages.ts';
import type { SessionRole } from '../../types/cooperative.ts';

export interface AccessDeniedViewProps {
  targetLabel: string;
  assignedRoles: SessionRole[];
  requiredRoles: SessionRole[];
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  onBackToOverview: () => void;
}

export function AccessDeniedView({
  targetLabel,
  assignedRoles,
  requiredRoles,
  primaryActionLabel,
  onPrimaryAction,
  onBackToOverview,
}: AccessDeniedViewProps) {
  const locale = useLocale() as AppLocale;
  const t = useTranslations('Dashboard.accessDenied');

  const assignedLabel =
    assignedRoles.length > 0
      ? assignedRoles.map((role) => translateRoleLabel(role, locale)).join(' · ')
      : translateRoleLabel('member', locale);
  const requiredLabel =
    requiredRoles.length > 0
      ? requiredRoles.map((role) => translateRoleLabel(role, locale)).join(' · ')
      : '';

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      role="alert"
      aria-labelledby="access-denied-view-title"
      className="w-full max-w-2xl mx-auto my-6 sm:my-12 rounded-2xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#001E2B] overflow-hidden shadow-[0_12px_36px_-18px_rgba(15,23,42,0.16)] dark:shadow-[0_18px_48px_-18px_rgba(0,10,15,0.7)]"
    >
      <div className="px-6 sm:px-8 pt-7 pb-6 border-b border-slate-100 dark:border-[#163948]">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200/85 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <ShieldBan className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('kicker')}</span>
            </p>
            <h1
              id="access-denied-view-title"
              className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug text-balance"
            >
              {t('title')}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {targetLabel
                ? t('description', { page: targetLabel, role: assignedLabel })
                : t('descriptionNoRole', { role: assignedLabel })}
            </p>
          </div>
        </div>
      </div>

      <div className="px-6 sm:px-8 py-5 space-y-4">
        <dl className="divide-y divide-slate-100 dark:divide-[#163948] border-y border-slate-100 dark:border-[#163948] text-sm">
          {targetLabel && (
            <div className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                {t('requestedPage')}
              </dt>
              <dd className="font-semibold text-slate-900 dark:text-white sm:text-right break-words min-w-0">
                {targetLabel}
              </dd>
            </div>
          )}
          <div className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-4">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0">
              {t('currentRole')}
            </dt>
            <dd className="font-medium text-slate-800 dark:text-slate-200 sm:text-right min-w-0">
              {assignedLabel}
            </dd>
          </div>
          {requiredLabel && (
            <div className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                {t('allowedRoles')}
              </dt>
              <dd className="font-medium text-rose-700 dark:text-rose-400 sm:text-right min-w-0">
                {requiredLabel}
              </dd>
            </div>
          )}
        </dl>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {t('contactAdminHint')}
        </p>
      </div>

      <div className="px-6 sm:px-8 py-4 bg-slate-50/75 dark:bg-[#00151F]/70 border-t border-slate-100 dark:border-[#163948] flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
        {onPrimaryAction && primaryActionLabel && (
          <button
            type="button"
            onClick={onPrimaryAction}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-[#1c4b5e] bg-white dark:bg-[#02232D] hover:bg-slate-50 dark:hover:bg-[#082B39] text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{primaryActionLabel}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onBackToOverview}
          className="min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors active:scale-[0.98] cursor-pointer whitespace-nowrap"
        >
          <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('returnToOverview')}</span>
        </button>
      </div>
    </motion.section>
  );
}
