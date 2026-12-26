'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  createPortal,
} from 'react-dom';
import {
  Calendar,
  Check,
  CheckCircle2,
  Lock,
  Search,
  Smartphone,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
} from 'motion/react';
import {
  useTranslations,
} from 'next-intl';
import type {
  CommitteeEligibleMember,
  CommitteeKey,
  CommitteeTerm,
} from '../../../types/cooperative.ts';
import {
  areAllCommitteeSeatsFilled,
  COMMITTEE_SEAT_LIMITS,
  TOTAL_COMMITTEE_SEATS,
} from '../../../types/cooperative.ts';
import {
  triggerHaptic,
} from '../../../utils/haptics.ts';
import {
  isTopModal,
  registerTopModal,
  useBodyScrollLock,
} from '../../../utils/modalLock.ts';
import {
  DateInput,
} from '../../forms/DateInput.tsx';
import type { CommitteeEditorMode } from '../CommitteesView.tsx';
import {
  addOneDayClient,
  addOneYearMinusOneDayClient,
  COMMITTEE_KEYS,
  MemberSeatAvatar,
} from './helpers.tsx';

export interface CommitteeEditorModalProps {
  open: boolean;
  mode: CommitteeEditorMode;
  saving: boolean;
  formError: string | null;
  activeTerm: CommitteeTerm | null;
  editorCommitteeTab: CommitteeKey;
  onChangeCommitteeTab: (tab: CommitteeKey) => void;
  termTitleInput: string;
  onChangeTermTitle: (val: string) => void;
  startDateInput: string;
  onChangeStartDate: (val: string) => void;
  endDateInput: string;
  endDateManual: boolean;
  onChangeEndDateMode: (manual: boolean) => void;
  onChangeEndDate: (val: string) => void;
  notesInput: string;
  onChangeNotes: (val: string) => void;
  shuraIds: string[];
  accountsIds: string[];
  bankHolderIds: string[];
  smsReceiverId: string;
  onChangeSmsReceiver: (id: string) => void;
  eligibleMembers: CommitteeEligibleMember[];
  eligibleMap: Map<string, CommitteeEligibleMember>;
  memberSearch: string;
  onChangeSearch: (val: string) => void;
  onToggleMember: (key: CommitteeKey, memberId: string) => void;
  onCopyOutgoing: () => void;
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
}

