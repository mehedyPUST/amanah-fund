'use client';

import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  Globe,
  Landmark,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { containsBanglaScript } from '../../../utils/inputLanguage.ts';
import {
  isValidBankAccountNumber,
  isValidOptionalPhoneNumber,
  isValidOptionalSocialUrl,
} from '../../../utils/signUpValidation.ts';
import { BangladeshBankBranchFields } from '../../forms/BangladeshBankBranchFields.tsx';

interface EmploymentAndBankSectionProps {
  stepAttempted: boolean;
  section2CardReady: boolean;
  issueCount: number;
  name: string;
  mobile: string;
  occupation: string;
  onOccupationChange: (val: string) => void;
  companyOrganization: string;
  onCompanyOrganizationChange: (val: string) => void;
  bankName: string;
  onBankNameChange: (val: string) => void;
  branchName: string;
  onBranchNameChange: (val: string) => void;
  bankResetTrigger: number;
  accountName: string;
  onAccountNameChange: (val: string) => void;
  accountNo: string;
  onAccountNoChange: (val: string) => void;
  showSocialSection: boolean;
  onToggleSocialSection: () => void;
  whatsapp: string;
  onWhatsappChange: (val: string) => void;
  facebook: string;
  onFacebookChange: (val: string) => void;
  linkedin: string;
  onLinkedinChange: (val: string) => void;
  getFieldError: (field: string) => string | undefined;
}

