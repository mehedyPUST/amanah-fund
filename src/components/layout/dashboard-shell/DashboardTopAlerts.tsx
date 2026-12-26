'use client';

import { ArrowRight, CheckCircle2, Vote, X, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type {
  DashboardSectionId,
  EmailNotification,
  FundConfig,
  LoanRequest,
  PublicUser,
} from '../../../types/cooperative.ts';
import { formatDateTime, formatMoney } from '../../../utils/format.ts';
import { canAccessDashboardSection, type DashboardRoleAccess } from '../../../utils/navigation.ts';

export interface DashboardTopAlertsProps {
  user: PublicUser;
  roleAccess: DashboardRoleAccess;
  activeSection: DashboardSectionId;
  isShuraMember: boolean;
  currency: FundConfig['currency'];
  notifications: EmailNotification[];
  loans: LoanRequest[];
  dismissedLoanAlertIds: string[];
  liveLoanPulseId: string | null;
  onOpenLoanFromDecisionAlert: (alertId: string) => void;
  onDismissLoanDecisionAlert: (alertId: string) => void;
  onNavigate: (section: DashboardSectionId, pushHistory?: boolean) => void;
  onClearLiveLoanPulse: () => void;
  onDismissVoteAlerts: (loanIds: string[]) => void;
}

export function DashboardTopAlerts({
  user,
  roleAccess,
  activeSection,
  isShuraMember,
  currency,
  notifications,
  loans,
  dismissedLoanAlertIds,
  liveLoanPulseId,
  onOpenLoanFromDecisionAlert,
  onDismissLoanDecisionAlert,
  onNavigate,
  onClearLiveLoanPulse,
  onDismissVoteAlerts,
}: DashboardTopAlertsProps) {
  const tDash = useTranslations('Dashboard');
  const tNav = useTranslations('Dashboard.nav');
  const tCommon = useTranslations('Common');

  const loanDecisionAlerts = notifications.filter(
    (n) =>
      !n.readByRecipient &&
      (n.type === 'loan_approved_confirmation' ||
        n.type === 'loan_rejected_notice' ||
        n.type === 'loan_shura_declined' ||
        n.type === 'loan_shura_all_signed' ||
        n.type === 'loan_accounts_handover' ||
        n.type === 'loan_disbursed_active') &&
      (n.recipientUserId === user.id ||
        n.recipientEmail.toLowerCase() === user.email.toLowerCase())
  );

  const unvotedLoanProposals = isShuraMember
    ? loans.filter(
        (l) =>
          l.status === 'pending_vote' &&
          !l.voteResultRevealed &&
          !l.votes.some((v) => v.isSelf || v.voterId === user.id) &&
          !dismissedLoanAlertIds.includes(l.id)
      )
    : [];

  const showLiveVoteBanner =
    isShuraMember && activeSection !== 'voting' && unvotedLoanProposals.length > 0;
  const featuredLoan = showLiveVoteBanner
    ? unvotedLoanProposals.find((l) => l.id === liveLoanPulseId) || unvotedLoanProposals[0]
    : null;

  return (
    <>
      {loanDecisionAlerts.length > 0 && (
        <div className="space-y-3" aria-live="polite">
          {loanDecisionAlerts.map((alert) => {
            const isApproved =
              alert.type === 'loan_approved_confirmation' ||
              alert.type === 'loan_shura_all_signed' ||
              alert.type === 'loan_accounts_handover' ||
              alert.type === 'loan_disbursed_active';
            return (
              <motion.section
                key={alert.id}
                role="alert"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={`rounded-xl border backdrop-blur-md p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs transition-colors duration-200 ${
                  isApproved
                    ? 'bg-emerald-50/75 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900/60'
                    : 'bg-red-50/75 dark:bg-red-950/40 border-red-200/80 dark:border-red-900/60'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                      isApproved
                        ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                        : 'bg-red-600/15 text-red-700 dark:text-red-400'
                    }`}
                  >
                    {isApproved ? (
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div
                      className={`flex flex-wrap items-center gap-2 text-xs font-semibold ${
                        isApproved
                          ? 'text-emerald-900 dark:text-emerald-200'
                          : 'text-red-900 dark:text-red-200'
                      }`}
                    >
                      <span>
                        {alert.type === 'loan_shura_all_signed'
                          ? tDash('alerts.loanShuraAllSigned')
                          : alert.type === 'loan_accounts_handover'
                            ? tDash('alerts.loanAccountsHandover')
                            : alert.type === 'loan_disbursed_active'
                              ? tDash('alerts.loanDisbursedActive')
                              : alert.type === 'loan_shura_declined'
                                ? tDash('alerts.loanShuraDeclined')
                                : isApproved
                                  ? tDash('alerts.loanApproved')
                                  : tDash('alerts.loanDeclined')}
                      </span>
                      <span aria-hidden="true" className="opacity-50">
                        ·
                      </span>
                      <span className="font-mono font-normal">
                        {formatDateTime(alert.createdAt)}
                      </span>
                    </div>
                    <p
                      className={`text-xs font-medium ${
                        isApproved
                          ? 'text-emerald-900 dark:text-emerald-100'
                          : 'text-red-900 dark:text-red-100'
                      }`}
                    >
                      {alert.subject}
                    </p>
                    <p
                      className={`text-xs leading-relaxed ${
                        isApproved
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-red-800 dark:text-red-300'
                      }`}
                    >
                      {alert.body}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canAccessDashboardSection('qard-hasan', roleAccess) && (
                    <button
                      type="button"
                      onClick={() => onOpenLoanFromDecisionAlert(alert.id)}
                      className={`px-3.5 py-2 rounded-lg text-white text-xs font-medium transition-all duration-200 hover:shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        isApproved
                          ? 'bg-emerald-600 hover:bg-emerald-700'
                          : 'bg-red-600 hover:bg-red-700'
                      }`}
                    >
                      <span>{tDash('alerts.openQardHasan')}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('notifications', false)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#1c4b5e] bg-white/80 dark:bg-[#02232D] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#082B39] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {tNav('notifications')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissLoanDecisionAlert(alert.id)}
                    aria-label={tDash('alerts.markReadDismiss')}
                    title={tDash('alerts.markReadDismiss')}
                    className="p-2 rounded-lg border border-slate-200 dark:border-[#1c4b5e] bg-white/80 dark:bg-[#02232D] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#082B39] transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.section>
            );
          })}
        </div>
      )}

      {featuredLoan && (
        <motion.section
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18 }}
          className="bg-amber-50/75 dark:bg-amber-950/40 backdrop-blur-md border border-amber-200/80 dark:border-amber-900/60 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs transition-colors duration-200"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-600/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
              <Vote className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <span>
                  {unvotedLoanProposals.length === 1
                    ? tDash('alerts.singleProposalOpen')
                    : tDash('alerts.multiProposalsOpen', { count: unvotedLoanProposals.length })}
                </span>
                <span aria-hidden="true" className="text-amber-400 dark:text-amber-700">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {tDash('alerts.pollOngoing', {
                    count: featuredLoan.totalVotesCast ?? featuredLoan.votes.length,
                  })}
                </span>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                <strong className="font-semibold">{featuredLoan.borrowerName}</strong> (
                <span className="font-mono">{featuredLoan.id}</span>) ·{' '}
                <strong className="font-mono tabular-nums">
                  {formatMoney(featuredLoan.amount, currency)}
                </strong>{' '}
                / {featuredLoan.installmentMonths} {tCommon('monthsShort')} — &ldquo;{featuredLoan.purpose}&rdquo;
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onNavigate('voting', false);
                onClearLiveLoanPulse();
              }}
              className="group px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium shadow-xs hover:shadow-sm transition-all duration-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span>{tDash('alerts.openVoting')}</span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => onDismissVoteAlerts(unvotedLoanProposals.map((l) => l.id))}
              aria-label={tDash('alerts.dismissVoteAlert')}
              title={tDash('alerts.dismissVoteAlert')}
              className="p-2 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </motion.section>
      )}
    </>
  );
}
