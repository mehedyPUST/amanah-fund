'use client';

import type { FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Lock } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface PasswordChangeSectionProps {
  expanded: boolean;
  onToggle: () => void;
  cardClassName: string;
  headerButtonClassName: string;
  fieldLabelClassName: string;
  fieldInputClassName: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  passwordBusy: boolean;
  onCurrentPasswordChange: (value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}

export function PasswordChangeSection({
  expanded,
  onToggle,
  cardClassName,
  headerButtonClassName,
  fieldLabelClassName,
  fieldInputClassName,
  currentPassword,
  newPassword,
  confirmPassword,
  passwordBusy,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
}: PasswordChangeSectionProps) {
  const t = useTranslations('Profile');

  return (
    <section className={cardClassName}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className={headerButtonClassName}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/55 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Lock className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {t('passwordEyebrow')}
            </div>
            <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
              {t('passwordHeading')}
            </h3>
          </div>
        </div>
        <span className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/80 flex items-center justify-center shrink-0">
          <ChevronDown
            aria-hidden="true"
            className={`w-4 h-4 transition-transform duration-200 ${
              expanded
                ? 'rotate-180 text-amber-600 dark:text-amber-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          />
        </span>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-5 border-t border-slate-200/80 dark:border-slate-800">
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="current-password" className={fieldLabelClassName}>
                      {t('labelCurrentPassword')}
                    </label>
                    <input
                      id="current-password"
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => onCurrentPasswordChange(e.target.value)}
                      placeholder={t('placeholderCurrentPassword')}
                      className={fieldInputClassName}
                    />
                  </div>
                  <div>
                    <label htmlFor="new-password" className={fieldLabelClassName}>
                      {t('labelNewPassword')}
                    </label>
                    <input
                      id="new-password"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => onNewPasswordChange(e.target.value)}
                      placeholder={t('placeholderNewPassword')}
                      className={fieldInputClassName}
                    />
                  </div>
                  <div>
                    <label htmlFor="confirm-password" className={fieldLabelClassName}>
                      {t('labelConfirmPassword')}
                    </label>
                    <input
                      id="confirm-password"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => onConfirmPasswordChange(e.target.value)}
                      placeholder={t('placeholderConfirmPassword')}
                      className={fieldInputClassName}
                    />
                  </div>
                </div>
                <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-end gap-3">
                  <button
                    type="submit"
                    disabled={passwordBusy}
                    className="w-full sm:w-auto justify-center min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium shadow-xs active:scale-[0.98] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center"
                  >
                    {passwordBusy ? t('updatingPassword') : t('updatePasswordNow')}
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
