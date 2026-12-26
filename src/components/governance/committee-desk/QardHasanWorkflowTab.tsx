'use client';

import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  ShieldCheck,
  Vote,
  XCircle,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  DashboardOverview,
  FundConfig,
  LoanRequest,
  PublicUser,
} from '../../../types/cooperative.ts';
import { formatBillingMonth, formatMoney } from '../../../utils/format.ts';
import { StatusText } from '../../layout/StatusText.tsx';

interface QardHasanWorkflowTabProps {
  user: PublicUser;
  currency: FundConfig['currency'];
  treasury: DashboardOverview['treasury'] | null;
  availableLiquidity: number;
  isShuraMember: boolean;
  canActAsAccountsCommittee: boolean;
  modalBusy: boolean;
  priorityUpdatingId: string | null;
  shuraPendingLoans: LoanRequest[];
  pendingReviewLoans: LoanRequest[];
  votingLoans: LoanRequest[];
  returnedToShuraLoans: LoanRequest[];
  pendingDisbursementLoans: LoanRequest[];
  pendingRescheduleLoans: LoanRequest[];
  onViewMemberProfile?: (memberId: string) => void;
  onUpdateLoanPriority: (loan: LoanRequest, urgency: 'normal' | 'high' | 'emergency') => Promise<void>;
  onOpenDossierModal: (loan: LoanRequest) => void;
  onShuraReview: (loan: LoanRequest, decision: 'approve' | 'decline') => void;
  onInitiateLoanVote: (loan: LoanRequest) => void;
  onDeclineLoanReview: (loan: LoanRequest) => void;
  onRevealBallot: (type: 'loan' | 'poll' | 'project', id: string, title: string, votesCast: number) => void;
  onShuraPriorityAction: (loan: LoanRequest, action: 'waitlist_next_month' | 'mark_central_cheque') => void;
  onBatchPriorityDefer: () => void;
  onReturnLoansToShura: (loans: LoanRequest[]) => void;
  onReactivateDeferred: (loan: LoanRequest) => void;
  onAssignP2pPayers: (loanId: string) => void;
  onConfirmDisbursement: (loan: LoanRequest) => void;
  onReviewLoanReschedule: (loan: LoanRequest, decision: 'approve' | 'reject') => void;
}

