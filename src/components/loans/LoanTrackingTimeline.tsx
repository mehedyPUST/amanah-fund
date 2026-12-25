'use client';

import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  Check,
  Clock,
  FileCheck2,
  Landmark,
  ShieldCheck,
  Vote,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig, LoanRequest } from '../../types/cooperative.ts';
import {
  formatBillingMonth,
  formatMoney,
  formatShortDate,
} from '../../utils/format.ts';
import { StatusText } from '../layout/StatusText.tsx';

type StageState = 'done' | 'current' | 'warning' | 'error' | 'upcoming';

interface TimelineStage {
  id: string;
  label: string;
  shortLabel: string;
  detail: string;
  date?: string;
  state: StageState;
  Icon: typeof FileCheck2;
  progressPct?: number;
}

interface LoanTrackingTimelineProps {
  loan: LoanRequest;
  currency: FundConfig['currency'];
  isAdmin?: boolean;
  compact?: boolean;
  title?: string;
  headerAction?: ReactNode;
  footerAction?: ReactNode;
}

export function LoanTrackingTimeline({
  loan,
  currency,
  isAdmin = false,
  compact = false,
  title,
  headerAction,
  footerAction,
}: LoanTrackingTimelineProps) {
  const t = useTranslations('Loans.timeline');
  const displayId = loan.applicationId || loan.id;

  const activeRound = loan.shuraReviewRound || 1;
  const shuraRequired = Math.max(5, loan.shuraRequiredSignatures || 5);
  const shuraSigned =
    loan.shuraVotesCount ??
    (loan.shuraReviews || []).filter(
      (r) => r.decision === 'approve' && (r.round || 1) === activeRound
    ).length;

  const passedShura = [
    'pending_vote',
    'pending_accounts_decision',
    'deferred_next_month',
    'approved_pending_disbursement',
    'active',
    'repaid',
  ].includes(loan.status);

  const passedVote = [
    'pending_accounts_decision',
    'deferred_next_month',
    'approved_pending_disbursement',
    'active',
    'repaid',
  ].includes(loan.status);

  const passedDisburse = ['active', 'repaid'].includes(loan.status);

  const voteRevealed = Boolean(loan.voteResultRevealed);
  const approveCount =
    loan.approveCount ?? loan.votes.filter((v) => v.decision === 'approve').length;
  const castCount = loan.totalVotesCast ?? loan.votes.length;
  const totalVoters = Math.max(1, loan.totalEligibleVoters || 1);

  const totalInstallments = loan.installments?.length || loan.installmentMonths || 0;
  const paidInstallments = (loan.installments || []).filter((i) => i.status === 'paid').length;
  const overdueInstallments = (loan.installments || []).filter((i) => i.status === 'overdue').length;
  const nextUnpaidInst = (loan.installments || []).find((i) => i.status !== 'paid');
  const repaidPct =
    loan.amount > 0 ? Math.min(100, Math.round((loan.totalRepaid / loan.amount) * 100)) : 0;

  const rejectedAtShura =
    loan.status === 'shura_declined' ||
    (loan.status === 'rejected' && !loan.voteInitiatedAt && !loan.voteResultRevealed);
  const rejectedAtVote =
    loan.status === 'rejected' && Boolean(loan.voteInitiatedAt || loan.voteResultRevealed);

  // Stage 1: Application Submitted
  const stage1: TimelineStage = {
    id: 'submitted',
    label: t('stageSubmittedTitle'),
    shortLabel: t('stageSubmittedShort'),
    detail: t('stageSubmittedDetail', {
      amount: formatMoney(loan.amount, currency),
      months: loan.installmentMonths,
    }),
    date: loan.requestedAt ? formatShortDate(loan.requestedAt) : undefined,
    state: 'done',
    Icon: FileCheck2,
  };

  // Stage 2: Shura Review
  let shuraState: StageState = 'upcoming';
  let shuraDetail = t('waitingStage');
  let shuraPct: number | undefined;
  if (passedShura) {
    shuraState = 'done';
    shuraDetail = t('stageShuraDone', { count: Math.max(shuraSigned, shuraRequired), total: shuraRequired });
  } else if (loan.status === 'shura_declined') {
    shuraState = 'error';
    shuraDetail =
      loan.shuraDeclineSummary?.reason ||
      t('stageShuraDeclined');
  } else if (rejectedAtShura) {
    shuraState = 'error';
    shuraDetail = loan.adminReviewNote || t('stageRejected');
  } else if (loan.status === 'pending_shura_review' || loan.status === 'pending_manager_review') {
    shuraState = 'current';
    if (loan.status === 'pending_manager_review') {
      shuraDetail = t('stageManagerPending');
      shuraPct = 25;
    } else {
      shuraDetail =
        activeRound > 1
          ? t('stageShuraProgressRound', { round: activeRound, count: shuraSigned, total: shuraRequired })
          : t('stageShuraProgress', { count: shuraSigned, total: shuraRequired });
      shuraPct = Math.min(100, Math.round((shuraSigned / Math.max(1, shuraRequired)) * 100));
    }
  }
  const stage2: TimelineStage = {
    id: 'shura',
    label: t('stageShuraTitle'),
    shortLabel: t('stageShuraShort'),
    detail: shuraDetail,
    date: loan.shuraCompletedAt
      ? formatShortDate(loan.shuraCompletedAt)
      : loan.shuraDeclineSummary?.declinedAt
        ? formatShortDate(loan.shuraDeclineSummary.declinedAt)
        : undefined,
    state: shuraState,
    Icon: ShieldCheck,
    progressPct: shuraPct,
  };

  // Stage 3: Secret Ballot / Voting
  let voteState: StageState = 'upcoming';
  let voteDetail = t('waitingStage');
  let votePct: number | undefined;
  if (passedVote) {
    voteState = 'done';
    voteDetail = t('stageVoteDone', {
      approved: approveCount,
      required: loan.requiredApprovals,
    });
  } else if (rejectedAtVote) {
    voteState = 'error';
    voteDetail = t('stageVoteRejected');
  } else if (loan.status === 'pending_vote') {
    voteState = 'current';
    if (voteRevealed || isAdmin) {
      votePct = Math.min(100, Math.round((approveCount / Math.max(1, loan.requiredApprovals)) * 100));
      voteDetail = t('stageVoteRevealed', {
        approved: approveCount,
        required: loan.requiredApprovals,
      });
    } else {
      votePct = Math.min(100, Math.round((castCount / totalVoters) * 100));
      voteDetail = t('stageVoteOngoing', { cast: castCount, total: totalVoters });
    }
  }
  const stage3: TimelineStage = {
    id: 'vote',
    label: t('stageVoteTitle'),
    shortLabel: t('stageVoteShort'),
    detail: voteDetail,
    date: loan.voteResultRevealedAt
      ? formatShortDate(loan.voteResultRevealedAt)
      : loan.voteInitiatedAt
        ? formatShortDate(loan.voteInitiatedAt)
        : undefined,
    state: voteState,
    Icon: Vote,
    progressPct: votePct,
  };

  // Stage 4: Accounts & Disbursement
  let disburseState: StageState = 'upcoming';
  let disburseDetail = t('waitingStage');
  let disbursePct: number | undefined;
  if (passedDisburse) {
    disburseState = 'done';
    disburseDetail = loan.disbursementSignature?.transactionNumber
      ? t('stageDisburseDoneTx', { tx: loan.disbursementSignature.transactionNumber })
      : t('stageDisburseDone');
  } else if (loan.status === 'deferred_next_month') {
    disburseState = 'warning';
    disburseDetail = t('stageDeferred', {
      month: loan.deferredToMonth ? formatBillingMonth(loan.deferredToMonth) : '—',
    });
  } else if (loan.status === 'pending_accounts_decision') {
    disburseState = 'current';
    disburseDetail = t('stageAccountsDecision');
    disbursePct = 40;
  } else if (loan.status === 'approved_pending_disbursement') {
    disburseState = 'current';
    const p2pFunded = loan.p2pFundedAmount || 0;
    if (p2pFunded > 0 && loan.amount > 0) {
      disbursePct = Math.min(100, Math.round((p2pFunded / loan.amount) * 100));
      disburseDetail = t('stageDisburseP2pProgress', {
        funded: formatMoney(p2pFunded, currency),
        total: formatMoney(loan.amount, currency),
      });
    } else {
      disbursePct = 75;
      disburseDetail = t('stageReadyDisburse');
    }
  }
  const stage4: TimelineStage = {
    id: 'disburse',
    label: t('stageDisburseTitle'),
    shortLabel: t('stageDisburseShort'),
    detail: disburseDetail,
    date: loan.disbursedAt
      ? formatShortDate(loan.disbursedAt)
      : loan.deferredAt
        ? formatShortDate(loan.deferredAt)
        : undefined,
    state: disburseState,
    Icon: Banknote,
    progressPct: disbursePct,
  };

  // Stage 5: Active Repayment / Completed
  let repayState: StageState = 'upcoming';
  let repayDetail = t('stageRepayPending', { count: totalInstallments });
  let repayPct: number | undefined;
  if (loan.status === 'repaid') {
    repayState = 'done';
    repayDetail = t('stageRepaidDone', {
      total: formatMoney(loan.amount, currency),
    });
    repayPct = 100;
  } else if (loan.status === 'active') {
    repayState = overdueInstallments > 0 ? 'warning' : 'current';
    repayPct = repaidPct;
    repayDetail = nextUnpaidInst
      ? t('stageRepayActive', {
          paid: paidInstallments,
          total: totalInstallments,
          pct: repaidPct,
          due: formatShortDate(nextUnpaidInst.dueDate),
        })
      : t('stageRepayActiveNoDate', {
          paid: paidInstallments,
          total: totalInstallments,
          pct: repaidPct,
        });
  }
  const stage5: TimelineStage = {
    id: 'repay',
    label: t('stageRepayTitle'),
    shortLabel: t('stageRepayShort'),
    detail: repayDetail,
    date: loan.completedAt
      ? formatShortDate(loan.completedAt)
      : loan.status === 'active' && nextUnpaidInst
        ? formatShortDate(nextUnpaidInst.dueDate)
        : undefined,
    state: repayState,
    Icon: Landmark,
    progressPct: repayPct,
  };

  const stages: TimelineStage[] = [stage1, stage2, stage3, stage4, stage5];

  // Overall progress along the 5-node stepper (0..100%)
  const completedSegments = stages.reduce((acc, s, idx) => {
    if (idx === 0) return acc;
    if (s.state === 'done') return idx;
    if (s.state === 'current' || s.state === 'warning' || s.state === 'error') return idx - 0.15;
    return acc;
  }, 0);
  const railPct = Math.min(100, Math.max(0, Math.round((completedSegments / (stages.length - 1)) * 100)));

  const toneSurface =
    loan.status === 'active' || loan.status === 'repaid'
      ? 'amanah-card-emerald'
      : loan.status === 'rejected' || loan.status === 'shura_declined'
        ? 'border-rose-200/85 dark:border-rose-900/60 bg-rose-50/45 dark:bg-rose-950/20'
        : 'amanah-card-amber';

  const getNodeClasses = (state: StageState) => {
    switch (state) {
      case 'done':
        return 'bg-emerald-600 dark:bg-emerald-500 text-white border-emerald-600 dark:border-emerald-500 shadow-xs shadow-emerald-600/25';
      case 'current':
        return 'bg-white dark:bg-[#02232D] text-teal-700 dark:text-[#00ED64] border-teal-500 dark:border-[#00ED64] ring-4 ring-teal-500/15 dark:ring-[#00ED64]/15';
      case 'warning':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 border-amber-500 ring-4 ring-amber-500/15';
      case 'error':
        return 'bg-rose-600 text-white border-rose-600 ring-4 ring-rose-500/15';
      default:
        return 'bg-slate-100 dark:bg-[#042331] text-slate-400 dark:text-slate-500 border-slate-200 dark:border-[#163948]';
    }
  };

  const renderNodeIcon = (stage: TimelineStage, sizeClass: string) => {
    if (stage.state === 'done') return <Check className={sizeClass} strokeWidth={2.5} aria-hidden="true" />;
    if (stage.state === 'error') return <X className={sizeClass} strokeWidth={2.5} aria-hidden="true" />;
    if (stage.state === 'warning') return <AlertTriangle className={sizeClass} strokeWidth={2.2} aria-hidden="true" />;
    if (stage.state === 'current') {
      const Icon = stage.Icon;
      return <Icon className={sizeClass} strokeWidth={2} aria-hidden="true" />;
    }
    const Icon = stage.Icon;
    return <Icon className={sizeClass} strokeWidth={1.75} aria-hidden="true" />;
  };

  return (
    <div
      className={`border rounded-2xl ${
        compact
          ? 'border-slate-200/85 dark:border-[#123342]/90 bg-slate-50/75 dark:bg-[#01141C]/65 p-3.5 sm:p-4'
          : `${toneSurface} backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/[0.06] p-4 sm:p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.08)] dark:shadow-[0_12px_30px_-14px_rgba(0,0,0,0.48)]`
      } space-y-4`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
              {loan.status === 'active' || loan.status === 'repaid' ? (
                <Landmark className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00ED64] shrink-0" aria-hidden="true" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span>{title || t('heading')}</span>
            </span>
            <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-300">
              {displayId}
            </span>
            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
              {formatMoney(loan.amount, currency)}
            </span>
          </div>
          {!compact && (
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
              {t('subMeta', {
                months: loan.installmentMonths,
                installment: formatMoney(loan.monthlyInstallment, currency),
              })}
              {loan.purpose ? ` · ${loan.purpose}` : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <StatusText status={loan.status} />
          {headerAction}
        </div>
      </div>

      {/* Desktop horizontal 5-step tracking timeline */}
      <div className="hidden md:block">
        <div className="relative">
          {/* Background rail */}
          <div
            aria-hidden="true"
            className="absolute top-[18px] left-[10%] right-[10%] h-[3px] rounded-full bg-slate-200 dark:bg-[#123342]"
          />
          {/* Filled progress rail */}
          <motion.div
            aria-hidden="true"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="absolute top-[18px] left-[10%] h-[3px] rounded-full bg-emerald-600 dark:bg-[#00ED64]"
            style={{ width: `${railPct * 0.8}%`, originX: 0 }}
          />

          <ol className="relative grid grid-cols-5 gap-2">
            {stages.map((stage) => (
              <li key={stage.id} className="flex flex-col items-center text-center px-1">
                <div
                  className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition-colors shrink-0 ${getNodeClasses(
                    stage.state
                  )}`}
                >
                  {renderNodeIcon(stage, 'w-4 h-4')}
                </div>

                <div
                  className={`mt-2.5 text-xs font-semibold leading-snug ${
                    stage.state === 'done'
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : stage.state === 'current'
                        ? 'text-slate-900 dark:text-white'
                        : stage.state === 'error'
                          ? 'text-rose-700 dark:text-rose-300'
                          : stage.state === 'warning'
                            ? 'text-amber-800 dark:text-amber-300'
                            : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {compact ? stage.shortLabel : stage.label}
                </div>

                {stage.date && (
                  <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <CalendarClock className="w-2.5 h-2.5 shrink-0 opacity-75" aria-hidden="true" />
                    <span>{stage.date}</span>
                  </div>
                )}

                <p className="mt-1 text-[11px] leading-snug text-slate-600 dark:text-slate-400 line-clamp-2">
                  {stage.detail}
                </p>

                {typeof stage.progressPct === 'number' &&
                  (stage.state === 'current' || stage.state === 'warning') && (
                    <div className="mt-1.5 w-full max-w-[110px] h-1.5 rounded-full bg-slate-200 dark:bg-[#123342] overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full rounded-full ${
                          stage.state === 'warning'
                            ? 'bg-amber-500'
                            : loan.status === 'active'
                              ? 'bg-emerald-600 dark:bg-[#00ED64]'
                              : 'bg-teal-600 dark:bg-teal-400'
                        }`}
                        style={{ width: `${stage.progressPct}%`, originX: 0 }}
                      />
                    </div>
                  )}
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Mobile vertical connected tracking timeline */}
      <ol className="md:hidden space-y-0">
        {stages.map((stage, idx) => {
          const isLast = idx === stages.length - 1;
          const nextActive = idx < stages.length - 1 && stages[idx + 1].state !== 'upcoming';
          return (
            <li key={stage.id} className="relative flex items-start gap-3 pb-3.5 last:pb-0">
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[14px] top-[30px] bottom-0 w-[2px] rounded-full ${
                    stage.state === 'done' && nextActive
                      ? 'bg-emerald-500 dark:bg-[#00ED64]'
                      : 'bg-slate-200 dark:bg-[#123342]'
                  }`}
                />
              )}

              <div
                className={`relative z-10 w-7 h-7 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${getNodeClasses(
                  stage.state
                )}`}
              >
                {renderNodeIcon(stage, 'w-3.5 h-3.5')}
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold leading-snug ${
                      stage.state === 'done'
                        ? 'text-emerald-800 dark:text-emerald-300'
                        : stage.state === 'current'
                          ? 'text-slate-900 dark:text-white'
                          : stage.state === 'error'
                            ? 'text-rose-700 dark:text-rose-300'
                            : stage.state === 'warning'
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {stage.label}
                  </span>
                  {stage.date && (
                    <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {stage.date}
                    </span>
                  )}
                </div>

                <p className="text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                  {stage.detail}
                </p>

                {typeof stage.progressPct === 'number' &&
                  (stage.state === 'current' || stage.state === 'warning') && (
                    <div className="pt-1 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-[#123342] overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                          className={`h-full rounded-full ${
                            stage.state === 'warning'
                              ? 'bg-amber-500'
                              : loan.status === 'active'
                                ? 'bg-emerald-600 dark:bg-[#00ED64]'
                                : 'bg-teal-600 dark:bg-teal-400'
                          }`}
                          style={{ width: `${stage.progressPct}%`, originX: 0 }}
                        />
                      </div>
                      <span className="font-mono text-[10px] font-semibold tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                        {stage.progressPct}%
                      </span>
                    </div>
                  )}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Active repayment summary bar when loan is active or repaid */}
      {(loan.status === 'active' || loan.status === 'repaid') && !compact && (
        <div className="pt-3 border-t border-slate-200/75 dark:border-[#123342]/80 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              {t('repaymentBarLabel', {
                repaid: formatMoney(loan.totalRepaid, currency),
                total: formatMoney(loan.amount, currency),
                paid: paidInstallments,
                count: totalInstallments,
              })}
            </span>
            <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-[#00ED64]">
              {repaidPct}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-[#123342] overflow-hidden">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="h-full rounded-full bg-emerald-600 dark:bg-[#00ED64]"
              style={{ width: `${repaidPct}%`, originX: 0 }}
            />
          </div>
          {overdueInstallments > 0 && (
            <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-400 inline-flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t('overdueWarning', { count: overdueInstallments })}</span>
            </div>
          )}
        </div>
      )}

      {footerAction}
    </div>
  );
}
