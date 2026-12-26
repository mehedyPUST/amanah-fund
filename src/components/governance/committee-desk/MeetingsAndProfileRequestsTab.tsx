'use client';

import { ArrowRight, Ban, CalendarPlus, CheckCircle2, UserCheck, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type {
  CoopMeeting,
  MeetingRescheduleRequest,
  ProfileChangeRequest,
  UserRole,
} from '../../../types/cooperative.ts';
import { formatDateTime, formatShortDate } from '../../../utils/format.ts';
import { formatProfileChangeEntries } from '../../../utils/profileChanges.ts';

export interface PendingMeetingRescheduleItem {
  meeting: CoopMeeting;
  request: MeetingRescheduleRequest;
}

export interface MeetingsAndProfileRequestsTabProps {
  isAdmin: boolean;
  isBn: boolean;
  meetings: CoopMeeting[];
  pendingRescheduleRequests: PendingMeetingRescheduleItem[];
  pendingProfileRequests: ProfileChangeRequest[];
  modalBusy: boolean;
  roleLabel: (role: UserRole) => string;
  onNavigateToMeetings?: () => void;
  onOpenRescheduleRespond: (target: {
    meeting: CoopMeeting;
    request: MeetingRescheduleRequest;
    mode: 'reschedule' | 'decline';
  }) => void;
  onReviewProfileRequest: (
    req: ProfileChangeRequest,
    decision: 'approved' | 'rejected'
  ) => void;
  onViewMemberProfile?: (memberId: string) => void;
}

export function MeetingsAndProfileRequestsTab({
  isAdmin,
  isBn,
  meetings,
  pendingRescheduleRequests,
  pendingProfileRequests,
  modalBusy,
  roleLabel,
  onNavigateToMeetings,
  onOpenRescheduleRespond,
  onReviewProfileRequest,
  onViewMemberProfile,
}: MeetingsAndProfileRequestsTabProps) {
  const t = useTranslations('CommitteeDesk');

  return (
    <motion.div
      key="tab-meetings-profiles"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16 }}
      className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start"
    >
      <section
        className={`${
          isAdmin ? 'xl:col-span-6' : 'xl:col-span-12'
        } amanah-card-teal backdrop-blur-xl border border-teal-200/85 dark:border-teal-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]`}
      >
        <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
          <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('meetingSchedulerEyebrow')}</span>
        </div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          {t('manageMeetingsTitle')}
        </h3>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {t('manageMeetingsDesc', {
            count: meetings.filter((m) => m.status === 'scheduled').length,
          })}
        </p>
        {onNavigateToMeetings && (
          <button
            type="button"
            onClick={onNavigateToMeetings}
            className="min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-teal-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
          >
            <span>{t('openMeetingsPageBtn')}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </section>

      {/* Meeting Reschedule Requests Queue (Scheduler / Admin) */}
      {pendingRescheduleRequests.length > 0 && (
        <section className="xl:col-span-12 amanah-card-amber border border-amber-200/85 dark:border-amber-800/60 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-amber-800 dark:text-amber-300">
                <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {isBn ? 'মিটিং সময় পরিবর্তনের অনুরোধ' : 'Meeting Reschedule Requests'}
                </span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                {isBn
                  ? `${pendingRescheduleRequests.length} টি অপেক্ষমাণ অনুরোধ`
                  : `${pendingRescheduleRequests.length} Pending Request${
                      pendingRescheduleRequests.length === 1 ? '' : 's'
                    }`}
              </h3>
            </div>
          </div>
          <div className="-mx-4 sm:-mx-5 border-t border-amber-200/60 dark:border-amber-900/60 divide-y divide-amber-200/60 dark:divide-amber-900/60 text-xs">
            {pendingRescheduleRequests.map(({ meeting, request }) => (
              <div key={request.id} className="px-4 py-4 sm:px-5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {meeting.title}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {isBn ? 'আবেদনকারী:' : 'Requested by:'}{' '}
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {request.requesterName}
                        {request.requesterCode ? ` (${request.requesterCode})` : ''}
                      </span>{' '}
                      · {formatDateTime(meeting.scheduledFor)}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatDateTime(request.requestedAt)}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap rounded-xl bg-white/75 dark:bg-slate-900/60 border border-amber-200/70 dark:border-amber-900/50 px-3 py-2">
                  {request.reason}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRescheduleRespond({
                        meeting,
                        request,
                        mode: 'reschedule',
                      })
                    }
                    className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isBn ? 'সময় পরিবর্তন করুন' : 'Reschedule'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenRescheduleRespond({
                        meeting,
                        request,
                        mode: 'decline',
                      })
                    }
                    className="min-h-[36px] px-3.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isBn ? 'দুঃখিত, সম্ভব নয়' : "Sorry, it's not possible"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {isAdmin && (
        <section className="xl:col-span-6 amanah-card-amber border border-amber-200/85 dark:border-amber-800/60 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-2 text-xs font-medium text-teal-700 dark:text-teal-400">
            <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('profileRequestsEyebrow')}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            {t('pendingProfileHeading', { count: pendingProfileRequests.length })}
          </h3>

          {pendingProfileRequests.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              {t('noProfileRequests')}
            </div>
          ) : (
            <div className="-mx-4 sm:-mx-5 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {pendingProfileRequests.map((req) => (
                <div key={req.id} className="px-4 py-4 sm:px-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {onViewMemberProfile ? (
                        <button
                          type="button"
                          onClick={() => onViewMemberProfile(req.userId)}
                          className="hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {req.memberName}
                        </button>
                      ) : (
                        req.memberName
                      )}{' '}
                      ({req.memberCode}) ·{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        {roleLabel(req.memberRole)}
                      </span>
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {formatShortDate(req.requestedAt)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-950/70 font-mono text-xs space-y-0.5 text-slate-700 dark:text-slate-300">
                    {formatProfileChangeEntries(req.requestedChanges).map((item) => (
                      <div key={item.key}>
                        <span className="text-slate-500 dark:text-slate-400">{item.label}:</span>{' '}
                        {item.value}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 sm:flex items-center gap-2">
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => onReviewProfileRequest(req, 'approved')}
                      className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 shadow-sm shadow-emerald-600/20 hover:shadow-md transition-all duration-150 active:scale-[0.98]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('approve')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => onReviewProfileRequest(req, 'rejected')}
                      className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('decline')}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </motion.div>
  );
}
