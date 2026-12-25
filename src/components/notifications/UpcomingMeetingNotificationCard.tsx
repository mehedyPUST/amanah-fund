'use client';

import {
  CalendarClock,
  ChevronRight,
  FileText,
  MapPin,
  Phone,
  Users,
  Video,
} from 'lucide-react';
import type { CoopMeeting } from '../../types/cooperative.ts';
import { formatDateTime } from '../../utils/format.ts';
import { computeMeetingCountdownBar } from '../../utils/meetings.ts';
import { toSafeHref } from '../../utils/safeUrl.ts';
import { MeetingLiveCountdown } from '../governance/MeetingLiveCountdown.tsx';
import { NotificationBlinkMarker } from './NotificationBlinkMarker.tsx';

interface UpcomingMeetingNotificationCardProps {
  meeting: CoopMeeting;
  nowMs: number;
  hasUnreadAlert?: boolean;
  onOpen: (meeting: CoopMeeting) => void;
  onViewRsvps?: (meeting: CoopMeeting) => void;
  labels: {
    upcomingStatus: string;
    agendaPdf: string;
    hostedBy: string;
    newAlert: string;
    countdown: string;
    reached: string;
    pastValue: string;
    rsvpSummary: (count: number) => string;
    joiningSummary: (count: number) => string;
    openMeetings: string;
  };
}

export function UpcomingMeetingNotificationCard({
  meeting,
  nowMs,
  hasUnreadAlert = false,
  onOpen,
  onViewRsvps,
  labels,
}: UpcomingMeetingNotificationCardProps) {
  const countdownBar = computeMeetingCountdownBar(
    meeting.scheduledFor,
    meeting.createdAt,
    nowMs
  );
  const safeRsvps = Array.isArray(meeting.rsvps) ? meeting.rsvps : [];
  const joiningCount = safeRsvps.filter((r) => r.decision === 'will_join').length;
  const platformLower = (meeting.platform || '').trim().toLowerCase();
  const isInPerson = platformLower === 'in person';
  const isPhoneCall = platformLower === 'phone call';
  const hasAgendaPdf = Boolean(meeting.agendaPdfUrl && toSafeHref(meeting.agendaPdfUrl));
  const isImminent = countdownBar.isImminent && !countdownBar.isPast;

  const cardSurface = isImminent ? 'amanah-card-amber' : 'amanah-card-emerald';
  const accentBorder = isImminent
    ? 'border-l-amber-500 dark:border-l-amber-400'
    : 'border-l-emerald-600 dark:border-l-[#00ED64]';

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onOpen(meeting)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(meeting);
        }
      }}
      aria-label={`${meeting.title} — ${labels.openMeetings}`}
      className={`${cardSurface} ${accentBorder} border-l-[3px] group/meeting rounded-2xl border overflow-hidden transition-colors duration-150 cursor-pointer hover:border-emerald-300/90 dark:hover:border-emerald-700/80 active:scale-[0.997] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60`}
    >
      <div className="px-3.5 py-3 sm:px-4 sm:py-3.5 space-y-2.5">
        {/* Title, Compact Metadata & Chevron */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 min-w-0">
              {hasUnreadAlert && (
                <NotificationBlinkMarker
                  variant="red"
                  size="sm"
                  label={labels.newAlert}
                />
              )}
              <h4 className="font-display text-[14.5px] sm:text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white leading-snug line-clamp-1">
                {meeting.title}
              </h4>
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                <CalendarClock
                  className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0"
                  aria-hidden="true"
                />
                <span>{formatDateTime(meeting.scheduledFor)}</span>
              </span>
              {meeting.platform && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1">
                    {isInPerson ? (
                      <MapPin
                        className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0"
                        aria-hidden="true"
                      />
                    ) : isPhoneCall ? (
                      <Phone
                        className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <Video
                        className="w-3 h-3 text-teal-600 dark:text-teal-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{meeting.platform}</span>
                  </span>
                </>
              )}
              {hasAgendaPdf && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-300">
                    <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{labels.agendaPdf}</span>
                  </span>
                </>
              )}
              <span className="hidden sm:inline text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline truncate">
                {labels.hostedBy}{' '}
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {meeting.createdByName}
                </span>
              </span>
            </div>
          </div>

          <span className="shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 dark:text-slate-500 group-hover/meeting:text-emerald-700 dark:group-hover/meeting:text-emerald-300 group-hover/meeting:bg-white/70 dark:group-hover/meeting:bg-[#082B39]/70 transition-colors">
            <ChevronRight
              className="w-4 h-4 transition-transform duration-150 group-hover/meeting:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </div>

        {/* Inline Live Countdown (single layer, no nested border box) */}
        <div className="pt-2 border-t border-slate-200/65 dark:border-[#163948]/80 space-y-1.5">
          <MeetingLiveCountdown
            scheduledFor={meeting.scheduledFor}
            createdAt={meeting.createdAt}
            title={meeting.title}
            countdownLabel={labels.countdown}
            reachedLabel={labels.reached}
            pastValueLabel={labels.pastValue}
          />
        </div>

        {/* Quiet Footer: Agenda Preview + RSVP */}
        <div className="flex items-center justify-between gap-3 text-xs">
          <p className="text-slate-500 dark:text-slate-400 line-clamp-1 min-w-0">
            {meeting.agenda ? (
              meeting.agenda
            ) : (
              <span
                className={
                  isImminent
                    ? 'font-medium text-amber-700 dark:text-amber-300'
                    : 'font-medium text-emerald-700 dark:text-emerald-400'
                }
              >
                {labels.upcomingStatus}
              </span>
            )}
          </p>
          {onViewRsvps ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onViewRsvps(meeting);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                }
              }}
              className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-300 hover:text-emerald-700 dark:hover:text-[#00ED64] hover:underline underline-offset-2 rounded-md px-1 py-0.5 -mx-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {labels.rsvpSummary(safeRsvps.length)}
                {joiningCount > 0 ? ` · ${labels.joiningSummary(joiningCount)}` : ''}
              </span>
            </button>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
              {labels.rsvpSummary(safeRsvps.length)}
              {joiningCount > 0 ? ` · ${labels.joiningSummary(joiningCount)}` : ''}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
