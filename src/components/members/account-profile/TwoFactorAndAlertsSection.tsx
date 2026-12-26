'use client';

import type { FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, ChevronDown, KeyRound, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { NotificationPreferences } from '../../../types/cooperative.ts';

interface TwoFactorAndAlertsSectionProps {
  totpExpanded: boolean;
  onToggleTotp: () => void;
  totpCardClassName: string;
  totpHeaderBtnClassName: string;
  totpEnabled: boolean;
  totpSetupData: { qrDataUrl: string; secret: string } | null;
  totpCodeInput: string;
  onTotpCodeInputChange: (val: string) => void;
  totpBusy: boolean;
  onStart2faSetup: () => Promise<void>;
  onEnable2fa: (e: FormEvent) => void;
  onDisable2fa: (e: FormEvent) => void;
  onCancel2faSetup: () => void;
  alertsExpanded: boolean;
  onToggleAlerts: () => void;
  alertsCardClassName: string;
  alertsHeaderBtnClassName: string;
  subPanelClass: string;
  fieldInputClassName: string;
  prefs: NotificationPreferences;
  prefsBusy: boolean;
  onTogglePref: (
    key: 'pushAlerts' | 'inAppAlerts' | 'soundEnabled' | 'emailBallots' | 'emailRepayments'
  ) => Promise<void>;
}

export function TwoFactorAndAlertsSection({
  totpExpanded,
  onToggleTotp,
  totpCardClassName,
  totpHeaderBtnClassName,
  totpEnabled,
  totpSetupData,
  totpCodeInput,
  onTotpCodeInputChange,
  totpBusy,
  onStart2faSetup,
  onEnable2fa,
  onDisable2fa,
  onCancel2faSetup,
  alertsExpanded,
  onToggleAlerts,
  alertsCardClassName,
  alertsHeaderBtnClassName,
  subPanelClass,
  fieldInputClassName,
  prefs,
  prefsBusy,
  onTogglePref,
}: TwoFactorAndAlertsSectionProps) {
  const t = useTranslations('Profile');
  const tCommon = useTranslations('Common');

  return (
    <div className="grid grid-cols-1 gap-6">
      <section className={totpCardClassName}>
        <button
          type="button"
          onClick={onToggleTotp}
          aria-expanded={totpExpanded}
          className={totpHeaderBtnClassName}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/45 border border-teal-200/80 dark:border-teal-900/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                {t('totpEyebrow')}
              </div>
              <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                {t('totpHeading')}
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`text-xs font-mono tabular-nums font-semibold ${
                totpEnabled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {totpEnabled ? t('totpEnabledBadge') : t('totpOffBadge')}
            </span>
            <span className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/80 flex items-center justify-center">
              <ChevronDown
                aria-hidden="true"
                className={`w-4 h-4 transition-transform duration-200 ${
                  totpExpanded
                    ? 'rotate-180 text-teal-600 dark:text-teal-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
            </span>
          </div>
        </button>

        <AnimatePresence initial={false}>
          {totpExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-5 border-t border-slate-200/80 dark:border-slate-800">
                <AnimatePresence mode="wait" initial={false}>
                  {totpEnabled ? (
                    <motion.form
                      key="totp-enabled"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2 }}
                      onSubmit={onDisable2fa}
                      className="space-y-4"
                    >
                      <div className="p-3.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/30 flex items-center gap-2.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{t('totpActiveNotice')}</span>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          value={totpCodeInput}
                          onChange={(e) => onTotpCodeInputChange(e.target.value)}
                          placeholder={t('placeholder6Digit')}
                          className={`${fieldInputClassName} sm:w-44 font-mono tracking-widest tabular-nums`}
                        />
                        <button
                          type="submit"
                          disabled={totpBusy}
                          className="w-full sm:w-auto justify-center min-h-[42px] px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-medium cursor-pointer disabled:opacity-50 inline-flex items-center whitespace-nowrap transition-colors"
                        >
                          {totpBusy ? t('disabling2fa') : t('confirmDisable2faBtn')}
                        </button>
                      </div>
                    </motion.form>
                  ) : !totpSetupData ? (
                    <motion.div
                      key="totp-start"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className={`${subPanelClass} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white">
                          {t('totpHeading')}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {t('totpEyebrow')} · {t('totpOffBadge')}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={totpBusy}
                        onClick={() => void onStart2faSetup()}
                        className="w-full sm:w-auto justify-center min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium shadow-xs cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{totpBusy ? t('generatingSecret') : t('enable2faBtn')}</span>
                      </button>
                    </motion.div>
                  ) : (
                    <motion.form
                      key="totp-verify"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.22 }}
                      onSubmit={onEnable2fa}
                      className={`${subPanelClass} space-y-4`}
                    >
                      <div className="flex flex-col sm:flex-row items-start gap-5">
                        <img
                          src={totpSetupData.qrDataUrl}
                          alt={t('qrAlt')}
                          referrerPolicy="no-referrer"
                          className="w-32 h-32 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1.5 shrink-0"
                        />
                        <div className="space-y-2.5 text-xs min-w-0">
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {t('qrInstructions')}
                          </p>
                          <div className="font-mono text-xs px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white break-all select-all">
                            {totpSetupData.secret}
                          </div>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          value={totpCodeInput}
                          onChange={(e) => onTotpCodeInputChange(e.target.value)}
                          placeholder={t('placeholderEnter6Digit')}
                          className={`${fieldInputClassName} sm:w-44 font-mono tracking-widest tabular-nums`}
                        />
                        <button
                          type="submit"
                          disabled={totpBusy}
                          className="w-full sm:w-auto justify-center min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium shadow-xs active:scale-[0.98] transition-all duration-150 cursor-pointer disabled:opacity-50 inline-flex items-center whitespace-nowrap"
                        >
                          {totpBusy ? t('verifying2fa') : t('verifyActivate2fa')}
                        </button>
                        <button
                          type="button"
                          onClick={onCancel2faSetup}
                          className="w-full sm:w-auto justify-center min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors inline-flex items-center whitespace-nowrap"
                        >
                          {tCommon('cancel')}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <section className={alertsCardClassName}>
        <button
          type="button"
          onClick={onToggleAlerts}
          aria-expanded={alertsExpanded}
          className={alertsHeaderBtnClassName}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200/80 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Bell className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {t('alertsEyebrow')}
              </div>
              <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                {t('alertsHeading')}
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            {prefsBusy && (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {tCommon('saving')}
              </span>
            )}
            <span className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/80 flex items-center justify-center">
              <ChevronDown
                aria-hidden="true"
                className={`w-4 h-4 transition-transform duration-200 ${
                  alertsExpanded
                    ? 'rotate-180 text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
            </span>
          </div>
        </button>

        <AnimatePresence initial={false}>
          {alertsExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t('alertsSubheading')}
                </p>

                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 text-xs sm:text-[13px]">
                  {(
                    [
                      {
                        key: 'pushAlerts',
                        title: t('prefRows.pushAlerts.title'),
                        desc: t('prefRows.pushAlerts.desc'),
                      },
                      {
                        key: 'inAppAlerts',
                        title: t('prefRows.inAppAlerts.title'),
                        desc: t('prefRows.inAppAlerts.desc'),
                      },
                      {
                        key: 'soundEnabled',
                        title: t('prefRows.soundEnabled.title'),
                        desc: t('prefRows.soundEnabled.desc'),
                      },
                      {
                        key: 'emailBallots',
                        title: t('prefRows.emailBallots.title'),
                        desc: t('prefRows.emailBallots.desc'),
                      },
                      {
                        key: 'emailRepayments',
                        title: t('prefRows.emailRepayments.title'),
                        desc: t('prefRows.emailRepayments.desc'),
                      },
                    ] as const
                  ).map((row) => (
                    <label
                      key={row.key}
                      className="py-3.5 px-3 -mx-3 rounded-xl hover:bg-slate-50/80 dark:hover:bg-slate-800/40 flex items-center justify-between gap-4 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-white">{row.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {row.desc}
                        </div>
                      </div>
                      <span className="relative inline-flex items-center shrink-0">
                        <input
                          type="checkbox"
                          checked={
                            row.key === 'pushAlerts'
                              ? prefs.pushAlerts !== false
                              : Boolean(prefs[row.key])
                          }
                          onChange={() => void onTogglePref(row.key)}
                          className="sr-only peer"
                        />
                        <span
                          aria-hidden="true"
                          className="relative inline-flex h-6 w-11 shrink-0 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800 transition-colors peer-checked:bg-emerald-600 peer-checked:border-emerald-600 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-600/30 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:h-4.5 after:w-4.5 after:rounded-full after:bg-white after:shadow-xs after:transition-transform peer-checked:after:translate-x-5"
                        />
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>
    </div>
  );
}
