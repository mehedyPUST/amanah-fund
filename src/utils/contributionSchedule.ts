import type { FundConfig, MonthlyContributionRateEntry } from '../types/coop.ts';
import { getDhakaCurrentYearMonth } from './format.ts';
import { resolveProjectStartMonth } from './projectDates.ts';

export function isValidYearMonth(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}$/.test(trimmed)) return false;
  const month = Number(trimmed.slice(5, 7));
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

export function getUtcYearMonth(referenceDate: Date = new Date()): string {
  return `${referenceDate.getUTCFullYear()}-${String(referenceDate.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function shiftYearMonth(ym: string, deltaMonths: number): string {
  if (!isValidYearMonth(ym)) return getDhakaCurrentYearMonth().monthKey;
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Sanitizes, deduplicates (keeping latest entry per YYYY-MM), and sorts
 * a monthly contribution schedule ascending by effectiveFromMonth.
 */
export function normalizeContributionScheduleEntries(
  entries: MonthlyContributionRateEntry[] | undefined | null
): MonthlyContributionRateEntry[] {
  if (!Array.isArray(entries) || entries.length === 0) return [];
  const byMonth = new Map<string, MonthlyContributionRateEntry>();
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    if (!isValidYearMonth(raw.effectiveFromMonth)) continue;
    const amount = Number(raw.amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const ym = raw.effectiveFromMonth.trim();
    byMonth.set(ym, {
      effectiveFromMonth: ym,
      amount: Math.round(amount * 100) / 100,
      ...(typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? { updatedAt: raw.updatedAt.trim() }
        : {}),
      ...(typeof raw.updatedBy === 'string' && raw.updatedBy.trim()
        ? { updatedBy: raw.updatedBy.trim() }
        : {}),
      ...(typeof raw.note === 'string' && raw.note.trim() ? { note: raw.note.trim() } : {}),
    });
  }
  return Array.from(byMonth.values()).sort((a, b) =>
    a.effectiveFromMonth.localeCompare(b.effectiveFromMonth)
  );
}

/**
 * Resolves the monthly contribution target in effect for a specific billing month (YYYY-MM).
 * Historical months strictly before a rate change keep their earlier rate so past months
 * never retroactively incur dues when the monthly rate increases.
 */
export function resolveMonthlyContributionTarget(
  config?:
    | Pick<FundConfig, 'monthlyContributionAmount' | 'monthlyContributionSchedule'>
    | null,
  billingMonth?: string,
  referenceDate: Date = new Date()
): number {
  const fallbackAmount =
    config &&
    Number.isFinite(Number(config.monthlyContributionAmount)) &&
    Number(config.monthlyContributionAmount) > 0
      ? Number(config.monthlyContributionAmount)
      : 3000;

  const schedule = normalizeContributionScheduleEntries(config?.monthlyContributionSchedule);
  if (schedule.length === 0) {
    return fallbackAmount;
  }

  const targetYm = isValidYearMonth(billingMonth)
    ? billingMonth.trim()
    : getDhakaCurrentYearMonth(referenceDate).monthKey;

  let resolved: number | null = null;
  for (const entry of schedule) {
    if (entry.effectiveFromMonth <= targetYm) {
      resolved = entry.amount;
    } else {
      break;
    }
  }

  if (resolved !== null) {
    return resolved;
  }

  // If targetYm precedes the earliest scheduled milestone, keep the earliest recorded rate
  // (or fallbackAmount if the only entry is in the future relative to current fallback).
  return schedule[0]?.amount ?? fallbackAmount;
}

/**
 * Returns the latest active rate change entry on or before targetYm (or earliest entry).
 */
export function getActiveContributionScheduleEntry(
  config?:
    | Pick<
        FundConfig,
        | 'monthlyContributionAmount'
        | 'monthlyContributionEffectiveMonth'
        | 'monthlyContributionSchedule'
        | 'projectStartDate'
      >
    | null,
  referenceDate: Date = new Date()
): MonthlyContributionRateEntry | null {
  const schedule = normalizeContributionScheduleEntries(config?.monthlyContributionSchedule);
  if (schedule.length === 0) return null;
  const currentYm = getDhakaCurrentYearMonth(referenceDate).monthKey;
  let active = schedule[0];
  for (const entry of schedule) {
    if (entry.effectiveFromMonth <= currentYm) {
      active = entry;
    } else {
      break;
    }
  }
  return active;
}

/**
 * Applies a monthly contribution amount change starting from `effectiveFromMonth` (inclusive).
 * Automatically preserves the previous rate from the cooperative's start month (or earliest
 * contribution month) so historical months do NOT retroactively owe the difference.
 */
export function applyMonthlyContributionRateChange(
  config: FundConfig,
  input: {
    amount: number;
    effectiveFromMonth?: string;
    actorName?: string;
    earliestAnchorMonth?: string;
    referenceDate?: Date;
    note?: string;
  }
): {
  schedule: MonthlyContributionRateEntry[];
  activeAmount: number;
  effectiveFromMonth: string;
} {
  const referenceDate = input.referenceDate ?? new Date();
  const currentYm = getDhakaCurrentYearMonth(referenceDate).monthKey;
  const nextAmount = Math.round(Number(input.amount) * 100) / 100;
  const effectiveYm = isValidYearMonth(input.effectiveFromMonth)
    ? input.effectiveFromMonth.trim()
    : currentYm;

  const projectStartYm = resolveProjectStartMonth(config);
  const anchorCandidates = [projectStartYm];
  if (isValidYearMonth(input.earliestAnchorMonth)) {
    anchorCandidates.push(input.earliestAnchorMonth.trim());
  }
  const anchorYm = anchorCandidates.sort((a, b) => a.localeCompare(b))[0];

  const existingSchedule = normalizeContributionScheduleEntries(config.monthlyContributionSchedule);
  const prevFallbackAmount =
    Number.isFinite(Number(config.monthlyContributionAmount)) &&
    Number(config.monthlyContributionAmount) > 0
      ? Number(config.monthlyContributionAmount)
      : 3000;

  const nowIso = referenceDate.toISOString();
  const byMonth = new Map<string, MonthlyContributionRateEntry>();
  for (const entry of existingSchedule) {
    byMonth.set(entry.effectiveFromMonth, entry);
  }

  // Ensure the earlier rate is anchored at anchorYm if no entry exists at or before anchorYm
  // and the new change begins strictly after anchorYm.
  const hasEntryAtOrBeforeAnchor = Array.from(byMonth.keys()).some((ym) => ym <= anchorYm);
  if (!hasEntryAtOrBeforeAnchor && effectiveYm > anchorYm) {
    byMonth.set(anchorYm, {
      effectiveFromMonth: anchorYm,
      amount: prevFallbackAmount,
      updatedAt: config.updatedAt || nowIso,
      updatedBy: config.updatedBy || 'System',
      note: 'Historical base rate',
    });
  }

  const prevTargetAtEffective = resolveMonthlyContributionTarget(config, effectiveYm, referenceDate);
  const existingAtEffective = byMonth.get(effectiveYm);
  if (!existingAtEffective || existingAtEffective.amount !== nextAmount || input.note) {
    byMonth.set(effectiveYm, {
      effectiveFromMonth: effectiveYm,
      amount: nextAmount,
      updatedAt: nowIso,
      ...(input.actorName ? { updatedBy: input.actorName } : {}),
      ...(input.note ? { note: input.note.trim() } : {}),
    });
  } else if (prevTargetAtEffective !== nextAmount) {
    byMonth.set(effectiveYm, {
      effectiveFromMonth: effectiveYm,
      amount: nextAmount,
      updatedAt: nowIso,
      ...(input.actorName ? { updatedBy: input.actorName } : {}),
    });
  }

  const nextSchedule = Array.from(byMonth.values()).sort((a, b) =>
    a.effectiveFromMonth.localeCompare(b.effectiveFromMonth)
  );

  const activeAmount = resolveMonthlyContributionTarget(
    {
      monthlyContributionAmount: nextAmount,
      monthlyContributionSchedule: nextSchedule,
    },
    currentYm,
    referenceDate
  );

  return {
    schedule: nextSchedule,
    activeAmount,
    effectiveFromMonth: effectiveYm,
  };
}
