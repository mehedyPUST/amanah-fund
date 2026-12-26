'use client';

import { ArrowRight, Eye, Vote } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { DecisionPoll, FundConfig, HalalProject, LoanRequest } from '../../../types/cooperative.ts';
import { formatMoney } from '../../../utils/format.ts';

export interface GovernanceBallotsTabProps {
  currency: FundConfig['currency'];
  canCreatePoll: boolean;
  ballotsCount: number;
  votingLoans: LoanRequest[];
  openPolls: DecisionPoll[];
  openProjects: HalalProject[];
  modalBusy: boolean;
  onNavigateToVoting?: () => void;
  onRevealBallot: (
    kind: 'loan' | 'poll' | 'project',
    id: string,
    title: string,
    votesCast: number
  ) => void;
}

export function GovernanceBallotsTab({
  currency: ccy,
  canCreatePoll,
  ballotsCount,
  votingLoans,
  openPolls,
  openProjects,
  modalBusy,
  onNavigateToVoting,
  onRevealBallot,
}: GovernanceBallotsTabProps) {
  const t = useTranslations('CommitteeDesk');
  const tVoting = useTranslations('Voting');

  return (
    <motion.div
      key="tab-ballots"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16 }}
      className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
    >
      {canCreatePoll && (
        <section className="xl:col-span-5 amanah-card-teal border border-teal-200/85 dark:border-teal-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
            <Vote className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('initiatePollEyebrow')}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t('managePollsTitle')}
          </h3>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {t('managePollsDesc', { count: ballotsCount })}
          </p>
          {onNavigateToVoting && (
            <button
              type="button"
              onClick={onNavigateToVoting}
              className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-teal-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
            >
              <span>{t('openVotingPageBtn')}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </section>
      )}

      <section
        className={`${
          canCreatePoll ? 'xl:col-span-7' : 'xl:col-span-12'
        } amanah-card-emerald backdrop-blur-xl border border-emerald-200/85 dark:border-emerald-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]`}
      >
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t('ongoingBallotsHeading', { count: ballotsCount })}
          </h3>
        </div>

        {ballotsCount === 0 ? (
          <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
            {t('noActiveBallots')}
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
                    {t('qardHasanBallotPrefix', {
                      name: loan.borrowerName,
                      id: loan.applicationId || loan.id,
                    })}{' '}
                    · <span className="font-mono">{formatMoney(loan.amount, ccy)}</span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    {t('ballotsCastSecret', { cast: loan.totalVotesCast ?? loan.votes.length })}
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

            {openPolls.map((poll) => (
              <div
                key={poll.id}
                className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                    <span>{t('decisionPollPrefix', { title: poll.title })}</span>
                    <span
                      className={`text-[11px] font-medium px-1.5 py-0.5 rounded ${
                        poll.ballotMode === 'open'
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {poll.ballotMode === 'open'
                        ? tVoting('openPollBadge')
                        : tVoting('secretPollBadge')}
                    </span>
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    {t('ballotsCastCount', { cast: poll.totalVotesCast ?? poll.votes.length })}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={() =>
                    onRevealBallot(
                      'poll',
                      poll.id,
                      poll.title,
                      poll.totalVotesCast ?? poll.votes.length
                    )
                  }
                  className="min-h-[44px] sm:min-h-0 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('stopRevealBtn')}</span>
                </button>
              </div>
            ))}

            {openProjects.map((proj) => (
              <div
                key={proj.id}
                className="px-4 py-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {t('ventureProposalPrefix', {
                      title: proj.title,
                      amount: formatMoney(proj.targetAllocation, ccy),
                    })}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400 font-mono">
                    {t('ballotsCastCount', { cast: proj.totalVotesCast ?? proj.votes.length })}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={() =>
                    onRevealBallot(
                      'project',
                      proj.id,
                      proj.title,
                      proj.totalVotesCast ?? proj.votes.length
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
    </motion.div>
  );
}
