'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarClock,
  Check,
  Clock,
  Link2,
  Loader2,
  MapPin,
  Plus,
  Search,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  CoopMeeting,
  MeetingAudience,
  MeetingRsvpDecision,
  PublicUser,
  UserRole,
} from '../types/coop.ts';
import { api } from '../utils/api.ts';
import { formatDateTime } from '../utils/format.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../utils/modalLock.ts';
import { useToast } from './ToastProvider.tsx';

interface DirectoryMember {
  id: string;
  name: string;
  role: UserRole;
  memberCode: string;
  photoUrl?: string;
}

interface CommunityMeetingsPanelProps {
  user: PublicUser;
  isShuraMember?: boolean;
  isAccountsMember?: boolean;
  directory: DirectoryMember[];
  onViewMemberProfile?: (memberId: string) => void;
}

const PLATFORMS = [
  'Zoom',
  'Google Meet',
  'Microsoft Teams',
  'In person',
  'Phone call',
  'Other',
] as const;

const RSVP_OPTIONS: Array<{
  id: MeetingRsvpDecision;
  label: string;
  description: string;
  tone: string;
}> = [
  {
    id: 'will_join',
    label: 'InshaAllah, I will join',
    description: 'Count me present for this session.',
    tone: 'border-emerald-300 bg-emerald-50/80 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  {
    id: 'busy_respect',
    label: 'I will be busy',
    description: 'Any decision taken in the meeting, I will respect.',
    tone: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300',
  },
  {
    id: 'request_reschedule',
    label: 'Request reschedule',
    description: 'This timing is important for me — please consider moving it.',
    tone: 'border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  },
  {
    id: 'other',
    label: 'Other',
    description: 'Share a short custom note.',
    tone: 'border-sky-300 bg-sky-50/80 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  },
];

function formatCountdown(targetIso: string, nowMs: number): string {
  const target = new Date(targetIso).getTime();
  if (!Number.isFinite(target)) return '—';
  const diff = target - nowMs;
  if (diff <= 0) return 'Started / past';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function CommunityMeetingsPanel({
  user,
  isShuraMember = false,
  isAccountsMember = false,
  directory,
  onViewMemberProfile,
}: CommunityMeetingsPanelProps) {
  const toast = useToast();
  const isAdmin = user.role === 'admin';
  const canSchedule = isAdmin || isShuraMember || isAccountsMember;

  const [meetings, setMeetings] = useState<CoopMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [schedulerOpen, setSchedulerOpen] = useState(false);
  const [portalMounted, setPortalMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rsvpBusyId, setRsvpBusyId] = useState<string | null>(null);
  const [rsvpNote, setRsvpNote] = useState<Record<string, string>>({});
  const modalTokenRef = useRef<symbol | null>(null);
  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('CommunityMeetingSchedulerModal');
  }

  useEffect(() => {
    setPortalMounted(true);
  }, []);

  useBodyScrollLock(schedulerOpen && canSchedule);

  useEffect(() => {
    if (!schedulerOpen || !canSchedule || !modalTokenRef.current) return;
    const token = modalTokenRef.current;
    const unregister = registerTopModal(token);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token) && !submitting) {
        e.preventDefault();
        e.stopPropagation();
        setSchedulerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [schedulerOpen, canSchedule, submitting]);

  // Scheduler form
  const [title, setTitle] = useState('');
  const [agenda, setAgenda] = useState('');
  const [when, setWhen] = useState('');
  const [platform, setPlatform] = useState<string>('Zoom');
  const [platformLink, setPlatformLink] = useState('');
  const [audienceMode, setAudienceMode] = useState<MeetingAudience>('selected_members');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [memberSearch, setMemberSearch] = useState('');

  const loadMeetings = useCallback(async () => {
    try {
      const res = await api.getMeetings();
      setMeetings(res.meetings || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const upcoming = useMemo(
    () =>
      [...meetings]
        .filter((m) => m.status === 'scheduled')
        .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor)),
    [meetings]
  );

  const filteredDirectory = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = directory.filter((m) => m.id !== user.id);
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q)
    );
  }, [directory, memberSearch, user.id]);

  function resetForm() {
    setTitle('');
    setAgenda('');
    setWhen('');
    setPlatform('Zoom');
    setPlatformLink('');
    setAudienceMode('selected_members');
    setSelectedMemberIds([]);
    setMemberSearch('');
  }

  function toggleMember(id: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectAllVisible() {
    setSelectedMemberIds((prev) => {
      const next = new Set(prev);
      filteredDirectory.forEach((m) => next.add(m.id));
      return Array.from(next);
    });
  }

  async function handleSchedule(e: FormEvent) {
    e.preventDefault();
    if (!canSchedule) return;
    const trimmedTitle = title.trim();
    const trimmedAgenda = agenda.trim();
    const trimmedWhen = when.trim();
    const trimmedLink = platformLink.trim();
    if (!trimmedTitle || !trimmedWhen || !trimmedLink) {
      toast.error('Missing fields', 'Title, date/time, and platform link are required.');
      return;
    }
    if (audienceMode === 'selected_members' && selectedMemberIds.length === 0) {
      toast.error('Invite list empty', 'Select at least one member who should see this meeting.');
      return;
    }

    setSubmitting(true);
    try {
      const isoWhen = new Date(trimmedWhen).toISOString();
      await api.createMeeting({
        title: trimmedTitle,
        agenda: trimmedAgenda,
        scheduledFor: isoWhen,
        platform: platform.trim(),
        platformLink: trimmedLink,
        locationOrLink: trimmedLink,
        audience: audienceMode,
        audienceMemberIds:
          audienceMode === 'selected_members'
            ? selectedMemberIds
            : audienceMode === 'shura_committee' || audienceMode === 'accounts_committee'
              ? undefined
              : selectedMemberIds.length > 0
                ? selectedMemberIds
                : undefined,
      });
      toast.success('Meeting scheduled', 'Invited members received a desk & device notice.');
      resetForm();
      setSchedulerOpen(false);
      await loadMeetings();
    } catch (err) {
      toast.error(
        'Could not schedule',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRsvp(meetingId: string, decision: MeetingRsvpDecision) {
    const note = (rsvpNote[meetingId] || '').trim();
    if ((decision === 'other' || decision === 'request_reschedule') && !note) {
      toast.error(
        'Note required',
        decision === 'other'
          ? 'Please add a short custom note.'
          : 'Please share why a reschedule matters for you.'
      );
      return;
    }
    setRsvpBusyId(meetingId);
    try {
      await api.rsvpMeeting(meetingId, { decision, note: note || undefined });
      toast.success('RSVP saved', 'Your response was recorded.');
      await loadMeetings();
    } catch (err) {
      toast.error(
        'RSVP failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setRsvpBusyId(null);
    }
  }

  const isInPerson = platform === 'In person';
  const isPhoneCall = platform === 'Phone call';
  const linkLabel = isInPerson
    ? 'Venue / Address'
    : isPhoneCall
      ? 'Dial-in Number / Details'
      : 'Meeting Link';
  const linkPlaceholder = isInPerson
    ? 'e.g. Community hall, Room 2B'
    : isPhoneCall
      ? 'e.g. +880 1XXX-XXXXXX'
      : 'https://meet.google.com/…';

  const audienceOptions: ReadonlyArray<{
    id: MeetingAudience;
    label: string;
    description: string;
  }> = [
    {
      id: 'selected_members',
      label: 'Selected Members',
      description: 'Hand-pick specific invitees',
    },
    {
      id: 'shura_committee',
      label: 'Shura Committee',
      description: 'All active Shura members',
    },
    {
      id: 'accounts_committee',
      label: 'Accounts Committee',
      description: 'All active Accounts members',
    },
    {
      id: 'all_members',
      label: 'All Members',
      description: 'Broadcast to the cooperative',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 flex items-center justify-center shrink-0 mt-0.5">
            <CalendarClock
              className="w-[18px] h-[18px] text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-[17px] font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
              Cooperative Meetings
            </h3>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
              Scheduled sessions with live countdowns and private RSVPs.
            </p>
          </div>
        </div>
        {canSchedule && (
          <button
            type="button"
            onClick={() => {
              if (!when) {
                const def = new Date(Date.now() + 24 * 60 * 60 * 1000);
                def.setMinutes(0, 0, 0);
                setWhen(toLocalInputValue(def));
              }
              setSchedulerOpen(true);
            }}
            className="shrink-0 inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[13px] font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Schedule Meeting
          </button>
        )}
      </div>

      {/* Meetings Feed */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/80 p-5 flex items-center gap-3 text-[13px] text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          Loading upcoming meetings…
        </div>
      ) : upcoming.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/75 dark:bg-slate-950/55 px-5 py-8 text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 inline-flex items-center justify-center mx-auto">
            <CalendarClock className="w-5 h-5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
          </div>
          <p className="font-display text-[15px] font-semibold text-slate-800 dark:text-slate-100">
            No upcoming meetings
          </p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            {canSchedule
              ? 'Schedule a session and choose exactly which members or committees should be invited.'
              : 'When governance schedules a meeting for you, it will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {upcoming.map((meeting) => {
            const link = meeting.platformLink || meeting.locationOrLink;
            const myRsvp = (meeting.rsvps || []).find((r) => r.memberId === user.id);
            const rsvpCounts = (meeting.rsvps || []).reduce(
              (acc, r) => {
                acc[r.decision] = (acc[r.decision] || 0) + 1;
                return acc;
              },
              {} as Partial<Record<MeetingRsvpDecision, number>>
            );
            const countdown = formatCountdown(meeting.scheduledFor, nowTick);
            const isPast = new Date(meeting.scheduledFor).getTime() <= nowTick;
            const meetingInPerson = (meeting.platform || '').toLowerCase() === 'in person';
            const isHttpLink =
              /^https?:\/\//i.test(link) || (!meetingInPerson && /^[\w-]+\.[\w.-]+/.test(link));

            return (
              <article
                key={meeting.id}
                className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-950/90 p-5 sm:p-6 space-y-4 shadow-[0_8px_28px_-16px_rgba(15,23,42,0.12)]"
              >
                {/* Card Header */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h4 className="font-display text-base sm:text-[17px] font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                        {meeting.title}
                      </h4>
                      <span className="text-xs font-semibold capitalize px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800">
                        {meeting.status}
                      </span>
                    </div>
                    <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed tabular-nums">
                      Hosted by{' '}
                      {onViewMemberProfile ? (
                        <button
                          type="button"
                          onClick={() => onViewMemberProfile(meeting.createdById)}
                          className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          {meeting.createdByName}
                        </button>
                      ) : (
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {meeting.createdByName}
                        </span>
                      )}
                      <span className="mx-1.5 text-slate-300 dark:text-slate-600" aria-hidden="true">
                        •
                      </span>
                      {formatDateTime(meeting.scheduledFor)}
                    </p>
                  </div>

                  {/* Live Countdown */}
                  <div
                    className={`shrink-0 rounded-xl border px-3.5 py-2.5 text-center min-w-[8.75rem] ${
                      isPast
                        ? 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900'
                        : 'border-amber-200/90 dark:border-amber-900/60 bg-amber-50/85 dark:bg-amber-950/30'
                    }`}
                  >
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      {isPast ? 'Status' : 'Starts in'}
                    </div>
                    <div className="font-mono tabular-nums text-[15px] font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
                      {countdown}
                    </div>
                  </div>
                </div>

                {/* Agenda */}
                {meeting.agenda && (
                  <div className="rounded-xl bg-slate-50/90 dark:bg-slate-900/55 border border-slate-100 dark:border-slate-800 border-l-2 border-l-emerald-600/80 dark:border-l-emerald-500/80 px-4 py-3 space-y-1">
                    <div className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                      Agenda
                    </div>
                    <p className="text-[13.5px] text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {meeting.agenda}
                    </p>
                  </div>
                )}

                {/* Logistics Row */}
                <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-medium text-slate-700 dark:text-slate-200">
                    {meetingInPerson ? (
                      <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <Video className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" aria-hidden="true" />
                    )}
                    {meeting.platform || 'Platform'}
                  </span>
                  {link &&
                    (isHttpLink ? (
                      <a
                        href={link.startsWith('http') ? link : `https://${link}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/35 font-medium text-emerald-800 dark:text-emerald-300 hover:underline max-w-full"
                      >
                        <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{link}</span>
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/75 dark:bg-emerald-950/35 font-medium text-emerald-800 dark:text-emerald-300 max-w-full">
                        <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{link}</span>
                      </span>
                    ))}
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 font-medium text-slate-600 dark:text-slate-300 tabular-nums">
                    <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {(meeting.rsvps || []).length} RSVP{(meeting.rsvps || []).length === 1 ? '' : 's'}
                    {rsvpCounts.will_join ? ` · ${rsvpCounts.will_join} joining` : ''}
                  </span>
                </div>

                {/* RSVP Section */}
                {meeting.status === 'scheduled' && (
                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                        Your Response
                      </span>
                      {myRsvp && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Response recorded
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {RSVP_OPTIONS.map((opt) => {
                        const active = myRsvp?.decision === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={rsvpBusyId === meeting.id}
                            onClick={() => void submitRsvp(meeting.id, opt.id)}
                            className={`text-left rounded-xl border px-3.5 py-3 transition-all cursor-pointer disabled:opacity-60 ${
                              active
                                ? opt.tone + ' ring-2 ring-emerald-500/25'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-emerald-300 dark:hover:border-emerald-700'
                            }`}
                          >
                            <div className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-50 inline-flex items-center gap-1.5 leading-snug">
                              {active && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />}
                              {opt.label}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                              {opt.description}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      value={rsvpNote[meeting.id] || myRsvp?.note || ''}
                      onChange={(e) =>
                        setRsvpNote((prev) => ({ ...prev, [meeting.id]: e.target.value }))
                      }
                      rows={2}
                      placeholder="Optional note (required when requesting a reschedule or selecting Other)…"
                      className="w-full text-[13.5px] leading-relaxed rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900 px-3.5 py-2.5 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                    />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Scheduler modal (portaled to body so backdrop-blur parent never traps z-index) */}
      {portalMounted &&
        createPortal(
          <AnimatePresence>
            {schedulerOpen && canSchedule && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="schedule-meeting-title"
                className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-[2px]"
                onClick={() => !submitting && setSchedulerOpen(false)}
              >
                <motion.div
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 16, opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full sm:max-w-[36rem] max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-2xl overflow-hidden"
                >
                  {/* Pinned Modal Header */}
                  <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 flex items-center justify-center shrink-0">
                        <CalendarClock
                          className="w-5 h-5 text-emerald-700 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3
                          id="schedule-meeting-title"
                          className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white leading-snug"
                        >
                          Schedule Cooperative Meeting
                        </h3>
                        <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                          Notifications are sent only to the audience you choose.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => !submitting && setSchedulerOpen(false)}
                      className="h-9 w-9 shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-50 dark:hover:text-slate-200 dark:hover:bg-slate-900 transition-colors cursor-pointer"
                      aria-label="Close scheduler"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Scrollable Form Body */}
                  <form
                    id="schedule-meeting-form"
                    onSubmit={(e) => void handleSchedule(e)}
                    className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-6"
                  >
                    {/* Section 1: Meeting Details */}
                    <div className="space-y-4">
                      <h4 className="text-xs font-semibold uppercase tracking-[0.07em] text-slate-500 dark:text-slate-400">
                        Meeting Details
                      </h4>
                      <label className="block space-y-1.5">
                        <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                          Meeting Title <span className="text-rose-600 dark:text-rose-400">*</span>
                        </span>
                        <input
                          required
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          maxLength={160}
                          placeholder="e.g. Monthly Shura Review"
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                        />
                      </label>

                      <label className="block space-y-1.5">
                        <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                          Agenda{' '}
                          <span className="font-normal text-slate-400 dark:text-slate-500">
                            (optional)
                          </span>
                        </span>
                        <textarea
                          value={agenda}
                          onChange={(e) => setAgenda(e.target.value)}
                          rows={3}
                          placeholder="Outline the key topics, decisions, or updates to cover…"
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                        />
                      </label>
                    </div>

                    {/* Section 2: Date, Time & Location */}
                    <div className="space-y-4 pt-5 border-t border-slate-100 dark:border-slate-800">
                      <h4 className="text-xs font-semibold uppercase tracking-[0.07em] text-slate-500 dark:text-slate-400">
                        Date, Time &amp; Location
                      </h4>
                      <label className="block space-y-1.5">
                        <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                          Date &amp; Time <span className="text-rose-600 dark:text-rose-400">*</span>
                        </span>
                        <input
                          required
                          type="datetime-local"
                          value={when}
                          onChange={(e) => setWhen(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900 px-3.5 text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                        />
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <label className="block space-y-1.5">
                          <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                            Platform
                          </span>
                          <select
                            value={platform}
                            onChange={(e) => setPlatform(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                          >
                            {PLATFORMS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1.5">
                          <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                            {linkLabel} <span className="text-rose-600 dark:text-rose-400">*</span>
                          </span>
                          <input
                            required
                            value={platformLink}
                            onChange={(e) => setPlatformLink(e.target.value)}
                            placeholder={linkPlaceholder}
                            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Section 3: Audience & Invitations */}
                    <div className="space-y-3.5 pt-5 border-t border-slate-100 dark:border-slate-800">
                      <div className="space-y-0.5">
                        <h4 className="text-xs font-semibold uppercase tracking-[0.07em] text-slate-500 dark:text-slate-400">
                          Audience &amp; Invitations
                        </h4>
                        <p className="text-[13px] text-slate-500 dark:text-slate-400">
                          Choose who should see this meeting and receive a notification.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {audienceOptions.map((opt) => {
                          const active = audienceMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setAudienceMode(opt.id)}
                              className={`text-left rounded-xl border px-3.5 py-2.5 transition-all cursor-pointer ${
                                active
                                  ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-950/45 dark:border-emerald-500 ring-1 ring-emerald-500/30'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 hover:border-slate-300 dark:hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-[13px] font-semibold ${
                                    active
                                      ? 'text-emerald-900 dark:text-emerald-200'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {opt.label}
                                </span>
                                {active && (
                                  <Check
                                    className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                              </div>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                {opt.description}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {(audienceMode === 'selected_members' || audienceMode === 'all_members') && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-950">
                          <div className="px-3.5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5 bg-slate-50/80 dark:bg-slate-900/60">
                            <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                            <input
                              value={memberSearch}
                              onChange={(e) => setMemberSearch(e.target.value)}
                              placeholder="Search members by name or code…"
                              className="flex-1 min-w-0 bg-transparent text-[13px] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={selectAllVisible}
                                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                              >
                                Select all
                              </button>
                              {selectedMemberIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedMemberIds([])}
                                  className="text-xs font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
                            {filteredDirectory.length === 0 ? (
                              <p className="px-4 py-6 text-[13px] text-slate-500 text-center">
                                No matching members found.
                              </p>
                            ) : (
                              filteredDirectory.map((m) => {
                                const checked = selectedMemberIds.includes(m.id);
                                return (
                                  <label
                                    key={m.id}
                                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                                      checked
                                        ? 'bg-emerald-50/45 dark:bg-emerald-950/20'
                                        : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                                    }`}
                                  >
                                    <span className="flex items-center gap-3 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => toggleMember(m.id)}
                                        className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
                                      />
                                      <span className="text-[13.5px] font-medium text-slate-800 dark:text-slate-100 truncate">
                                        {m.name}
                                      </span>
                                    </span>
                                    <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                                      {m.memberCode}
                                    </span>
                                  </label>
                                );
                              })
                            )}
                          </div>
                          <div className="px-3.5 py-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 tabular-nums">
                            {selectedMemberIds.length} member{selectedMemberIds.length === 1 ? '' : 's'} selected
                            {audienceMode === 'all_members' && selectedMemberIds.length > 0
                              ? ' · narrows broadcast to selected members'
                              : ''}
                          </div>
                        </div>
                      )}
                    </div>
                  </form>

                  {/* Pinned Modal Footer */}
                  <div className="shrink-0 flex items-center justify-end gap-2.5 px-5 sm:px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setSchedulerOpen(false)}
                      className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-900 text-[13.5px] font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      form="schedule-meeting-form"
                      disabled={submitting}
                      className="min-h-[42px] px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[13.5px] font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {submitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CalendarClock className="w-4 h-4" aria-hidden="true" />
                      )}
                      Publish Meeting
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
