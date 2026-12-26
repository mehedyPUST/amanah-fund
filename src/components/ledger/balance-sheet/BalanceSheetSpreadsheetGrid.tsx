'use client';

import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { useTranslations } from 'next-intl';
import type {
  FundConfig,
  MonthlySheetData,
  MonthlySheetMemberRow,
} from '../../../types/cooperative.ts';
import { formatMoney } from '../../../utils/format.ts';
import {
  SHEET_COL_LETTERS,
  SheetMemberAvatar,
  type SelectedCell,
  type SortField,
  type WorkbookTab,
} from './helpers.tsx';

export interface BalanceSheetSpreadsheetGridProps {
  gridContainerRef: RefObject<HTMLDivElement | null>;
  onGridKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  mobileViewMode: 'cards' | 'sheet';
  isFullScreen: boolean;
  sheet: MonthlySheetData;
  rows: MonthlySheetMemberRow[];
  visibleRows: MonthlySheetMemberRow[];
  currency: FundConfig['currency'];
  currentUserId?: string;
  selectedCell: SelectedCell | null;
  markedRowUserId: string | null;
  freezeIdentityCols: boolean;
  showMemberNameCol: boolean;
  showPrevGroup: boolean;
  showTxnGroup: boolean;
  hasActiveFilter: boolean;
  cellPadY: string;
  prevMonthLabel: string;
  shortMonthLabel: string;
  nextMonthLabel: string;
  prevNetTotal: number;
  closingNetTotal: number;
  collectionRatePct: number;
  filterCounts: {
    paid: number;
    prevDueCount: number;
  };
  renderSortIcon: (field: SortField) => ReactNode;
  onToggleSort: (field: SortField) => void;
  onToggleMarkRow: (userId: string) => void;
  onSelectCell: (tab: WorkbookTab, row: number, col: number) => void;
  isCellActive: (tab: WorkbookTab, row: number, col: number) => boolean;
  cellRingClass: (active: boolean) => string;
  onInspectMember: (userId: string) => void;
  onViewMemberProfile?: (userId: string) => void;
  onExitFullScreen: () => void;
  onClearFilters: () => void;
  getPrevNetAmanah: (row: MonthlySheetMemberRow) => number;
  getPrevCommentMeta: (row: MonthlySheetMemberRow) => { label: string; tone: string };
  getClosingNetAmanah: (row: MonthlySheetMemberRow) => number;
  getClosingCommentMeta: (row: MonthlySheetMemberRow) => { label: string; tone: string };
}

