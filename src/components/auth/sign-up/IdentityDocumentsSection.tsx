'use client';

import type { ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  ImagePlus,
  Loader2,
  PenTool,
  Sparkles,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MemberGender } from '../../../types/cooperative.ts';

export interface PendingSignatureDraft {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

interface IdentityDocumentsSectionProps {
  stepAttempted: boolean;
  section4Ready: boolean;
  issueCount: number;
  gender: MemberGender | '';
  nidFrontUrl: string;
  nidFrontUploading: boolean;
  onNidFrontClear: () => void;
  nidBackUrl: string;
  nidBackUploading: boolean;
  onNidBackClear: () => void;
  onApplicantNidUpload: (side: 'front' | 'back', e: ChangeEvent<HTMLInputElement>) => Promise<void>;
  photoUrl: string;
  photoUploading: boolean;
  onPhotoUpload: (e: ChangeEvent<HTMLInputElement>) => Promise<void>;
  signatureUrl: string;
  signatureUploading: boolean;
  pendingSignature: PendingSignatureDraft | null;
  onPendingSignatureClear: () => void;
  onSignatureClear: () => void;
  onSignatureSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onAutoResizeSignature: () => Promise<void>;
  getFieldError: (field: string) => string | undefined;
}

export function IdentityDocumentsSection({
  stepAttempted,
  section4Ready,
  issueCount,
  gender,
  nidFrontUrl,
  nidFrontUploading,
  onNidFrontClear,
  nidBackUrl,
  nidBackUploading,
  onNidBackClear,
  onApplicantNidUpload,
  photoUrl,
  photoUploading,
  onPhotoUpload,
  signatureUrl,
  signatureUploading,
  pendingSignature,
  onPendingSignatureClear,
  onSignatureClear,
  onSignatureSelect,
  onAutoResizeSignature,
  getFieldError,
}: IdentityDocumentsSectionProps) {
  const t = useTranslations('Auth.signUpPage');
  const tCommon = useTranslations('Common');

  return (
    <section
      id="signup-section-4"
      className={`scroll-mt-24 rounded-2xl border border-t-4 border-t-indigo-600 dark:border-t-indigo-500 bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl shadow-sm overflow-hidden transition-colors ${
        stepAttempted && !section4Ready
          ? 'border-rose-300 dark:border-rose-800 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
          : 'border-slate-200/90 dark:border-slate-800/90'
      }`}
    >
      <div className="px-4 sm:px-8 py-4 sm:py-5 border-b border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/65 dark:bg-indigo-950/35 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-indigo-600/15 dark:bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-indigo-700 dark:text-indigo-300 shrink-0">
            <FileCheck2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              {t('sec4')}
            </h2>
            <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
              {t('sec4Sub')}
            </p>
          </div>
        </div>
        <div className="shrink-0">
          {section4Ready ? (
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
            <span className="text-xs font-mono font-bold text-indigo-700/75 dark:text-indigo-400/80 tabular-nums">
              04 / 05
            </span>
          )}
        </div>
      </div>
      <div className="p-4 sm:p-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {/* Applicant NID Front & Back Side Scans (Mandatory, Max 2 MB each) */}
          <div className="sm:col-span-2 pt-1 space-y-3 min-w-0">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t('applicantNidSectionTitle')} <span className="text-red-500">*</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('applicantNidSectionHint')}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* NID Front Side */}
              <div
                className={`p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-2.5 min-w-0 ${
                  getFieldError('nidFrontUrl') ? 'ring-1 ring-rose-400 dark:ring-rose-700' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {t('nidFrontLabel')} <span className="text-red-500">*</span>
                  </span>
                  {nidFrontUrl && (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                      <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('uploaded')}</span>
                    </span>
                  )}
                </div>

                {nidFrontUrl ? (
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={nidFrontUrl}
                      alt={t('nidFrontLabel')}
                      referrerPolicy="no-referrer"
                      className="w-24 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                    />
                    <div className="flex flex-col gap-1 min-w-0">
                      <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                        <span>{nidFrontUploading ? t('uploading') : t('replaceDoc')}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={nidFrontUploading}
                          onChange={(e) => void onApplicantNidUpload('front', e)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={onNidFrontClear}
                        className="text-left text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        {tCommon('remove')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                    {nidFrontUploading ? (
                      <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
                    ) : (
                      <ImagePlus className="w-5 h-5 text-slate-400" aria-hidden="true" />
                    )}
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {nidFrontUploading ? t('uploadingToCloud') : t('chooseNidFront')}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {t('maxTwoMbHint')}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={nidFrontUploading}
                      onChange={(e) => void onApplicantNidUpload('front', e)}
                      className="sr-only"
                    />
                  </label>
                )}
                {getFieldError('nidFrontUrl') && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {getFieldError('nidFrontUrl')}
                  </p>
                )}
              </div>

              {/* NID Back Side */}
              <div
                className={`p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-2.5 min-w-0 ${
                  getFieldError('nidBackUrl') ? 'ring-1 ring-rose-400 dark:ring-rose-700' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {t('nidBackLabel')} <span className="text-red-500">*</span>
                  </span>
                  {nidBackUrl && (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                      <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('uploaded')}</span>
                    </span>
                  )}
                </div>

                {nidBackUrl ? (
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={nidBackUrl}
                      alt={t('nidBackLabel')}
                      referrerPolicy="no-referrer"
                      className="w-24 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                    />
                    <div className="flex flex-col gap-1 min-w-0">
                      <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                        <span>{nidBackUploading ? t('uploading') : t('replaceDoc')}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          disabled={nidBackUploading}
                          onChange={(e) => void onApplicantNidUpload('back', e)}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={onNidBackClear}
                        className="text-left text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        {tCommon('remove')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                    {nidBackUploading ? (
                      <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
                    ) : (
                      <ImagePlus className="w-5 h-5 text-slate-400" aria-hidden="true" />
                    )}
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {nidBackUploading ? t('uploadingToCloud') : t('chooseNidBack')}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {t('maxTwoMbHint')}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={nidBackUploading}
                      onChange={(e) => void onApplicantNidUpload('back', e)}
                      className="sr-only"
                    />
                  </label>
                )}
                {getFieldError('nidBackUrl') && (
                  <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {getFieldError('nidBackUrl')}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Member Photo (Not required when female) */}
          <div
            className={`p-3.5 sm:p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-3 ${
              getFieldError('photoUrl') ? 'ring-1 ring-rose-400 dark:ring-rose-700' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {t('memberPhoto')}{' '}
                {gender === 'female' ? (
                  <span className="text-emerald-700 dark:text-emerald-400 font-normal">
                    {t('notNeededFemale')}
                  </span>
                ) : (
                  <span className="text-red-500">*</span>
                )}
              </span>
              {photoUrl && gender !== 'female' && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('uploaded')}</span>
                </span>
              )}
            </div>

            {gender === 'female' ? (
              <div className="py-5 px-3 rounded-xl border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-300 text-center">
                {t('femaleMemberPhotoExempt')}
              </div>
            ) : photoUrl ? (
              <div className="flex items-center gap-3">
                <img
                  src={photoUrl}
                  alt={t('memberPhoto')}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                  <span>{photoUploading ? t('uploading') : t('replacePhoto')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={photoUploading}
                    onChange={(e) => void onPhotoUpload(e)}
                    className="sr-only"
                  />
                </label>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center gap-2 py-5 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                {photoUploading ? (
                  <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
                ) : (
                  <ImagePlus className="w-5 h-5 text-slate-400" aria-hidden="true" />
                )}
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  {photoUploading ? t('uploadingToCloud') : t('chooseMemberPhoto')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={photoUploading}
                  onChange={(e) => void onPhotoUpload(e)}
                  className="sr-only"
                />
              </label>
            )}
            {getFieldError('photoUrl') && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {getFieldError('photoUrl')}
              </p>
            )}
          </div>

          {/* Applicant Signature 300x80 px (Required) */}
          <div
            className={`p-3.5 sm:p-4 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-3 ${
              getFieldError('signatureUrl') ? 'ring-1 ring-rose-400 dark:ring-rose-700' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {t('signatureLabel')} <span className="text-red-500">*</span>
              </span>
              {signatureUrl && (
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('signatureVerifiedBadge')}</span>
                </span>
              )}
            </div>

            {pendingSignature ? (
              <div className="p-3.5 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/75 dark:bg-amber-950/30 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                    <AlertCircle
                      className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400"
                      aria-hidden="true"
                    />
                    <span>
                      {t('signatureDimMismatch', {
                        width: pendingSignature.width,
                        height: pendingSignature.height,
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onPendingSignatureClear}
                    aria-label={tCommon('cancel')}
                    className="p-1 rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-200/50 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="w-[300px] max-w-full h-[80px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden p-1 shrink-0">
                    <img
                      src={pendingSignature.previewUrl}
                      alt={t('signatureLabel')}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={signatureUploading}
                      onClick={() => void onAutoResizeSignature()}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {signatureUploading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {signatureUploading ? t('uploading') : t('autoResizeUpload')}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={signatureUploading}
                      onClick={onPendingSignatureClear}
                      className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
                    >
                      {tCommon('cancel')}
                    </button>
                  </div>
                </div>
              </div>
            ) : signatureUrl ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-[300px] max-w-full h-[80px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden shrink-0">
                  <img
                    src={signatureUrl}
                    alt={t('signatureLabel')}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex flex-wrap sm:flex-col gap-2 sm:gap-1">
                  <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                    <span>{signatureUploading ? t('uploading') : t('replaceSignature')}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/jpg"
                      disabled={signatureUploading}
                      onChange={onSignatureSelect}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={onSignatureClear}
                    className="text-left text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    {tCommon('remove')}
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex flex-col sm:flex-row items-center justify-center gap-3 py-4 px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center sm:text-left transition-colors">
                <div className="w-[150px] h-[40px] rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex items-center justify-center gap-1.5 text-xs font-mono text-slate-400 shrink-0">
                  {signatureUploading ? (
                    <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                  ) : (
                    <>
                      <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>300 × 80 px</span>
                    </>
                  )}
                </div>
                <span className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300">
                  {signatureUploading ? t('uploadingToCloud') : t('chooseSignature')}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/jpg"
                  disabled={signatureUploading}
                  onChange={onSignatureSelect}
                  className="sr-only"
                />
              </label>
            )}
            {getFieldError('signatureUrl') && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {getFieldError('signatureUrl')}
              </p>
            )}
          </div>
        </div>
        {getFieldError('uploads') && (
          <div className="mt-4 p-3 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>{getFieldError('uploads')}</span>
          </div>
        )}
      </div>
    </section>
  );
}
