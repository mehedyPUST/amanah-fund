'use client';

import {
  ChevronDown,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Landmark,
  Loader2,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import type { AppLocale } from '../../../i18n/config.ts';
import type { PublicUser, UserRegistrationDetails } from '../../../types/cooperative.ts';
import { downloadMembershipApplicationPdf } from '../../../utils/applicationFormPdf.ts';
import { formatDateTime, isPdfFileUrl } from '../../../utils/format.ts';
import { toSafeHref } from '../../../utils/safeUrl.ts';
import { AmanahLogo } from '../../layout/AmanahLogo.tsx';
import { NomineeDetailsList } from '../NomineeDetailsList.tsx';
import { AgreementQrThumbnail } from './helpers.tsx';

export interface ProfileStatusMeta {
  label: string;
  shortLabel: string;
  description: string;
  Icon: LucideIcon;
  toneClass: string;
  boxClass: string;
}

interface ReadOnlyKycDetailsSectionProps {
  profile: PublicUser;
  reg: UserRegistrationDetails | undefined;
  agreementUrl: string | undefined;
  statusMeta: ProfileStatusMeta;
  expanded: boolean;
  onToggle: () => void;
  cardClassName: string;
  headerButtonClassName: string;
  agreementBroken: boolean;
  onAgreementBroken: () => void;
  downloadingAppPdf: boolean;
  onDownloadingAppPdfChange: (downloading: boolean) => void;
  onOpenAgreementPreview: () => void;
}

export function ReadOnlyKycDetailsSection({
  profile,
  reg,
  agreementUrl,
  statusMeta,
  expanded,
  onToggle,
  cardClassName,
  headerButtonClassName,
  agreementBroken,
  onAgreementBroken,
  downloadingAppPdf,
  onDownloadingAppPdfChange,
  onOpenAgreementPreview,
}: ReadOnlyKycDetailsSectionProps) {
  const t = useTranslations('Profile');
  const tCommon = useTranslations('Common');
  const locale = useLocale() as AppLocale;
  const StatusIcon = statusMeta.Icon;

  return (
    <section className={cardClassName}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className={headerButtonClassName}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/45 border border-teal-200/80 dark:border-teal-900/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
            <FileText className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-mono font-medium text-teal-700 dark:text-teal-400 truncate">
              {profile.memberCode}
            </div>
            <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
              {t('credentialsTitle')}
            </h3>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${statusMeta.toneClass}`}
          >
            <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{statusMeta.shortLabel}</span>
          </span>
          <span className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/80 flex items-center justify-center">
            <ChevronDown
              aria-hidden="true"
              className={`w-4 h-4 transition-transform duration-200 ${
                expanded
                  ? 'rotate-180 text-teal-600 dark:text-teal-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
          </span>
        </div>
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
            <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-6">
              {/* Structured Multi-Column KYC Specification Grid */}
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldStatus')}
                  </dt>
                  <dd
                    className={`mt-1 text-sm font-semibold inline-flex items-center gap-1.5 ${statusMeta.toneClass}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{statusMeta.label}</span>
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldMemberCode')}
                  </dt>
                  <dd className="mt-1 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                    {profile.memberCode}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldNid')}
                  </dt>
                  <dd className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white break-all">
                    {reg?.nid || t('nidNotProvided')}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldDob')}
                  </dt>
                  <dd className="mt-1 text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {reg?.dateOfBirth || t('notProvided')}
                  </dd>
                </div>
                {reg?.nameBn && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      নাম (বাংলা)
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      {reg.nameBn}
                    </dd>
                  </div>
                )}
                {reg?.fatherName && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('fieldFatherName')}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      <div>{reg.fatherName}</div>
                      {reg.fatherNameBn && (
                        <div className="text-xs font-normal text-slate-600 dark:text-slate-300 mt-0.5">
                          {reg.fatherNameBn}
                        </div>
                      )}
                    </dd>
                  </div>
                )}
                {reg?.motherName && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('fieldMotherName')}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      <div>{reg.motherName}</div>
                      {reg.motherNameBn && (
                        <div className="text-xs font-normal text-slate-600 dark:text-slate-300 mt-0.5">
                          {reg.motherNameBn}
                        </div>
                      )}
                    </dd>
                  </div>
                )}
                {reg?.gender && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('fieldGender')}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      {reg.gender === 'male'
                        ? t('genderMale')
                        : reg.gender === 'female'
                          ? t('genderFemale')
                          : t('genderOther')}
                    </dd>
                  </div>
                )}
                {reg?.maritalStatus && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('fieldMaritalStatus')}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      {reg.maritalStatus === 'single'
                        ? t('maritalSingle')
                        : reg.maritalStatus === 'married'
                          ? t('maritalMarried')
                          : reg.maritalStatus === 'widowed'
                            ? t('maritalWidowed')
                            : t('maritalDivorced')}
                    </dd>
                  </div>
                )}
                {(reg?.spouseName || reg?.spouseNameBn) && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('fieldSpouseName')}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                      {reg.spouseName && <div>{reg.spouseName}</div>}
                      {reg.spouseNameBn && (
                        <div className="text-xs font-normal text-slate-600 dark:text-slate-300 mt-0.5">
                          {reg.spouseNameBn}
                        </div>
                      )}
                    </dd>
                  </div>
                )}
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldReferenceMember')}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {reg?.referenceMemberName || t('referenceBootstrap')}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldPrimaryEmail')}
                  </dt>
                  <dd className="mt-1 text-sm font-mono text-slate-900 dark:text-white break-all">
                    {profile.email}
                  </dd>
                </div>
                {reg?.secondaryEmail && (
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('fieldSecondaryEmail')}
                    </dt>
                    <dd className="mt-1 text-sm font-mono text-slate-900 dark:text-white break-all">
                      {reg.secondaryEmail}
                    </dd>
                  </div>
                )}
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t('fieldEncryptedMobile')}
                  </dt>
                  <dd className="mt-1 text-sm font-mono tabular-nums text-slate-900 dark:text-white">
                    {reg?.mobile || profile.phoneMasked || t('notSet')}
                  </dd>
                </div>
              </dl>

              {reg?.primaryBankInfo &&
                (reg.primaryBankInfo.bankName ||
                  reg.primaryBankInfo.branchName ||
                  reg.primaryBankInfo.accountName ||
                  reg.primaryBankInfo.accountNo) && (
                  <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                      <Landmark
                        className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{t('primaryBankInfoTitle')}</span>
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/45 p-4">
                      <div>
                        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {t('bankName')}
                        </dt>
                        <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                          {reg.primaryBankInfo.bankName || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {t('branchName')}
                        </dt>
                        <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                          {reg.primaryBankInfo.branchName || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {t('accountName')}
                        </dt>
                        <dd className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                          {reg.primaryBankInfo.accountName || '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                          {t('accountNo')}
                        </dt>
                        <dd className="mt-1 text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white break-all">
                          {reg.primaryBankInfo.accountNo || '—'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

              {(reg?.socialMedia?.whatsapp ||
                reg?.socialMedia?.facebook ||
                reg?.socialMedia?.linkedin) && (
                <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                  <div className="text-xs sm:text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                    {t('socialProfilesTitle')}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                    {reg.socialMedia.whatsapp && (
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <span className="font-sans text-slate-500 dark:text-slate-400 mr-1.5">
                          {t('whatsapp')}:
                        </span>
                        {reg.socialMedia.whatsapp}
                      </span>
                    )}
                    {toSafeHref(reg.socialMedia.facebook) && (
                      <a
                        href={toSafeHref(reg.socialMedia.facebook)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline"
                      >
                        <span>{t('facebook')}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {toSafeHref(reg.socialMedia.linkedin) && (
                      <a
                        href={toSafeHref(reg.socialMedia.linkedin)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-sky-700 dark:text-sky-400 hover:underline"
                      >
                        <span>{t('linkedin')}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
              )}

              {((toSafeHref(agreementUrl) && !agreementBroken) ||
                reg?.nidFrontUrl ||
                reg?.nidBackUrl ||
                toSafeHref(reg?.signatureUrl)) && (
                <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {toSafeHref(agreementUrl) && !agreementBroken && (
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/45 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {t('signedAgreementTitle')}
                        </span>
                        <a
                          href={toSafeHref(agreementUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 font-medium shrink-0"
                        >
                          <span>
                            {isPdfFileUrl(agreementUrl)
                              ? t('openAgreementPdf')
                              : t('openFullImage')}
                          </span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                      {isPdfFileUrl(agreementUrl) ? (
                        <a
                          href={toSafeHref(agreementUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 flex items-center justify-between gap-3 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
                        >
                          <div className="flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" aria-hidden="true" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 dark:text-white truncate">
                                {t('signedAgreementPdfCardTitle')}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {agreementUrl?.toLowerCase().includes('imagekit.io')
                                  ? t('storedOnImageKit')
                                  : t('storedInVault')}
                              </div>
                            </div>
                          </div>
                          <ExternalLink
                            className="w-4 h-4 text-emerald-600 shrink-0"
                            aria-hidden="true"
                          />
                        </a>
                      ) : (
                        <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 h-36">
                          <img
                            src={agreementUrl}
                            alt={t('signedAgreementAlt', { name: profile.name })}
                            referrerPolicy="no-referrer"
                            onError={onAgreementBroken}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {toSafeHref(reg?.signatureUrl) && (
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/45 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          {t('signatureTitle')}
                        </span>
                        <a
                          href={toSafeHref(reg?.signatureUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 font-medium shrink-0"
                        >
                          <span>{t('openFullImage')}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      </div>
                      <div className="w-[300px] max-w-full h-[80px] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center p-1">
                        <img
                          src={reg?.signatureUrl}
                          alt={t('signatureAlt', { name: profile.name })}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                    </div>
                  )}

                  {(reg?.nidFrontUrl || reg?.nidBackUrl) && (
                    <div className="lg:col-span-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/45 p-4 space-y-3">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {tCommon('nominees.applicantNidDocsTitle')}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {toSafeHref(reg.nidFrontUrl) && (
                          <a
                            href={toSafeHref(reg.nidFrontUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-2 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
                          >
                            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span>{tCommon('nominees.applicantNidFront')}</span>
                              <ExternalLink
                                className="w-3 h-3 text-emerald-600 shrink-0"
                                aria-hidden="true"
                              />
                            </div>
                            <img
                              src={reg.nidFrontUrl}
                              alt={tCommon('nominees.applicantNidFront')}
                              referrerPolicy="no-referrer"
                              className="w-full h-32 rounded object-cover border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                            />
                          </a>
                        )}
                        {toSafeHref(reg.nidBackUrl) && (
                          <a
                            href={toSafeHref(reg.nidBackUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-2 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors"
                          >
                            <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                              <span>{tCommon('nominees.applicantNidBack')}</span>
                              <ExternalLink
                                className="w-3 h-3 text-emerald-600 shrink-0"
                                aria-hidden="true"
                              />
                            </div>
                            <img
                              src={reg.nidBackUrl}
                              alt={tCommon('nominees.applicantNidBack')}
                              referrerPolicy="no-referrer"
                              className="w-full h-32 rounded object-cover border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
                            />
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {reg?.nominees && reg.nominees.length > 0 && (
                <NomineeDetailsList nominees={reg.nominees} />
              )}

              {reg && (
                <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800">
                  <div className="p-4 sm:p-5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/45 dark:bg-emerald-950/25 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs sm:text-[13px] font-semibold text-emerald-900 dark:text-emerald-200">
                        <AmanahLogo
                          size="xs"
                          variant="mark"
                          decorative
                          className="w-5 h-5 rounded-md"
                        />
                        <span>{t('digitalAgreementTitle')}</span>
                      </div>
                      <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                        {t('encryptedJsonBadge')}
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        {reg.digitalAgreement ? (
                          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                            <div>
                              <dt className="text-slate-500 dark:text-slate-400">
                                {t('agreementIdLabel')}
                              </dt>
                              <dd className="mt-0.5 font-mono font-semibold text-slate-900 dark:text-white">
                                {reg.digitalAgreement.agreementId}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-slate-500 dark:text-slate-400">
                                {t('agreementSignedLabel')}
                              </dt>
                              <dd className="mt-0.5 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                {formatDateTime(reg.digitalAgreement.signedAt)}
                              </dd>
                            </div>
                            {reg.digitalAgreement.activatedAt && (
                              <div>
                                <dt className="text-slate-500 dark:text-slate-400">
                                  {t('agreementActivatedLabel')}
                                </dt>
                                <dd className="mt-0.5 font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                  {formatDateTime(reg.digitalAgreement.activatedAt)}
                                </dd>
                              </div>
                            )}
                            <div className="min-w-0">
                              <dt className="text-slate-500 dark:text-slate-400">SHA-256</dt>
                              <dd className="mt-0.5 font-mono text-slate-700 dark:text-slate-300 truncate">
                                {reg.digitalAgreement.sha256Hash.slice(0, 16).toUpperCase()}…
                              </dd>
                            </div>
                          </dl>
                        ) : (
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {t('digitalAgreementDesc')}
                          </p>
                        )}
                      </div>

                      <AgreementQrThumbnail
                        applicantName={profile.name}
                        memberCode={profile.memberCode}
                        status={profile.status}
                        submittedAt={profile.joinedAt}
                        registrationDetails={reg}
                        alt={t('previewDigitalAgreement')}
                        caption={t('qrVerifyBadge')}
                        onClick={onOpenAgreementPreview}
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-emerald-200/60 dark:border-emerald-900/50">
                      <button
                        type="button"
                        onClick={onOpenAgreementPreview}
                        className="w-full sm:w-auto justify-center min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('previewDigitalAgreement')}</span>
                      </button>

                      <button
                        type="button"
                        disabled={downloadingAppPdf}
                        onClick={async () => {
                          if (!reg || downloadingAppPdf) return;
                          onDownloadingAppPdfChange(true);
                          try {
                            await downloadMembershipApplicationPdf({
                              applicantName: profile.name,
                              email: profile.email,
                              memberCode: profile.memberCode,
                              status: profile.status,
                              submittedAt: profile.joinedAt,
                              registrationDetails: reg,
                              locale,
                            });
                          } finally {
                            onDownloadingAppPdfChange(false);
                          }
                        }}
                        className="w-full sm:w-auto justify-center min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors whitespace-nowrap"
                      >
                        {downloadingAppPdf ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {downloadingAppPdf ? t('generatingPdf') : t('downloadApplicationPdf')}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
