'use client';

import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Download,
  FileDown,
  LayoutGrid,
  Maximize,
  Minimize,
  Printer,
  RefreshCw,
  Sheet,
  Sigma,
  Table2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig, MonthlySheetData } from '../../../types/cooperative.ts';
import { formatMonthLong, shiftMonthKey, type WorkbookTab } from './helpers.tsx';

export interface BalanceSheetToolbarProps {
  activeTab: WorkbookTab;
  displayMode: 'sheet' | 'summary';
  mobileViewMode: 'cards' | 'sheet';
  freezeIdentityCols: boolean;
  showMemberNameCol: boolean;
  cssLandscapeFallback: boolean;
  isFullScreen: boolean;
  isRefetching: boolean;
  selectedMonth: string;
  currentMonthKey: string;
  monthOptions: string[];
  dateLocale: string;
  canManageGoogleSheet: boolean;
  config?: FundConfig | null;
  sheet?: MonthlySheetData | null;
  onToggleFreezeIdentityCols: () => void;
  onSelectCardsMode: () => void;
  onSelectSheetMode: () => void;
  onSelectSummaryMode: () => void;
  onRefresh: () => void;
  onToggleFullScreen: () => void;
  onSelectMonth: (month: string) => void;
  onOpenGoogleSheetModal: () => void;
  onExportCsv: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
}

