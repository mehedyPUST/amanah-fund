'use client';

import type { ChangeEvent, RefObject } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellRing,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig } from '../../../types/cooperative.ts';
import { api } from '../../../utils/api.ts';
import { formatShortDate } from '../../../utils/format.ts';
import { toSafeHref } from '../../../utils/safeUrl.ts';
import { AdminFaqManager } from '../AdminFaqManager.tsx';
import {
  settingsGlassCardBase,
  settingsInputCls,
  settingsInputMonoCls,
  settingsInsetPanelCls,
  settingsLabelCls,
} from './types.ts';

interface CharterExportsTabProps {
  config: FundConfig | null;
  constitutionTitle: string;
  setConstitutionTitle: (v: string) => void;
  constitutionBusy: boolean;
  modalBusy: boolean;
  showConstitutionPreview: boolean;
  setShowConstitutionPreview: (updater: boolean | ((prev: boolean) => boolean)) => void;
  constitutionFileInputRef: RefObject<HTMLInputElement | null>;
  reportMonth: string;
  setReportMonth: (v: string) => void;
  onConstitutionFileSelected: (e: ChangeEvent<HTMLInputElement>) => void;
  onConfirmRemoveConstitutionPdf: () => void;
  onDownloadMonthlyPdf: () => void;
  onConfirmEmailMonthlyPdf: () => void;
  onConfirmSendReminders: () => void;
  onDownloadCsvReport: (type: 'contributions' | 'loans' | 'members' | 'audit') => void;
}