export function QardHasanWorkflowTab({
  user,
  currency: ccy,
  treasury,
  availableLiquidity,
  isShuraMember,
  canActAsAccountsCommittee,
  modalBusy,
  priorityUpdatingId,
  shuraPendingLoans,
  pendingReviewLoans,
  votingLoans,
  returnedToShuraLoans,
  pendingDisbursementLoans,
  pendingRescheduleLoans,
  onViewMemberProfile,
  onUpdateLoanPriority,
  onOpenDossierModal,
  onShuraReview,
  onInitiateLoanVote,
  onDeclineLoanReview,
  onRevealBallot,
  onShuraPriorityAction,
  onBatchPriorityDefer,
  onReturnLoansToShura,
  onReactivateDeferred,
  onAssignP2pPayers,
  onConfirmDisbursement,
  onReviewLoanReschedule,
}: QardHasanWorkflowTabProps) {
  const t = useTranslations('ManagerDesk');
  const tLoans = useTranslations('Loans');

  return (
    <motion.div
      key="tab-qard-hasan"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16 }}
      className="space-y-6"
    >
      {/* Shura Committee 5-Signature Verification Queue */}
      <section className="border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>{t('shuraQueueHeading', { count: shuraPendingLoans.length })}</span>
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t('shuraFiveSignaturesHint')}
          </p>
        </div>

        {shuraPendingLoans.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {t('shuraQueueEmpty')}
          </div>
        ) : (
          <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {shuraPendingLoans.map((loan) => {
              const round = loan.shuraReviewRound || 1;
              const approvals = (loan.shuraReviews || []).filter(
                (r) => r.decision === 'approve' && (r.round || 1) === round
              );
              const votesCastCount = loan.shuraVotesCount ?? approvals.length;
              const requiredCount = Math.max(5, loan.shuraRequiredSignatures || 5);
              const alreadySigned =
                Boolean(loan.hasCurrentUserShuraReviewed) ||
                (loan.shuraReviews || []).some(
                  (r) => (r.isSelf || r.memberId === user.id) && (r.round || 1) === round
                );
              const isSelfBorrower = loan.borrowerId === user.id && user.role !== 'admin';
              const urgency = loan.urgencyLevel || 'normal';
              return (
                <div
                  key={loan.id}
                  className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-amber-50/25 dark:bg-amber-950/10"
                >
                  <div className="space-y-1.5 text-xs min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {loan.applicationId || loan.id}
                      </span>
                      <StatusText status={loan.status} />
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          urgency === 'emergency'
                            ? 'text-rose-700 dark:text-rose-400'
                            : urgency === 'high'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400 font-medium'
                        }`}
                      >
                        <span aria-hidden="true">·</span>
                        <span>{t(`urgencyLabel_${urgency}`)}</span>
                      </span>
                      <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                        {t('shuraSignaturesProgress', {
                          count: votesCastCount,
                          total: requiredCount,
                        })}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white text-sm">
                      {onViewMemberProfile ? (
                        <button
                          type="button"
                          onClick={() => onViewMemberProfile(loan.borrowerId)}
                          className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {loan.borrowerName}
                        </button>
                      ) : (
                        loan.borrowerName
                      )}{' '}
                      ({loan.borrowerCode}) ·{' '}
                      <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>{' '}
                      {t('monthsInline', { months: loan.installmentMonths })}
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{loan.purpose}</p>
                    {loan.appealNote && (
                      <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-950/45 border border-amber-200/80 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5 leading-relaxed">
                        <strong className="font-semibold">Appeal Note (Round {round}):</strong>{' '}
                        “{loan.appealNote}”
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                      <span>
                        {t('shuraSignaturesProgress', {
                          count: votesCastCount,
                          total: requiredCount,
                        })}{' '}
                        · Round {round}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                    {(isShuraMember || user.role === 'admin') && !isSelfBorrower && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        <span>{t('priorityControlLabel')}:</span>
                        <select
                          aria-label={t('priorityControlLabel')}
                          disabled={priorityUpdatingId === loan.id}
                          value={urgency}
                          onChange={(e) =>
                            void onUpdateLoanPriority(
                              loan,
                              e.target.value as 'normal' | 'high' | 'emergency'
                            )
                          }
                          className="min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50"
                        >
                          <option value="normal">{t('urgencyLabel_normal')}</option>
                          <option value="high">{t('urgencyLabel_high')}</option>
                          <option value="emergency">{t('urgencyLabel_emergency')}</option>
                        </select>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenDossierModal(loan)}
                      className="min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                      <span>{t('shuraPreviewDossierBtn')}</span>
                    </button>

                    {isSelfBorrower ? (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
                        {t('shuraSelfSubmittedNote')}
                      </span>
                    ) : isShuraMember ? (
                      alreadySigned ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('shuraYouSigned')}</span>
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => onShuraReview(loan, 'approve')}
                            className="min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-emerald-600/20 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('shuraSignApproveBtn')}</span>
                          </button>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => onShuraReview(loan, 'decline')}
                            className="min-h-[40px] sm:min-h-0 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('shuraDeclineBtn')}</span>
                          </button>
                        </>
                      )
                    ) : (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
                        {t('shuraMemberRequiredNote')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Stage 1: Awaiting Vote Initiation */}
      <section className="amanah-card-sky border border-sky-200/85 dark:border-sky-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t('stage1Heading', { count: pendingReviewLoans.length })}
          </h3>
        </div>

        {pendingReviewLoans.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {t('stage1Empty')}
          </div>
        ) : (
          <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingReviewLoans.map((loan) => (
              <div
                key={loan.id}
                className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {loan.applicationId || loan.id}
                    </span>
                    <StatusText status={loan.status} />
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white text-sm">
                    {onViewMemberProfile ? (
                      <button
                        type="button"
                        onClick={() => onViewMemberProfile(loan.borrowerId)}
                        className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {loan.borrowerName}
                      </button>
                    ) : (
                      loan.borrowerName
                    )}{' '}
                    ({loan.borrowerCode}) ·{' '}
                    <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>{' '}
                    {t('monthsInline', { months: loan.installmentMonths })}
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{loan.purpose}</p>
                  {loan.decryptedSensitiveNotes && (
                    <div className="font-mono text-slate-500 dark:text-slate-400">
                      {t('payoutPrefix', {
                        details: `${loan.decryptedSensitiveNotes.channel.toUpperCase()} · ${loan.decryptedSensitiveNotes.provider} · ${loan.decryptedSensitiveNotes.disbursementAccount}`,
                      })}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                  {user.role === 'admin' || loan.borrowerId !== user.id ? (
                    <>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onInitiateLoanVote(loan)}
                        className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Vote className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('initiateVote')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onDeclineLoanReview(loan)}
                        className="min-h-[44px] sm:min-h-0 justify-center px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                      >
                        {t('decline')}
                      </button>
                    </>
                  ) : (
                    <span className="col-span-2 text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30">
                      {t('selfSubmittedVoteNote')}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Stage 2: Ongoing Ballots */}
      <section className="amanah-card-teal backdrop-blur-xl border border-teal-200/85 dark:border-teal-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t('stage2Heading', { count: votingLoans.length })}
          </h3>
        </div>

        {votingLoans.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {t('stage2Empty')}
          </div>
        ) : (
          <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {votingLoans.map((loan) => (
              <div
                key={loan.id}
                className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {loan.applicationId || loan.id} ·{' '}
                    {onViewMemberProfile ? (
                      <button
                        type="button"
                        onClick={() => onViewMemberProfile(loan.borrowerId)}
                        className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {loan.borrowerName}
                      </button>
                    ) : (
                      loan.borrowerName
                    )}{' '}
                    ({loan.borrowerCode}) ·{' '}
                    <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    {t('pollOngoingLoanCount', {
                      cast: loan.totalVotesCast ?? loan.votes.length,
                      eligible: loan.totalEligibleVoters,
                    })}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={() =>
                    onRevealBallot(
                      'loan',
                      loan.id,
                      t('qardHasanBallotTitle', {
                        id: loan.applicationId || loan.id,
                        name: loan.borrowerName,
                      }),
                      loan.totalVotesCast ?? loan.votes.length
                    )
                  }
                  className="min-h-[44px] sm:min-h-0 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('stopRevealBtn')}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Shura Desk: Applications Returned by Accounts for Priority Re-Order */}
      {isShuraMember && returnedToShuraLoans.length > 0 && (
        <section className="amanah-card-amber border border-amber-300/90 dark:border-amber-700/70 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)]">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('returnedByAccountsHeading', { count: returnedToShuraLoans.length })}</span>
            </h3>
            <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
              {t('returnedByAccountsDesc')}
            </p>
          </div>
          <div className="-mx-4 sm:-mx-5 border-t border-amber-200/70 dark:border-amber-800/60 divide-y divide-amber-200/60 dark:divide-amber-800/50">
            {returnedToShuraLoans.map((loan) => {
              const isSelf = loan.borrowerId === user.id;
              return (
                <div
                  key={`returned-shura-${loan.id}`}
                  className="px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                      <span className="font-mono">{loan.applicationId || loan.id}</span>
                      <span>·</span>
                      <span>
                        {loan.borrowerName} ({loan.borrowerCode})
                      </span>
                      <span>·</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {formatMoney(loan.amount, ccy)}
                      </span>
                    </div>
                    {loan.shuraPriorityReview?.reason && (
                      <div className="text-amber-900 dark:text-amber-200">
                        {loan.shuraPriorityReview.reason}
                      </div>
                    )}
                  </div>
                  {!isSelf && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onShuraPriorityAction(loan, 'waitlist_next_month')}
                        className="min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {t('waitlistNextMonthBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onShuraPriorityAction(loan, 'mark_central_cheque')}
                        className="min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {t('markCentralChequeBtn')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Stage 3: Accounts Committee Allocation & Disbursement Confirmation */}
      <section className="amanah-card-emerald backdrop-blur-xl border border-emerald-200/85 dark:border-emerald-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t('stage3Heading', { count: pendingDisbursementLoans.length })}
          </h3>
          {canActAsAccountsCommittee && (treasury?.monthlyLiquidityPlan?.shortfallAmount ?? 0) > 0 && (
            <button
              type="button"
              disabled={modalBusy}
              onClick={onBatchPriorityDefer}
              className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {t('deferShortfallByPriorityBtn')}
            </button>
          )}
        </div>

        {(treasury?.fundSources || treasury?.monthlyLiquidityPlan) && (
          <div className="space-y-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 pb-3 border-b border-slate-100 dark:border-slate-800">
            {treasury?.fundSources && (
              <p>
                {t('poolBreakdownRow', {
                  savings: formatMoney(treasury.fundSources.monthlyContributionsAvailable, ccy),
                  refunds: formatMoney(treasury.fundSources.installmentRefundsAvailable, ccy),
                  central: formatMoney(treasury.fundSources.centralAccountCashBalance, ccy),
                  p2p: formatMoney(treasury.fundSources.p2pDirectSettledTotal, ccy),
                })}
              </p>
            )}
            {treasury?.monthlyLiquidityPlan && (
              <p className="text-slate-600 dark:text-slate-400">
                {t('monthlyCapacityRow', {
                  collection: formatMoney(treasury.monthlyLiquidityPlan.monthlyTotalCollection, ccy),
                  disbursed: formatMoney(treasury.monthlyLiquidityPlan.monthlyDisbursedSoFar, ccy),
                  remaining: formatMoney(treasury.monthlyLiquidityPlan.monthlyRemainingCapacity, ccy),
                  shortfall: formatMoney(treasury.monthlyLiquidityPlan.shortfallAmount, ccy),
                })}
              </p>
            )}
          </div>
        )}

        {pendingDisbursementLoans.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {t('stage3Empty')}
          </div>
        ) : (
          <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingDisbursementLoans.map((loan) => {
              const shortLiquidity = loan.amount > availableLiquidity;
              const isDeferred = loan.status === 'deferred_next_month';
              const urgency = loan.urgencyLevel || 'normal';
              const canAdjustPriority =
                (isShuraMember || user.role === 'admin') &&
                (user.role === 'admin' || loan.borrowerId !== user.id);
              return (
                <div
                  key={loan.id}
                  className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-emerald-50/30 dark:bg-emerald-950/10"
                >
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {loan.applicationId || loan.id}
                      </span>
                      <StatusText status={loan.status} />
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          urgency === 'emergency'
                            ? 'text-rose-700 dark:text-rose-400'
                            : urgency === 'high'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400 font-medium'
                        }`}
                      >
                        <span aria-hidden="true">·</span>
                        <span>{t(`urgencyLabel_${urgency}`)}</span>
                      </span>
                      {isDeferred && (
                        <span className="font-mono text-amber-700 dark:text-amber-400 font-medium">
                          {t('deferredToMonthBadge', {
                            month: loan.deferredToMonth
                              ? formatBillingMonth(loan.deferredToMonth)
                              : t('nextMonthFallback'),
                          })}
                        </span>
                      )}
                      {loan.shuraPriorityReview && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-[11px] font-semibold">
                          <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                          <span>{t('returnedToShuraBadge')}</span>
                        </span>
                      )}
                      {loan.centralChequeDisbursement?.status === 'pending_bank_entry' && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 text-[11px] font-semibold">
                          <span>{t('markedCentralChequeBadge')}</span>
                        </span>
                      )}
                      {shortLiquidity && !isDeferred && (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('exceedsBalance')}</span>
                        </span>
                      )}
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white text-sm">
                      {onViewMemberProfile ? (
                        <button
                          type="button"
                          onClick={() => onViewMemberProfile(loan.borrowerId)}
                          className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {loan.borrowerName}
                        </button>
                      ) : (
                        loan.borrowerName
                      )}{' '}
                      ({loan.borrowerCode}) ·{' '}
                      <span className="font-mono tabular-nums">{formatMoney(loan.amount, ccy)}</span>
                    </div>
                    {loan.decryptedSensitiveNotes && (
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        {t('payoutPrefix', {
                          details: `${loan.decryptedSensitiveNotes.channel.toUpperCase()} · ${loan.decryptedSensitiveNotes.provider} · ${loan.decryptedSensitiveNotes.disbursementAccount}`,
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                    {isShuraMember && !isDeferred && loan.borrowerId !== user.id && (
                      <>
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => onShuraPriorityAction(loan, 'waitlist_next_month')}
                          className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          {t('waitlistNextMonthBtn')}
                        </button>
                        {loan.centralChequeDisbursement?.status !== 'pending_bank_entry' && (
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => onShuraPriorityAction(loan, 'mark_central_cheque')}
                            className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-teal-300 dark:border-teal-700 bg-teal-50/70 dark:bg-teal-950/30 text-teal-800 dark:text-teal-300 hover:bg-teal-100 text-xs font-medium cursor-pointer disabled:opacity-50"
                          >
                            {t('markCentralChequeBtn')}
                          </button>
                        )}
                      </>
                    )}
                    {canActAsAccountsCommittee &&
                      !isDeferred &&
                      loan.centralChequeDisbursement?.status !== 'pending_bank_entry' && (
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => onReturnLoansToShura([loan])}
                          className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-medium cursor-pointer disabled:opacity-50"
                        >
                          {t('returnOneToShuraBtn')}
                        </button>
                      )}
                    {canAdjustPriority && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        <span>{t('priorityControlLabel')}:</span>
                        <select
                          aria-label={t('priorityControlLabel')}
                          disabled={priorityUpdatingId === loan.id}
                          value={urgency}
                          onChange={(e) =>
                            void onUpdateLoanPriority(
                              loan,
                              e.target.value as 'normal' | 'high' | 'emergency'
                            )
                          }
                          className="min-h-[38px] sm:min-h-0 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-800 dark:text-slate-100 cursor-pointer disabled:opacity-50"
                        >
                          <option value="normal">{t('urgencyLabel_normal')}</option>
                          <option value="high">{t('urgencyLabel_high')}</option>
                          <option value="emergency">{t('urgencyLabel_emergency')}</option>
                        </select>
                      </label>
                    )}
                    {!canActAsAccountsCommittee ? (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 shrink-0">
                        {t('accountsCommitteeOnlyNote')}
                      </span>
                    ) : user.role !== 'admin' && loan.borrowerId === user.id ? (
                      <span className="text-xs font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 shrink-0">
                        {t('selfSubmittedPayoutNote')}
                      </span>
                    ) : isDeferred ? (
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onReactivateDeferred(loan)}
                        className="min-h-[44px] sm:min-h-0 w-full lg:w-auto justify-center px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                      >
                        <span>{t('reactivateDeferredBtn')}</span>
                      </button>
                    ) : (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 w-full lg:w-auto">
                        {loan.accountsDecision?.settlementChannel !== 'central_account' && (
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => onAssignP2pPayers(loan.id)}
                            className="min-h-[44px] sm:min-h-0 justify-center px-3.5 py-2 rounded-xl border border-sky-300 dark:border-sky-700 bg-sky-50/80 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/40 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t('assignP2pPayersBtn')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => onConfirmDisbursement(loan)}
                          className="min-h-[44px] sm:min-h-0 justify-center px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{t('confirmDisburseBtn')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {pendingRescheduleLoans.length > 0 && (
        <section className="border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                {tLoans('rescheduleHeading')} ({pendingRescheduleLoans.length})
              </span>
            </h3>
          </div>
          <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingRescheduleLoans.map((loan) => {
              const req = loan.rescheduleRequest!;
              const isOwn = loan.borrowerId === user.id;
              return (
                <div
                  key={loan.id}
                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                      <span>
                        {loan.borrowerName} ({loan.borrowerCode})
                      </span>
                      <span>·</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {loan.applicationId || loan.id}
                      </span>
                      <span>·</span>
                      <span>{tLoans('rescheduleToMonths', { months: req.requestedMonths })}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">
                      {tLoans('reasonPrefix', { reason: req.reason })}
                    </p>
                  </div>
                  {isOwn ? (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-300 shrink-0">
                      {tLoans('peerAdminReview')}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onReviewLoanReschedule(loan, 'approve')}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {tLoans('approve')}
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onReviewLoanReschedule(loan, 'reject')}
                        className="px-3.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {tLoans('reject')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </motion.div>
  );
}
