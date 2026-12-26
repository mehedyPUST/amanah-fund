'use client';

import { Check, HandCoins } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig, LoanRequest } from '../../../types/cooperative.ts';
import { formatMoney } from '../../../utils/format.ts';
import { StatusText } from '../../layout/StatusText.tsx';

interface CentralChequeDisbursementsPanelProps {
  currentUserId: string;
  currency: FundConfig['currency'];
  isBankHolderMember: boolean;
  chequeBusy: boolean;
  chequePendingLoans: LoanRequest[];
  chequeDisbursedLoans: LoanRequest[];
  onOpenChequeEntryModal: (loan: LoanRequest) => void;
}

export function CentralChequeDisbursementsPanel({
  currentUserId,
  currency: ccy,
  isBankHolderMember,
  chequeBusy,
  chequePendingLoans,
  chequeDisbursedLoans,
  onOpenChequeEntryModal,
}: CentralChequeDisbursementsPanelProps) {
  const t = useTranslations('ManagerDesk');

  return (
    <section className="amanah-card-teal backdrop-blur-xl border border-teal-200/85 dark:border-teal-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
      <div className="space-y-0.5">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
          <HandCoins className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span>{t('chequeSectionTitle', { count: chequePendingLoans.length })}</span>
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          {t('chequeSectionSubtitle')}
        </p>
      </div>

      {chequePendingLoans.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
          {t('chequeSectionEmpty')}
        </div>
      ) : (
        <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {chequePendingLoans.map((loan) => {
            const isSelf = loan.borrowerId === currentUserId;
            const chequeMeta = loan.centralChequeDisbursement;
            return (
              <div
                key={`cheque-pending-${loan.id}`}
                className="px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 text-xs min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                    <span className="font-mono">{loan.applicationId || loan.id}</span>
                    <span>·</span>
                    <span>{loan.borrowerName}</span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      ({loan.borrowerCode})
                    </span>
                    <span>·</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      {formatMoney(loan.amount, ccy)}
                    </span>
                  </div>
                  {chequeMeta && (
                    <div className="text-slate-600 dark:text-slate-400">
                      {t('chequeMarkedByPrefix', { name: chequeMeta.markedByName })}
                      {chequeMeta.note ? ` · ${chequeMeta.note}` : ''}
                    </div>
                  )}
                </div>
                <div className="shrink-0">
                  {isBankHolderMember && !isSelf ? (
                    <button
                      type="button"
                      disabled={chequeBusy}
                      onClick={() => onOpenChequeEntryModal(loan)}
                      className="min-h-[42px] sm:min-h-0 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('enterChequeBtn')}</span>
                    </button>
                  ) : (
                    <span className="px-2.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-700 dark:text-amber-300">
                      {t('selfSubmittedPayoutNote')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {chequeDisbursedLoans.length > 0 && (
        <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t('chequeHistoryHeading', { count: chequeDisbursedLoans.length })}
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {chequeDisbursedLoans.map((loan) => {
              const meta = loan.centralChequeDisbursement!;
              return (
                <div
                  key={`cheque-done-${loan.id}`}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                      <span className="font-mono">{loan.applicationId || loan.id}</span>
                      <span>·</span>
                      <span>{loan.borrowerName}</span>
                      <span>·</span>
                      <span className="font-mono text-emerald-700 dark:text-emerald-400">
                        {formatMoney(loan.amount, ccy)}
                      </span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400 font-mono">
                      {t('chequeEnteredByPrefix', {
                        cheque: meta.chequeNumber || '—',
                        bank: meta.bankName || 'Cooperative Bank',
                        name: meta.enteredByName || '—',
                      })}
                    </div>
                  </div>
                  <StatusText status={loan.status} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
