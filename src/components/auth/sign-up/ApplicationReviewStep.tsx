'use client';

import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  FileCheck2,
  MapPin,
  Pencil,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { UserRegistrationDetails } from '../../../types/cooperative.ts';
import { isoToDdMmYyyy } from '../../../utils/dateInput.ts';
import { toSafeHref } from '../../../utils/safeUrl.ts';
import { MemberAgreementPaperPreview } from '../../members/MemberAgreementPaperPreview.tsx';

export interface SignUpPreviewDraft {
  applicantName: string;
  email: string;
  fundName: string;
  registrationDetails: UserRegistrationDetails;
}

interface ApplicationReviewStepProps {
  previewDraft: SignUpPreviewDraft;
  reviewTab: 'summary' | 'paper';
  onReviewTabChange: (tab: 'summary' | 'paper') => void;
  submitting: boolean;
  onEditSection: (step: 1 | 2 | 3 | 4 | 5) => void;
}

export function ApplicationReviewStep({
  previewDraft,
  reviewTab,
  onReviewTabChange,
  submitting,
  onEditSection,
}: ApplicationReviewStepProps) {
  const t = useTranslations('Auth.signUpPage');

  return (
    <>
      {/* Step 6 Review & Edit Header Banner */}
      <div className="rounded-2xl border border-amber-300/90 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/50 border border-amber-300/80 dark:border-amber-700/60 flex items-center justify-center text-amber-800 dark:text-amber-300 shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                {t('reviewDraftBadge')}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                {t('reviewStepTitle')}
              </h2>
              <p className="text-[13px] sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                {t('reviewStepSubtitle')}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-300/85 dark:border-slate-700 bg-white/95 dark:bg-slate-900/90 p-1 shrink-0 self-start">
            <button
              type="button"
              onClick={() => onReviewTabChange('summary')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                reviewTab === 'summary'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('reviewTabSummary')}
            </button>
            <button
              type="button"
              onClick={() => onReviewTabChange('paper')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                reviewTab === 'paper'
                  ? 'bg-emerald-700 text-white shadow-2xs'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t('reviewTabPaper')}
            </button>
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-white/85 dark:bg-[#00151F]/65 flex items-start gap-2.5 text-[13px] text-amber-950 dark:text-amber-100 leading-relaxed">
          <ShieldCheck
            className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">{t('finalWarningTitle')}</p>
            <p className="mt-0.5 text-amber-900/90 dark:text-amber-200/90">
              {t('finalWarningDesc')}
            </p>
          </div>
        </div>
      </div>

      {reviewTab === 'summary' ? (
        <div className="space-y-4">
          {/* Summary Card 01: Personal & Account Information */}
          <section className="amanah-card-emerald rounded-2xl border shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-emerald-200/65 dark:border-emerald-900/55 bg-emerald-50/55 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-600/12 dark:bg-emerald-500/18 border border-emerald-500/25 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                      {t('sec1')}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('reviewSectionReadyBadge')}</span>
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onEditSection(1)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('editThisSectionBtn')}</span>
              </button>
            </div>
            <dl className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3.5 text-[13px]">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('fullName')}</dt>
                <dd className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.applicantName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('fullNameBn')}</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 mt-0.5 break-words">
                  {previewDraft.registrationDetails.nameBn || t('fieldNotProvided')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('primaryGmailLabel')}</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-white mt-0.5 break-all">
                  {previewDraft.email}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('secondaryEmailLabel')}</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 break-all">
                  {previewDraft.registrationDetails.secondaryEmail || t('fieldNotProvided')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('mobile')}</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  +88{previewDraft.registrationDetails.mobile}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('nid')}</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {previewDraft.registrationDetails.nid}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('fatherName')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.fatherName}
                  {previewDraft.registrationDetails.fatherNameBn
                    ? ` (${previewDraft.registrationDetails.fatherNameBn})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('motherName')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.motherName}
                  {previewDraft.registrationDetails.motherNameBn
                    ? ` (${previewDraft.registrationDetails.motherNameBn})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('dob')}</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {isoToDdMmYyyy(previewDraft.registrationDetails.dateOfBirth)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('gender')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {previewDraft.registrationDetails.gender
                    ? t(previewDraft.registrationDetails.gender)
                    : t('fieldNotProvided')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('maritalStatus')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                  {previewDraft.registrationDetails.maritalStatus === 'single'
                    ? t('maritalSingle')
                    : previewDraft.registrationDetails.maritalStatus === 'married'
                      ? t('maritalMarried')
                      : previewDraft.registrationDetails.maritalStatus === 'widowed'
                        ? t('maritalWidowed')
                        : previewDraft.registrationDetails.maritalStatus === 'divorced'
                          ? t('maritalDivorced')
                          : t('fieldNotProvided')}
                </dd>
              </div>
              {previewDraft.registrationDetails.maritalStatus !== 'single' && (
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">{t('spouseName')}</dt>
                  <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                    {previewDraft.registrationDetails.spouseName || t('fieldNotProvided')}
                    {previewDraft.registrationDetails.spouseNameBn
                      ? ` (${previewDraft.registrationDetails.spouseNameBn})`
                      : ''}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Summary Card 02: Reference, Employment & Bank Info */}
          <section className="amanah-card-sky rounded-2xl border shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-sky-200/65 dark:border-sky-900/55 bg-sky-50/55 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-600/12 dark:bg-sky-500/18 border border-sky-500/25 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
                  <Briefcase className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {t('sec2')}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('reviewSectionReadyBadge')}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onEditSection(2)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('editThisSectionBtn')}</span>
              </button>
            </div>
            <dl className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3.5 text-[13px]">
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('referenceLabel')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.referenceMemberName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('occupation')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.occupation}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('company')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.companyOrganization}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('bankNameLabel')}</dt>
                <dd className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.primaryBankInfo?.bankName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('branchNameLabel')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.primaryBankInfo?.branchName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('accountNameLabel')}</dt>
                <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                  {previewDraft.registrationDetails.primaryBankInfo?.accountName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('accountNoLabel')}</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {previewDraft.registrationDetails.primaryBankInfo?.accountNo}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('whatsappLabel')}</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                  {previewDraft.registrationDetails.socialMedia?.whatsapp || t('fieldNotProvided')}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('facebookLabel')}</dt>
                <dd className="mt-0.5 break-all">
                  {toSafeHref(previewDraft.registrationDetails.socialMedia?.facebook) ? (
                    <a
                      href={toSafeHref(previewDraft.registrationDetails.socialMedia?.facebook)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                    >
                      {previewDraft.registrationDetails.socialMedia?.facebook}
                    </a>
                  ) : (
                    <span className="text-slate-700 dark:text-slate-300">
                      {previewDraft.registrationDetails.socialMedia?.facebook || t('fieldNotProvided')}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500 dark:text-slate-400">{t('linkedinLabel')}</dt>
                <dd className="mt-0.5 break-all">
                  {toSafeHref(previewDraft.registrationDetails.socialMedia?.linkedin) ? (
                    <a
                      href={toSafeHref(previewDraft.registrationDetails.socialMedia?.linkedin)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                    >
                      {previewDraft.registrationDetails.socialMedia?.linkedin}
                    </a>
                  ) : (
                    <span className="text-slate-700 dark:text-slate-300">
                      {previewDraft.registrationDetails.socialMedia?.linkedin || t('fieldNotProvided')}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* Summary Card 03: Residential Addresses */}
          <section className="amanah-card-teal rounded-2xl border shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-teal-200/65 dark:border-teal-900/55 bg-teal-50/55 dark:bg-teal-950/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-teal-600/12 dark:bg-teal-500/18 border border-teal-500/25 flex items-center justify-center text-teal-700 dark:text-teal-300 shrink-0">
                  <MapPin className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {t('sec3')}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('reviewSectionReadyBadge')}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onEditSection(3)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('editThisSectionBtn')}</span>
              </button>
            </div>
            <dl className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-5 text-[13px]">
              <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50/75 dark:bg-slate-950/55">
                <dt className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {t('presentAddress')}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-white leading-relaxed break-words">
                  {previewDraft.registrationDetails.presentAddress}
                </dd>
              </div>
              <div className="p-3.5 sm:p-4 rounded-xl bg-slate-50/75 dark:bg-slate-950/55">
                <dt className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {t('permanentAddress')}
                </dt>
                <dd className="font-medium text-slate-900 dark:text-white leading-relaxed break-words">
                  {previewDraft.registrationDetails.permanentAddress}
                </dd>
              </div>
            </dl>
          </section>

          {/* Summary Card 04: Identity Documents, Photo & Signature */}
          <section className="amanah-card-amber rounded-2xl border shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-amber-200/65 dark:border-amber-900/55 bg-amber-50/55 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-600/12 dark:bg-amber-500/18 border border-amber-500/25 flex items-center justify-center text-amber-700 dark:text-amber-300 shrink-0">
                  <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {t('sec4')}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('reviewSectionReadyBadge')}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onEditSection(4)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('editThisSectionBtn')}</span>
              </button>
            </div>
            <div className="p-4 sm:p-5 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('nidFrontLabel')}
                </div>
                <img
                  src={previewDraft.registrationDetails.nidFrontUrl}
                  alt={t('nidFrontLabel')}
                  referrerPolicy="no-referrer"
                  className="w-full h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('nidBackLabel')}
                </div>
                <img
                  src={previewDraft.registrationDetails.nidBackUrl}
                  alt={t('nidBackLabel')}
                  referrerPolicy="no-referrer"
                  className="w-full h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </div>
              <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('memberPhoto')}
                </div>
                {previewDraft.registrationDetails.gender === 'female' ? (
                  <div className="h-24 rounded-lg border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-center px-3 text-center text-xs text-emerald-800 dark:text-emerald-300">
                    {t('femaleMemberPhotoExempt')}
                  </div>
                ) : (
                  <img
                    src={previewDraft.registrationDetails.photoUrl}
                    alt={t('memberPhoto')}
                    referrerPolicy="no-referrer"
                    className="w-full h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                )}
              </div>
              <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t('signatureLabel')}
                </div>
                <div className="h-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center p-2">
                  <img
                    src={previewDraft.registrationDetails.signatureUrl}
                    alt={t('signatureLabel')}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Summary Card 05: Nominee & Digital Agreement */}
          <section className="amanah-card-violet rounded-2xl border shadow-xs overflow-hidden">
            <div className="px-4 py-3.5 sm:px-5 sm:py-4 border-b border-violet-200/65 dark:border-violet-900/55 bg-violet-50/55 dark:bg-violet-950/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-violet-600/12 dark:bg-violet-500/18 border border-violet-500/25 flex items-center justify-center text-violet-700 dark:text-violet-300 shrink-0">
                  <Users className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    {t('sec5')}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('reviewSectionReadyBadge')}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onEditSection(5)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-emerald-600 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span>{t('editThisSectionBtn')}</span>
              </button>
            </div>
            {previewDraft.registrationDetails.nominees?.[0] && (
              <div className="p-4 sm:p-5 space-y-4 sm:space-y-5">
                {(() => {
                  const nom = previewDraft.registrationDetails.nominees![0];
                  return (
                    <>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3.5 text-[13px]">
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">
                            {t('nomineeName')}
                          </dt>
                          <dd className="font-semibold text-slate-900 dark:text-white mt-0.5 break-words">
                            {nom.name}
                            {nom.nameBn ? ` (${nom.nameBn})` : ''}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">{t('dob')}</dt>
                          <dd className="font-mono font-medium text-slate-900 dark:text-white mt-0.5 tabular-nums">
                            {isoToDdMmYyyy(nom.dateOfBirth)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">{t('gender')}</dt>
                          <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                            {t(nom.gender)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">{t('relation')}</dt>
                          <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                            {nom.relation} · 100%
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">
                            {t('occupation')}
                          </dt>
                          <dd className="font-medium text-slate-900 dark:text-white mt-0.5">
                            {nom.occupation}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">
                            {t('nidBirthReg')}
                          </dt>
                          <dd className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
                            {nom.nidOrBirthReg} (
                            {nom.identityDocType === 'birth_reg'
                              ? t('docTypeBirthReg')
                              : t('docTypeNid')}
                            )
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500 dark:text-slate-400">
                            {t('nomineeMobile')}
                          </dt>
                          <dd className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                            {nom.mobile || t('fieldNotProvided')}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-slate-500 dark:text-slate-400">
                            {t('nomineeAddress')}
                          </dt>
                          <dd className="font-medium text-slate-900 dark:text-white mt-0.5 break-words">
                            {nom.address}
                          </dd>
                        </div>
                      </dl>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 pt-3 border-t border-slate-200/75 dark:border-slate-800/75">
                        <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {nom.identityDocType === 'birth_reg'
                              ? t('birthRegFrontLabel')
                              : t('nomineeIdentityFrontLabel')}
                          </div>
                          {nom.identityFrontUrl && (
                            <img
                              src={nom.identityFrontUrl}
                              alt={t('nomineeIdentityFrontLabel')}
                              referrerPolicy="no-referrer"
                              className="w-full h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          )}
                        </div>
                        <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {nom.identityDocType === 'birth_reg'
                              ? t('birthRegBackLabel')
                              : t('nomineeIdentityBackLabel')}
                          </div>
                          {nom.identityBackUrl ? (
                            <img
                              src={nom.identityBackUrl}
                              alt={t('nomineeIdentityBackLabel')}
                              referrerPolicy="no-referrer"
                              className="w-full h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          ) : (
                            <div className="h-24 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 flex items-center justify-center px-3 text-center text-xs text-slate-500 dark:text-slate-400">
                              {t('fieldNotProvided')}
                            </div>
                          )}
                        </div>
                        <div className="p-2.5 sm:p-3 rounded-xl bg-slate-50/75 dark:bg-slate-950/55 space-y-2">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            {t('nomineePhoto')}
                          </div>
                          {nom.gender === 'female' ? (
                            <div className="h-24 rounded-lg border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-center px-3 text-center text-xs text-emerald-800 dark:text-emerald-300">
                              {t('femalePhotoExempt')}
                            </div>
                          ) : nom.photoUrl ? (
                            <img
                              src={nom.photoUrl}
                              alt={t('nomineePhoto')}
                              referrerPolicy="no-referrer"
                              className="w-full h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                          ) : null}
                        </div>
                      </div>

                      <div className="p-3 sm:p-3.5 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/65 dark:bg-emerald-950/30 flex items-center gap-2.5 text-xs font-medium text-emerald-900 dark:text-emerald-200">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>{t('digitalAgreementTitle')}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/92 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t('jumpToEditSection')}
            </span>
            {[
              { stepNum: 1 as const, code: '01', label: t('sec1Nav') },
              { stepNum: 2 as const, code: '02', label: t('sec2Nav') },
              { stepNum: 3 as const, code: '03', label: t('sec3Nav') },
              { stepNum: 4 as const, code: '04', label: t('sec4Nav') },
              { stepNum: 5 as const, code: '05', label: t('sec5Nav') },
            ].map((sec) => (
              <button
                key={`review-jump-${sec.stepNum}`}
                type="button"
                disabled={submitting}
                onClick={() => onEditSection(sec.stepNum)}
                className="px-3 py-1.5 rounded-lg border border-slate-300/90 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-950/80 hover:border-emerald-500 dark:hover:border-emerald-500 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Pencil className="w-3 h-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {sec.code}
                </span>
                <span>{sec.label}</span>
              </button>
            ))}
          </div>

          <MemberAgreementPaperPreview
            applicantName={previewDraft.applicantName}
            email={previewDraft.email}
            fundName={previewDraft.fundName}
            registrationDetails={previewDraft.registrationDetails}
            statusNote={t('reviewDraftBadge')}
            footerRightText={t('reviewDraftBadge')}
          />
        </div>
      )}
    </>
  );
}
