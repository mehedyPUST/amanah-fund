'use client';

import type { RefObject } from 'react';
import { Check, Eye, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import type { Contribution, FundConfig } from '../../../types/cooperative.ts';
import { formatBillingMonth, formatDateTime, formatMoney } from '../../../utils/format.ts';
import { StatusText } from '../../layout/StatusText.tsx';

export interface ContributionVerificationTabProps {
  loading: boolean;
  currency: FundConfig['currency'];
  searchQuery: string;
  onSearchChange: (value: string) => void;
  pendingContributions: Contribution[];
  filteredPendingContributions: Contribution[];
  eligibleFilteredContributions: Contribution[];
  filteredProcessedCentralContributions: Contribution[];
  isBankDeskRole: boolean;
  isBankHolderMember: boolean;
  isSmsReceiver: boolean;
  canConfirmCentral: boolean;
  centralVerifierOnlyNote: string;
  modalBusy: boolean;
  contribSelectAllRef: RefObject<HTMLInputElement | null>;
  validSelectedContribIds: string[];
  validSelectedContribSet: Set<string>;
  allFilteredContribSelected: boolean;
  selectedContribTotalAmount: number;
  hiddenSelectedContribCount: number;
  canReviewContribution: (c: Contribution) => boolean;
  onToggleSelectAll: () => void;
  onToggleSelect: (id: string) => void;
  onClearSelection: () => void;
  onBulkDecision: (decision: 'approved' | 'rejected') => void;
  onOpenDetails: (c: Contribution) => void;
  onDecision: (c: Contribution, decision: 'approved' | 'rejected') => void;
  onViewMemberProfile?: (memberId: string) => void;
}

export function ContributionVerificationTab({
  loading,
  currency: ccy,
  searchQuery,
  onSearchChange,
  pendingContributions,
  filteredPendingContributions,
  eligibleFilteredContributions,
  filteredProcessedCentralContributions,
  isBankDeskRole,
  isBankHolderMember,
  isSmsReceiver,
  canConfirmCentral,
  centralVerifierOnlyNote,
  modalBusy,
  contribSelectAllRef,
  validSelectedContribIds,
  validSelectedContribSet,
  allFilteredContribSelected,
  selectedContribTotalAmount,
  hiddenSelectedContribCount,
  canReviewContribution,
  onToggleSelectAll,
  onToggleSelect,
  onClearSelection,
  onBulkDecision,
  onOpenDetails,
  onDecision,
  onViewMemberProfile,
}: ContributionVerificationTabProps) {
  const t = useTranslations('CommitteeDesk');

  return (
    <motion.section
      key="tab-contributions"
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -3 }}
      transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
      className="border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl p-3 sm:p-5 space-y-2.5 sm:space-y-3.5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h3 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
            {t('pendingContribHeading', { count: pendingContributions.length })}
          </h3>
          {canConfirmCentral &&
            eligibleFilteredContributions.length > 0 &&
            validSelectedContribIds.length === 0 && (
              <label className="sm:hidden inline-flex items-center gap-1.5 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300 select-none shrink-0">
                <input
                  type="checkbox"
                  checked={allFilteredContribSelected}
                  onChange={onToggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                />
                <span>
                  {t('bulkSelectAllVisible', { count: eligibleFilteredContributions.length })}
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
            placeholder={t('searchContribPlaceholder')}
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

      {loading ? (
        <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {[1, 2, 3].map((row) => (
            <div
              key={row}
              className="px-4 py-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <Skeleton width={260} height={14} />
                <Skeleton width={340} height={12} />
              </div>
              <div className="flex items-center gap-2">
                <Skeleton width={90} height={32} borderRadius={8} />
                <Skeleton width={116} height={32} borderRadius={8} />
              </div>
            </div>
          ))}
        </div>
      ) : filteredPendingContributions.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
          {pendingContributions.length === 0 ? t('allContribProcessed') : t('noContribMatch')}
        </div>
      ) : (
        <>
          {canConfirmCentral &&
            (eligibleFilteredContributions.length > 0 || validSelectedContribIds.length > 0) && (
              <div
                className={`${
                  validSelectedContribIds.length === 0 ? 'hidden sm:flex' : 'flex'
                } flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                  {eligibleFilteredContributions.length > 0 && (
                    <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-slate-800 dark:text-slate-200 select-none min-h-[32px]">
                      <input
                        ref={contribSelectAllRef}
                        type="checkbox"
                        checked={allFilteredContribSelected}
                        onChange={onToggleSelectAll}
                        className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 cursor-pointer"
                      />
                      <span>
                        {t('bulkSelectAllVisible', {
                          count: eligibleFilteredContributions.length,
                        })}
                      </span>
                    </label>
                  )}
                  {validSelectedContribIds.length > 0 && (
                    <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                      {t('bulkSelectedSummary', {
                        count: validSelectedContribIds.length,
                        amount: formatMoney(selectedContribTotalAmount, ccy),
                      })}
                    </span>
                  )}
                  {hiddenSelectedContribCount > 0 && (
                    <span className="text-amber-700 dark:text-amber-400">
                      {t('bulkHiddenByFilter', { count: hiddenSelectedContribCount })}
                    </span>
                  )}
                  {validSelectedContribIds.length > 0 && (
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
                  {validSelectedContribIds.length > 0 && (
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
                        onClick={() => onBulkDecision('approved')}
                        className="min-h-[40px] sm:min-h-0 justify-center px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-sm shadow-emerald-600/20 transition-all active:scale-[0.98]"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {t('bulkApproveBtn', { count: validSelectedContribIds.length })}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onBulkDecision('rejected')}
                        className="min-h-[40px] sm:min-h-0 justify-center px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap transition-all active:scale-[0.98]"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {t('bulkDeclineBtn', { count: validSelectedContribIds.length })}
                        </span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

          <div className="-mx-3 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredPendingContributions.map((c) => {
              const txNo = c.decryptedDetails?.referenceId || c.maskedReference;
              const selectable = canReviewContribution(c);
              const isSelected = validSelectedContribSet.has(c.id);
              return (
                <div
                  key={c.id}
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
                          onChange={() => onToggleSelect(c.id)}
                          aria-label={t('bulkMarkItemAria', {
                            label: `${c.memberName} ${formatBillingMonth(c.billingMonth)}`,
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
                              onClick={() => onViewMemberProfile(c.userId)}
                              className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                            >
                              {c.memberName}
                            </button>
                          ) : (
                            <span>{c.memberName}</span>
                          )}{' '}
                          <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                            ({c.memberCode})
                          </span>
                        </div>
                        <span className="font-mono tabular-nums text-[13px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {formatMoney(c.amount, ccy)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                        <span className="font-mono text-teal-700 dark:text-teal-400 shrink-0">
                          {formatBillingMonth(c.billingMonth)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">
                          {c.providerName} · #{txNo}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!canConfirmCentral ? (
                    <div className="flex items-center gap-2 w-full lg:w-auto shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenDetails(c)}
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
                        onClick={() => onOpenDetails(c)}
                        className="min-h-[38px] sm:min-h-0 justify-center px-2 sm:px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('detailsBtn')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onDecision(c, 'approved')}
                        className="min-h-[38px] sm:min-h-0 justify-center px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[11px] sm:text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('approve')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() => onDecision(c, 'rejected')}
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
                        onClick={() => onOpenDetails(c)}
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
            {t('centralContribHistoryHeading', {
              count: filteredProcessedCentralContributions.length,
            })}
          </h4>
          {filteredProcessedCentralContributions.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
              {t('centralContribHistoryEmpty')}
            </div>
          ) : (
            <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredProcessedCentralContributions.map((c) => {
                const txNo = c.decryptedDetails?.referenceId || c.maskedReference;
                return (
                  <div
                    key={`hist-${c.id}`}
                    className="px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>{c.memberName}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          ({c.memberCode})
                        </span>
                        <span>·</span>
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatMoney(c.amount, ccy)}
                        </span>
                        <span>·</span>
                        <span className="font-mono text-teal-700 dark:text-teal-400">
                          {formatBillingMonth(c.billingMonth)}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-400 font-mono">
                        {c.channel.toUpperCase()} · {c.providerName} · Tx #{txNo}
                      </div>
                      {(c.reviewedAt || c.submittedAt) && (
                        <div className="text-slate-500 dark:text-slate-400">
                          {formatDateTime(c.reviewedAt || c.submittedAt)}
                          {c.reviewerName ? ` · ${c.reviewerName}` : ''}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0">
                      <StatusText status={c.status} />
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
