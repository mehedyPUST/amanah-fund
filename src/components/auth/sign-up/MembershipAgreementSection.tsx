'use client';

import { useTranslations } from 'next-intl';
import { FileText, Users } from 'lucide-react';
import { containsBanglaScript } from '../../../utils/inputLanguage.ts';

export interface ReferenceMemberOption {
  memberCode: string;
  name: string;
}

export interface MembershipAgreementSectionProps {
  isBootstrapSetup: boolean;
  step2Attempted: boolean;
  hasReferenceIssue: boolean;
  referenceMemberName: string;
  onReferenceMemberNameChange: (value: string) => void;
  referenceMemberError: string | null;
  referenceOptions: ReferenceMemberOption[];
  agreedDigitalAgreement: boolean;
  onAgreedDigitalAgreementChange: (checked: boolean) => void;
  agreedDigitalAgreementError: string | null;
}

export function MembershipAgreementSection({
  isBootstrapSetup,
  step2Attempted,
  hasReferenceIssue,
  referenceMemberName,
  onReferenceMemberNameChange,
  referenceMemberError,
  referenceOptions,
  agreedDigitalAgreement,
  onAgreedDigitalAgreementChange,
  agreedDigitalAgreementError,
}: MembershipAgreementSectionProps) {
  const t = useTranslations('Auth.signUpPage');

  return (
    <>
      <section
        id="signup-section-reference"
        className={`scroll-mt-24 rounded-2xl border bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl shadow-sm p-4 sm:p-7 space-y-4 transition-colors ${
          step2Attempted && hasReferenceIssue
            ? 'border-rose-400 dark:border-rose-700 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
            : 'border-slate-200/90 dark:border-slate-800/90'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-600/12 dark:bg-sky-500/20 border border-sky-500/25 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <label
              htmlFor="signup-reference-member"
              className="block text-base font-bold text-slate-900 dark:text-white leading-snug"
            >
              {t('referenceLabel')}{' '}
              {isBootstrapSetup ? (
                <span className="text-sm text-slate-500 dark:text-slate-400 font-normal">
                  {t('optional')}
                </span>
              ) : (
                <span className="text-red-500">*</span>
              )}
            </label>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed">
              {t('referenceSectionSub')}
            </p>
          </div>
        </div>
        <div>
          <input
            id="signup-reference-member"
            type="text"
            required={!isBootstrapSetup}
            list="coop-existing-members"
            value={referenceMemberName}
            onChange={(e) => onReferenceMemberNameChange(e.target.value)}
            placeholder={isBootstrapSetup ? t('bootstrapReferencePh') : t('referencePh')}
            className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
              containsBanglaScript(referenceMemberName) || referenceMemberError
                ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
            }`}
          />
          {containsBanglaScript(referenceMemberName) ? (
            <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
              {t('errEnglishOnlyHint')}
            </p>
          ) : referenceMemberError ? (
            <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
              {referenceMemberError}
            </p>
          ) : null}
          <datalist id="coop-existing-members">
            {referenceOptions.map((m) => (
              <option key={m.memberCode} value={m.name}>
                {m.name} ({m.memberCode})
              </option>
            ))}
          </datalist>
        </div>
      </section>

      <div
        id="signup-section-agreement"
        className={`scroll-mt-24 p-4 sm:p-7 rounded-2xl border-2 bg-emerald-50/70 dark:bg-emerald-950/30 shadow-sm space-y-3.5 ${
          agreedDigitalAgreementError
            ? 'border-rose-400 dark:border-rose-700'
            : 'border-emerald-400/80 dark:border-emerald-700/80'
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600/15 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
            <FileText className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-emerald-950 dark:text-emerald-100">
              {t('digitalAgreementTitle')}
            </h3>
            <p className="text-[13px] text-emerald-900/90 dark:text-emerald-300/90 leading-relaxed">
              {t('digitalAgreementDesc')}
            </p>
          </div>
        </div>
        <label className="flex items-start gap-2.5 pt-3 border-t border-emerald-200/80 dark:border-emerald-900/60 cursor-pointer">
          <input
            type="checkbox"
            checked={agreedDigitalAgreement}
            onChange={(e) => onAgreedDigitalAgreementChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-emerald-500 text-emerald-600 focus:ring-emerald-600/30 shrink-0 cursor-pointer"
          />
          <span className="text-[13px] font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
            {t('digitalAgreementCheckbox')} <span className="text-red-500">*</span>
          </span>
        </label>
        {agreedDigitalAgreementError && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {agreedDigitalAgreementError}
          </p>
        )}
      </div>
    </>
  );
}
