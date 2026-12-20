'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Skeleton from 'react-loading-skeleton';
import {
  ArrowRight,
  ArrowRightLeft,
  Ban,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  HandCoins,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type {
  CentralAccountConfig,
  FundConfig,
  LoanRequest,
  P2pMemberDuesSummary,
  P2pPaymentAssignment,
  P2pTargetLoanOption,
} from '../types/coop.ts';
import {
  formatCentralAccountSummary,
  isCentralAccountConfigured,
} from '../utils/centralAccount.ts';
import { formatBillingMonth, formatMoney, round2 } from '../utils/format.ts';
import { StatusText } from './StatusText.tsx';

export type HisabSubTab = 'dues' | 'applications' | 'ledger';
type DuesFilter = 'all' | 'has_due' | 'assigned' | 'central' | 'cleared';

interface HisabDeskDuesPanelProps {
  ccy: FundConfig['currency'];
  centralAccount?: CentralAccountConfig | null;
  currentMonthKey: string;
  relevantMonth: string;
  onRelevantMonthChange: (month: string) => void;
  subTab: HisabSubTab;
  onSubTabChange: (tab: HisabSubTab) => void;
  payerDuesList: P2pMemberDuesSummary[];
  loadingDues: boolean;
  eligibleTargets: P2pTargetLoanOption[];
  otherLoanApplications: LoanRequest[];
  assignments: P2pPaymentAssignment[];
  canActAsAccountsCommittee: boolean;
  modalBusy: boolean;
  onViewMemberProfile?: (memberId: string) => void;
  onAssignForMember: (memberId: string) => void;
  onAssignForLoan: (loanId: string) => void;
  onCancelAssignment: (item: P2pPaymentAssignment) => void;
  ledgerContent: ReactNode;
}

export function HisabDeskDuesPanel({
  ccy,
  centralAccount,
  currentMonthKey,
  relevantMonth,
  onRelevantMonthChange,
  subTab,
  onSubTabChange,
  payerDuesList,
  loadingDues,
  eligibleTargets,
  otherLoanApplications,
  assignments,
  canActAsAccountsCommittee,
  modalBusy,
  onViewMemberProfile,
  onAssignForMember,
  onAssignForLoan,
  onCancelAssignment,
  ledgerContent,
}: HisabDeskDuesPanelProps) {
  const t = useTranslations('ManagerDesk');
  const th = useTranslations('ManagerDesk.hisabDesk');
  const [search, setSearch] = useState('');
  const [duesFilter, setDuesFilter] = useState<DuesFilter>('all');

  const isCentralSet = isCentralAccountConfigured(centralAccount);
  const centralSummary = formatCentralAccountSummary(centralAccount);

  const hasOpenTargetLoan = useMemo(
    () =>
      eligibleTargets.some(
        (target) => (target.remainingAssignableAmount ?? target.remainingToFund) > 0
      ),
    [eligibleTargets]
  );

  const totals = useMemo(() => {
    let totalMonthDue = 0;
    let totalAssignedOpen = 0;
    let totalDefaultCentral = 0;
    let assignedMemberCount = 0;
    for (const m of payerDuesList) {
      totalMonthDue = round2(totalMonthDue + (m.relevantMonthTotalDueBeforeP2p || 0));
      const committed = round2(
        (m.totalOpenP2pAssignedAmount || 0) + (m.totalInFlightP2pSubmittedAmount || 0)
      );
      totalAssignedOpen = round2(totalAssignedOpen + committed);
      totalDefaultCentral = round2(totalDefaultCentral + (m.remainingAssignableTotalDue || 0));
      if (committed > 0 || (m.openCommitments && m.openCommitments.length > 0)) {
        assignedMemberCount += 1;
      }
    }
    return {
      totalMonthDue,
      totalAssignedOpen,
      totalDefaultCentral,
      assignedMemberCount,
    };
  }, [payerDuesList]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payerDuesList.filter((m) => {
      if (q) {
        const hit =
          m.memberName.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q) ||
          (m.openCommitments || []).some(
            (c) =>
              c.recipientName.toLowerCase().includes(q) ||
              (c.targetApplicationId || '').toLowerCase().includes(q)
          );
        if (!hit) return false;
      }
      const hasCommitments = (m.openCommitments || []).length > 0;
      const hasDue = m.totalDueBeforeP2p > 0 || m.relevantMonthTotalDueBeforeP2p > 0;
      const hasCentralRemainder = m.remainingAssignableTotalDue > 0;
      switch (duesFilter) {
        case 'has_due':
          return hasDue;
        case 'assigned':
          return hasCommitments;
        case 'central':
          return hasCentralRemainder;
        case 'cleared':
          return !hasDue && !hasCommitments;
        default:
          return true;
      }
    });
  }, [payerDuesList, search, duesFilter]);

  const assignmentsByLoan = useMemo(() => {
    const map = new Map<string, P2pPaymentAssignment[]>();
    for (const a of assignments) {
      if (a.status === 'cancelled') continue;
      const existing = map.get(a.targetLoanId);
      if (existing) existing.push(a);
      else map.set(a.targetLoanId, [a]);
    }
    return map;
  }, [assignments]);

  const subTabs: Array<{
    id: HisabSubTab;
    label: string;
    count: number;
    Icon: typeof Users;
  }> = [
    {
      id: 'dues',
      label: th('subTabDues'),
      count: payerDuesList.length,
      Icon: Users,
    },
    {
      id: 'applications',
      label: th('subTabApplications'),
      count: eligibleTargets.length,
      Icon: HandCoins,
    },
    {
      id: 'ledger',
      label: th('subTabLedger'),
      count: assignments.length,
      Icon: ArrowRightLeft,
    },
  ];

  const filterOptions: Array<{ id: DuesFilter; label: string }> = [
    { id: 'all', label: th('filterAll') },
    { id: 'has_due', label: th('filterDue') },
    { id: 'assigned', label: th('filterAssigned') },
    { id: 'central', label: th('filterCentral') },
    { id: 'cleared', label: th('filterCleared') },
  ];

  return (
    <div className="space-y-4">
      {/* Header + Sub-Tabs + Summary Strip */}
      <section className="amanah-card-sky border border-sky-200/85 dark:border-sky-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-sky-700 dark:text-sky-400">
              <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{th('eyebrow')}</span>
            </div>
            <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              {th('heading')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {th('description')}
            </p>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0 self-start lg:self-center">
            <span>{th('monthLabel')}</span>
            <input
              type="month"
              max={currentMonthKey}
              value={relevantMonth}
              onChange={(e) => {
                const val = e.target.value;
                if (!val || val <= currentMonthKey) {
                  onRelevantMonthChange(val || currentMonthKey);
                } else {
                  onRelevantMonthChange(currentMonthKey);
                }
              }}
              className="min-h-[40px] sm:min-h-0 px-3 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            />
          </label>
        </div>

        {/* 4 Directive Summary Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-950/60 p-3">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {th('kpiTotalDue')}
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {loadingDues ? <Skeleton width={80} height={22} /> : formatMoney(totals.totalMonthDue, ccy)}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {formatBillingMonth(relevantMonth)}
            </div>
          </div>

          <div className="rounded-xl border border-sky-200/80 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-3">
            <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300">
              {th('kpiAssignedP2p')}
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-sky-800 dark:text-sky-200">
              {loadingDues ? <Skeleton width={80} height={22} /> : formatMoney(totals.totalAssignedOpen, ccy)}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-sky-700/80 dark:text-sky-300/80">
              {totals.assignedMemberCount} / {payerDuesList.length}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3">
            <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
              {th('kpiDefaultCentral')}
            </div>
            <div className="mt-1 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-200">
              {loadingDues ? <Skeleton width={80} height={22} /> : formatMoney(totals.totalDefaultCentral, ccy)}
            </div>
            <div className="mt-0.5 text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
              {th('defaultCentralLabel')}
            </div>
          </div>

          <div
            className={`rounded-xl border p-3 ${
              isCentralSet
                ? 'border-teal-200/80 dark:border-teal-800/60 bg-teal-50/70 dark:bg-teal-950/30'
                : 'border-amber-200/85 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/30'
            }`}
          >
            <div
              className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                isCentralSet
                  ? 'text-teal-700 dark:text-teal-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              <Building2 className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{th('kpiCentralInfo')}</span>
            </div>
            <div
              className={`mt-1 text-xs sm:text-sm font-semibold truncate ${
                isCentralSet
                  ? 'text-teal-900 dark:text-teal-100 font-mono'
                  : 'text-amber-800 dark:text-amber-200'
              }`}
              title={centralSummary || th('centralNotSet')}
            >
              {isCentralSet ? centralSummary : th('centralNotSet')}
            </div>
            <div
              className={`mt-0.5 text-[11px] leading-snug ${
                isCentralSet
                  ? 'text-teal-700/80 dark:text-teal-300/80'
                  : 'text-amber-700/90 dark:text-amber-300/90'
              }`}
            >
              {isCentralSet ? th('centralConfiguredSub') : th('centralNotSetSub')}
            </div>
          </div>
        </div>

        {/* Sub-tab Navigation */}
        <div className="flex flex-nowrap sm:flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/75 overflow-x-auto no-scrollbar max-w-full">
          {subTabs.map((item) => {
            const active = subTab === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSubTabChange(item.id)}
                className={`relative min-h-[38px] sm:min-h-0 px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-sky-900 dark:text-sky-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="hisab-desk-subtab-pill"
                    transition={{ type: 'spring', bounce: 0.18, duration: 0.35 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-slate-900 ring-1 ring-sky-500/25 shadow-xs"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" aria-hidden="true" />
                <span className="relative z-10">{item.label}</span>
                <span className="relative z-10 px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait" initial={false}>
        {/* SUB-TAB 1: ALL MEMBERS & DUES */}
        {subTab === 'dues' && (
          <motion.section
            key="hisab-subtab-dues"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.15 }}
            className="amanah-card-emerald border border-emerald-200/85 dark:border-emerald-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative w-full md:w-72">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={th('searchPlaceholder')}
                  className="w-full min-h-[40px] sm:min-h-0 pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {filterOptions.map((opt) => {
                  const active = duesFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDuesFilter(opt.id)}
                      className={`min-h-[34px] sm:min-h-0 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-700 bg-white/75 dark:bg-slate-950/50 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {loadingDues ? (
              <div className="space-y-2.5">
                {[1, 2, 3, 4].map((row) => (
                  <Skeleton key={row} height={60} borderRadius={12} />
                ))}
              </div>
            ) : filteredMembers.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
                {th('noMembersMatch')}
              </div>
            ) : (
              <div className="-mx-4 sm:-mx-5 overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-y border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400">
                      <th className="py-2.5 px-4 sm:px-5 font-semibold whitespace-nowrap">
                        {th('colMember')}
                      </th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        {th('colDue')}
                      </th>
                      <th className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        {th('colInstruction')}
                      </th>
                      {canActAsAccountsCommittee && (
                        <th className="py-2.5 px-4 sm:px-5 font-semibold text-right whitespace-nowrap">
                          {th('colAction')}
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredMembers.map((member) => {
                      const monthDue = round2(member.relevantMonthTotalDueBeforeP2p || 0);
                      const arrears = round2(Math.max(0, member.totalDueBeforeP2p - monthDue));
                      const commitments = member.openCommitments || [];
                      const centralRemainder = round2(
                        Math.max(0, member.remainingAssignableTotalDue || 0)
                      );
                      const isCleared =
                        member.totalDueBeforeP2p <= 0 && commitments.length === 0;

                      return (
                        <tr
                          key={member.memberId}
                          className="hover:bg-emerald-50/25 dark:hover:bg-slate-800/35 transition-colors align-top"
                        >
                          <td className="py-3.5 px-4 sm:px-5 min-w-[180px]">
                            <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                              {onViewMemberProfile ? (
                                <button
                                  type="button"
                                  onClick={() => onViewMemberProfile(member.memberId)}
                                  className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer text-left"
                                >
                                  {member.memberName}
                                </button>
                              ) : (
                                <span>{member.memberName}</span>
                              )}
                              <span className="font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                ({member.memberCode})
                              </span>
                            </div>
                            {member.hasActiveLoan && (
                              <div className="mt-0.5 text-[11px] text-teal-700 dark:text-teal-400 font-medium">
                                {th('activeLoanTag')}
                                {member.activeLoanApplicationId
                                  ? ` · ${member.activeLoanApplicationId}`
                                  : ''}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-3 min-w-[175px]">
                            <div className="font-mono tabular-nums font-bold text-sm text-slate-900 dark:text-white">
                              {formatMoney(monthDue, ccy)}
                            </div>
                            <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-2">
                              <span>
                                {th('savingsLabel')}:{' '}
                                {formatMoney(member.currentMonthContributionRemainingDue, ccy)}
                              </span>
                              {member.currentRelevantKistiDueBeforeP2p > 0 && (
                                <span>
                                  · {th('kistiLabel')}:{' '}
                                  {formatMoney(member.currentRelevantKistiDueBeforeP2p, ccy)}
                                </span>
                              )}
                            </div>
                            {arrears > 0 && (
                              <div className="mt-0.5 text-[11px] font-mono text-amber-700 dark:text-amber-300">
                                {th('arrearsInline', {
                                  amount: formatMoney(arrears, ccy),
                                  total: formatMoney(member.totalDueBeforeP2p, ccy),
                                })}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-3 min-w-[260px]">
                            {isCleared ? (
                              <div className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>{th('clearedLabel')}</span>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {commitments.map((c) => (
                                  <div
                                    key={c.assignmentId}
                                    className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]"
                                  >
                                    <ArrowRight
                                      className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0"
                                      aria-hidden="true"
                                    />
                                    <span className="font-semibold text-sky-800 dark:text-sky-300">
                                      {th('assignedToLabel', {
                                        name: c.recipientName,
                                        code: c.recipientCode,
                                      })}
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                      {formatMoney(c.assignedAmount, ccy)}
                                    </span>
                                    <span className="text-slate-500 dark:text-slate-400">
                                      ·{' '}
                                      {c.paymentType === 'contribution'
                                        ? th('savingsLabel')
                                        : th('kistiLabel')}
                                    </span>
                                    {c.isPartial && (
                                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                        · {th('partialTag')}
                                      </span>
                                    )}
                                    <span
                                      className={
                                        c.status === 'submitted'
                                          ? 'text-sky-700 dark:text-sky-400 font-medium'
                                          : 'text-amber-700 dark:text-amber-300 font-medium'
                                      }
                                    >
                                      ·{' '}
                                      {c.status === 'submitted'
                                        ? th('submittedTag')
                                        : th('openTag')}
                                    </span>
                                  </div>
                                ))}

                                {centralRemainder > 0 && (
                                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
                                    <Building2
                                      className={`w-3 h-3 shrink-0 ${
                                        isCentralSet
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-amber-600 dark:text-amber-400'
                                      }`}
                                      aria-hidden="true"
                                    />
                                    <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                                      {th('defaultCentralLabel')}
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                      {formatMoney(centralRemainder, ccy)}
                                    </span>
                                    <span
                                      className={
                                        isCentralSet
                                          ? 'font-mono text-slate-600 dark:text-slate-400'
                                          : 'font-medium text-amber-700 dark:text-amber-300'
                                      }
                                    >
                                      · {isCentralSet ? centralSummary : th('centralNotSet')}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                          </td>

                          {canActAsAccountsCommittee && (
                            <td className="py-3.5 px-4 sm:px-5 text-right whitespace-nowrap">
                              {centralRemainder > 0 && hasOpenTargetLoan ? (
                                <button
                                  type="button"
                                  onClick={() => onAssignForMember(member.memberId)}
                                  className="min-h-[34px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{th('assignBtn')}</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                  —
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </motion.section>
        )}

        {/* SUB-TAB 2: QARD HASAN APPLICATIONS & MEMBER ASSIGNMENT */}
        {subTab === 'applications' && (
          <motion.div
            key="hisab-subtab-applications"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.15 }}
            className="space-y-4"
          >
            <section className="amanah-card-teal border border-teal-200/85 dark:border-teal-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
              <div className="space-y-0.5">
                <h4 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <HandCoins className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span>{th('appsHeading', { count: eligibleTargets.length })}</span>
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {th('appsDesc')}
                </p>
              </div>

              {eligibleTargets.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-center text-slate-500 dark:text-slate-400">
                  {th('appsEmpty')}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {eligibleTargets.map((target) => {
                    const settled = round2(Math.max(0, target.p2pFundedAmount || 0));
                    const submitted = round2(
                      Math.max(0, target.p2pInFlightSubmittedAmount || 0)
                    );
                    const openAssigned = round2(
                      Math.max(0, target.p2pOpenAssignedAmount || 0)
                    );
                    const remaining = round2(
                      Math.max(
                        0,
                        target.remainingAssignableAmount ?? target.remainingToFund ?? 0
                      )
                    );
                    const total = Math.max(1, target.amount);
                    const settledPct = Math.min(100, (settled / total) * 100);
                    const submittedPct = Math.min(100 - settledPct, (submitted / total) * 100);
                    const openPct = Math.min(
                      100 - settledPct - submittedPct,
                      (openAssigned / total) * 100
                    );
                    const loanAssignments = assignmentsByLoan.get(target.loanId) || [];

                    return (
                      <div
                        key={target.loanId}
                        className="rounded-2xl border border-slate-200/85 dark:border-slate-800 bg-white/85 dark:bg-slate-950/60 p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono font-semibold text-sky-700 dark:text-sky-400">
                                {target.applicationId || target.loanId}
                              </span>
                              <span
                                className={`font-semibold ${
                                  target.urgencyLevel === 'emergency'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : target.urgencyLevel === 'high'
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                · {t(`urgencyLabel_${target.urgencyLevel}`)}
                              </span>
                              {remaining <= 0 && (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  · {th('fullyCovered')}
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                              {onViewMemberProfile ? (
                                <button
                                  type="button"
                                  onClick={() => onViewMemberProfile(target.borrowerId)}
                                  className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  {target.borrowerName}
                                </button>
                              ) : (
                                <span>{target.borrowerName}</span>
                              )}
                              <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                                ({target.borrowerCode})
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                                {formatMoney(target.amount, ccy)}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {target.payoutChannel.toUpperCase()} · {target.provider} ·{' '}
                              {target.disbursementAccount || target.accountMasked}
                            </div>
                          </div>

                          {canActAsAccountsCommittee && remaining > 0 && (
                            <button
                              type="button"
                              onClick={() => onAssignForLoan(target.loanId)}
                              className="min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                            >
                              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{th('assignMemberBtn')}</span>
                            </button>
                          )}
                        </div>

                        {/* Segmented Funding Bar */}
                        <div className="space-y-1.5">
                          <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden flex">
                            {settledPct > 0 && (
                              <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${settledPct}%` }}
                              />
                            )}
                            {submittedPct > 0 && (
                              <div
                                className="h-full bg-sky-500 transition-all duration-300"
                                style={{ width: `${submittedPct}%` }}
                              />
                            )}
                            {openPct > 0 && (
                              <div
                                className="h-full bg-amber-500 transition-all duration-300"
                                style={{ width: `${openPct}%` }}
                              />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {th('settledLabel')}: {formatMoney(settled, ccy)}
                              </span>
                              {submitted > 0 && (
                                <span className="text-sky-700 dark:text-sky-400">
                                  {th('submittedShort')}: {formatMoney(submitted, ccy)}
                                </span>
                              )}
                              {openAssigned > 0 && (
                                <span className="text-amber-700 dark:text-amber-300">
                                  {th('assignedShort')}: {formatMoney(openAssigned, ccy)}
                                </span>
                              )}
                            </div>
                            <span
                              className={
                                remaining > 0
                                  ? 'font-bold text-slate-900 dark:text-white'
                                  : 'font-semibold text-emerald-700 dark:text-emerald-400'
                              }
                            >
                              {th('remainingToAssign')}: {formatMoney(remaining, ccy)}
                            </span>
                          </div>
                        </div>

                        {/* Assigned Members List on this Loan */}
                        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                            {th('assignedMembersTitle', { count: loanAssignments.length })}
                          </div>
                          {loanAssignments.length === 0 ? (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                              {th('noMembersAssignedYet')}
                            </p>
                          ) : (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                              {loanAssignments.map((item) => (
                                <div
                                  key={item.id}
                                  className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                                    <span className="font-medium text-slate-900 dark:text-white">
                                      {item.payerName} ({item.payerCode})
                                    </span>
                                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                      {formatMoney(item.assignedAmount, ccy)}
                                    </span>
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                      ·{' '}
                                      {item.paymentType === 'contribution'
                                        ? th('savingsLabel')
                                        : th('kistiLabel')}
                                    </span>
                                    {item.isPartial && (
                                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                        · {th('partialTag')}
                                      </span>
                                    )}
                                    <span
                                      className={`text-[11px] font-medium ${
                                        item.status === 'completed'
                                          ? 'text-emerald-700 dark:text-emerald-400'
                                          : item.status === 'submitted'
                                            ? 'text-sky-700 dark:text-sky-400'
                                            : 'text-amber-700 dark:text-amber-300'
                                      }`}
                                    >
                                      ·{' '}
                                      {item.status === 'completed'
                                        ? t('p2pStatusCompleted')
                                        : item.status === 'submitted'
                                          ? t('p2pStatusSubmitted')
                                          : t('p2pStatusAssigned')}
                                    </span>
                                  </div>

                                  {canActAsAccountsCommittee && item.status === 'assigned' && (
                                    <button
                                      type="button"
                                      disabled={modalBusy}
                                      onClick={() => onCancelAssignment(item)}
                                      className="self-start sm:self-auto px-2.5 py-1 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                                    >
                                      <Ban className="w-3 h-3" aria-hidden="true" />
                                      <span>{th('cancelAssignment')}</span>
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {otherLoanApplications.length > 0 && (
              <section className="amanah-card-slate border border-slate-200/85 dark:border-slate-800 backdrop-blur-xl rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="space-y-0.5">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {th('otherAppsHeading', { count: otherLoanApplications.length })}
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {th('otherAppsDesc')}
                  </p>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {otherLoanApplications.map((loan) => (
                    <div
                      key={loan.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                          {loan.applicationId || loan.id}
                        </span>
                        <span>·</span>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {loan.borrowerName} ({loan.borrowerCode})
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatMoney(loan.amount, ccy)}
                        </span>
                      </div>
                      <StatusText status={loan.status} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </motion.div>
        )}

        {/* SUB-TAB 3: FULL ASSIGNMENT LEDGER */}
        {subTab === 'ledger' && (
          <motion.div
            key="hisab-subtab-ledger"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.15 }}
          >
            {ledgerContent}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
