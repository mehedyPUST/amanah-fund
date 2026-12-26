'use client';

import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import Skeleton from 'react-loading-skeleton';
import { AlertTriangle, ArrowRightLeft, Send, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  ActiveMemberDirectoryItem,
  FundConfig,
  LoanRequest,
  P2pMemberDuesSummary,
} from '../../../types/cooperative.ts';
import { formatBillingMonth, formatMoney, formatShortDate } from '../../../utils/format.ts';

export interface P2pTargetLoanOption {
  loanId: string;
  applicationId?: string;
  borrowerId: string;
  borrowerName: string;
  borrowerCode: string;
  amount: number;
  p2pFundedAmount: number;
  p2pInFlightSubmittedAmount?: number;
  p2pOpenAssignedAmount?: number;
  remainingAssignableAmount?: number;
  remainingToFund: number;
  payoutChannel: string;
  provider: string;
  disbursementAccount?: string;
  accountMasked: string;
}

interface P2pPaymentAssignmentModalProps {
  open: boolean;
  onClose: () => void;
  currency: FundConfig['currency'];
  currentMonthKey: string;
  allDueOptionValue: string;
  canActAsAccountsCommittee: boolean;
  eligibleP2pTargets: P2pTargetLoanOption[];
  selectedTargetLoan: P2pTargetLoanOption | null;
  selectedTargetRemainingAssignable: number;
  p2pTargetLoanId: string;
  onTargetLoanChange: (loanId: string) => void;
  p2pRelevantMonth: string;
  onRelevantMonthChange: (monthKey: string) => void;
  p2pPayerUserId: string;
  onPayerUserChange: (userId: string) => void;
  payerDuesList: P2pMemberDuesSummary[];
  payerDuesPending: boolean;
  activeMemberOptions: ActiveMemberDirectoryItem[];
  loans: LoanRequest[];
  selectedPayerDues: P2pMemberDuesSummary | null;
  plannedTotalAmount: number;
  plannedContribAmount: number;
  plannedKistiAmount: number;
  remainingHeadroomAfterPlan: number;
  p2pValidationError: string | null;
  p2pMode: 'contribution' | 'installment' | 'both';
  onModeChange: (mode: 'contribution' | 'installment' | 'both') => void;
  canPayerPayContrib: boolean;
  canPayerPayKisti: boolean;
  canPayerPayBoth: boolean;
  includeContribInForm: boolean;
  includeKistiInForm: boolean;
  p2pContribAmountMode: 'full' | 'partial';
  onContribAmountModeChange: (mode: 'full' | 'partial') => void;
  p2pContribAmount: string;
  onContribAmountChange: (val: string) => void;
  selectableContribMonths: P2pMemberDuesSummary['unpaidContributionMonths'];
  isConsolidatedContrib: boolean;
  selectedContribMonthItem: P2pMemberDuesSummary['unpaidContributionMonths'][number] | null;
  contribScopeMaxAmount: number;
  onBillingMonthChange: (bm: string) => void;
  p2pKistiAmountMode: 'full' | 'partial';
  onKistiAmountModeChange: (mode: 'full' | 'partial') => void;
  p2pKistiAmount: string;
  onKistiAmountChange: (val: string) => void;
  selectableDueInstallments: P2pMemberDuesSummary['dueInstallments'];
  isConsolidatedKisti: boolean;
  selectedKistiDueItem: P2pMemberDuesSummary['dueInstallments'][number] | null;
  kistiScopeMaxAmount: number;
  onInstallmentNumberChange: (val: string) => void;
  p2pNote: string;
  onNoteChange: (val: string) => void;
  p2pSubmitting: boolean;
  onSubmit: (e: FormEvent) => void;
}