export function BalanceSheetSpreadsheetGrid({
  gridContainerRef,
  onGridKeyDown,
  mobileViewMode,
  isFullScreen,
  sheet,
  rows,
  visibleRows,
  currency: ccy,
  currentUserId,
  selectedCell,
  markedRowUserId,
  freezeIdentityCols,
  showMemberNameCol,
  showPrevGroup,
  showTxnGroup,
  hasActiveFilter,
  cellPadY,
  prevMonthLabel,
  shortMonthLabel,
  nextMonthLabel,
  prevNetTotal,
  closingNetTotal,
  collectionRatePct,
  filterCounts,
  renderSortIcon,
  onToggleSort,
  onToggleMarkRow,
  onSelectCell,
  isCellActive,
  cellRingClass,
  onInspectMember,
  onViewMemberProfile,
  onExitFullScreen,
  onClearFilters,
  getPrevNetAmanah,
  getPrevCommentMeta,
  getClosingNetAmanah,
  getClosingCommentMeta,
}: BalanceSheetSpreadsheetGridProps) {
  const t = useTranslations('BalanceSheet');

  return (
    <div
      ref={gridContainerRef}
      tabIndex={0}
      onKeyDown={onGridKeyDown}
      className={`${
        mobileViewMode === 'cards' ? 'hidden' : 'block'
      } overflow-auto ${isFullScreen ? 'flex-1 min-h-0' : 'max-h-[68vh]'} focus:outline-none`}
    >
      <table className="w-full border-collapse text-xs select-none">
        <thead className="sticky top-0 z-40">
          {/* Spreadsheet Column Letters Row (A .. M) */}
          <tr className="bg-[#f8f9fa] dark:bg-slate-900 text-xs font-mono text-slate-500 dark:text-slate-400">
            <th
              scope="col"
              aria-label="Serial number column"
              className="w-[40px] min-w-[40px] h-6 border-r border-b border-slate-200 dark:border-slate-700 bg-[#eef1f5] dark:bg-slate-800 sticky left-0 z-50"
            />
            {SHEET_COL_LETTERS.map((letter, colIdx) => {
              if (!showPrevGroup && colIdx >= 2 && colIdx <= 5) return null;
              if (!showTxnGroup && colIdx >= 6 && colIdx <= 8) return null;
              const colActive = Boolean(
                selectedCell && selectedCell.tab === 'balance-sheet' && selectedCell.col === colIdx
              );
              const isGroupEndBorder = colIdx === 1 || colIdx === 5 || colIdx === 8;
              const stickyClass =
                freezeIdentityCols && colIdx === 0
                  ? 'md:sticky md:left-[40px] md:z-50'
                  : freezeIdentityCols && colIdx === 1
                    ? `md:sticky ${
                        showMemberNameCol ? 'md:left-[214px]' : 'md:left-[84px]'
                      } md:z-50 md:shadow-[4px_0_10px_-4px_rgba(15,23,42,0.08)] dark:md:shadow-[4px_0_10px_-4px_rgba(0,0,0,0.45)]`
                    : '';
              return (
                <th
                  key={letter}
                  scope="col"
                  colSpan={colIdx === 0 ? (showMemberNameCol ? 2 : 1) : 1}
                  className={`h-6 px-2 text-center font-semibold ${
                    isGroupEndBorder
                      ? 'border-r-2 border-r-slate-300 dark:border-r-slate-600'
                      : 'border-r border-slate-200 dark:border-slate-700'
                  } border-b border-b-slate-200 dark:border-b-slate-700 ${stickyClass} ${
                    colActive
                      ? 'bg-[#d1fae5] dark:bg-[#064e3b] text-emerald-800 dark:text-emerald-200'
                      : 'bg-[#f8f9fa] dark:bg-slate-900'
                  }`}
                >
                  {letter}
                </th>
              );
            })}
          </tr>

          {/* Category Group Banner Row */}
          <tr className="text-xs font-semibold tracking-tight">
            <th
              scope="col"
              className="w-[40px] min-w-[40px] h-7 border-r border-b border-slate-200 dark:border-slate-700 bg-[#eef1f5] dark:bg-slate-800 sticky left-0 z-50"
            />
            <th
              scope="colgroup"
              colSpan={showMemberNameCol ? 3 : 2}
              className={`h-7 px-2 text-left border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b border-b-slate-200 dark:border-b-slate-700 bg-[#f1f5f9] dark:bg-slate-900 text-slate-700 dark:text-slate-200 ${
                freezeIdentityCols
                  ? 'md:sticky md:left-[40px] md:z-50 md:shadow-[4px_0_10px_-4px_rgba(15,23,42,0.08)] dark:md:shadow-[4px_0_10px_-4px_rgba(0,0,0,0.45)]'
                  : ''
              }`}
            >
              {t('sheetGroupMember')}
            </th>
            {showPrevGroup && (
              <th
                scope="colgroup"
                colSpan={4}
                title={t('sheetGroupPrevTitle', { month: shortMonthLabel })}
                className="h-7 px-2 text-center border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b border-b-slate-200 dark:border-b-slate-700 bg-[#eef2ff] dark:bg-[#1e1b4b] text-indigo-800 dark:text-indigo-200 whitespace-nowrap"
              >
                {t('sheetGroupPrev', { month: prevMonthLabel })}
              </th>
            )}
            {showTxnGroup && (
              <th
                scope="colgroup"
                colSpan={3}
                title={t('sheetGroupThisMonthTitle', { month: shortMonthLabel })}
                className="h-7 px-2 text-center border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b border-b-slate-200 dark:border-b-slate-700 bg-[#d1fae5] dark:bg-[#064e3b] text-emerald-900 dark:text-emerald-200 whitespace-nowrap"
              >
                {t('sheetGroupThisMonth', { month: shortMonthLabel })}
              </th>
            )}
            <th
              scope="colgroup"
              colSpan={4}
              title={t('sheetGroupClosingTitle', { month: nextMonthLabel })}
              className="h-7 px-2 text-center border-r border-b border-slate-200 dark:border-slate-700 bg-[#e0f2fe] dark:bg-[#0c2d48] text-sky-900 dark:text-sky-200 whitespace-nowrap"
            >
              {t('sheetGroupClosing', { month: shortMonthLabel })}
            </th>
          </tr>

          {/* Column Titles Row (S.N + Sortable A..M) */}
          <tr className="text-xs font-semibold">
            <th
              scope="col"
              className="w-[40px] min-w-[40px] px-1 py-2 text-center font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 border-r border-b-2 border-slate-300 dark:border-slate-700 bg-[#e2e8f0] dark:bg-slate-800 sticky left-0 z-50"
            >
              <button
                type="button"
                onClick={() => onToggleSort('serialNo')}
                title={t('sheetColSn')}
                className="w-full inline-flex items-center justify-center font-mono font-semibold hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
              >
                {t('sheetColSn')}
              </button>
            </th>

            {/* A: Photo + Name (Desktop Full Screen) or Photo only */}
            {showMemberNameCol ? (
              <th
                scope="col"
                colSpan={2}
                className={`min-w-[174px] w-[174px] px-2 py-2 text-left border-r border-b-2 border-slate-300 dark:border-slate-700 bg-[#f1f5f9] dark:bg-slate-900 text-slate-800 dark:text-slate-100 ${
                  freezeIdentityCols ? 'md:sticky md:left-[40px] md:z-50' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSort('name')}
                  className="w-full inline-flex items-center justify-between gap-1 text-left font-semibold hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
                >
                  <span>{t('sheetColName')}</span>
                  {renderSortIcon('name')}
                </button>
              </th>
            ) : (
              <th
                scope="col"
                colSpan={1}
                className={`min-w-[44px] w-[44px] px-1 py-2 text-center border-r border-b-2 border-slate-300 dark:border-slate-700 bg-[#f1f5f9] dark:bg-slate-900 text-slate-700 dark:text-slate-200 ${
                  freezeIdentityCols ? 'md:sticky md:left-[40px] md:z-50' : ''
                }`}
              >
                {t('sheetColPic')}
              </th>
            )}

            {/* B: ID */}
            <th
              scope="col"
              className={`${
                showMemberNameCol ? 'min-w-[82px] w-[82px]' : 'min-w-[92px] w-[92px]'
              } px-2 py-2 text-left border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b-2 border-b-slate-300 dark:border-b-slate-700 bg-[#f1f5f9] dark:bg-slate-900 text-slate-800 dark:text-slate-100 ${
                freezeIdentityCols
                  ? `md:sticky ${
                      showMemberNameCol ? 'md:left-[214px]' : 'md:left-[84px]'
                    } md:z-50 md:shadow-[4px_0_10px_-4px_rgba(15,23,42,0.08)] dark:md:shadow-[4px_0_10px_-4px_rgba(0,0,0,0.45)]`
                  : ''
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleSort('memberCode')}
                className="w-full inline-flex items-center justify-between gap-1 text-left font-semibold hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
              >
                <span>{t('sheetColId')}</span>
                {renderSortIcon('memberCode')}
              </button>
            </th>

            {/* C–F: Prev. Cumulative */}
            {showPrevGroup && (
              <>
                <th
                  scope="col"
                  className="min-w-[84px] px-2 py-2 text-right border-r border-b-2 border-indigo-200 dark:border-indigo-900 bg-[#eef2ff] dark:bg-[#19173e] text-indigo-950 dark:text-indigo-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('prevContrib')}
                    className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
                  >
                    <span>{t('sheetColSavings')}</span>
                    {renderSortIcon('prevContrib')}
                  </button>
                </th>

                <th
                  scope="col"
                  className="min-w-[82px] px-2 py-2 text-right border-r border-b-2 border-indigo-200 dark:border-indigo-900 bg-[#eef2ff] dark:bg-[#19173e] text-indigo-950 dark:text-indigo-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('prevDue')}
                    className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
                  >
                    <span>{t('sheetColDueQard')}</span>
                    {renderSortIcon('prevDue')}
                  </button>
                </th>

                <th
                  scope="col"
                  className="min-w-[92px] px-2 py-2 text-right border-r border-b-2 border-indigo-200 dark:border-indigo-900 bg-[#e0e7ff] dark:bg-[#232056] text-indigo-950 dark:text-indigo-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('prevNet')}
                    className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
                  >
                    <span>{t('sheetColNetAmanah')}</span>
                    {renderSortIcon('prevNet')}
                  </button>
                </th>

                <th
                  scope="col"
                  className="min-w-[96px] px-2 py-2 text-left border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b-2 border-b-indigo-300 dark:border-b-indigo-800 bg-[#eef2ff] dark:bg-[#19173e] text-indigo-950 dark:text-indigo-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('prevComment')}
                    className="w-full inline-flex items-center justify-between gap-1 text-left font-semibold hover:text-indigo-700 dark:hover:text-indigo-300 cursor-pointer"
                  >
                    <span>{t('sheetColComment')}</span>
                    {renderSortIcon('prevComment')}
                  </button>
                </th>
              </>
            )}

            {/* G–I: This Month */}
            {showTxnGroup && (
              <>
                <th
                  scope="col"
                  className="min-w-[86px] px-2 py-2 text-right border-r border-b-2 border-emerald-200 dark:border-emerald-900 bg-[#ecfdf5] dark:bg-[#062d22] text-emerald-950 dark:text-emerald-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('currContrib')}
                    className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
                  >
                    <span>{t('sheetColSavings')}</span>
                    {renderSortIcon('currContrib')}
                  </button>
                </th>

                <th
                  scope="col"
                  className="min-w-[88px] px-2 py-2 text-right border-r border-b-2 border-emerald-200 dark:border-emerald-900 bg-[#d1fae5] dark:bg-[#073b2c] text-emerald-950 dark:text-emerald-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('currInst')}
                    className="w-full inline-flex items-center justify-end gap-1 text-right font-bold hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer"
                  >
                    <span>{t('sheetColQardInst')}</span>
                    {renderSortIcon('currInst')}
                  </button>
                </th>

                <th
                  scope="col"
                  className="min-w-[86px] px-2 py-2 text-right border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b-2 border-b-emerald-300 dark:border-b-emerald-800 bg-[#ecfdf5] dark:bg-[#062d22] text-emerald-950 dark:text-emerald-100 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort('currQard')}
                    className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
                  >
                    <span>{t('sheetColNewQard')}</span>
                    {renderSortIcon('currQard')}
                  </button>
                </th>
              </>
            )}

            {/* J: Closing — Savings */}
            <th
              scope="col"
              className="min-w-[86px] px-2 py-2 text-right border-r border-b-2 border-sky-200 dark:border-sky-900 bg-[#f0f9ff] dark:bg-[#092338] text-sky-950 dark:text-sky-100 whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => onToggleSort('closingContrib')}
                className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer"
              >
                <span>{t('sheetColSavings')}</span>
                {renderSortIcon('closingContrib')}
              </button>
            </th>

            {/* K: Closing — Due Qard */}
            <th
              scope="col"
              className="min-w-[84px] px-2 py-2 text-right border-r border-b-2 border-sky-200 dark:border-sky-900 bg-[#f0f9ff] dark:bg-[#092338] text-sky-950 dark:text-sky-100 whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => onToggleSort('closingDue')}
                className="w-full inline-flex items-center justify-end gap-1 text-right font-semibold hover:text-amber-700 dark:hover:text-amber-300 cursor-pointer"
              >
                <span>{t('sheetColDueQard')}</span>
                {renderSortIcon('closingDue')}
              </button>
            </th>

            {/* L: Closing — Net Amanah */}
            <th
              scope="col"
              className="min-w-[94px] px-2 py-2 text-right border-r border-b-2 border-sky-200 dark:border-sky-900 bg-[#e0f2fe] dark:bg-[#0c314f] text-sky-950 dark:text-sky-100 whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => onToggleSort('closingNet')}
                className="w-full inline-flex items-center justify-end gap-1 text-right font-bold hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer"
              >
                <span>{t('sheetColNetAmanah')}</span>
                {renderSortIcon('closingNet')}
              </button>
            </th>

            {/* M: Closing — Comment */}
            <th
              scope="col"
              className="min-w-[126px] px-2 py-2 text-left border-r border-b-2 border-sky-300 dark:border-sky-800 bg-[#f0f9ff] dark:bg-[#092338] text-sky-950 dark:text-sky-100 whitespace-nowrap"
            >
              <button
                type="button"
                onClick={() => onToggleSort('status')}
                className="w-full inline-flex items-center justify-between gap-1 text-left font-semibold hover:text-sky-700 dark:hover:text-sky-300 cursor-pointer"
              >
                <span>{t('sheetColComment')}</span>
                {renderSortIcon('status')}
              </button>
            </th>
          </tr>
        </thead>

        <tbody>
          {visibleRows.length === 0 ? (
            <tr>
              <td
                colSpan={
                  (showMemberNameCol ? 4 : 3) +
                  (showPrevGroup ? 4 : 0) +
                  (showTxnGroup ? 3 : 0) +
                  4
                }
                className="py-12 px-4 text-center text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-950"
              >
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {hasActiveFilter ? t('sheetFilteredEmptyTitle') : t('emptyTitle')}
                </p>
                <p className="text-xs mt-1">
                  {hasActiveFilter ? t('sheetFilteredEmptyDesc') : t('emptyDesc')}
                </p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={onClearFilters}
                    className="mt-3 h-8 px-3 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                  >
                    {t('sheetClearFilters')}
                  </button>
                )}
              </td>
            </tr>
          ) : (
            visibleRows.map((row, idx) => {
              const rowActive = Boolean(
                selectedCell && selectedCell.tab === 'balance-sheet' && selectedCell.row === idx
              );
              const isRowMarked = markedRowUserId === row.userId;
              const isSelfRow = Boolean(currentUserId && row.userId === currentUserId);
              const zebraBg = isRowMarked
                ? 'bg-emerald-100/85 dark:bg-emerald-950/70'
                : isSelfRow
                  ? idx % 2 === 1
                    ? 'bg-emerald-50/75 dark:bg-emerald-950/40'
                    : 'bg-emerald-50/45 dark:bg-emerald-950/25'
                  : idx % 2 === 1
                    ? 'bg-sky-50/80 dark:bg-slate-900/85'
                    : 'bg-white dark:bg-slate-950';
              const stickyBg = isRowMarked
                ? 'bg-[#dcf3e7] dark:bg-[#0d3326] group-hover/row:bg-[#d1ecde] dark:group-hover/row:bg-[#113d2e]'
                : isSelfRow
                  ? idx % 2 === 1
                    ? 'bg-[#e7f8f0] dark:bg-[#09271d] group-hover/row:bg-[#dcf3e7] dark:group-hover/row:bg-[#0d3326]'
                    : 'bg-[#f2fbf7] dark:bg-[#071f17] group-hover/row:bg-[#e7f8f0] dark:group-hover/row:bg-[#0b291f]'
                  : idx % 2 === 1
                    ? 'bg-[#eff7ff] dark:bg-[#10192b] group-hover/row:bg-[#e6f7f0] dark:group-hover/row:bg-[#0c261f]'
                    : 'bg-white dark:bg-slate-950 group-hover/row:bg-[#eefaf5] dark:group-hover/row:bg-[#0a231b]';
              const avatarTooltipPos = 'left-full ml-2 top-1/2 -translate-y-1/2';
              const avatarTooltipCaret = '-left-1 top-1/2 -translate-y-1/2';

              return (
                <tr
                  key={row.userId}
                  aria-selected={isRowMarked}
                  className={`group/row ${zebraBg} ${
                    isRowMarked
                      ? '[&>td]:border-b-emerald-500/60 dark:[&>td]:border-b-emerald-500/50 hover:bg-emerald-100/95 dark:hover:bg-emerald-950/80'
                      : 'hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30'
                  } transition-colors`}
                >
                  {/* S.N Column (starts at 1; click to mark/highlight full row) */}
                  <td
                    onClick={() => {
                      onToggleMarkRow(row.userId);
                      onSelectCell('balance-sheet', idx, 0);
                    }}
                    title={
                      isRowMarked ? 'Click to clear row highlight' : 'Click to highlight entire row'
                    }
                    aria-label={
                      isRowMarked
                        ? `Clear highlight for row ${idx + 1}: ${row.memberCode}`
                        : `Highlight row ${idx + 1}: ${row.memberCode}`
                    }
                    className={`w-[40px] min-w-[40px] ${cellPadY} text-center font-mono tabular-nums text-xs border-r border-b border-slate-200 dark:border-slate-800 sticky left-0 z-20 cursor-pointer transition-colors ${
                      isRowMarked
                        ? 'bg-emerald-700 dark:bg-emerald-600 text-white font-bold'
                        : rowActive
                          ? 'bg-[#d1fae5] dark:bg-[#064e3b] text-emerald-900 dark:text-emerald-200 font-bold'
                          : idx % 2 === 1
                            ? 'bg-[#e8f1fb] dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-[#ecfdf5] dark:hover:bg-[#0a291f] hover:text-emerald-800 dark:hover:text-emerald-300'
                            : 'bg-[#f8f9fa] dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-[#ecfdf5] dark:hover:bg-[#0a291f] hover:text-emerald-800 dark:hover:text-emerald-300'
                    }`}
                  >
                    {idx + 1}
                  </td>

                  {/* A1: Member Photo */}
                  <td
                    data-sheet-cell={showMemberNameCol ? undefined : `balance-sheet:${idx}:0`}
                    onClick={() => onSelectCell('balance-sheet', idx, 0)}
                    onDoubleClick={
                      showMemberNameCol
                        ? undefined
                        : () => {
                            onSelectCell('balance-sheet', idx, 0);
                            onInspectMember(row.userId);
                          }
                    }
                    className={`relative ${
                      showMemberNameCol
                        ? 'w-[38px] min-w-[38px] pl-2 pr-0.5 border-r-0'
                        : `w-[44px] min-w-[44px] px-2 text-center border-r border-slate-200 dark:border-slate-800 cursor-pointer ${cellRingClass(
                            isCellActive('balance-sheet', idx, 0)
                          )}`
                    } ${cellPadY} border-b border-slate-200 dark:border-slate-800 whitespace-nowrap hover:z-30 focus-within:z-30 ${
                      freezeIdentityCols
                        ? `md:sticky md:left-[40px] md:z-20 md:hover:z-30 md:focus-within:z-30 ${stickyBg}`
                        : ''
                    }`}
                  >
                    <div className="relative group/avatar inline-flex items-center justify-center">
                      {onViewMemberProfile ? (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onExitFullScreen();
                              onViewMemberProfile(row.userId);
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            aria-label={`${
                              showMemberNameCol ? row.name : row.memberCode
                            } — ${t('clickToVisitProfile')}`}
                            className="block rounded-full cursor-pointer hover:ring-2 hover:ring-emerald-500/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 transition-shadow"
                          >
                            <SheetMemberAvatar
                              key={row.photoUrl || 'init'}
                              name={row.name}
                              photoUrl={row.photoUrl}
                            />
                          </button>
                          <div
                            role="tooltip"
                            className={`hidden md:block pointer-events-none absolute ${avatarTooltipPos} z-50 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap shadow-md opacity-0 group-hover/avatar:opacity-100 group-focus-within/avatar:opacity-100 transition-opacity duration-150`}
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute ${avatarTooltipCaret} w-2 h-2 rotate-45 bg-slate-900 dark:bg-slate-100`}
                            />
                            {t('clickToVisitProfile')}
                          </div>
                        </>
                      ) : (
                        <div
                          aria-label={showMemberNameCol ? row.name : row.memberCode}
                          className="rounded-full"
                        >
                          <SheetMemberAvatar
                            key={row.photoUrl || 'init'}
                            name={row.name}
                            photoUrl={row.photoUrl}
                          />
                        </div>
                      )}
                    </div>
                  </td>

                  {/* A2: Member Name */}
                  {showMemberNameCol && (
                    <td
                      data-sheet-cell={`balance-sheet:${idx}:0`}
                      onClick={() => onSelectCell('balance-sheet', idx, 0)}
                      onDoubleClick={() => {
                        onSelectCell('balance-sheet', idx, 0);
                        onInspectMember(row.userId);
                      }}
                      className={`w-[136px] min-w-[136px] pl-1 pr-2 ${cellPadY} border-l-0 border-r border-b border-slate-200 dark:border-slate-800 cursor-pointer whitespace-nowrap ${
                        freezeIdentityCols ? `md:sticky md:left-[78px] md:z-20 ${stickyBg}` : ''
                      } ${cellRingClass(isCellActive('balance-sheet', idx, 0))}`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-semibold text-slate-900 dark:text-slate-50 group-hover/row:text-emerald-800 dark:group-hover/row:text-emerald-300 transition-colors truncate max-w-[96px]">
                          {row.name}
                        </span>
                        {isSelfRow && (
                          <span className="text-xs font-semibold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 shrink-0">
                            You
                          </span>
                        )}
                      </div>
                    </td>
                  )}

                  {/* B: Member ID */}
                  <td
                    data-sheet-cell={`balance-sheet:${idx}:1`}
                    onClick={() => onSelectCell('balance-sheet', idx, 1)}
                    onDoubleClick={() => {
                      onSelectCell('balance-sheet', idx, 1);
                      onInspectMember(row.userId);
                    }}
                    className={`relative group/memberid px-2 ${cellPadY} font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b border-b-slate-200 dark:border-b-slate-800 cursor-pointer whitespace-nowrap hover:z-30 focus-within:z-30 ${
                      freezeIdentityCols
                        ? `md:sticky ${
                            showMemberNameCol ? 'md:left-[214px]' : 'md:left-[84px]'
                          } md:z-20 md:hover:z-30 md:focus-within:z-30 ${stickyBg} md:shadow-[4px_0_10px_-4px_rgba(15,23,42,0.08)] dark:md:shadow-[4px_0_10px_-4px_rgba(0,0,0,0.45)]`
                        : ''
                    } ${cellRingClass(isCellActive('balance-sheet', idx, 1))}`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>{row.memberCode}</span>
                      {!showMemberNameCol && isSelfRow && (
                        <span className="font-sans text-xs font-semibold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 shrink-0">
                          You
                        </span>
                      )}
                    </span>
                    <div
                      role="tooltip"
                      className="hidden md:block pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-sans font-medium whitespace-nowrap shadow-md opacity-0 group-hover/memberid:opacity-100 group-focus-within/memberid:opacity-100 transition-opacity duration-150"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-slate-900 dark:bg-slate-100"
                      />
                      {t('doubleClickToShowDetails')}
                    </div>
                  </td>

                  {/* C–F: Prev. Cumulative */}
                  {showPrevGroup && (
                    <>
                      <td
                        data-sheet-cell={`balance-sheet:${idx}:2`}
                        onClick={() => onSelectCell('balance-sheet', idx, 2)}
                        className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${
                          row.previousSummary.contributionAmount > 0
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-slate-400 dark:text-slate-600'
                        } ${cellRingClass(isCellActive('balance-sheet', idx, 2))}`}
                      >
                        {row.previousSummary.contributionAmount > 0
                          ? formatMoney(row.previousSummary.contributionAmount, ccy)
                          : '—'}
                      </td>

                      <td
                        data-sheet-cell={`balance-sheet:${idx}:3`}
                        onClick={() => onSelectCell('balance-sheet', idx, 3)}
                        className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${
                          row.previousSummary.dueHasanaAmount > 0
                            ? 'font-medium text-amber-700 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-600'
                        } ${cellRingClass(isCellActive('balance-sheet', idx, 3))}`}
                      >
                        {row.previousSummary.dueHasanaAmount > 0
                          ? formatMoney(row.previousSummary.dueHasanaAmount, ccy)
                          : '—'}
                      </td>

                      {(() => {
                        const prevNet = getPrevNetAmanah(row);
                        const prevComment = getPrevCommentMeta(row);
                        const prevCommentColor =
                          prevComment.tone === 'rose'
                            ? 'text-rose-700 dark:text-rose-400 font-medium'
                            : prevComment.tone === 'amber'
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : prevComment.tone === 'emerald'
                                ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                : 'text-slate-500 dark:text-slate-400';
                        return (
                          <>
                            <td
                              data-sheet-cell={`balance-sheet:${idx}:4`}
                              onClick={() => onSelectCell('balance-sheet', idx, 4)}
                              className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${
                                prevNet < 0
                                  ? `${isRowMarked ? '' : 'bg-rose-50/55 dark:bg-rose-950/25'} font-semibold text-rose-700 dark:text-rose-400`
                                  : prevNet > 0
                                    ? 'font-semibold text-slate-900 dark:text-slate-100'
                                    : 'text-slate-400 dark:text-slate-600'
                              } ${cellRingClass(isCellActive('balance-sheet', idx, 4))}`}
                            >
                              {prevNet !== 0 ? formatMoney(prevNet, ccy) : '—'}
                            </td>

                            <td
                              data-sheet-cell={`balance-sheet:${idx}:5`}
                              onClick={() => onSelectCell('balance-sheet', idx, 5)}
                              className={`px-2 ${cellPadY} text-left text-xs border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b border-b-slate-200 dark:border-b-slate-800 cursor-cell whitespace-nowrap ${prevCommentColor} ${cellRingClass(
                                isCellActive('balance-sheet', idx, 5)
                              )}`}
                            >
                              {prevComment.label}
                            </td>
                          </>
                        );
                      })()}
                    </>
                  )}

                  {/* G–I: This Month */}
                  {showTxnGroup && (
                    <>
                      <td
                        data-sheet-cell={`balance-sheet:${idx}:6`}
                        onClick={() => onSelectCell('balance-sheet', idx, 6)}
                        className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${cellRingClass(
                          isCellActive('balance-sheet', idx, 6)
                        )}`}
                      >
                        {row.thisMonth.contributionAmount > 0 ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatMoney(row.thisMonth.contributionAmount, ccy)}
                          </span>
                        ) : row.contributionPendingAmount > 0 ? (
                          <span className="text-amber-700 dark:text-amber-400">
                            {formatMoney(row.contributionPendingAmount, ccy)}{' '}
                            <span className="text-xs font-sans">{t('sheetPendingShort')}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-600">—</span>
                        )}
                      </td>

                      <td
                        data-sheet-cell={`balance-sheet:${idx}:7`}
                        onClick={() => onSelectCell('balance-sheet', idx, 7)}
                        className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${
                          isRowMarked ? '' : 'bg-emerald-50/25 dark:bg-emerald-950/15'
                        } ${
                          row.thisMonth.repaidAmount > 0
                            ? 'font-bold text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-600'
                        } ${cellRingClass(isCellActive('balance-sheet', idx, 7))}`}
                      >
                        {row.thisMonth.repaidAmount > 0
                          ? formatMoney(row.thisMonth.repaidAmount, ccy)
                          : '—'}
                      </td>

                      <td
                        data-sheet-cell={`balance-sheet:${idx}:8`}
                        onClick={() => onSelectCell('balance-sheet', idx, 8)}
                        className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r-2 border-r-slate-300 dark:border-r-slate-600 border-b border-b-slate-200 dark:border-b-slate-800 cursor-cell whitespace-nowrap ${
                          row.thisMonth.qardHasanAmount > 0
                            ? 'font-semibold text-amber-700 dark:text-amber-400'
                            : 'text-slate-400 dark:text-slate-600'
                        } ${cellRingClass(isCellActive('balance-sheet', idx, 8))}`}
                      >
                        {row.thisMonth.qardHasanAmount > 0
                          ? `+${formatMoney(row.thisMonth.qardHasanAmount, ccy)}`
                          : '—'}
                      </td>
                    </>
                  )}

                  {/* J: Closing — Savings */}
                  <td
                    data-sheet-cell={`balance-sheet:${idx}:9`}
                    onClick={() => onSelectCell('balance-sheet', idx, 9)}
                    className={`px-2 ${cellPadY} text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${cellRingClass(
                      isCellActive('balance-sheet', idx, 9)
                    )}`}
                  >
                    {formatMoney(row.thisMonthSummary.contributionAmount, ccy)}
                  </td>

                  {/* K: Closing — Due Qard */}
                  <td
                    data-sheet-cell={`balance-sheet:${idx}:10`}
                    onClick={() => onSelectCell('balance-sheet', idx, 10)}
                    className={`px-2 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${
                      row.thisMonthSummary.dueHasanaAmount > 0
                        ? 'font-semibold text-amber-700 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-600'
                    } ${cellRingClass(isCellActive('balance-sheet', idx, 10))}`}
                  >
                    {row.thisMonthSummary.dueHasanaAmount > 0
                      ? formatMoney(row.thisMonthSummary.dueHasanaAmount, ccy)
                      : '—'}
                  </td>

                  {/* L: Closing — Net Amanah & M: Closing — Comment */}
                  {(() => {
                    const closeNet = getClosingNetAmanah(row);
                    const closeComment = getClosingCommentMeta(row);
                    const closeCommentColor =
                      closeComment.tone === 'emerald'
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : closeComment.tone === 'amber'
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : 'text-rose-700 dark:text-rose-400 font-semibold';
                    return (
                      <>
                        <td
                          data-sheet-cell={`balance-sheet:${idx}:11`}
                          onClick={() => onSelectCell('balance-sheet', idx, 11)}
                          className={`px-2 ${cellPadY} text-right font-mono tabular-nums font-bold border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${
                            isRowMarked
                              ? ''
                              : closeNet < 0
                                ? 'bg-rose-50/60 dark:bg-rose-950/30'
                                : 'bg-sky-50/25 dark:bg-sky-950/15'
                          } ${
                            closeNet < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-sky-900 dark:text-sky-200'
                          } ${cellRingClass(isCellActive('balance-sheet', idx, 11))}`}
                        >
                          {formatMoney(closeNet, ccy)}
                        </td>

                        <td
                          data-sheet-cell={`balance-sheet:${idx}:12`}
                          onClick={() => onSelectCell('balance-sheet', idx, 12)}
                          className={`px-2 ${cellPadY} text-left text-xs border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${closeCommentColor} ${cellRingClass(
                            isCellActive('balance-sheet', idx, 12)
                          )}`}
                        >
                          {closeComment.label}
                        </td>
                      </>
                    );
                  })()}
                </tr>
              );
            })
          )}
        </tbody>

        {/* Pinned Cooperative Totals Footer */}
        <tfoot className="sticky bottom-0 z-40 shadow-[0_-4px_12px_-4px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.4)]">
          <tr className="bg-[#eef3f8] dark:bg-slate-900 font-bold text-slate-900 dark:text-slate-50">
            <td
              onClick={() => onSelectCell('balance-sheet', -1, 0)}
              className="w-[40px] min-w-[40px] py-2.5 text-center font-mono text-xs border-r border-t-2 border-slate-400 dark:border-slate-600 bg-emerald-700 text-white sticky left-0 z-50 cursor-pointer"
            >
              Σ
            </td>
            <td
              colSpan={showMemberNameCol ? 3 : 2}
              data-sheet-cell="balance-sheet:-1:0"
              onClick={() => onSelectCell('balance-sheet', -1, 0)}
              className={`px-2 py-2.5 border-r-2 border-r-slate-300 dark:border-r-slate-600 border-t-2 border-t-slate-400 dark:border-t-slate-600 bg-[#eef3f8] dark:bg-slate-900 cursor-cell whitespace-nowrap ${
                freezeIdentityCols
                  ? 'md:sticky md:left-[40px] md:z-50 md:shadow-[4px_0_10px_-4px_rgba(15,23,42,0.08)] dark:md:shadow-[4px_0_10px_-4px_rgba(0,0,0,0.45)]'
                  : ''
              } ${cellRingClass(isCellActive('balance-sheet', -1, 0))}`}
            >
              {hasActiveFilter
                ? t('sheetTotalsAll', { count: rows.length })
                : t('totalsLabel', { count: rows.length })}
            </td>
            {showPrevGroup && (
              <>
                <td
                  data-sheet-cell="balance-sheet:-1:2"
                  onClick={() => onSelectCell('balance-sheet', -1, 2)}
                  className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 2)
                  )}`}
                >
                  {formatMoney(sheet.previousMonthSummary.contributionAmount, ccy)}
                </td>
                <td
                  data-sheet-cell="balance-sheet:-1:3"
                  onClick={() => onSelectCell('balance-sheet', -1, 3)}
                  className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 text-amber-800 dark:text-amber-300 border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 3)
                  )}`}
                >
                  {formatMoney(sheet.previousMonthSummary.dueHasanaAmount, ccy)}
                </td>
                <td
                  data-sheet-cell="balance-sheet:-1:4"
                  onClick={() => onSelectCell('balance-sheet', -1, 4)}
                  className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 ${
                    prevNetTotal < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  } border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 4)
                  )}`}
                >
                  {formatMoney(prevNetTotal, ccy)}
                </td>
                <td
                  data-sheet-cell="balance-sheet:-1:5"
                  onClick={() => onSelectCell('balance-sheet', -1, 5)}
                  className={`px-2 py-2.5 text-left text-xs font-medium bg-[#eef3f8] dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-r-2 border-r-slate-300 dark:border-r-slate-600 border-t-2 border-t-slate-400/80 dark:border-t-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 5)
                  )}`}
                >
                  {filterCounts.prevDueCount > 0
                    ? t('commentTotalsWithDue', { count: filterCounts.prevDueCount })
                    : t('commentTotalsAllClear')}
                </td>
              </>
            )}
            {showTxnGroup && (
              <>
                <td
                  data-sheet-cell="balance-sheet:-1:6"
                  onClick={() => onSelectCell('balance-sheet', -1, 6)}
                  className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 6)
                  )}`}
                >
                  +{formatMoney(sheet.thisMonthOnly.contributionAmount, ccy)}
                </td>
                <td
                  data-sheet-cell="balance-sheet:-1:7"
                  onClick={() => onSelectCell('balance-sheet', -1, 7)}
                  className={`px-2 py-2.5 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300 bg-[#e2f5ec] dark:bg-[#0a291f] border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 7)
                  )}`}
                >
                  {formatMoney(sheet.thisMonthRepaidAmount, ccy)}
                </td>
                <td
                  data-sheet-cell="balance-sheet:-1:8"
                  onClick={() => onSelectCell('balance-sheet', -1, 8)}
                  className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 text-amber-800 dark:text-amber-300 border-r-2 border-r-slate-300 dark:border-r-slate-600 border-t-2 border-t-slate-400/80 dark:border-t-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                    isCellActive('balance-sheet', -1, 8)
                  )}`}
                >
                  {sheet.thisMonthOnly.qardHasanAmount > 0
                    ? `+${formatMoney(sheet.thisMonthOnly.qardHasanAmount, ccy)}`
                    : '—'}
                </td>
              </>
            )}
            <td
              data-sheet-cell="balance-sheet:-1:9"
              onClick={() => onSelectCell('balance-sheet', -1, 9)}
              className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                isCellActive('balance-sheet', -1, 9)
              )}`}
            >
              {formatMoney(sheet.thisMonthSummary.contributionAmount, ccy)}
            </td>
            <td
              data-sheet-cell="balance-sheet:-1:10"
              onClick={() => onSelectCell('balance-sheet', -1, 10)}
              className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#eef3f8] dark:bg-slate-900 text-amber-800 dark:text-amber-300 border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                isCellActive('balance-sheet', -1, 10)
              )}`}
            >
              {formatMoney(sheet.thisMonthSummary.dueHasanaAmount, ccy)}
            </td>
            <td
              data-sheet-cell="balance-sheet:-1:11"
              onClick={() => onSelectCell('balance-sheet', -1, 11)}
              className={`px-2 py-2.5 text-right font-mono tabular-nums bg-[#e5f3fb] dark:bg-[#082233] ${
                closingNetTotal < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-sky-900 dark:text-sky-200'
              } border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                isCellActive('balance-sheet', -1, 11)
              )}`}
            >
              {formatMoney(closingNetTotal, ccy)}
            </td>
            <td
              data-sheet-cell="balance-sheet:-1:12"
              onClick={() => onSelectCell('balance-sheet', -1, 12)}
              className={`px-2 py-2.5 font-mono tabular-nums text-xs bg-[#eef3f8] dark:bg-slate-900 text-emerald-800 dark:text-emerald-300 border-r border-t-2 border-slate-400/80 dark:border-slate-600 cursor-cell whitespace-nowrap ${cellRingClass(
                isCellActive('balance-sheet', -1, 12)
              )}`}
            >
              {filterCounts.paid}/{rows.length} ({collectionRatePct}%)
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