export function EmploymentAndBankSection({
  stepAttempted,
  section2CardReady,
  issueCount,
  name,
  mobile,
  occupation,
  onOccupationChange,
  companyOrganization,
  onCompanyOrganizationChange,
  bankName,
  onBankNameChange,
  branchName,
  onBranchNameChange,
  bankResetTrigger,
  accountName,
  onAccountNameChange,
  accountNo,
  onAccountNoChange,
  showSocialSection,
  onToggleSocialSection,
  whatsapp,
  onWhatsappChange,
  facebook,
  onFacebookChange,
  linkedin,
  onLinkedinChange,
  getFieldError,
}: EmploymentAndBankSectionProps) {
  const t = useTranslations('Auth.signUpPage');
  const hasSocialError = Boolean(
    getFieldError('whatsapp') || getFieldError('facebook') || getFieldError('linkedin')
  );

  return (
    <section
      id="signup-section-2"
      className={`scroll-mt-24 rounded-2xl border border-t-4 border-t-sky-600 dark:border-t-sky-500 bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl shadow-sm overflow-hidden transition-colors ${
        stepAttempted && !section2CardReady
          ? 'border-rose-300 dark:border-rose-800 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
          : 'border-slate-200/90 dark:border-slate-800/90'
      }`}
    >
      <div className="px-4 sm:px-8 py-4 sm:py-5 border-b border-sky-200/70 dark:border-sky-900/50 bg-sky-50/65 dark:bg-sky-950/35 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-sky-600/15 dark:bg-sky-500/20 border border-sky-500/30 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
            <Briefcase className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              {t('sec2')}
            </h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
              {t('sec2Sub')}
            </p>
          </div>
        </div>
        <div className="shrink-0">
          {section2CardReady ? (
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
            <span className="text-xs font-mono font-bold text-sky-700/75 dark:text-sky-400/80 tabular-nums">
              02 / 05
            </span>
          )}
        </div>
      </div>
      <div className="p-4 sm:p-8 space-y-5 sm:space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <div>
            <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t('occupation')} <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={occupation}
              onChange={(e) => onOccupationChange(e.target.value)}
              placeholder={t('occupationPh')}
              className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                containsBanglaScript(occupation) || getFieldError('occupation')
                  ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
              }`}
            />
            {containsBanglaScript(occupation) ? (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {t('errEnglishOnlyHint')}
              </p>
            ) : getFieldError('occupation') ? (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {getFieldError('occupation')}
              </p>
            ) : null}
          </div>

          <div>
            <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {t('company')} <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={companyOrganization}
              onChange={(e) => onCompanyOrganizationChange(e.target.value)}
              placeholder={t('companyPh')}
              className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                containsBanglaScript(companyOrganization) || getFieldError('companyOrganization')
                  ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
              }`}
            />
            {containsBanglaScript(companyOrganization) ? (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {t('errEnglishOnlyHint')}
              </p>
            ) : getFieldError('companyOrganization') ? (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {getFieldError('companyOrganization')}
              </p>
            ) : null}
          </div>
        </div>

        {/* Primary Transaction Bank Info */}
        <div className="rounded-xl bg-emerald-50/45 dark:bg-emerald-950/20 p-3.5 sm:p-5 space-y-4">
          <div className="flex items-start gap-2.5 min-w-0 border-b border-emerald-200/60 dark:border-emerald-900/40 pb-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-600/10 dark:bg-emerald-500/15 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
              <Landmark className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1 text-sm font-bold text-slate-900 dark:text-slate-100">
                <span>{t('bankSectionTitle')}</span>
                <span className="text-red-500">*</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t('bankSectionSub')}
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
              <BangladeshBankBranchFields
                bankName={bankName}
                branchName={branchName}
                onBankNameChange={onBankNameChange}
                onBranchNameChange={onBranchNameChange}
                required
                idPrefix="signup"
                resetTrigger={bankResetTrigger}
              />
            </div>
            {(getFieldError('bankName') || getFieldError('branchName')) && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {getFieldError('bankName') || getFieldError('branchName')}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="signup-account-name"
                    className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300"
                  >
                    {t('accountNameLabel')} <span className="text-red-500">*</span>
                  </label>
                  {name.trim() && (
                    <button
                      type="button"
                      onClick={() => onAccountNameChange(name.trim())}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {t('sameAsFullName')}
                    </button>
                  )}
                </div>
                <input
                  id="signup-account-name"
                  type="text"
                  required
                  value={accountName}
                  onChange={(e) => onAccountNameChange(e.target.value)}
                  placeholder={t('accountNamePh')}
                  className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                    containsBanglaScript(accountName) || getFieldError('accountName')
                      ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                  }`}
                />
                {containsBanglaScript(accountName) ? (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {t('errEnglishOnlyHint')}
                  </p>
                ) : getFieldError('accountName') ? (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {getFieldError('accountName')}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="signup-account-no"
                  className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  {t('accountNoLabel')} <span className="text-red-500">*</span>
                </label>
                <input
                  id="signup-account-no"
                  type="text"
                  required
                  value={accountNo}
                  onChange={(e) => onAccountNoChange(e.target.value)}
                  placeholder={t('accountNoPh')}
                  className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                    containsBanglaScript(accountNo) ||
                    getFieldError('accountNo') ||
                    (accountNo.trim().length > 0 && !isValidBankAccountNumber(accountNo))
                      ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                      : isValidBankAccountNumber(accountNo)
                        ? 'border-emerald-400 dark:border-emerald-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                  }`}
                />
                {containsBanglaScript(accountNo) ? (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {t('errEnglishOnlyHint')}
                  </p>
                ) : getFieldError('accountNo') ? (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {getFieldError('accountNo')}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t('accountNoHint')}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Optional Social Media Profiles (WhatsApp, Facebook, LinkedIn) */}
        <div className="rounded-xl bg-slate-50/70 dark:bg-slate-950/50 overflow-hidden">
          <button
            type="button"
            onClick={onToggleSocialSection}
            aria-expanded={showSocialSection || hasSocialError}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-100/60 dark:hover:bg-slate-900/60 transition-colors"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <Globe
                className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  <span>{t('socialToggleTitle')}</span>
                  <span className="font-normal text-slate-500 dark:text-slate-400">
                    {t('optional')}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('socialToggleSub')}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 shrink-0 whitespace-nowrap">
              <span>{showSocialSection ? t('hideSocialBtn') : t('addSocialBtn')}</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  showSocialSection ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </span>
          </button>

          <AnimatePresence initial={false}>
            {(showSocialSection || hasSocialError) && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="px-4 pb-4 pt-3 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="signup-whatsapp"
                        className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300"
                      >
                        {t('whatsappLabel')}
                      </label>
                      {mobile.trim() && (
                        <button
                          type="button"
                          onClick={() => onWhatsappChange(mobile.trim())}
                          className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {t('sameAsMobile')}
                        </button>
                      )}
                    </div>
                    <input
                      id="signup-whatsapp"
                      type="tel"
                      value={whatsapp}
                      onChange={(e) => onWhatsappChange(e.target.value)}
                      placeholder={t('whatsappPh')}
                      className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                        containsBanglaScript(whatsapp) ||
                        getFieldError('whatsapp') ||
                        (whatsapp.trim().length > 0 && !isValidOptionalPhoneNumber(whatsapp))
                          ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                      }`}
                    />
                    {containsBanglaScript(whatsapp) ? (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {t('errEnglishOnlyHint')}
                      </p>
                    ) : getFieldError('whatsapp') ? (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {getFieldError('whatsapp')}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="signup-facebook"
                      className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('facebookLabel')}
                    </label>
                    <input
                      id="signup-facebook"
                      type="text"
                      value={facebook}
                      onChange={(e) => onFacebookChange(e.target.value)}
                      placeholder={t('facebookPh')}
                      className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                        containsBanglaScript(facebook) ||
                        getFieldError('facebook') ||
                        (facebook.trim().length > 0 && !isValidOptionalSocialUrl(facebook, 'facebook'))
                          ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                      }`}
                    />
                    {containsBanglaScript(facebook) ? (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {t('errEnglishOnlyHint')}
                      </p>
                    ) : getFieldError('facebook') ? (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {getFieldError('facebook')}
                      </p>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="signup-linkedin"
                      className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {t('linkedinLabel')}
                    </label>
                    <input
                      id="signup-linkedin"
                      type="text"
                      value={linkedin}
                      onChange={(e) => onLinkedinChange(e.target.value)}
                      placeholder={t('linkedinPh')}
                      className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                        containsBanglaScript(linkedin) ||
                        getFieldError('linkedin') ||
                        (linkedin.trim().length > 0 && !isValidOptionalSocialUrl(linkedin, 'linkedin'))
                          ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                      }`}
                    />
                    {containsBanglaScript(linkedin) ? (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {t('errEnglishOnlyHint')}
                      </p>
                    ) : getFieldError('linkedin') ? (
                      <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {getFieldError('linkedin')}
                      </p>
                    ) : null}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
