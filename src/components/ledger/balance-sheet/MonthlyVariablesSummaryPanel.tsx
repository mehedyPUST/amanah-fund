'use client';

import type { KeyboardEvent, RefObject } from 'react';
import { useTranslations } from 'next-intl';
import {
  SUMMARY_COL_LETTERS,
  type SelectedCell,
  type VariableSummaryRow,
  type WorkbookTab,
} from './helpers.tsx';

export interface MonthlyVariablesSummaryPanelProps {
  gridContainerRef: RefObject<HTMLDivElement | null>;
  isFullScreen: boolean;
  selectedCell: SelectedCell | null;
  prevMonthLabel: string;
  shortMonthLabel: string;
  rows: VariableSummaryRow[];
  cellPadY: string;
  onGridKeyDown: (e: KeyboardEvent<HTMLDivElement>) => void;
  onSelectCell: (tab: WorkbookTab, row: number, col: number) => void;
  isCellActive: (tab: WorkbookTab, row: number, col: number) => boolean;
  getCellRingClass: (active: boolean) => string;
}

export function MonthlyVariablesSummaryPanel({
  gridContainerRef,
  isFullScreen,
  selectedCell,
  prevMonthLabel,
  shortMonthLabel,
  rows,
  cellPadY,
  onGridKeyDown,
  onSelectCell,
  isCellActive,
  getCellRingClass,
}: MonthlyVariablesSummaryPanelProps) {
  const t = useTranslations('BalanceSheet');

  return (
    <div
      ref={gridContainerRef}
      tabIndex={0}
      onKeyDown={onGridKeyDown}
      className={`overflow-auto ${isFullScreen ? 'flex-1 min-h-0' : 'max-h-[68vh]'} focus:outline-none`}
    >
      <table className="w-full border-collapse text-xs select-none">
        <thead className="sticky top-0 z-40">
          <tr className="bg-[#f8f9fa] dark:bg-slate-900 text-xs font-mono text-slate-500 dark:text-slate-400">
            <th className="w-[40px] min-w-[40px] h-6 border-r border-b border-slate-200 dark:border-slate-700 bg-[#eef1f5] dark:bg-slate-800 sticky left-0 z-50" />
            {SUMMARY_COL_LETTERS.map((letter, colIdx) => {
              const colActive = Boolean(
                selectedCell &&
                  selectedCell.tab === 'variables-summary' &&
                  selectedCell.col === colIdx
              );
              return (
                <th
                  key={letter}
                  className={`h-6 px-2 text-center font-semibold border-r border-b border-slate-200 dark:border-slate-700 ${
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
          <tr className="text-xs font-semibold">
            <th className="w-[40px] min-w-[40px] py-2 text-center font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 border-r border-b-2 border-slate-300 dark:border-slate-700 bg-[#e2e8f0] dark:bg-slate-800 sticky left-0 z-50">
              1
            </th>
            <th className="min-w-[130px] px-2.5 py-2 text-left border-r border-b-2 border-indigo-300 dark:border-indigo-800 bg-[#e0e7ff] dark:bg-[#1e1b4b] text-indigo-950 dark:text-indigo-100 whitespace-nowrap">
              {t('summaryColGroup')}
            </th>
            <th className="min-w-[200px] px-2.5 py-2 text-left border-r border-b-2 border-sky-300 dark:border-sky-800 bg-[#e0f2fe] dark:bg-[#0c2d48] text-sky-950 dark:text-sky-100 whitespace-nowrap">
              {t('summaryColVariable')}
            </th>
            <th className="min-w-[180px] px-2.5 py-2 text-left border-r border-b-2 border-violet-300 dark:border-violet-800 bg-[#ede9fe] dark:bg-[#2e1065] text-violet-950 dark:text-violet-100 whitespace-nowrap">
              {t('summaryColFormula')}
            </th>
            <th className="min-w-[110px] px-2.5 py-2 text-right border-r border-b-2 border-amber-300 dark:border-amber-800 bg-[#fef3c7] dark:bg-[#451a03] text-amber-950 dark:text-amber-100 whitespace-nowrap">
              {t('summaryColPrev', { month: prevMonthLabel })}
            </th>
            <th className="min-w-[120px] px-2.5 py-2 text-right border-r border-b-2 border-emerald-300 dark:border-emerald-800 bg-[#d1fae5] dark:bg-[#064e3b] text-emerald-950 dark:text-emerald-100 whitespace-nowrap">
              {t('summaryColCurr', { month: shortMonthLabel })}
            </th>
            <th className="min-w-[120px] px-2.5 py-2 text-right border-r border-b-2 border-cyan-300 dark:border-cyan-800 bg-[#cffafe] dark:bg-[#083344] text-cyan-950 dark:text-cyan-100 whitespace-nowrap">
              {t('summaryColClosing')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={7}
                className="py-12 px-4 text-center text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-950"
              >
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t('summaryNoMatch')}
                </p>
                <p className="text-xs mt-1">{t('summaryNoMatchDesc')}</p>
              </td>
            </tr>
          ) : (
            rows.map((item, idx) => {
              const prevGroup = idx > 0 ? rows[idx - 1].group : item.group;
              const isNewGroup = idx > 0 && item.group !== prevGroup;
              const rowActive = Boolean(
                selectedCell &&
                  selectedCell.tab === 'variables-summary' &&
                  selectedCell.row === idx
              );
              const highlightColor =
                item.highlight === 'emerald'
                  ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                  : item.highlight === 'amber'
                    ? 'text-amber-700 dark:text-amber-400 font-bold'
                    : item.highlight === 'rose'
                      ? 'text-rose-700 dark:text-rose-400 font-bold'
                      : 'text-slate-900 dark:text-slate-100 font-semibold';

              return (
                <tr
                  key={item.id}
                  className={`${
                    idx % 2 === 1
                      ? 'bg-sky-50/80 dark:bg-slate-900/85'
                      : 'bg-white dark:bg-slate-950'
                  } ${
                    isNewGroup ? 'border-t-2 border-t-slate-300/80 dark:border-t-slate-700' : ''
                  } hover:bg-emerald-50/50 dark:hover:bg-emerald-950/25 transition-colors`}
                >
                  <td
                    onClick={() => onSelectCell('variables-summary', idx, 0)}
                    className={`w-[40px] min-w-[40px] ${cellPadY} text-center font-mono text-xs border-r border-b border-slate-200 dark:border-slate-800 sticky left-0 z-20 cursor-pointer ${
                      rowActive
                        ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-900 dark:text-emerald-200 font-bold'
                        : idx % 2 === 1
                          ? 'bg-[#e8f1fb] dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          : 'bg-[#f8f9fa] dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {idx + 2}
                  </td>
                  <td
                    data-sheet-cell={`variables-summary:${idx}:0`}
                    onClick={() => onSelectCell('variables-summary', idx, 0)}
                    className={`px-3 ${cellPadY} text-xs font-semibold text-slate-600 dark:text-slate-400 border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${getCellRingClass(
                      isCellActive('variables-summary', idx, 0)
                    )}`}
                  >
                    {isNewGroup || idx === 0 ? item.group : ''}
                  </td>
                  <td
                    data-sheet-cell={`variables-summary:${idx}:1`}
                    onClick={() => onSelectCell('variables-summary', idx, 1)}
                    className={`px-3 ${cellPadY} font-medium text-slate-900 dark:text-slate-100 border-r border-b border-slate-200 dark:border-slate-800 cursor-cell ${getCellRingClass(
                      isCellActive('variables-summary', idx, 1)
                    )}`}
                  >
                    {item.variable}
                  </td>
                  <td
                    data-sheet-cell={`variables-summary:${idx}:2`}
                    onClick={() => onSelectCell('variables-summary', idx, 2)}
                    className={`px-3 ${cellPadY} font-mono text-xs text-slate-500 dark:text-slate-400 border-r border-b border-slate-200 dark:border-slate-800 cursor-cell ${getCellRingClass(
                      isCellActive('variables-summary', idx, 2)
                    )}`}
                  >
                    {item.basis}
                  </td>
                  <td
                    data-sheet-cell={`variables-summary:${idx}:3`}
                    onClick={() => onSelectCell('variables-summary', idx, 3)}
                    className={`px-3 ${cellPadY} text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${getCellRingClass(
                      isCellActive('variables-summary', idx, 3)
                    )}`}
                  >
                    {item.prevValue}
                  </td>
                  <td
                    data-sheet-cell={`variables-summary:${idx}:4`}
                    onClick={() => onSelectCell('variables-summary', idx, 4)}
                    className={`px-3 ${cellPadY} text-right font-mono tabular-nums bg-emerald-50/20 dark:bg-emerald-950/15 border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${highlightColor} ${getCellRingClass(
                      isCellActive('variables-summary', idx, 4)
                    )}`}
                  >
                    {item.currValue}
                  </td>
                  <td
                    data-sheet-cell={`variables-summary:${idx}:5`}
                    onClick={() => onSelectCell('variables-summary', idx, 5)}
                    className={`px-3 ${cellPadY} text-right font-mono tabular-nums border-r border-b border-slate-200 dark:border-slate-800 cursor-cell whitespace-nowrap ${highlightColor} ${getCellRingClass(
                      isCellActive('variables-summary', idx, 5)
                    )}`}
                  >
                    {item.closingValue}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
