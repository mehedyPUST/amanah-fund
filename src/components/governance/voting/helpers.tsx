'use client';

import {
  useEffect,
  useState,
} from 'react';
import {
  useTranslations,
} from 'next-intl';
import type {
  DecisionPoll,
  FundConfig,
  HalalProject,
  LoanRequest,
  PublicUser,
} from '../../../types/cooperative.ts';

export interface VotingViewProps {
  loans: LoanRequest[];
  projects: HalalProject[];
  polls?: DecisionPoll[];
  availableLiquidity?: number;
  config: FundConfig | null;
  user: PublicUser;
  loading: boolean;
  isCommitteeStaff?: boolean;
  isShuraMember?: boolean;
  onRefresh: () => Promise<void>;
  onViewMemberProfile?: (userId: string) => void;
}

export type CategoryFilter = 'all' | 'loans' | 'polls' | 'investments';
export type StatusView = 'active' | 'needs_vote' | 'completed';

interface CountdownProps {
  deadlineIso?: string;
}

/** Isolated timer component so second-by-second ticks never re-render the full ballot desk. */
export function VoteDeadlineCountdown({ deadlineIso }: CountdownProps) {
  const t = useTranslations('Voting');
  const [tick, setTick] = useState<number>(0);

  useEffect(() => {
    if (!deadlineIso) return undefined;
    const targetMs = new Date(deadlineIso).getTime();
    if (!Number.isFinite(targetMs)) return undefined;
    setTick(Date.now());
    if (targetMs <= Date.now()) return undefined;
    const id = window.setInterval(() => {
      const now = Date.now();
      setTick(now);
      if (now >= targetMs) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadlineIso]);

  if (!deadlineIso) return <>{t('noDeadline')}</>;
  if (!tick) return <>{t('loading')}</>;
  const ms = new Date(deadlineIso).getTime() - tick;
  if (ms <= 0) return <>{t('deadlinePassed')}</>;
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (d > 0) return <>{t('countdownDHMS', { d, h, m, s })}</>;
  if (h > 0) return <>{t('countdownHMS', { h, m, s })}</>;
  return <>{t('countdownMS', { m, s })}</>;
}

export const SURFACE_CARD =
  'amanah-card-slate backdrop-blur-xl border ring-1 ring-inset ring-white/75 dark:ring-white/[0.04] rounded-2xl transition-all duration-200';
export const INPUT_BASE =
  'w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 text-[13px] rounded-xl border border-slate-200 dark:border-[#163948] bg-white dark:bg-[#01131B] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600/60 transition-colors';

