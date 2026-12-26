'use client';

import type {
  CommitteeKey,
} from '../../../types/cooperative.ts';
import {
  getDhakaTodayYmd,
} from '../../../utils/format.ts';

export function addOneYearMinusOneDayClient(startYmd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startYmd)) return startYmd;
  const [yStr, mStr, dStr] = startYmd.split('-');
  const y = Number(yStr) || 2026;
  const m = (Number(mStr) || 1) - 1;
  const d = Number(dStr) || 1;
  const targetMonthTotal = m + 12;
  const targetYear = y + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const anniversary = new Date(Date.UTC(targetYear, targetMonth, Math.min(d, daysInTargetMonth)));
  const endObj = new Date(anniversary.getTime() - 24 * 60 * 60 * 1000);
  return endObj.toISOString().slice(0, 10);
}

export function addOneDayClient(ymd: string): string {
  const ms = Date.parse(`${ymd}T00:00:00Z`);
  if (!Number.isFinite(ms)) return getDhakaTodayYmd();
  return new Date(ms + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

export function MemberSeatAvatar({ name, photoUrl }: { name: string; photoUrl?: string }) {
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
      />
    );
  }
  return (
    <span className="w-9 h-9 rounded-full bg-emerald-100/90 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center shrink-0">
      {getInitials(name)}
    </span>
  );
}

export const COMMITTEE_KEYS: readonly CommitteeKey[] = ['shura', 'accounts', 'bank_holders'];