export function BalanceSheetToolbar({
  activeTab,
  displayMode,
  mobileViewMode,
  freezeIdentityCols,
  showMemberNameCol,
  cssLandscapeFallback,
  isFullScreen,
  isRefetching,
  selectedMonth,
  currentMonthKey,
  monthOptions,
  dateLocale,
  canManageGoogleSheet,
  config,
  sheet,
  onToggleFreezeIdentityCols,
  onSelectCardsMode,
  onSelectSheetMode,
  onSelectSummaryMode,
  onRefresh,
  onToggleFullScreen,
  onSelectMonth,
  onOpenGoogleSheetModal,
  onExportCsv,
  onExportPdf,
  onPrint,
}: BalanceSheetToolbarProps) {
  const t = useTranslations('MonthlySheet');
  const tCommon = useTranslations('Common');

  return (
    <div
      className={`relative z-40 shrink-0 bg-white/95 dark:bg-slate-950/90 md:bg-slate-50/85 md:dark:bg-slate-900/75 border md:border-0 md:border-b border-slate-200/90 dark:border-slate-800 rounded-2xl md:rounded-none px-3 sm:px-4 mb-2.5 md:mb-0 ${
        cssLandscapeFallback
          ? 'py-1.5 flex flex-row items-center justify-between gap-2'
          : 'py-2 sm:py-2.5 flex flex-col md:flex-row md:items-center md:justify-between gap-2'
      } print-hidden`}
    >
      {/* Top Row on Mobile: View Switch (Left) + Quick Actions & Top-Right Full Screen (Right) */}
      <div className="flex items-center justify-between gap-2 md:justify-start">
        <div className="flex items-center gap-1.5">
          {activeTab === 'balance-sheet' ? (
            <>
              <button
                type="button"
                aria-pressed={freezeIdentityCols}
                disabled={displayMode !== 'sheet'}
                onClick={onToggleFreezeIdentityCols}
                title={
                  showMemberNameCol
                    ? 'Freeze columns A & B (Name & ID)'
                    : 'Freeze columns A & B (Photo & ID)'
                }
                className={`hidden md:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                  freezeIdentityCols
                    ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('freezeAB')}</span>
              </button>

              {/* Cards / Sheet / Summary — available on mobile and desktop */}
              <div
                role="group"
                aria-label="Balance Sheet view mode"
                className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 overflow-hidden shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={displayMode === 'sheet' && mobileViewMode === 'cards'}
                  onClick={onSelectCardsMode}
                  className={`h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                    displayMode === 'sheet' && mobileViewMode === 'cards'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('viewToggleCards')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={displayMode === 'sheet' && mobileViewMode === 'sheet'}
                  onClick={onSelectSheetMode}
                  className={`h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 transition-colors cursor-pointer whitespace-nowrap ${
                    displayMode === 'sheet' && mobileViewMode === 'sheet'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('viewToggleSheet')}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={displayMode === 'summary'}
                  onClick={onSelectSummaryMode}
                  className={`h-8 px-2.5 text-xs font-semibold inline-flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 transition-colors cursor-pointer whitespace-nowrap ${
                    displayMode === 'summary'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Sigma className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('viewToggleSummary')}</span>
                </button>
              </div>
            </>
          ) : (
            <span className="md:hidden text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 px-1">
              <Sigma className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>{t('tabVariablesSummary')}</span>
            </span>
          )}
        </div>

        {/* Mobile-only top-right Refresh + Full Screen (always pinned top-right) */}
        <div
          className={`${
            cssLandscapeFallback ? 'hidden' : 'flex md:hidden'
          } items-center gap-1.5 shrink-0`}
        >
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefetching}
            title={tCommon('refresh')}
            aria-label={tCommon('refresh')}
            className="h-8 w-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onToggleFullScreen}
            aria-label={isFullScreen ? t('exitFullScreen') : t('fullScreen')}
            aria-pressed={isFullScreen}
            className={`h-8 w-8 rounded-xl inline-flex items-center justify-center transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
              isFullScreen
                ? 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-xs'
                : 'border border-emerald-300 dark:border-emerald-700 bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white'
            }`}
          >
            {isFullScreen ? (
              <Minimize className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Maximize className="w-4 h-4" strokeWidth={2.2} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Month Switcher + Export Controls + Desktop Top-Right Full Screen Toggle */}
      <div className="flex flex-nowrap items-center justify-between md:justify-end gap-1.5 min-w-0 print-hidden">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900 overflow-hidden shadow-2xs min-w-0">
            <button
              type="button"
              onClick={() => onSelectMonth(shiftMonthKey(selectedMonth, -1))}
              aria-label={t('prevMonthAria')}
              className="h-8 w-6 sm:w-8 shrink-0 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-800 border-r border-slate-200 dark:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
            >
              <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            </button>
            <select
              value={selectedMonth}
              onChange={(e) => onSelectMonth(e.target.value)}
              aria-label={t('selectMonthAria')}
              className="h-8 px-1 sm:px-2.5 bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer min-w-0 truncate"
            >
              {monthOptions.map((ym) => (
                <option key={ym} value={ym} className="bg-white dark:bg-slate-900">
                  {formatMonthLong(ym, dateLocale)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onSelectMonth(shiftMonthKey(selectedMonth, 1))}
              aria-label={t('nextMonthAria')}
              className="h-8 w-6 sm:w-8 shrink-0 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-slate-800 border-l border-slate-200 dark:border-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600"
            >
              <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
            </button>
          </div>

          {selectedMonth !== currentMonthKey && (
            <button
              type="button"
              onClick={() => onSelectMonth(currentMonthKey)}
              className="hidden sm:inline-flex items-center h-8 px-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/90 dark:bg-emerald-950/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              {t('currentMonthBtn')}
            </button>
          )}
        </div>

        <div className="h-5 w-px bg-slate-200 dark:bg-slate-800 mx-0.5 hidden md:block" />

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {canManageGoogleSheet && (
            <button
              type="button"
              onClick={onOpenGoogleSheetModal}
              aria-label={
                config?.googleSheetId ? t('googleSheetConnected') : t('googleSheetConnect')
              }
              title={
                config?.googleSheetId
                  ? `Connected Google Sheet: ${config.googleSheetTitle || config.googleSheetId}`
                  : 'Connect a Google Sheet to sync this Balance Sheet'
              }
              className={`h-8 px-2 sm:px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                config?.googleSheetId
                  ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                  : 'border-teal-200 dark:border-teal-800/80 bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 hover:bg-teal-50/70 dark:hover:bg-teal-950/40'
              }`}
            >
              <Sheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {config?.googleSheetId ? t('googleSheetConnected') : t('googleSheetConnect')}
              </span>
              {config?.googleSheetId && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            disabled={!sheet}
            className="h-8 px-2 sm:px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50/70 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={onExportPdf}
            disabled={!sheet}
            className="h-8 px-2 sm:px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[11px] sm:text-xs font-semibold shadow-2xs disabled:opacity-50 inline-flex items-center gap-1 sm:gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={onPrint}
            disabled={!sheet}
            title={t('printSheet')}
            aria-label={t('printSheet')}
            className="hidden sm:inline-flex h-8 w-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefetching}
            title={tCommon('refresh')}
            aria-label={tCommon('refresh')}
            className={`${
              cssLandscapeFallback ? 'inline-flex' : 'hidden md:inline-flex'
            } h-8 w-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>

          {/* Desktop & Landscape Full Screen Toggle positioned at Top-Right of Sheet */}
          <div className={`relative group/fs ${cssLandscapeFallback ? 'block' : 'hidden md:block'}`}>
            <button
              type="button"
              onClick={onToggleFullScreen}
              aria-label={isFullScreen ? t('exitFullScreen') : t('fullScreen')}
              aria-pressed={isFullScreen}
              className={`h-8 w-8 rounded-xl inline-flex items-center justify-center transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${
                isFullScreen
                  ? 'bg-emerald-600 text-white hover:bg-emerald-500 shadow-xs'
                  : 'border border-emerald-300 dark:border-emerald-700 bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 dark:hover:bg-emerald-600 dark:hover:text-white'
              }`}
            >
              {isFullScreen ? (
                <Minimize
                  className="w-4 h-4 transition-transform duration-150 group-hover/fs:scale-110"
                  strokeWidth={2.2}
                  aria-hidden="true"
                />
              ) : (
                <Maximize
                  className="w-4 h-4 transition-transform duration-150 group-hover/fs:scale-110"
                  strokeWidth={2.2}
                  aria-hidden="true"
                />
              )}
            </button>

            <div
              role="tooltip"
              className="pointer-events-none absolute right-0 top-full mt-2 z-50 px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap shadow-md opacity-0 translate-y-0.5 group-hover/fs:opacity-100 group-hover/fs:translate-y-0 group-focus-within/fs:opacity-100 group-focus-within/fs:translate-y-0 transition-all duration-150"
            >
              <span
                aria-hidden="true"
                className="absolute -top-1 right-3 w-2 h-2 rotate-45 bg-slate-900 dark:bg-slate-100"
              />
              {isFullScreen ? t('exitFullScreen') : t('fullScreen')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