export function P2pPaymentAssignmentModal({
  open,
  onClose,
  currency: ccy,
  currentMonthKey,
  allDueOptionValue: ALL_DUE_OPTION,
  canActAsAccountsCommittee,
  eligibleP2pTargets,
  selectedTargetLoan,
  selectedTargetRemainingAssignable,
  p2pTargetLoanId,
  onTargetLoanChange,
  p2pRelevantMonth,
  onRelevantMonthChange,
  p2pPayerUserId,
  onPayerUserChange,
  payerDuesList,
  payerDuesPending,
  activeMemberOptions,
  loans,
  selectedPayerDues,
  plannedTotalAmount,
  plannedContribAmount,
  plannedKistiAmount,
  remainingHeadroomAfterPlan,
  p2pValidationError,
  p2pMode,
  onModeChange,
  canPayerPayContrib,
  canPayerPayKisti,
  canPayerPayBoth,
  includeContribInForm,
  includeKistiInForm,
  p2pContribAmountMode,
  onContribAmountModeChange,
  p2pContribAmount,
  onContribAmountChange,
  selectableContribMonths,
  isConsolidatedContrib,
  selectedContribMonthItem,
  contribScopeMaxAmount,
  onBillingMonthChange,
  p2pKistiAmountMode,
  onKistiAmountModeChange,
  p2pKistiAmount,
  onKistiAmountChange,
  selectableDueInstallments,
  isConsolidatedKisti,
  selectedKistiDueItem,
  kistiScopeMaxAmount,
  onInstallmentNumberChange,
  p2pNote,
  onNoteChange,
  p2pSubmitting,
  onSubmit,
}: P2pPaymentAssignmentModalProps) {
  const t = useTranslations('ManagerDesk');

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hisab-assign-modal-title"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            aria-hidden="true"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18 }}
            className="relative z-10 w-full max-w-2xl bg-white dark:bg-slate-900 border border-sky-200/85 dark:border-sky-800/70 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 bg-sky-50/70 dark:bg-sky-950/40 flex items-start justify-between gap-3 shrink-0">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400">
                  <ArrowRightLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('p2pFormEyebrow')}</span>
                </div>
                <h3
                  id="hisab-assign-modal-title"
                  className="text-base font-semibold text-slate-900 dark:text-white"
                >
                  {t('hisabDesk.assignModalTitle')}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('hisabDesk.assignModalDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('hisabDesk.assignCloseBtn')}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 overflow-y-auto">
              {!canActAsAccountsCommittee ? (
                <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-300">
                  {t('accountsCommitteeOnlyNote')}
                </div>
              ) : eligibleP2pTargets.length === 0 ? (
                <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
                  {t('p2pNoTargets')}
                </div>
              ) : (
                <form onSubmit={onSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('p2pTargetLoanLabel')}
                      </label>
                      <select
                        required
                        value={p2pTargetLoanId}
                        onChange={(e) => onTargetLoanChange(e.target.value)}
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                      >
                        <option value="">{t('p2pSelectTargetPlaceholder')}</option>
                        {eligibleP2pTargets.map((target) => {
                          const rem = target.remainingAssignableAmount ?? target.remainingToFund;
                          return (
                            <option key={target.loanId} value={target.loanId} disabled={rem <= 0}>
                              {target.borrowerName} ({target.borrowerCode}) ·{' '}
                              {target.applicationId || target.loanId} ·{' '}
                              {rem <= 0
                                ? t('p2pTargetFullyAssignedBadge')
                                : t('p2pRemainingInline', {
                                    amount: formatMoney(rem, ccy),
                                  })}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        {t('p2pRelevantMonthLabel')}
                      </label>
                      <input
                        type="month"
                        max={currentMonthKey}
                        value={p2pRelevantMonth}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val || val <= currentMonthKey) {
                            onRelevantMonthChange(val || currentMonthKey);
                          } else {
                            onRelevantMonthChange(currentMonthKey);
                          }
                        }}
                        className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                      />
                    </div>
                  </div>

                  {selectedTargetLoan && (
                    <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-xs space-y-1">
                      <div className="font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                        <span>
                          {selectedTargetLoan.borrowerName} ({selectedTargetLoan.borrowerCode}) ·{' '}
                          <span className="font-mono text-sky-700 dark:text-sky-400">
                            {selectedTargetLoan.applicationId || selectedTargetLoan.loanId}
                          </span>
                        </span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatMoney(selectedTargetRemainingAssignable, ccy)} /{' '}
                          {formatMoney(selectedTargetLoan.amount, ccy)}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        {selectedTargetLoan.payoutChannel.toUpperCase()} ·{' '}
                        {selectedTargetLoan.provider} ·{' '}
                        {selectedTargetLoan.disbursementAccount || selectedTargetLoan.accountMasked}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400 pt-0.5">
                        <span>
                          {t('p2pTargetSettledLabel')}:{' '}
                          {formatMoney(selectedTargetLoan.p2pFundedAmount, ccy)}
                        </span>
                        {(selectedTargetLoan.p2pInFlightSubmittedAmount ?? 0) > 0 && (
                          <span className="text-sky-700 dark:text-sky-400">
                            {t('p2pTargetSubmittedLabel')}:{' '}
                            {formatMoney(selectedTargetLoan.p2pInFlightSubmittedAmount ?? 0, ccy)}
                          </span>
                        )}
                        {(selectedTargetLoan.p2pOpenAssignedAmount ?? 0) > 0 && (
                          <span className="text-amber-700 dark:text-amber-300">
                            {t('p2pTargetOpenAssignedLabel')}:{' '}
                            {formatMoney(selectedTargetLoan.p2pOpenAssignedAmount ?? 0, ccy)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {t('p2pPayerLabel')}
                    </label>
                    <select
                      required
                      value={p2pPayerUserId}
                      onChange={(e) => {
                        onPayerUserChange(e.target.value);
                        onBillingMonthChange(ALL_DUE_OPTION);
                        onInstallmentNumberChange(ALL_DUE_OPTION);
                        onContribAmountModeChange('full');
                        onKistiAmountModeChange('full');
                      }}
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
                    >
                      <option value="">{t('p2pSelectPayerPlaceholder')}</option>
                      {payerDuesList.length > 0
                        ? payerDuesList
                            .filter((m) => m.memberId !== selectedTargetLoan?.borrowerId)
                            .map((memberDues) => {
                              const noDueLeft = memberDues.remainingAssignableTotalDue <= 0;
                              return (
                                <option
                                  key={memberDues.memberId}
                                  value={memberDues.memberId}
                                  disabled={noDueLeft}
                                >
                                  {memberDues.memberName} ({memberDues.memberCode}) ·{' '}
                                  {noDueLeft
                                    ? t('p2pOptionCoveredLabel')
                                    : t('p2pOptionDueLabel', {
                                        amount: formatMoney(
                                          memberDues.remainingAssignableTotalDue,
                                          ccy
                                        ),
                                      })}
                                  {memberDues.hasActiveLoan
                                    ? ` · ${t('p2pActiveBorrowerTag')}`
                                    : ''}
                                </option>
                              );
                            })
                        : activeMemberOptions
                            .filter(
                              (m) =>
                                m.id !== selectedTargetLoan?.borrowerId && m.role !== 'admin'
                            )
                            .map((member) => {
                              const hasActiveLoan = loans.some(
                                (l) => l.borrowerId === member.id && l.status === 'active'
                              );
                              return (
                                <option key={member.id} value={member.id}>
                                  {member.name} ({member.memberCode})
                                  {hasActiveLoan ? ` · ${t('p2pActiveBorrowerTag')}` : ''}
                                </option>
                              );
                            })}
                    </select>
                  </div>

                  {/* Instant Payer Dues & Multi-Assignment Headroom Breakdown */}
                  {p2pPayerUserId && payerDuesPending && !selectedPayerDues && (
                    <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-950/60">
                      <Skeleton height={86} />
                    </div>
                  )}

                  {selectedPayerDues && (
                    <div className="p-3.5 rounded-2xl border border-sky-200/90 dark:border-sky-800/70 bg-white/85 dark:bg-slate-950/75 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                            <span>
                              {t('p2pDuesPanelTitle', {
                                name: selectedPayerDues.memberName,
                                month: formatBillingMonth(selectedPayerDues.relevantMonth),
                              })}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t('p2pDuesPanelSub')}
                          </p>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t('p2pAssignableHeadroomLabel')}
                          </div>
                          <div
                            className={`text-sm font-bold ${
                              selectedPayerDues.remainingAssignableTotalDue > 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatMoney(selectedPayerDues.remainingAssignableTotalDue, ccy)}
                          </div>
                        </div>
                      </div>

                      {/* Utilization Progress Bar across Borrowers */}
                      {selectedPayerDues.totalDueBeforeP2p > 0 &&
                        (() => {
                          const totalDue = selectedPayerDues.totalDueBeforeP2p;
                          const assignedPct = Math.min(
                            100,
                            (selectedPayerDues.totalOpenP2pAssignedAmount / totalDue) * 100
                          );
                          const plannedPct = Math.min(
                            Math.max(0, 100 - assignedPct),
                            (plannedTotalAmount / totalDue) * 100
                          );
                          return (
                            <div className="space-y-1">
                              <div className="h-2 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden flex">
                                {assignedPct > 0 && (
                                  <div
                                    style={{ width: `${assignedPct}%` }}
                                    className="h-full bg-amber-500 dark:bg-amber-400"
                                  />
                                )}
                                {plannedPct > 0 && !p2pValidationError && (
                                  <div
                                    style={{ width: `${plannedPct}%` }}
                                    className="h-full bg-sky-600 dark:bg-sky-400"
                                  />
                                )}
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                                <span>
                                  {t('p2pTotalDueInline', {
                                    amount: formatMoney(totalDue, ccy),
                                  })}
                                </span>
                                <span>
                                  {t('p2pOpenAssignedInline', {
                                    amount: formatMoney(
                                      selectedPayerDues.totalOpenP2pAssignedAmount,
                                      ccy
                                    ),
                                  })}
                                </span>
                              </div>
                            </div>
                          );
                        })()}

                      {/* Two-card breakdown: Monthly Contribution + Loan Kisti */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/45 dark:bg-emerald-950/20 space-y-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
                            <span>{t('p2pTypeContribution')}</span>
                            <span className="font-mono">
                              {formatMoney(
                                selectedPayerDues.availableContributionAssignableDue,
                                ccy
                              )}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5 font-mono">
                            <div className="flex justify-between gap-2">
                              <span>{t('p2pMonthTargetShort')}:</span>
                              <span>
                                {formatMoney(
                                  selectedPayerDues.currentMonthContributionTarget,
                                  ccy
                                )}
                              </span>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span>{t('p2pUnpaidMonthsCountShort')}:</span>
                              <span>{selectedPayerDues.unpaidContributionMonths.length}</span>
                            </div>
                            {selectedPayerDues.openAssignedContributionAmount > 0 && (
                              <div className="flex justify-between gap-2 text-amber-700 dark:text-amber-300">
                                <span>{t('p2pAlreadyAssignedShort')}:</span>
                                <span>
                                  -
                                  {formatMoney(
                                    selectedPayerDues.openAssignedContributionAmount,
                                    ccy
                                  )}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl border border-teal-200/80 dark:border-teal-900/60 bg-teal-50/45 dark:bg-teal-950/20 space-y-1">
                          <div className="flex items-center justify-between gap-2 font-semibold text-teal-900 dark:text-teal-200">
                            <span>{t('p2pTypeInstallment')}</span>
                            <span className="font-mono">
                              {formatMoney(selectedPayerDues.availableKistiAssignableDue, ccy)}
                            </span>
                          </div>
                          {selectedPayerDues.hasActiveLoan ? (
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5 font-mono">
                              <div className="flex justify-between gap-2">
                                <span>
                                  {selectedPayerDues.activeLoanApplicationId ||
                                    selectedPayerDues.activeLoanId}
                                  :
                                </span>
                                <span>
                                  {t('p2pDueKistiCountShort', {
                                    count: selectedPayerDues.dueInstallments.length,
                                  })}
                                </span>
                              </div>
                              {selectedPayerDues.dueInstallments.length === 0 &&
                                selectedPayerDues.nextUpcomingInstallment && (
                                  <div className="text-slate-500 dark:text-slate-400 font-sans">
                                    {t('p2pNextKistiHint', {
                                      num: selectedPayerDues.nextUpcomingInstallment
                                        .installmentNumber,
                                      date: formatShortDate(
                                        selectedPayerDues.nextUpcomingInstallment.dueDate
                                      ),
                                    })}
                                  </div>
                                )}
                              {selectedPayerDues.openAssignedKistiAmount > 0 && (
                                <div className="flex justify-between gap-2 text-amber-700 dark:text-amber-300">
                                  <span>{t('p2pAlreadyAssignedShort')}:</span>
                                  <span>
                                    -
                                    {formatMoney(selectedPayerDues.openAssignedKistiAmount, ccy)}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t('p2pNoActiveLoanBadge')}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Open Multi-Borrower Commitments List */}
                      {selectedPayerDues.openCommitments.length > 0 && (
                        <div className="pt-2 border-t border-slate-200/75 dark:border-slate-800 space-y-1.5">
                          <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                            {t('p2pExistingCommitmentsTitle', {
                              count: selectedPayerDues.openCommitments.length,
                            })}
                          </div>
                          <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                            {selectedPayerDues.openCommitments.map((c) => (
                              <div
                                key={c.assignmentId}
                                className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 rounded-lg bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 text-[11px]"
                              >
                                <span className="text-slate-700 dark:text-slate-300 truncate">
                                  → {c.recipientName} ({c.targetApplicationId || c.targetLoanId}) ·{' '}
                                  {c.paymentType === 'contribution'
                                    ? c.billingMonths && c.billingMonths.length > 1
                                      ? c.billingMonths
                                          .map((bm) => formatBillingMonth(bm))
                                          .join(', ')
                                      : c.billingMonth
                                        ? formatBillingMonth(c.billingMonth)
                                        : t('p2pTypeContribution')
                                    : c.installmentNumbers && c.installmentNumbers.length > 1
                                      ? c.installmentNumbers.map((n) => `#${n}`).join(', ')
                                      : t('p2pInstallmentNumInline', {
                                          num: c.installmentNumber || 1,
                                        })}
                                  {c.isPartial ? ` (${t('p2pPartialBadge')})` : ''}
                                </span>
                                <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                                  {formatMoney(c.assignedAmount, ccy)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Decision Mode: Contribution Only vs Loan Kisti Only vs Both */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {t('p2pDecisionModeLabel')}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <button
                        type="button"
                        disabled={Boolean(selectedPayerDues && !canPayerPayContrib)}
                        onClick={() => onModeChange('contribution')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          p2pMode === 'contribution'
                            ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                        }`}
                      >
                        {t('p2pModeContribOnly')}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(selectedPayerDues && !canPayerPayKisti)}
                        onClick={() => onModeChange('installment')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          p2pMode === 'installment'
                            ? 'border-teal-600 bg-teal-600 text-white shadow-xs'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-teal-400'
                        }`}
                      >
                        {t('p2pModeKistiOnly')}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(!selectedPayerDues || !canPayerPayBoth)}
                        onClick={() => onModeChange('both')}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                          p2pMode === 'both'
                            ? 'border-sky-600 bg-sky-600 text-white shadow-xs'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-sky-400'
                        }`}
                      >
                        {t('p2pModeBoth')}
                      </button>
                    </div>
                  </div>

                  {/* Contribution Component Section */}
                  {includeContribInForm && (
                    <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/35 dark:bg-emerald-950/15 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                          {t('p2pContribSectionTitle')}
                        </span>
                        <div className="inline-flex rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/90 dark:bg-slate-950 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              onContribAmountModeChange('full');
                              if (selectableContribMonths.length > 1 && selectedPayerDues) {
                                onBillingMonthChange(ALL_DUE_OPTION);
                                onContribAmountChange(
                                  String(selectedPayerDues.availableContributionAssignableDue)
                                );
                              } else {
                                onContribAmountChange(String(contribScopeMaxAmount));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                              p2pContribAmountMode === 'full'
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {t('p2pFullDueToggle')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onContribAmountModeChange('partial');
                              if (
                                contribScopeMaxAmount > 0 &&
                                (!Number(p2pContribAmount) ||
                                  Number(p2pContribAmount) >= contribScopeMaxAmount)
                              ) {
                                const suggested =
                                  selectedTargetLoan &&
                                  selectedTargetRemainingAssignable > 0 &&
                                  selectedTargetRemainingAssignable < contribScopeMaxAmount
                                    ? selectedTargetRemainingAssignable
                                    : Math.max(1, Math.round(contribScopeMaxAmount / 2));
                                onContribAmountChange(String(suggested));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                              p2pContribAmountMode === 'partial'
                                ? 'bg-amber-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {t('p2pPartialToggle')}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('billingMonth')}
                          </label>
                          {selectableContribMonths.length > 0 ? (
                            <select
                              disabled={
                                p2pContribAmountMode === 'full' &&
                                selectableContribMonths.length > 1
                              }
                              value={
                                isConsolidatedContrib ||
                                (p2pContribAmountMode === 'full' &&
                                  selectableContribMonths.length > 1)
                                  ? ALL_DUE_OPTION
                                  : selectedContribMonthItem?.billingMonth || ''
                              }
                              onChange={(e) => {
                                const bm = e.target.value;
                                onBillingMonthChange(bm);
                                if (p2pContribAmountMode === 'full') {
                                  if (bm === ALL_DUE_OPTION && selectedPayerDues) {
                                    onContribAmountChange(
                                      String(
                                        selectedPayerDues.availableContributionAssignableDue
                                      )
                                    );
                                  } else {
                                    const matched = selectableContribMonths.find(
                                      (m) => m.billingMonth === bm
                                    );
                                    if (matched) {
                                      onContribAmountChange(
                                        String(matched.remainingAssignableAmount)
                                      );
                                    }
                                  }
                                }
                              }}
                              className="w-full min-h-[40px] sm:min-h-0 px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100/80 disabled:dark:bg-slate-900/70 disabled:text-slate-700 disabled:dark:text-slate-300 disabled:cursor-not-allowed"
                            >
                              {selectableContribMonths.length > 1 && selectedPayerDues && (
                                <option value={ALL_DUE_OPTION}>
                                  {t('p2pAllUnpaidMonthsOption', {
                                    count: selectableContribMonths.length,
                                    amount: formatMoney(
                                      selectedPayerDues.availableContributionAssignableDue,
                                      ccy
                                    ),
                                  })}
                                </option>
                              )}
                              {selectableContribMonths.map((m) => (
                                <option key={m.billingMonth} value={m.billingMonth}>
                                  {formatBillingMonth(m.billingMonth)} ·{' '}
                                  {t('p2pDueShortInline', {
                                    amount: formatMoney(m.remainingAssignableAmount, ccy),
                                  })}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="px-2.5 py-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                              {t('p2pNoUnpaidMonthsHint')}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              {t('p2pAmountLabel', { currency: ccy })}
                            </label>
                            {contribScopeMaxAmount > 0 && (
                              <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                                {t('p2pMaxCapShort', {
                                  amount: formatMoney(contribScopeMaxAmount, ccy),
                                })}
                              </span>
                            )}
                          </div>
                          <input
                            type="number"
                            min={1}
                            max={contribScopeMaxAmount || undefined}
                            step="any"
                            readOnly={p2pContribAmountMode === 'full'}
                            value={
                              p2pContribAmountMode === 'full'
                                ? String(contribScopeMaxAmount || '')
                                : p2pContribAmount
                            }
                            onChange={(e) => {
                              onContribAmountModeChange('partial');
                              onContribAmountChange(e.target.value);
                            }}
                            className={`w-full min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 ${
                              p2pContribAmountMode === 'full'
                                ? 'bg-slate-100/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300'
                                : 'bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/35'
                            }`}
                          />
                        </div>
                      </div>

                      {isConsolidatedContrib && (
                        <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium space-y-0.5">
                          <div>
                            {t('p2pConsolidatedMonthsHint', {
                              months: selectableContribMonths
                                .map((m) => formatBillingMonth(m.billingMonth))
                                .join(', '),
                            })}
                          </div>
                          {p2pContribAmountMode === 'full' && (
                            <div className="text-slate-600 dark:text-slate-400 font-normal">
                              {t('p2pSingleOrderFullDueHint')}
                            </div>
                          )}
                        </div>
                      )}

                      {selectedTargetLoan &&
                        selectedTargetRemainingAssignable > 0 &&
                        selectedTargetRemainingAssignable < contribScopeMaxAmount &&
                        plannedContribAmount > selectedTargetRemainingAssignable && (
                          <button
                            type="button"
                            onClick={() => {
                              onContribAmountModeChange('partial');
                              onContribAmountChange(String(selectedTargetRemainingAssignable));
                            }}
                            className="text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            {t('p2pFitTargetRemainingBtn', {
                              amount: formatMoney(selectedTargetRemainingAssignable, ccy),
                            })}
                          </button>
                        )}
                    </div>
                  )}

                  {/* Loan Kisti Component Section */}
                  {includeKistiInForm && (
                    <div className="p-3 rounded-xl border border-teal-200/80 dark:border-teal-900/60 bg-teal-50/35 dark:bg-teal-950/15 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-teal-900 dark:text-teal-200">
                          {t('p2pKistiSectionTitle')}
                        </span>
                        <div className="inline-flex rounded-lg border border-teal-200 dark:border-teal-800 bg-white/90 dark:bg-slate-950 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              onKistiAmountModeChange('full');
                              if (selectableDueInstallments.length > 1 && selectedPayerDues) {
                                onInstallmentNumberChange(ALL_DUE_OPTION);
                                onKistiAmountChange(
                                  String(selectedPayerDues.availableKistiAssignableDue)
                                );
                              } else {
                                onKistiAmountChange(String(kistiScopeMaxAmount));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                              p2pKistiAmountMode === 'full'
                                ? 'bg-teal-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {t('p2pFullDueToggle')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onKistiAmountModeChange('partial');
                              if (
                                kistiScopeMaxAmount > 0 &&
                                (!Number(p2pKistiAmount) ||
                                  Number(p2pKistiAmount) >= kistiScopeMaxAmount)
                              ) {
                                const suggested =
                                  selectedTargetLoan &&
                                  selectedTargetRemainingAssignable > 0 &&
                                  selectedTargetRemainingAssignable < kistiScopeMaxAmount
                                    ? selectedTargetRemainingAssignable
                                    : Math.max(1, Math.round(kistiScopeMaxAmount / 2));
                                onKistiAmountChange(String(suggested));
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                              p2pKistiAmountMode === 'partial'
                                ? 'bg-amber-600 text-white'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {t('p2pPartialToggle')}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            {t('p2pInstallmentNumLabel')}
                          </label>
                          {selectableDueInstallments.length > 0 ? (
                            <select
                              disabled={
                                p2pKistiAmountMode === 'full' &&
                                selectableDueInstallments.length > 1
                              }
                              value={
                                isConsolidatedKisti ||
                                (p2pKistiAmountMode === 'full' &&
                                  selectableDueInstallments.length > 1)
                                  ? ALL_DUE_OPTION
                                  : String(selectedKistiDueItem?.installmentNumber || '')
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                onInstallmentNumberChange(val);
                                if (p2pKistiAmountMode === 'full') {
                                  if (val === ALL_DUE_OPTION && selectedPayerDues) {
                                    onKistiAmountChange(
                                      String(selectedPayerDues.availableKistiAssignableDue)
                                    );
                                  } else {
                                    const matched = selectableDueInstallments.find(
                                      (i) => String(i.installmentNumber) === val
                                    );
                                    if (matched) {
                                      onKistiAmountChange(
                                        String(matched.remainingAssignableAmount)
                                      );
                                    }
                                  }
                                }
                              }}
                              className="w-full min-h-[40px] sm:min-h-0 px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:bg-slate-100/80 disabled:dark:bg-slate-900/70 disabled:text-slate-700 disabled:dark:text-slate-300 disabled:cursor-not-allowed"
                            >
                              {selectableDueInstallments.length > 1 && selectedPayerDues && (
                                <option value={ALL_DUE_OPTION}>
                                  {t('p2pAllDueKistiOption', {
                                    count: selectableDueInstallments.length,
                                    amount: formatMoney(
                                      selectedPayerDues.availableKistiAssignableDue,
                                      ccy
                                    ),
                                  })}
                                </option>
                              )}
                              {selectableDueInstallments.map((inst) => (
                                <option
                                  key={inst.installmentNumber}
                                  value={inst.installmentNumber}
                                >
                                  #{inst.installmentNumber} · {formatShortDate(inst.dueDate)} ·{' '}
                                  {formatMoney(inst.remainingAssignableAmount, ccy)}
                                  {inst.isOverdue ? ` (${t('p2pOverdueTag')})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="px-2.5 py-2 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                              {selectedPayerDues?.hasActiveLoan
                                ? t('p2pNoDueKistiNowHint')
                                : t('p2pPayerNoActiveLoanHint')}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              {t('p2pAmountLabel', { currency: ccy })}
                            </label>
                            {kistiScopeMaxAmount > 0 && (
                              <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                                {t('p2pMaxCapShort', {
                                  amount: formatMoney(kistiScopeMaxAmount, ccy),
                                })}
                              </span>
                            )}
                          </div>
                          <input
                            type="number"
                            min={1}
                            max={kistiScopeMaxAmount || undefined}
                            step="any"
                            readOnly={p2pKistiAmountMode === 'full'}
                            value={
                              p2pKistiAmountMode === 'full'
                                ? String(kistiScopeMaxAmount || '')
                                : p2pKistiAmount
                            }
                            onChange={(e) => {
                              onKistiAmountModeChange('partial');
                              onKistiAmountChange(e.target.value);
                            }}
                            className={`w-full min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 ${
                              p2pKistiAmountMode === 'full'
                                ? 'bg-slate-100/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300'
                                : 'bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-500/35'
                            }`}
                          />
                        </div>
                      </div>

                      {isConsolidatedKisti && (
                        <div className="text-[11px] text-teal-800 dark:text-teal-300 font-medium space-y-0.5">
                          <div>
                            {t('p2pConsolidatedKistiHint', {
                              nums: selectableDueInstallments
                                .map((i) => `#${i.installmentNumber}`)
                                .join(', '),
                            })}
                          </div>
                          {p2pKistiAmountMode === 'full' && (
                            <div className="text-slate-600 dark:text-slate-400 font-normal">
                              {t('p2pSingleOrderFullDueHint')}
                            </div>
                          )}
                        </div>
                      )}

                      {selectedTargetLoan &&
                        selectedTargetRemainingAssignable > 0 &&
                        selectedTargetRemainingAssignable < kistiScopeMaxAmount &&
                        plannedKistiAmount > selectedTargetRemainingAssignable && (
                          <button
                            type="button"
                            onClick={() => {
                              onKistiAmountModeChange('partial');
                              onKistiAmountChange(String(selectedTargetRemainingAssignable));
                            }}
                            className="text-[11px] font-medium text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            {t('p2pFitTargetRemainingBtn', {
                              amount: formatMoney(selectedTargetRemainingAssignable, ccy),
                            })}
                          </button>
                        )}
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="p2p-assignment-note-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {t('p2pNoteLabel')}
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {p2pNote.length}/500
                      </span>
                    </div>
                    <textarea
                      id="p2p-assignment-note-input"
                      rows={3}
                      maxLength={500}
                      value={p2pNote}
                      onChange={(e) => onNoteChange(e.target.value)}
                      placeholder={t('p2pNotePlaceholder')}
                      className="w-full min-h-[76px] px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35 resize-y leading-relaxed"
                    />
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      {t('p2pNoteHint')}
                    </p>
                  </div>

                  {/* Live Summary & Guard Feedback */}
                  {selectedPayerDues && (
                    <div className="p-2.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/85 dark:bg-slate-950/60 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
                        <span className="text-slate-600 dark:text-slate-400">
                          {t('p2pPlannedTransferSummary')}:
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {formatMoney(plannedTotalAmount, ccy)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-slate-500 dark:text-slate-400">
                          {t('p2pRemainingAfterPlan')}:
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {formatMoney(remainingHeadroomAfterPlan, ccy)}
                        </span>
                      </div>
                      {remainingHeadroomAfterPlan > 0 && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 pt-0.5">
                          {t('p2pRemainderRoutingHint', {
                            amount: formatMoney(remainingHeadroomAfterPlan, ccy),
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {p2pValidationError &&
                    (p2pPayerUserId || selectedTargetRemainingAssignable <= 0) && (
                      <div className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/85 dark:bg-rose-950/35 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{p2pValidationError}</span>
                      </div>
                    )}

                  <button
                    type="submit"
                    disabled={
                      p2pSubmitting ||
                      !p2pPayerUserId ||
                      !p2pTargetLoanId ||
                      Boolean(p2pValidationError)
                    }
                    className="w-full min-h-[44px] sm:min-h-0 py-2.5 px-4 rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-sky-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {p2pSubmitting
                        ? t('saving')
                        : p2pMode === 'both'
                          ? t('p2pSubmitBothBtn')
                          : t('p2pSubmitBtn')}
                    </span>
                  </button>
                </form>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