export function CommitteeEditorModal({
  open,
  mode,
  saving,
  formError,
  activeTerm,
  editorCommitteeTab,
  onChangeCommitteeTab,
  termTitleInput,
  onChangeTermTitle,
  startDateInput,
  onChangeStartDate,
  endDateInput,
  endDateManual,
  onChangeEndDateMode,
  onChangeEndDate,
  notesInput,
  onChangeNotes,
  shuraIds,
  accountsIds,
  bankHolderIds,
  smsReceiverId,
  onChangeSmsReceiver,
  eligibleMembers,
  eligibleMap,
  memberSearch,
  onChangeSearch,
  onToggleMember,
  onCopyOutgoing,
  onSubmit,
  onClose,
}: CommitteeEditorModalProps) {
  const t = useTranslations('Committees');
  const tCommon = useTranslations('Common');
  const [mounted, setMounted] = useState(false);
  const modalRef = useRef<HTMLDivElement>(null);
  const modalTokenRef = useRef<symbol | null>(null);
  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('committee-editor-modal');
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open || !modalTokenRef.current) return;
    const token = modalTokenRef.current;
    const unregister = registerTopModal(token);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token) && !saving) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      unregister();
    };
  }, [open, saving, onClose]);

  if (!mounted) return null;

  const selectedIdsForActiveTab =
    editorCommitteeTab === 'shura'
      ? shuraIds
      : editorCommitteeTab === 'accounts'
        ? accountsIds
        : bankHolderIds;
  const activeTabLimit = COMMITTEE_SEAT_LIMITS[editorCommitteeTab];

  const modalHeading =
    mode === 'renew'
      ? t('modal.renewTitle')
      : mode === 'edit'
        ? t('modal.editTitle')
        : t('modal.createTitle');

  const submitLabel =
    mode === 'renew'
      ? t('modal.renewSubmitBtn')
      : mode === 'edit'
        ? t('modal.editSubmitBtn')
        : t('modal.createSubmitBtn');

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={modalRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-sm flex items-center justify-center pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] overflow-y-auto"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={modalHeading}
            initial={{ opacity: 0, scale: 0.97, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.2 }}
            className="w-full max-w-3xl bg-white dark:bg-[#001E2B] border border-slate-200 dark:border-[#163948] rounded-2xl shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#163948] flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  {modalHeading}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('modal.subtitle')}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                aria-label={tCommon('close')}
                className="w-9 h-9 rounded-xl border border-slate-200 dark:border-[#1c4b5e] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="p-5 space-y-5 max-h-[82vh] overflow-y-auto">
              {mode === 'renew' && activeTerm && (
                <div className="p-3.5 rounded-xl bg-amber-50/85 dark:bg-amber-950/30 border border-amber-200/85 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <div className="font-semibold">{t('modal.renewNoticeTitle')}</div>
                    <div className="text-amber-800/90 dark:text-amber-200/85 mt-0.5">
                      {t('modal.renewNoticeDesc', { title: activeTerm.title })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCopyOutgoing}
                    className="px-3 py-1.5 rounded-lg bg-white/80 dark:bg-[#01141C] border border-amber-300 dark:border-amber-700/70 text-xs font-medium text-amber-900 dark:text-amber-200 hover:bg-white cursor-pointer shrink-0 transition-colors"
                  >
                    {t('modal.copyPreviousBtn')}
                  </button>
                </div>
              )}

              {/* Term Metadata (Title & Notes) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('modal.termTitleLabel')}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={termTitleInput}
                    onChange={(e) => onChangeTermTitle(e.target.value)}
                    placeholder={t('modal.termTitlePlaceholder')}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#01141C] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {t('modal.notesLabel')}
                  </label>
                  <input
                    type="text"
                    maxLength={600}
                    value={notesInput}
                    onChange={(e) => onChangeNotes(e.target.value)}
                    placeholder={t('modal.notesPlaceholder')}
                    className="w-full min-h-[42px] px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#01141C] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
              </div>

              {/* Committee Roster Tabs */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      {
                        key: 'shura' as const,
                        label: t('committees.shura.shortTitle'),
                        count: shuraIds.length,
                        limit: 5,
                      },
                      {
                        key: 'accounts' as const,
                        label: t('committees.accounts.shortTitle'),
                        count: accountsIds.length,
                        limit: 4,
                      },
                      {
                        key: 'bank_holders' as const,
                        label: t('committees.bankHolders.shortTitle'),
                        count: bankHolderIds.length,
                        limit: 3,
                      },
                    ] as const
                  ).map((item) => {
                    const active = editorCommitteeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          onChangeCommitteeTab(item.key);
                        }}
                        className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium border inline-flex items-center gap-2 cursor-pointer transition-colors ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-500'
                            : 'bg-slate-50 dark:bg-[#01141C] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-[#052735]'
                        }`}
                      >
                        <span>{item.label}</span>
                        <span className="font-mono tabular-nums opacity-90">
                          {item.count}/{item.limit}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Members Preview */}
                <div className="p-3 rounded-xl bg-slate-50/90 dark:bg-[#01141C]/80 border border-slate-200/80 dark:border-[#123342]/80 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>{t('modal.selectedSeatsLabel')}</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {selectedIdsForActiveTab.length} / {activeTabLimit}
                    </span>
                  </div>
                  {selectedIdsForActiveTab.length === 0 ? (
                    <div className="text-xs text-slate-400 dark:text-slate-500">
                      {t('modal.noSeatsSelected')}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedIdsForActiveTab.map((memberId, idx) => {
                        const member = eligibleMap.get(memberId);
                        const isMarkedSms =
                          editorCommitteeTab === 'bank_holders' && smsReceiverId === memberId;
                        return (
                          <button
                            key={memberId}
                            type="button"
                            onClick={() => onToggleMember(editorCommitteeTab, memberId)}
                            className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#052735] border border-emerald-200 dark:border-emerald-700/60 text-xs text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer hover:border-red-300 dark:hover:border-red-500/60 transition-colors"
                          >
                            <span className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                              #{idx + 1}
                            </span>
                            <span>{member ? member.name : memberId}</span>
                            {isMarkedSms && (
                              <span className="text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                                · {t('smsReceiverBadge')}
                              </span>
                            )}
                            <X className="w-3 h-3 text-slate-400" aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {editorCommitteeTab === 'bank_holders' && bankHolderIds.length > 0 && (
                    <div className="pt-2.5 mt-2 border-t border-slate-200/80 dark:border-[#123342]/80 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-sky-800 dark:text-sky-300 inline-flex items-center gap-1.5">
                          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('modal.smsReceiverSelectLabel')}</span>
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {t('modal.smsReceiverOnePersonHint')}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {bankHolderIds.map((memberId) => {
                          const member = eligibleMap.get(memberId);
                          const isSelected = smsReceiverId === memberId;
                          return (
                            <button
                              key={`sms-${memberId}`}
                              type="button"
                              onClick={() => {
                                triggerHaptic('selection');
                                onChangeSmsReceiver(isSelected ? '' : memberId);
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-sky-600 border-sky-600 text-white'
                                  : 'bg-white dark:bg-[#021923] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-400'
                              }`}
                            >
                              <span
                                className={`w-3 h-3 rounded-full border flex items-center justify-center ${
                                  isSelected
                                    ? 'border-white bg-white'
                                    : 'border-slate-400 dark:border-slate-500'
                                }`}
                              >
                                {isSelected && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-sky-600" />
                                )}
                              </span>
                              <span>{member ? member.name : memberId}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Member Picker Search & Checklist */}
                <div className="relative">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => onChangeSearch(e.target.value)}
                    placeholder={t('modal.searchPlaceholder')}
                    className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#01141C] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>

                <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 dark:border-[#123342] divide-y divide-slate-100 dark:divide-[#123342]/70">
                  {eligibleMembers.length === 0 ? (
                    <div className="p-4 text-xs text-center text-slate-500 dark:text-slate-400">
                      {t('modal.noMatchingMembers')}
                    </div>
                  ) : (
                    eligibleMembers.map((member) => {
                      const isSelected = selectedIdsForActiveTab.includes(member.id);
                      const atCap = !isSelected && selectedIdsForActiveTab.length >= activeTabLimit;
                      return (
                        <button
                          key={member.id}
                          type="button"
                          disabled={atCap}
                          onClick={() => onToggleMember(editorCommitteeTab, member.id)}
                          className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                            isSelected
                              ? 'bg-emerald-50/75 dark:bg-emerald-950/35'
                              : atCap
                                ? 'opacity-50 cursor-not-allowed'
                                : 'hover:bg-slate-50 dark:hover:bg-[#01141C]/70 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <MemberSeatAvatar name={member.name} photoUrl={member.photoUrl} />
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white truncate">
                                {member.name}
                              </div>
                              <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                                {member.memberCode} · {t('generalMemberTag')}
                              </div>
                            </div>
                          </div>

                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Committee Effective Period: unlocked when all 12 seats are filled */}
              {(() => {
                const totalSelectedSeats =
                  shuraIds.length + accountsIds.length + bankHolderIds.length;
                const allSeatsFilled = areAllCommitteeSeatsFilled({
                  shuraCount: shuraIds.length,
                  accountsCount: accountsIds.length,
                  bankHolderCount: bankHolderIds.length,
                });
                const displayedEndDate = !endDateManual && /^\d{4}-\d{2}-\d{2}$/.test(startDateInput)
                  ? addOneYearMinusOneDayClient(startDateInput)
                  : endDateInput;

                return (
                  <div
                    className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                      allSeatsFilled
                        ? 'border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/45 dark:bg-emerald-950/20'
                        : 'border-slate-200/85 dark:border-[#123342] bg-slate-50/80 dark:bg-[#01141C]/65'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                        {allSeatsFilled ? (
                          <Calendar
                            className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Lock
                            className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{t('modal.effectivePeriodSectionTitle')}</span>
                      </div>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          allSeatsFilled
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {t('seatsFilledBadge', {
                          filled: totalSelectedSeats,
                          total: TOTAL_COMMITTEE_SEATS,
                        })}
                      </span>
                    </div>

                    <p
                      className={`text-xs leading-relaxed ${
                        allSeatsFilled
                          ? 'text-emerald-800/90 dark:text-emerald-200/85'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {allSeatsFilled
                        ? t('modal.effectivePeriodUnlockedNote')
                        : t('modal.effectivePeriodLockedNote', {
                            filled: totalSelectedSeats,
                            total: TOTAL_COMMITTEE_SEATS,
                          })}
                    </p>

                    <div
                      className={`grid grid-cols-1 sm:grid-cols-12 gap-3 items-end ${
                        allSeatsFilled ? '' : 'opacity-55 pointer-events-none'
                      }`}
                    >
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t('modal.startDateLabel')}
                        </label>
                        <DateInput
                          required
                          disabled={!allSeatsFilled}
                          value={startDateInput}
                          onChange={onChangeStartDate}
                          className="w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#01141C] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <div className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t('effectiveEndModeLabel')}
                        </div>
                        <div
                          role="group"
                          aria-label={t('effectiveEndModeLabel')}
                          className="grid grid-cols-2 p-1 rounded-xl bg-slate-100/90 dark:bg-[#01141C] border border-slate-200/85 dark:border-slate-700 min-h-[42px]"
                        >
                          <button
                            type="button"
                            disabled={!allSeatsFilled}
                            onClick={() => onChangeEndDateMode(false)}
                            className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              !endDateManual
                                ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {t('effectiveEndModeAuto')}
                          </button>
                          <button
                            type="button"
                            disabled={!allSeatsFilled}
                            onClick={() => onChangeEndDateMode(true)}
                            className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                              endDateManual
                                ? 'bg-emerald-700 text-white dark:bg-emerald-600'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {t('effectiveEndModeCustom')}
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {t('modal.endDateLabel')}
                        </label>
                        <DateInput
                          required
                          min={startDateInput || undefined}
                          disabled={!allSeatsFilled || !endDateManual}
                          value={displayedEndDate}
                          onChange={onChangeEndDate}
                          className={`w-full min-h-[42px] px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#01141C] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
                            !allSeatsFilled || !endDateManual ? 'opacity-75 cursor-not-allowed' : ''
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {formError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-[#123342]">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#052735] cursor-pointer"
                >
                  {tCommon('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium shadow-sm shadow-emerald-600/20 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>{saving ? tCommon('saving') : submitLabel}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}

