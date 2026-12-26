import type { CoopRegisterLoanSummary, LoanRequest } from '../../../types/cooperative.ts';

export type LoanFilterKey = 'all' | 'active' | 'repaid' | 'in_review' | 'deferred' | 'rejected';
export type SavingsFilterKey = 'all' | 'approved' | 'pending' | 'rejected';

export const LOAN_IN_REVIEW_SET = new Set<LoanRequest['status']>([
  'pending_manager_review',
  'pending_shura_review',
  'pending_vote',
  'pending_accounts_decision',
  'approved_pending_disbursement',
]);

export const LOAN_REJECTED_SET = new Set<LoanRequest['status']>(['rejected', 'shura_declined']);

export const registerGlassCardBase =
  'backdrop-blur-xl border ring-1 ring-inset ring-white/80 dark:ring-white/[0.06] rounded-2xl shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]';

export const registerInputCls =
  'w-full h-10 sm:h-9 px-3 rounded-xl border border-slate-200/90 dark:border-[#1c4456] bg-white/95 dark:bg-[#001A24]/95 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 shadow-[inset_0_1px_2px_rgba(15,23,42,0.03)] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 dark:focus:ring-[#00ED64]/20 focus:border-emerald-600 dark:focus:border-[#00ED64]/70 transition-colors';

export function getRepaymentPct(loan: CoopRegisterLoanSummary): number {
  if (!loan.amount || loan.amount <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((loan.totalRepaid / loan.amount) * 100)));
}