export function CharterExportsTab({
  config,
  constitutionTitle,
  setConstitutionTitle,
  constitutionBusy,
  modalBusy,
  showConstitutionPreview,
  setShowConstitutionPreview,
  constitutionFileInputRef,
  reportMonth,
  setReportMonth,
  onConstitutionFileSelected,
  onConfirmRemoveConstitutionPdf,
  onDownloadMonthlyPdf,
  onConfirmEmailMonthlyPdf,
  onConfirmSendReminders,
  onDownloadCsvReport,
}: CharterExportsTabProps) {
  const t = useTranslations('Admin.siteSettings');
  const tCommon = useTranslations('Common');

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Constitution PDF Card */}
      <section className={`${settingsGlassCardBase} amanah-card-emerald p-4 sm:p-6 space-y-4`}>
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-emerald-100/90 dark:bg-[#023430] border border-emerald-200/80 dark:border-[#0B5340] flex items-center justify-center shrink-0 mt-0.5">
            <FileText className="w-4 h-4 text-emerald-700 dark:text-[#00ED64]" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <div className="text-[11px] font-bold text-emerald-700 dark:text-[#00ED64]">
              {t('charterEyebrow')}
            </div>
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
              {t('charterHeading')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
              {t('charterDesc')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
          <div>
            <label htmlFor="constitution-semantic-title" className={settingsLabelCls}>
              {t('labelDocTitle')}
            </label>
            <input
              id="constitution-semantic-title"
              type="text"
              value={constitutionTitle}
              onChange={(e) => setConstitutionTitle(e.target.value)}
              placeholder={t('placeholderDocTitle')}
              className={settingsInputCls}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={constitutionFileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              onChange={onConstitutionFileSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={constitutionBusy || modalBusy}
              onClick={() => constitutionFileInputRef.current?.click()}
              className="flex-1 sm:flex-none min-h-[44px] sm:min-h-[40px] justify-center px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-[#00684A] dark:hover:bg-[#02805b] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm shadow-emerald-700/20 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {config?.constitutionPdfUrl
                  ? t('uploadReplacementPdf')
                  : t('uploadConstitutionPdf')}
              </span>
            </button>
            {config?.constitutionPdfUrl && (
              <button
                type="button"
                disabled={constitutionBusy || modalBusy}
                onClick={onConfirmRemoveConstitutionPdf}
                className="min-h-[44px] sm:min-h-[40px] justify-center px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-white/85 dark:bg-rose-950/30 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tCommon('remove')}</span>
              </button>
            )}
          </div>
        </div>

        {config?.constitutionPdfUrl ? (
          <div className={`${settingsInsetPanelCls} p-3.5 sm:p-4 space-y-3`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <FileText
                  className="w-4 h-4 text-emerald-700 dark:text-[#00ED64] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate font-mono">
                    {config.constitutionPdfName || 'cooperative-constitution.pdf'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {config.constitutionUploadedAt
                      ? t('publishedDate', {
                          date: formatShortDate(config.constitutionUploadedAt),
                        })
                      : t('publishedOnly')}
                    {config.constitutionUploadedBy
                      ? t('publishedBy', { name: config.constitutionUploadedBy })
                      : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => setShowConstitutionPreview((v) => !v)}
                  className="min-h-[40px] sm:min-h-[36px] justify-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#02232d] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#082B39] cursor-pointer whitespace-nowrap transition-colors"
                >
                  {showConstitutionPreview ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('hidePreview')}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('preview')}</span>
                    </>
                  )}
                </button>
                <a
                  href={toSafeHref(config.constitutionPdfUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] sm:min-h-[36px] justify-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#02232d] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-300 dark:hover:border-emerald-700 hover:text-emerald-700 dark:hover:text-emerald-300 whitespace-nowrap transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('open')}</span>
                </a>
                <a
                  href={toSafeHref(config.constitutionPdfUrl)}
                  download={config.constitutionPdfName || 'cooperative-constitution.pdf'}
                  className="min-h-[40px] sm:min-h-[36px] justify-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tCommon('download')}</span>
                </a>
              </div>
            </div>

            <AnimatePresence>
              {showConstitutionPreview && toSafeHref(config.constitutionPdfUrl) && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#001E2B]"
                >
                  <iframe
                    src={toSafeHref(config.constitutionPdfUrl)}
                    title={t('iframePreviewTitle')}
                    className="w-full h-72 sm:h-[460px]"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <div className="p-4 rounded-xl border border-dashed border-emerald-300/80 dark:border-[#1c4456] bg-white/55 dark:bg-[#01141C]/40 text-xs text-slate-600 dark:text-slate-400">
            {t('noConstitutionPdf')}
          </div>
        )}
      </section>

      {/* Monthly Statements & Billing Reminders Card */}
      <section className={`${settingsGlassCardBase} amanah-card-sky p-4 sm:p-6 space-y-4`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-100/90 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/70 flex items-center justify-center shrink-0 mt-0.5">
              <Send className="w-4 h-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            </span>
            <div className="space-y-0.5 min-w-0">
              <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
                {t('monthlyStatementsTitle')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {t('monthlyStatementsDesc')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 pl-12 sm:pl-0">
            <label
              htmlFor="report-month-picker"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
            >
              {t('monthLabel')}
            </label>
            <input
              id="report-month-picker"
              type="month"
              value={reportMonth}
              onChange={(e) => setReportMonth(e.target.value)}
              className={`${settingsInputMonoCls} w-auto py-1.5 text-xs`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={onDownloadMonthlyPdf}
            className="min-h-[48px] px-4 py-3 rounded-xl border border-slate-200/90 dark:border-[#1c4456] bg-white/85 dark:bg-[#001A24]/80 hover:border-sky-300 dark:hover:border-sky-700 hover:bg-white dark:hover:bg-[#032633] flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer transition-colors text-left shadow-2xs"
          >
            <span className="truncate">{t('downloadMonthlyPdf', { month: reportMonth })}</span>
            <Download className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={modalBusy}
            onClick={onConfirmEmailMonthlyPdf}
            className="min-h-[48px] px-4 py-3 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/35 hover:bg-emerald-100 dark:hover:bg-emerald-900/45 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-200 cursor-pointer transition-colors disabled:opacity-50 text-left shadow-2xs"
          >
            <span className="truncate">{t('emailPdfMembers')}</span>
            <Send className="w-4 h-4 text-emerald-600 dark:text-[#00ED64] shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={modalBusy}
            onClick={onConfirmSendReminders}
            className="min-h-[48px] px-4 py-3 rounded-xl border border-amber-200/90 dark:border-amber-800/70 bg-amber-50/90 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/45 flex items-center justify-between gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200 cursor-pointer transition-colors disabled:opacity-50 text-left shadow-2xs"
          >
            <span className="truncate">{t('dispatchBillingReminders')}</span>
            <BellRing className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* Regulatory CSV Exports & Full JSON Vault Backup Card */}
      <section className={`${settingsGlassCardBase} amanah-card-amber p-4 sm:p-6 space-y-4`}>
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-amber-100/90 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/70 flex items-center justify-center shrink-0 mt-0.5">
            <FileSpreadsheet className="w-4 h-4 text-amber-700 dark:text-amber-400" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
              {t('csvBackupTitle')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t('csvBackupDesc')}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {(
            [
              { id: 'contributions', label: t('csvContributions') },
              { id: 'loans', label: t('csvLoans') },
              { id: 'members', label: t('csvMembers') },
              { id: 'audit', label: t('csvAudit') },
            ] as const
          ).map((rep) => (
            <button
              key={rep.id}
              type="button"
              onClick={() => onDownloadCsvReport(rep.id)}
              className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200/90 dark:border-[#1c4456] bg-white/85 dark:bg-[#001A24]/80 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-white dark:hover:bg-[#032633] transition-colors flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer text-left shadow-2xs"
            >
              <span className="truncate">{rep.label}</span>
              <Download className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            </button>
          ))}

          <a
            href={api.getBackupJsonUrl()}
            download
            className="col-span-2 sm:col-span-1 min-h-[46px] px-3.5 py-2.5 rounded-xl border border-emerald-200/90 dark:border-emerald-800/80 bg-emerald-600 hover:bg-emerald-700 dark:bg-[#00684A] dark:hover:bg-[#02805b] transition-colors flex items-center justify-between gap-2 text-xs font-bold text-white shadow-sm shadow-emerald-700/20"
          >
            <span className="truncate">{t('fullJsonBackup')}</span>
            <FileArchive className="w-4 h-4 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </section>

      <AdminFaqManager />
    </div>
  );
}
