'use client';

import type { RefObject } from 'react';
import { Check, Eye, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type {
  FundConfig,
  InstallmentItem,
  InstallmentSubmissionEntry,
  LoanRequest,
} from '../../../types/cooperative.ts';
import { formatDateTime, formatMoney } from '../../../utils/format.ts';
import { StatusText } from '../../layout/StatusText.tsx';

export interface InstallmentVerificationEntry {
  loan: LoanRequest;
  inst: InstallmentItem;
  submission: InstallmentSubmissionEntry | undefined;
}

export interface InstallmentVerificationTabProps {
  currency: FundConfig['currency'];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  pendingInstallments: InstallmentVerificationEntry[];
  filteredPendingInstallments: InstallmentVerificationEntry[];
  eligibleFilteredInstallments: InstallmentVerificationEntry[];
  processedCentralInstallments: InstallmentVerificationEntry[];
  isBankDeskRole: boolean;
  isBankHolderMember: boolean;
  isSmsReceiver: boolean;
  canConfirmCentral: boolean;
  centralVerifierOnlyNote: string;
  modalBusy: boolean;
  instSelectAllRef: RefObject<HTMLInputElement | null>;
  validSelectedInstKeys: string[];
  validSelectedInstSet: Set<string>;
  allFilteredInstSelected: boolean;
  hasGroupedPendingInstallments: boolean;
  selectedInstTotalAmount: number;
  hiddenSelectedInstCount: number;
  instBatchGroupCounts: Map<string, number>;
  getInstEntryKey: (item: InstallmentVerificationEntry) => string;
  getInstBatchGroupKey: (item: InstallmentVerificationEntry) => string | null;
  canReviewInstallment: (item: InstallmentVerificationEntry) => boolean;
  onToggleSelectAll: () => void;
  onToggleSelect: (item: InstallmentVerificationEntry) => void;
  onClearSelection: () => void;
  onBulkDecision: (decision: 'approve' | 'reject') => void;
  onOpenDetails: (
    loan: LoanRequest,
    inst: InstallmentItem,
    submission: InstallmentSubmissionEntry | undefined,
    isGroupedBatch: boolean
  ) => void;
  onDecision: (
    loan: LoanRequest,
    installmentNumber: number,
    decision: 'approve' | 'reject',
    submission: InstallmentSubmissionEntry | undefined
  ) => void;
  onViewMemberProfile?: (memberId: string) => void;
}

export function InstallmentVerificationTab({
  currency: ccy,
  searchQuery,
  onSearchChange,
  pendingInstallments,
  filteredPendingInstallments,
  eligibleFilteredInstallments,
  processedCentralInstallments,
  isBankDeskRole,
  isBankHolderMember,
  isSmsReceiver,
  canConfirmCentral,
  centralVerifierOnlyNote,
  modalBusy,
  instSelectAllRef,
  validSelectedInstKeys,
  validSelectedInstSet,
  allFilteredInstSelected,
  hasGroupedPendingInstallments,
  selectedInstTotalAmount,
  hiddenSelectedInstCount,
  instBatchGroupCounts,
  getInstEntryKey,
  getInstBatchGroupKey,
  canReviewInstallment,
  onToggleSelectAll,
  onToggleSelect,
  onClearSelection,
  onBulkDecision,
  onOpenDetails,
  onDecision,
  onViewMemberProfile,
}: InstallmentVerificationTabProps) {
  const t = useTranslations('CommitteeDesk');

  return (
    <motion.section
      key="tab-installments"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
      className="border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-5 space-y-2.5 sm:space-y-3.5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h3 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
            {t('installmentsHeading', { count: pendingInstallments.length })}
          </h3>
          {canConfirmCentral &&
            eligibleFilteredInstallments.length > 0 &&
            validSelectedInstKeys.length === 0 &&
            !hasGroupedPendingInstallments && (
              <label className="sm:hidden inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300 select-none shrink-0">
                <input
                  type="checkbox"
                  checked={allFilteredInstSelected}
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                />
                <span>
                  {t('bulkSelectAllVisible', { count: eligibleFilteredInstallments.length })}
                </span>
              </label>
            )}
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('searchInstallmentsPlaceholder')}
            className="w-full min-h-[38px] sm:min-h-0 pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-colors"
          />
        </div>
      </div>

      {isBankDeskRole && (
        <div className="p-3 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/75 dark:bg-sky-950/30 text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
          {t('centralAccountOnlyNotice')}
        </div>
      )}

      {isBankHolderMember && !isSmsReceiver && (
        <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/75 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <div className="font-semibold">{t('bankHolderOfflineTitle')}</div>
          <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
            {t('bankHolderOfflineDesc')}
          </p>
        </div>
      )}

      {filteredPendingInstallments.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
          {pendingInstallments.length === 0 ? t('installmentsEmpty') : t('noInstallmentMatch')}
        </div>
      ) : (
        <>
          {canConfirmCentral &&
            (eligibleFilteredInstallments.length > 0 || validSelectedInstKeys.length > 0) && (
              <div
                className={`${
                  validSelectedInstKeys.length === 0 && !hasGroupedPendingInstallments
                    ? 'hidden sm:block'
                    : 'block'
                } space-y-1.5 px-3 py-2 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                    {eligibleFilteredInstallments.length > 0 && (
                      <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800 dark:text-slate-200 select-none min-h-[32px]">
                        <input
                          ref={instSelectAllRef}
                          type="checkbox"
                          checked={allFilteredInstSelected}
                          onChange={onToggleSelectAll}
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                        />
                        <span>
                          {t('bulkSelectAllVisible', {
                            count: eligibleFilteredInstallments.length,
                          })}
                        </span>
                      </label>
                    )}
                    {validSelectedInstKeys.length > 0 && (
                      <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                        {t('bulkSelectedSummary', {
                          count: validSelectedInstKeys.length,
                          amount: formatMoney(selectedInstTotalAmount, ccy),
                        })}
                      </span>
                    )}
                    {hiddenSelectedInstCount > 0 && (
                      <span className="text-amber-700 dark:text-amber-400">
                        {t('bulkHiddenByFilter', { count: hiddenSelectedInstCount })}
                      </span>
                    )}
                    {validSelectedInstKeys.length > 0 && (
                      <button
                        type="button"
                        onClick={onClearSelection}
                        className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 underline cursor-pointer"
                      >
                        {t('bulkClearSelection')}
                      </button>
                    )}
                  </div>

                  <AnimatePresence initial={false}>
                    {validSelectedInstKeys.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.14 }}
                        className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto"
                      >
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => onBulkDecision('approve')}
                          className="min-h-[40px] sm:min-h-0 justify-center px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {t('bulkApproveBtn', { count: validSelectedInstKeys.length })}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={modalBusy}
                          onClick={() => onBulkDecision('reject')}
                          className="min-h-[40px] sm:min-h-0 justify-center px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-all active:scale-[0.98]"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {t('bulkDeclineBtn', { count: validSelectedInstKeys.length })}
                          </span>
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                {hasGroupedPendingInstallments && (
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    {t('bulkGroupedAutoSelectHint')}
                  </div>
                )}
              </div>
            )}

          <div className="-mx-3 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPendingInstallments.map((item) => {
              const { loan, inst, submission } = item;
              const key = getInstEntryKey(item);
              const txNo =
                submission?.decryptedReceipt?.referenceId ||
                submission?.maskedReference ||
                inst.decryptedReceipt?.referenceId ||
                inst.maskedReference;
              const providerLabel = submission?.repaymentProvider || inst.repaymentProvider;
              const channelLabel = submission?.repaymentChannel || inst.repaymentChannel;
              const amountValue = submission?.amount ?? inst.amount;
              const isPartialEntry = Boolean(submission && submission.amount < inst.amount);
              const groupKey = getInstBatchGroupKey(item);
              const isGroupedBatch = Boolean(
                groupKey && (instBatchGroupCounts.get(groupKey) || 0) > 1
              );
              const selectable = canReviewInstallment(item);
              const isSelected = validSelectedInstSet.has(key);
              return (
                <div
                  key={key}
                  className={`px-3 py-2.5 sm:px-5 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 lg:gap-4 transition-colors ${
                    isSelected
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/25'
                      : 'hover:bg-emerald-50/20 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    {selectable && (
                      <label className="pt-0.5 -ml-1 pl-1 pr-0.5 pb-1 flex items-center justify-center shrink-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(item)}
                          aria-label={t('bulkMarkItemAria', {
                            label: `${loan.borrowerName} #${inst.installmentNumber}`,
                          })}
                          className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                        />
                      </label>
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-[13px] font-semibold text-slate-900 dark:text-white truncate min-w-0">
                          {onViewMemberProfile ? (
                            <button
                              type="button"
                              onClick={() => onViewMemberProfile(loan.borrowerId)}
                              className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                            >
                              {loan.borrowerName}
                            </button>
                          ) : (
                            <span>{loan.borrowerName}</span>
                          )}{' '}
                          <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                            ({loan.borrowerCode})
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[13px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {formatMoney(amountValue, ccy)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="font-mono text-teal-700 dark:text-teal-400 shrink-0">
                          {t('installmentRowLabel', {
                            id: loan.applicationId || loan.id,
                            num: inst.installmentNumber,
                          })}
                        </span>
                        {isGroupedBatch && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 text-[10px] font-semibold shrink-0">
                            {t('bulkGroupBadge')}
                          </span>
                        )}
                        {isPartialEntry && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 text-[10px] font-semibold shrink-0">
                            {t('p2pPartialBadge')}
                          </span>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {providerLabel || channelLabel?.toUpperCase()} · #{txNo}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!canConfirmCentral ? (
                    <div className="flex items-center gap-2 w-full lg:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenDetails(loan, inst, submission, isGroupedBatch)}
                        className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('detailsBtn')}</span>
                      </button>
                      <span className="flex-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-center truncate">
                        {centralVerifierOnlyNote}
                      </span>
                    </div>
                  ) : selectable ? (
                    <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-2 shrink-0 w-full lg:w-auto">
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onOpenDetails(loan, inst, submission, isGroupedBatch)}
                        className="min-h-[38px] sm:min-h-0 justify-center px-2 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('detailsBtn')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() =>
                          onDecision(loan, inst.installmentNumber, 'approve', submission)
                        }
                        className="min-h-[38px] sm:min-h-0 justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('accept')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() =>
                          onDecision(loan, inst.installmentNumber, 'reject', submission)
                        }
                        className="min-h-[38px] sm:min-h-0 justify-center px-2 sm:px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
                      >
                        <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('decline')}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 w-full lg:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenDetails(loan, inst, submission, isGroupedBatch)}
                        className="min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('detailsBtn')}</span>
                      </button>
                      <span className="flex-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-center truncate">
                        {t('peerAdminRequired')}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {isBankDeskRole && (
        <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t('centralInstallmentHistoryHeading', {
              count: processedCentralInstallments.length,
            })}
          </h4>
          {processedCentralInstallments.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
              {t('centralInstallmentHistoryEmpty')}
            </div>
          ) : (
            <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {processedCentralInstallments.map(({ loan, inst, submission }) => {
                const key = `hist-${loan.id}#${inst.installmentNumber}#${submission?.id || 'main'}`;
                const txNo =
                  submission?.decryptedReceipt?.referenceId ||
                  submission?.maskedReference ||
                  inst.decryptedReceipt?.referenceId ||
                  inst.maskedReference ||
                  '—';
                const providerLabel = submission?.repaymentProvider || inst.repaymentProvider || '—';
                const channelLabel =
                  submission?.repaymentChannel || inst.repaymentChannel || 'bank';
                const amountValue = submission?.amount ?? inst.amount;
                const displayStatus = submission?.status || inst.status;
                const timestamp =
                  submission?.rejectedAt ||
                  submission?.paidAt ||
                  submission?.submittedAt ||
                  inst.paidAt ||
                  inst.submittedAt;
                const reviewer = submission?.verifierName || inst.verifierName;
                return (
                  <div
                    key={key}
                    className="px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>{loan.borrowerName}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          ({loan.borrowerCode})
                        </span>
                        <span>·</span>
                        <span className="font-mono text-teal-700 dark:text-teal-400">
                          #{inst.installmentNumber}
                        </span>
                        <span>·</span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatMoney(amountValue, ccy)}
                        </span>
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-400">
                        {channelLabel.toUpperCase()} · {providerLabel} · Tx #{txNo}
                      </div>
                      {timestamp && (
                        <div className="text-slate-500 dark:text-slate-400">
                          {formatDateTime(timestamp)}
                          {reviewer ? ` · ${reviewer}` : ''}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0">
                      <StatusText status={displayStatus} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
}
