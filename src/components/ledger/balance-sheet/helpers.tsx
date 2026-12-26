'use client';

import {
  useState,
} from 'react';
import type {
  FundConfig,
  FundSourcePoolsSummary,
  MonthlyLiquidityPlanSummary,
  MonthlySheetMemberRow,
  PublicUser,
} from '../../../types/cooperative.ts';
import {
  getDhakaCurrentYearMonth,
} from '../../../utils/format.ts';
import type {
  WorkspaceSessionInfo,
} from '../../../utils/googleWorkspace.ts';

export interface BalanceSheetViewProps {
  user: PublicUser | null;
  isCommitteeStaff?: boolean;
  config: FundConfig | null;
  fundSources?: FundSourcePoolsSummary | null;
  monthlyLiquidityPlan?: MonthlyLiquidityPlanSummary | null;
  onViewMemberProfile?: (userId: string) => void;
  workspace?: WorkspaceSessionInfo;
  connectingGoogle?: boolean;
  googleAuthError?: string | null;
  onClearGoogleAuthError?: () => void;
  onConnectGoogle?: () => Promise<void>;
  onDisconnectGoogle?: () => Promise<void>;
  onConfigUpdated?: () => Promise<void>;
}

export type WorkbookTab = 'balance-sheet' | 'variables-summary';
export type SortField =
  | 'serialNo'
  | 'name'
  | 'memberCode'
  | 'prevContrib'
  | 'prevDue'
  | 'prevNet'
  | 'prevComment'
  | 'currContrib'
  | 'currInst'
  | 'currQard'
  | 'closingContrib'
  | 'closingDue'
  | 'closingNet'
  | 'status';
export type SortDirection = 'asc' | 'desc';

export interface SelectedCell {
  tab: WorkbookTab;
  row: number; // 0-based index in data rows; -1 for totals row; -2 for filtered subtotal
  col: number; // 0-based column index (A=0, B=1, ..., M=12)
}

export interface VariableSummaryRow {
  id: string;
  group: string;
  variable: string;
  basis: string;
  prevValue: string;
  currValue: string;
  closingValue: string;
  formula: string;
  highlight?: 'emerald' | 'amber' | 'rose' | 'neutral';
}

export const SHEET_COL_LETTERS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
] as const;

export const SUMMARY_COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export function getCurrentMonthKey(): string {
  return getDhakaCurrentYearMonth().monthKey;
}

export function shiftMonthKey(ym: string, deltaMonths: number): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return getCurrentMonthKey();
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const shifted = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLong(ym: string, localeTag = 'en-US'): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat(localeTag, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatMonthShort(ym: string, localeTag = 'en-US'): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat(localeTag, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function statusSortRank(status: MonthlySheetMemberRow['contributionStatus']): number {
  switch (status) {
    case 'paid':
      return 0;
    case 'partial':
      return 1;
    case 'pending':
      return 2;
    default:
      return 3;
  }
}

export function SheetMemberAvatar({
  name,
  photoUrl,
  size = 'sm',
}: {
  name: string;
  photoUrl?: string;
  size?: 'sm' | 'md';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const dims = size === 'md' ? 'w-8 h-8 text-xs' : 'w-6 h-6 text-[11px]';

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={`${name} photo`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dims} rounded-full object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300 font-semibold flex items-center justify-center shrink-0 select-none`}
    >
      {initials || 'M'}
    </div>
  );
}

