'use client';

import type { ChangeEvent } from 'react';
import {
  AlertCircle,
  FileCheck2,
  ImagePlus,
  Loader2,
  PenTool,
  Sparkles,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { MemberGender } from '../../../types/cooperative.ts';

export interface ProfilePendingSignature {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

interface EditableIdentityDocsSectionProps {
  subPanelClass: string;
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
  pendingSignature: ProfilePendingSignature | null;
  onPendingSignatureClear: () => void;
  onSignatureClear: () => void;
  onSignatureSelect: (e: ChangeEvent<HTMLInputElement>) => void;
  onAutoResizeSignature: () => Promise<void>;
}

export function EditableIdentityDocsSection({
  subPanelClass,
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
}: EditableIdentityDocsSectionProps) {
  const t = useTranslations('Profile');
  const tSignUp = useTranslations('Auth.signUpPage');
  const tCommon = useTranslations('Common');

  return (
    <div className="space-y-4 pt-6 border-t border-slate-200/80 dark:border-slate-800">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
        {t('sec5IdentityMedia')}
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Applicant NID Front & Back Side Scans (Mandatory, Max 2 MB each) */}
        <div className={`sm:col-span-2 ${subPanelClass} space-y-3.5 min-w-0`}>
          <div className="space-y-0.5">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 block">
              {tSignUp('applicantNidSectionTitle')} <span className="text-red-500">*</span>
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {tSignUp('applicantNidSectionHint')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* NID Front */}
            <div className="p-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                  {tSignUp('nidFrontLabel')} <span className="text-red-500">*</span>
                </span>
                {nidFrontUrl && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                    <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tSignUp('uploaded')}</span>
                  </span>
                )}
              </div>

              {nidFrontUrl ? (
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={nidFrontUrl}
                    alt={tSignUp('nidFrontLabel')}
                    referrerPolicy="no-referrer"
                    className="w-20 h-14 rounded-md object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                  />
                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                      <span>
                        {nidFrontUploading ? tSignUp('uploading') : tSignUp('replaceDoc')}
                      </span>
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
                <label className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                  {nidFrontUploading ? (
                    <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  )}
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {nidFrontUploading
                      ? tSignUp('uploadingToCloud')
                      : tSignUp('chooseNidFront')}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {tSignUp('maxTwoMbHint')}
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
            </div>

            {/* NID Back */}
            <div className="p-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                  {tSignUp('nidBackLabel')} <span className="text-red-500">*</span>
                </span>
                {nidBackUrl && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                    <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{tSignUp('uploaded')}</span>
                  </span>
                )}
              </div>

              {nidBackUrl ? (
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={nidBackUrl}
                    alt={tSignUp('nidBackLabel')}
                    referrerPolicy="no-referrer"
                    className="w-20 h-14 rounded-md object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                  />
                  <div className="flex flex-col gap-1 min-w-0">
                    <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                      <span>
                        {nidBackUploading ? tSignUp('uploading') : tSignUp('replaceDoc')}
                      </span>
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
                <label className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                  {nidBackUploading ? (
                    <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4 text-slate-400" aria-hidden="true" />
                  )}
                  <span className="text-xs text-slate-600 dark:text-slate-400">
                    {nidBackUploading
                      ? tSignUp('uploadingToCloud')
                      : tSignUp('chooseNidBack')}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {tSignUp('maxTwoMbHint')}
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
            </div>
          </div>
        </div>

        {/* Member Photo (Not required when female) */}
        <div className={`${subPanelClass} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {tSignUp('memberPhoto')}{' '}
              {gender === 'female' ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-normal">
                  {tSignUp('notNeededFemale')}
                </span>
              ) : (
                <span className="text-red-500">*</span>
              )}
            </span>
            {photoUrl && gender !== 'female' && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tSignUp('uploaded')}</span>
              </span>
            )}
          </div>

          {gender === 'female' ? (
            <div className="py-4 px-3 rounded-lg border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-300 text-center">
              {tSignUp('femaleMemberPhotoExempt')}
            </div>
          ) : photoUrl ? (
            <div className="flex items-center gap-3">
              <img
                src={photoUrl}
                alt={tSignUp('memberPhoto')}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
              <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                <span>{photoUploading ? tSignUp('uploading') : tSignUp('replacePhoto')}</span>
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
            <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
              {photoUploading ? (
                <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
              ) : (
                <ImagePlus className="w-5 h-5 text-slate-400" aria-hidden="true" />
              )}
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {photoUploading ? tSignUp('uploadingToCloud') : tSignUp('chooseMemberPhoto')}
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
        </div>

        {/* Signature 300x80 px */}
        <div className={`${subPanelClass} space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
              {tSignUp('signatureLabel')} <span className="text-red-500">*</span>
            </span>
            {signatureUrl && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tSignUp('signatureVerifiedBadge')}</span>
              </span>
            )}
          </div>

          {pendingSignature ? (
            <div className="p-3 rounded-lg border border-amber-300/80 dark:border-amber-800/80 bg-amber-50/75 dark:bg-amber-950/30 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>
                    {tSignUp('signatureDimMismatch', {
                      width: pendingSignature.width,
                      height: pendingSignature.height,
                    })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onPendingSignatureClear}
                  aria-label={tCommon('cancel')}
                  className="p-1 rounded text-amber-800 dark:text-amber-300 hover:bg-amber-200/50 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="w-[300px] max-w-full h-[80px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden p-1">
                <img
                  src={pendingSignature.previewUrl}
                  alt={tSignUp('signatureLabel')}
                  className="max-w-full max-h-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={signatureUploading}
                  onClick={() => void onAutoResizeSignature()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {signatureUploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {signatureUploading ? tSignUp('uploading') : tSignUp('autoResizeUpload')}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={signatureUploading}
                  onClick={onPendingSignatureClear}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {tCommon('cancel')}
                </button>
              </div>
            </div>
          ) : signatureUrl ? (
            <div className="flex flex-col gap-2.5">
              <div className="w-[300px] max-w-full h-[80px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden">
                <img
                  src={signatureUrl}
                  alt={tSignUp('signatureLabel')}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="flex items-center gap-3">
                <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                  <span>{signatureUploading ? tSignUp('uploading') : tSignUp('replaceSignature')}</span>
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
                  className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                >
                  {tCommon('remove')}
                </button>
              </div>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-2 py-3.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
              <div className="w-[150px] h-[36px] rounded border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 flex items-center justify-center gap-1.5 text-xs font-mono text-slate-400">
                {signatureUploading ? (
                  <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                ) : (
                  <>
                    <PenTool className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>300 × 80 px</span>
                  </>
                )}
              </div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {signatureUploading ? tSignUp('uploadingToCloud') : tSignUp('chooseSignature')}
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
        </div>
      </div>
    </div>
  );
}
