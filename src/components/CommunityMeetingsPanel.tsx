'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  CalendarClock,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCopy,
  Clock,
  FileText,
  History,
  Link2,
  ListChecks,
  Loader2,
  MapPin,
  PenLine,
  Plus,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useLocale } from 'next-intl';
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
import { MeetingDateTimePicker } from './MeetingDateTimePicker.tsx';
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

function computeCountdownBar(
  scheduledIso: string,
  createdIso: string | undefined,
  nowMs: number
): { pct: number; isImminent: boolean; isPast: boolean } {
  const targetMs = new Date(scheduledIso).getTime();
  if (!Number.isFinite(targetMs)) {
    return { pct: 0, isImminent: false, isPast: false };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { pct: 100, isImminent: false, isPast: true };
  }
  const createdMs = createdIso ? new Date(createdIso).getTime() : NaN;
  const fallbackStart = targetMs - 7 * 24 * 60 * 60 * 1000;
  const windowStart =
    Number.isFinite(createdMs) && createdMs < targetMs - 60_000 ? createdMs : fallbackStart;
  const totalSpan = Math.max(60_000, targetMs - windowStart);
  const elapsed = Math.max(0, nowMs - windowStart);
  const pct = Math.max(6, Math.min(99, Math.round((elapsed / totalSpan) * 100)));
  const isImminent = diff <= 24 * 60 * 60 * 1000;
  return { pct, isImminent, isPast: false };
}

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildMinutesPlainText(meeting: CoopMeeting): string {
  const lines: string[] = [
    `AMANAH COOPERATIVE — OFFICIAL MEETING MINUTES`,
    `Title: ${meeting.title}`,
    `Date & Time: ${formatDateTime(meeting.scheduledFor)}`,
    `Hosted By: ${meeting.createdByName}`,
    `Platform: ${meeting.platform || '—'}`,
  ];
  if (typeof meeting.attendeesCount === 'number') {
    lines.push(`Attendance: ${meeting.attendeesCount}`);
  }
  if (meeting.agenda) {
    lines.push('', `AGENDA`, meeting.agenda);
  }
  if (meeting.minutes) {
    lines.push('', `DISCUSSION NOTES / MINUTES`, meeting.minutes);
  }
  if (meeting.keyDecisions) {
    lines.push('', `KEY DECISIONS`, meeting.keyDecisions);
  }
  if (meeting.actionItems) {
    lines.push('', `ACTION ITEMS & NEXT STEPS`, meeting.actionItems);
  }
  if (meeting.minutesRecordedByName && meeting.minutesRecordedAt) {
    lines.push(
      '',
      `Recorded by ${meeting.minutesRecordedByName} on ${formatDateTime(meeting.minutesRecordedAt)}`
    );
  }
  return lines.join('\n');
}

type MeetingGroupKey =
  | 'selected_members'
  | 'shura_committee'
  | 'accounts_committee'
  | 'all_members';

const MEETING_GROUP_ORDER: readonly MeetingGroupKey[] = [
  'selected_members',
  'shura_committee',
  'accounts_committee',
  'all_members',
] as const;

function resolveMeetingGroupKey(meeting: CoopMeeting): MeetingGroupKey {
  const selected = Array.isArray(meeting.audienceMemberIds) ? meeting.audienceMemberIds : [];
  if (meeting.audience === 'selected_members' || selected.length > 0) {
    return 'selected_members';
  }
  if (meeting.audience === 'shura_committee') return 'shura_committee';
  if (meeting.audience === 'accounts_committee') return 'accounts_committee';
  return 'all_members';
}

export function CommunityMeetingsPanel({
  user,
  isShuraMember = false,
  isAccountsMember = false,
  directory,
  onViewMemberProfile,
}: CommunityMeetingsPanelProps) {
  const locale = useLocale();
  const isBn = locale === 'bn';
  const toast = useToast();
  const isAdmin = user.role === 'admin';
  const canSchedule = isAdmin || isShuraMember || isAccountsMember;

  const [meetings, setMeetings] = useState<CoopMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<'upcoming' | 'history'>('upcoming');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [schedulerOpen, setSchedulerOpen] = useState(false);
  const [portalMounted, setPortalMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [rsvpBusyId, setRsvpBusyId] = useState<string | null>(null);
  const [rsvpNote, setRsvpNote] = useState<Record<string, string>>({});

  // Inline minutes editor state (saved directly inside the meeting card)
  const [editingMinutesId, setEditingMinutesId] = useState<string | null>(null);
  const [minutesText, setMinutesText] = useState('');
  const [keyDecisionsText, setKeyDecisionsText] = useState('');
  const [actionItemsText, setActionItemsText] = useState('');
  const [attendeesInput, setAttendeesInput] = useState('');
  const [markCompletedCheck, setMarkCompletedCheck] = useState(true);
  const [savingMinutes, setSavingMinutes] = useState(false);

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
  const [minutesAssigneeId, setMinutesAssigneeId] = useState<string>('');
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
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
    const handleRefresh = () => {
      void loadMeetings();
    };
    window.addEventListener('amanah:refresh', handleRefresh);
    return () => window.removeEventListener('amanah:refresh', handleRefresh);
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

  const history = useMemo(
    () =>
      [...meetings]
        .filter((m) => m.status === 'completed' || m.status === 'cancelled')
        .sort((a, b) => {
          const aTime = a.completedAt || a.scheduledFor;
          const bTime = b.completedAt || b.scheduledFor;
          return bTime.localeCompare(aTime);
        }),
    [meetings]
  );

  const completedCount = useMemo(
    () => meetings.filter((m) => m.status === 'completed').length,
    [meetings]
  );
  const minutesCount = useMemo(
    () => meetings.filter((m) => Boolean(m.minutes && m.minutes.trim())).length,
    [meetings]
  );
  const cancelledCount = useMemo(
    () => meetings.filter((m) => m.status === 'cancelled').length,
    [meetings]
  );

  const filteredDirectory = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = directory.filter((m) => m.id !== user.id);
    if (!q) return list;
    return list.filter(
      (m) => m.name.toLowerCase().includes(q) || m.memberCode.toLowerCase().includes(q)
    );
  }, [directory, memberSearch, user.id]);

  function isSchedulerOrAdmin(meeting: CoopMeeting): boolean {
    return isAdmin || meeting.createdById === user.id;
  }

  function canManageMeetingMinutes(meeting: CoopMeeting): boolean {
    return (
      isAdmin ||
      meeting.createdById === user.id ||
      Boolean(meeting.minutesAssigneeId && meeting.minutesAssigneeId === user.id)
    );
  }

  async function handleAssignMinutesTaker(meeting: CoopMeeting, nextMemberId: string) {
    setAssignBusyId(meeting.id);
    try {
      await api.assignMeetingMinutesTaker(meeting.id, nextMemberId || null);
      toast.success(
        nextMemberId ? 'Minutes taker assigned' : 'Assignment cleared',
        nextMemberId
          ? 'The selected member can now record and update meeting minutes.'
          : 'Only the scheduler or an admin can record minutes now.'
      );
      await loadMeetings();
    } catch (err) {
      toast.error(
        'Assignment failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setAssignBusyId(null);
    }
  }

  function toggleCardExpanded(meetingId: string) {
    setExpandedIds((prev) => ({
      ...prev,
      [meetingId]: !prev[meetingId],
    }));
  }

  function startEditingMinutes(meeting: CoopMeeting) {
    setExpandedIds((prev) => ({ ...prev, [meeting.id]: true }));
    setEditingMinutesId(meeting.id);
    setMinutesText(meeting.minutes || '');
    setKeyDecisionsText(meeting.keyDecisions || '');
    setActionItemsText(meeting.actionItems || '');
    const joiningCount = (meeting.rsvps || []).filter((r) => r.decision === 'will_join').length;
    setAttendeesInput(
      typeof meeting.attendeesCount === 'number'
        ? String(meeting.attendeesCount)
        : joiningCount > 0
          ? String(joiningCount)
          : ''
    );
    setMarkCompletedCheck(meeting.status === 'scheduled');
  }

  function cancelEditingMinutes() {
    if (savingMinutes) return;
    setEditingMinutesId(null);
  }

  function resetForm() {
    setTitle('');
    setAgenda('');
    setWhen('');
    setPlatform('Zoom');
    setPlatformLink('');
    setAudienceMode('selected_members');
    setSelectedMemberIds([]);
    setMinutesAssigneeId('');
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
        ...(minutesAssigneeId ? { minutesAssigneeId } : {}),
      });
      toast.success('Meeting scheduled', 'Invited members received a desk & device notice.');
      resetForm();
      setSchedulerOpen(false);
      setActiveTab('upcoming');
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

  async function handleSaveMinutes(e: FormEvent, targetMeeting: CoopMeeting) {
    e.preventDefault();
    const trimmedMinutes = minutesText.trim();
    if (!trimmedMinutes) {
      toast.error('Minutes required', 'Please enter the meeting discussion notes before saving.');
      return;
    }

    let parsedAttendees: number | undefined;
    if (attendeesInput.trim() !== '') {
      const n = Number(attendeesInput.trim());
      if (!Number.isInteger(n) || n < 0 || n > 10000) {
        toast.error('Invalid attendance', 'Enter a whole number between 0 and 10,000.');
        return;
      }
      parsedAttendees = n;
    }

    setSavingMinutes(true);
    try {
      const shouldComplete = targetMeeting.status === 'scheduled' && markCompletedCheck;
      await api.saveMeetingMinutes(targetMeeting.id, {
        minutes: trimmedMinutes,
        keyDecisions: keyDecisionsText.trim() || undefined,
        actionItems: actionItemsText.trim() || undefined,
        attendeesCount: parsedAttendees,
        markCompleted: shouldComplete,
      });
      toast.success(
        'Minutes saved',
        shouldComplete
          ? 'Meeting moved to Meeting History with official minutes saved inside the card.'
          : 'Meeting minutes saved directly inside this meeting card.'
      );
      if (shouldComplete) {
        setActiveTab('history');
      }
      setEditingMinutesId(null);
      setExpandedIds((prev) => ({ ...prev, [targetMeeting.id]: true }));
      await loadMeetings();
    } catch (err) {
      toast.error(
        'Could not save minutes',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSavingMinutes(false);
    }
  }

  async function handleUpdateStatus(meeting: CoopMeeting, status: CoopMeeting['status']) {
    setStatusBusyId(meeting.id);
    try {
      await api.updateMeetingStatus(meeting.id, status);
      toast.success(
        status === 'cancelled' ? 'Meeting cancelled' : 'Status updated',
        status === 'cancelled'
          ? 'Moved to meeting history.'
          : `Meeting marked as ${status}.`
      );
      if (status !== 'scheduled') {
        setActiveTab('history');
      }
      await loadMeetings();
    } catch (err) {
      toast.error(
        'Status update failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setStatusBusyId(null);
    }
  }

  async function handleCopyMinutes(meeting: CoopMeeting) {
    try {
      await navigator.clipboard.writeText(buildMinutesPlainText(meeting));
      toast.success('Copied', 'Official meeting minutes copied to your clipboard.');
    } catch {
      toast.error('Copy failed', 'Please select and copy the text manually.');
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
      toast.error('RSVP failed', err instanceof Error ? err.message : 'Please try again.');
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

  const visibleList = activeTab === 'upcoming' ? upcoming : history;

  const groupedVisibleMeetings = useMemo(() => {
    const buckets: Record<MeetingGroupKey, CoopMeeting[]> = {
      selected_members: [],
      shura_committee: [],
      accounts_committee: [],
      all_members: [],
    };
    for (const m of visibleList) {
      buckets[resolveMeetingGroupKey(m)].push(m);
    }
    const meta: Record<
      MeetingGroupKey,
      { label: string; Icon: typeof Users; accent: string; line: string }
    > = {
      selected_members: {
        label: isBn ? 'ব্যক্তিগত ও নির্বাচিত সদস্যদের মিটিং' : 'Direct & Selected Member Meetings',
        Icon: UserCheck,
        accent: 'text-sky-700 dark:text-sky-400',
        line: 'border-sky-200/80 dark:border-sky-900/60',
      },
      shura_committee: {
        label: isBn ? 'শূরা কমিটির মিটিং' : 'Shura Committee Meetings',
        Icon: ShieldCheck,
        accent: 'text-amber-700 dark:text-amber-400',
        line: 'border-amber-200/80 dark:border-amber-900/60',
      },
      accounts_committee: {
        label: isBn ? 'হিসাব কমিটির মিটিং' : 'Accounts Committee Meetings',
        Icon: Calculator,
        accent: 'text-teal-700 dark:text-teal-400',
        line: 'border-teal-200/80 dark:border-teal-900/60',
      },
      all_members: {
        label: isBn ? 'সকল সদস্যের সাধারণ মিটিং' : 'All Members Meetings',
        Icon: Users,
        accent: 'text-emerald-700 dark:text-emerald-400',
        line: 'border-emerald-200/80 dark:border-emerald-900/60',
      },
    };
    return MEETING_GROUP_ORDER.filter((key) => buckets[key].length > 0).map((key) => ({
      key,
      ...meta[key],
      items: buckets[key],
    }));
  }, [visibleList, isBn]);

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/70 flex items-center justify-center shrink-0 mt-0.5">
            <CalendarClock
              className="w-5 h-5 text-emerald-700 dark:text-emerald-400"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
              Cooperative Meetings
            </h3>
            <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
              Schedule sessions, track RSVPs, and maintain official meeting minutes &amp; history.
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
            className="shrink-0 inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[13.5px] font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Schedule Meeting
          </button>
        )}
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Upcoming',
            value: upcoming.length,
            tone: 'text-emerald-700 dark:text-emerald-400',
            surface: 'amanah-card-emerald',
          },
          {
            label: 'Completed',
            value: completedCount,
            tone: 'text-teal-700 dark:text-teal-400',
            surface: 'amanah-card-teal',
          },
          {
            label: 'Minutes Recorded',
            value: minutesCount,
            tone: 'text-sky-700 dark:text-sky-400',
            surface: 'amanah-card-sky',
          },
          {
            label: 'Cancelled',
            value: cancelledCount,
            tone: 'text-slate-700 dark:text-slate-300',
            surface: 'amanah-card-slate',
          },
        ].map((stat) => (
          <div
            key={stat.label}
            className={`${stat.surface} rounded-xl border px-4 py-3 transition-all`}
          >
            <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {stat.label}
            </div>
            <div className={`font-display text-xl font-bold tabular-nums mt-0.5 ${stat.tone}`}>
              {stat.value}
            </div>
          </div>
        ))}
      </div>

      {/* Upcoming Meetings / Meeting History Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Meeting views"
        className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-100/75 dark:bg-slate-900/60 w-full sm:w-fit"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'upcoming'}
          onClick={() => setActiveTab('upcoming')}
          className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 sm:px-4 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
            activeTab === 'upcoming'
              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-800'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <CalendarClock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span className="truncate">Upcoming Meetings</span>
          <span className="text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
            {upcoming.length}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 sm:px-4 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm ring-1 ring-slate-200/80 dark:ring-slate-800'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
        >
          <History className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
          <span className="truncate">Meeting History</span>
          <span className="text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300 shrink-0">
            {history.length}
          </span>
        </button>
      </div>

      {/* Meetings Feed / Archive */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/80 p-5 flex items-center gap-3 text-[13px] text-slate-500 dark:text-slate-400">
          <Loader2
            className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0"
            aria-hidden="true"
          />
          Loading cooperative meetings…
        </div>
      ) : visibleList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/75 dark:bg-slate-950/55 px-5 py-10 text-center space-y-2">
          <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 inline-flex items-center justify-center mx-auto">
            {activeTab === 'upcoming' ? (
              <CalendarClock className="w-5 h-5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            ) : (
              <History className="w-5 h-5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            )}
          </div>
          <p className="font-display text-[15px] font-semibold text-slate-800 dark:text-slate-100">
            {activeTab === 'upcoming' ? 'No upcoming meetings' : 'No past meetings yet'}
          </p>
          <p className="text-[13px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            {activeTab === 'upcoming'
              ? canSchedule
                ? 'Schedule a session and choose exactly which members or committees should be invited.'
                : 'When governance schedules a meeting for you, it will appear here.'
              : 'Completed and cancelled meetings, along with official minutes, will be archived here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedVisibleMeetings.map((group) => {
            const GroupIcon = group.Icon;
            return (
              <section key={group.key} className="space-y-3.5" aria-label={group.label}>
                <div className={`flex items-center justify-between gap-3 pb-2 border-b ${group.line}`}>
                  <h4 className={`inline-flex items-center gap-2 text-sm font-bold tracking-tight ${group.accent}`}>
                    <GroupIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{group.label}</span>
                  </h4>
                  <span className="text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                    {group.items.length}
                  </span>
                </div>
                <div className="space-y-3.5">
                  {group.items.map((meeting) => {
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
            const countdownBar = computeCountdownBar(
              meeting.scheduledFor,
              meeting.createdAt,
              nowTick
            );
            const meetingInPerson = (meeting.platform || '').toLowerCase() === 'in person';
            const isHttpLink =
              /^https?:\/\//i.test(link) || (!meetingInPerson && /^[\w-]+\.[\w.-]+/.test(link));
            const canEditMinutes = canManageMeetingMinutes(meeting);
            const canAssignTaker = isSchedulerOrAdmin(meeting);
            const hasMinutes = Boolean(meeting.minutes && meeting.minutes.trim());
            const isExpanded = Boolean(expandedIds[meeting.id]);
            const isEditingThisMinutes = editingMinutesId === meeting.id;

            const statusBadgeClass =
              meeting.status === 'completed'
                ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border-teal-200/80 dark:border-teal-800'
                : meeting.status === 'cancelled'
                  ? 'bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800';

            const statusLabel =
              meeting.status === 'scheduled'
                ? 'Upcoming'
                : meeting.status === 'completed'
                  ? 'Completed'
                  : 'Cancelled';

            const meetingCardSurface =
              meeting.status === 'scheduled'
                ? countdownBar.isImminent && !countdownBar.isPast
                  ? 'amanah-card-amber'
                  : 'amanah-card-emerald'
                : meeting.status === 'completed'
                  ? 'amanah-card-teal'
                  : 'amanah-card-slate';

            return (
              <article
                key={meeting.id}
                className={`${meetingCardSurface} rounded-2xl border overflow-hidden transition-all`}
              >
                {/* Collapsed Card Header (Click to Expand / Collapse Details) */}
                <button
                  type="button"
                  onClick={() => toggleCardExpanded(meeting.id)}
                  aria-expanded={isExpanded}
                  aria-controls={`meeting-details-${meeting.id}`}
                  className="w-full text-left p-4 sm:p-5 space-y-3 hover:bg-white/40 dark:hover:bg-slate-900/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-base sm:text-[17px] font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                          {meeting.title}
                        </h4>
                        <span
                          className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border ${statusBadgeClass}`}
                        >
                          {statusLabel}
                        </span>
                        {(hasMinutes || meeting.status === 'completed') && (
                          <span
                            className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border inline-flex items-center gap-1 ${
                              hasMinutes
                                ? 'bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300 border-sky-200/80 dark:border-sky-800'
                                : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border-amber-200/80 dark:border-amber-800'
                            }`}
                          >
                            <FileText className="w-3 h-3" aria-hidden="true" />
                            {hasMinutes ? 'Minutes Saved' : 'Minutes Pending'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          Hosted by{' '}
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {meeting.createdByName}
                          </span>
                        </span>
                        {meeting.platform && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                              •
                            </span>
                            <span className="inline-flex items-center gap-1">
                              {meetingInPerson ? (
                                <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                              ) : (
                                <Video className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                              )}
                              {meeting.platform}
                            </span>
                          </>
                        )}
                        {meeting.status === 'completed' && typeof meeting.attendeesCount === 'number' && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                              •
                            </span>
                            <span className="tabular-nums">{meeting.attendeesCount} attended</span>
                          </>
                        )}
                      </div>
                    </div>

                    <span
                      className={`shrink-0 inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                        isExpanded
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <span className="hidden sm:inline">{isExpanded ? 'Hide' : 'Details'}</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                  </div>

                  {/* Upcoming Meetings: Countdown Bar + Date & Time directly below the bar */}
                  {meeting.status === 'scheduled' ? (
                    <div className="rounded-xl border border-slate-200/85 dark:border-slate-800 bg-white/85 dark:bg-slate-900/55 px-3.5 py-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300">
                          <Clock
                            className={`w-3.5 h-3.5 ${
                              countdownBar.isPast
                                ? 'text-slate-500 dark:text-slate-400'
                                : countdownBar.isImminent
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span>{countdownBar.isPast ? 'Schedule time reached' : 'Countdown'}</span>
                        </span>
                        <span
                          className={`font-mono tabular-nums text-[13px] font-bold ${
                            countdownBar.isPast
                              ? 'text-slate-600 dark:text-slate-300'
                              : countdownBar.isImminent
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {countdown}
                        </span>
                      </div>

                      <div
                        role="progressbar"
                        aria-valuenow={countdownBar.pct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Time progress toward ${meeting.title}`}
                        className="h-2 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden"
                      >
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            countdownBar.isPast
                              ? 'bg-slate-400 dark:bg-slate-600'
                              : countdownBar.isImminent
                                ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                                : 'bg-gradient-to-r from-emerald-500 to-teal-500'
                          }`}
                          style={{ width: `${countdownBar.pct}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <CalendarClock
                            className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{formatDateTime(meeting.scheduledFor)}</span>
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {(meeting.rsvps || []).length} RSVP
                          {(meeting.rsvps || []).length === 1 ? '' : 's'}
                          {rsvpCounts.will_join ? ` · ${rsvpCounts.will_join} joining` : ''}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 tabular-nums pt-0.5">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <CalendarClock
                          className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{formatDateTime(meeting.scheduledFor)}</span>
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {(meeting.rsvps || []).length} RSVP
                        {(meeting.rsvps || []).length === 1 ? '' : 's'}
                      </span>
                    </div>
                  )}
                </button>

                {/* Expanded Meeting Details & Inline Minutes */}
                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      id={`meeting-details-${meeting.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="px-4 pb-5 pt-4 sm:px-6 sm:pb-6 space-y-4 border-t border-slate-100 dark:border-slate-800">
                        {/* Host Profile & Full Schedule Meta */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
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
                          </span>
                          <span>{formatDateTime(meeting.scheduledFor)}</span>
                        </div>

                        {/* Agenda */}
                        {meeting.agenda && (
                          <div className="rounded-xl bg-slate-50/90 dark:bg-[#00151F]/65 border border-emerald-200/80 dark:border-[#163948] px-4 py-3 space-y-1">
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
                              <MapPin
                                className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0"
                                aria-hidden="true"
                              />
                            ) : (
                              <Video
                                className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            {meeting.platform || 'Platform'}
                          </span>
                          {link &&
                            meeting.status === 'scheduled' &&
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
                            {(meeting.rsvps || []).length} RSVP
                            {(meeting.rsvps || []).length === 1 ? '' : 's'}
                            {rsvpCounts.will_join ? ` · ${rsvpCounts.will_join} joining` : ''}
                          </span>
                          {meeting.minutesAssigneeName && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-900/60 bg-sky-50/75 dark:bg-sky-950/35 font-medium text-sky-800 dark:text-sky-300">
                              <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                              Minutes taker:{' '}
                              <span className="font-semibold">{meeting.minutesAssigneeName}</span>
                            </span>
                          )}
                        </div>

                        {/* Meeting Minutes — Saved & Edited Directly Inside This Meeting Card */}
                        {isEditingThisMinutes ? (
                          <form
                            onSubmit={(e) => void handleSaveMinutes(e, meeting)}
                            className="rounded-xl border border-teal-200/90 dark:border-teal-800/70 bg-teal-50/35 dark:bg-teal-950/20 p-4 sm:p-5 space-y-4"
                          >
                            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-teal-200/60 dark:border-teal-800/50">
                              <div className="flex items-center gap-2">
                                <FileText
                                  className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <h5 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                  {hasMinutes ? 'Edit Meeting Minutes' : 'Record Meeting Minutes'}
                                </h5>
                              </div>
                              <button
                                type="button"
                                disabled={savingMinutes}
                                onClick={cancelEditingMinutes}
                                className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                aria-label="Close minutes editor"
                              >
                                <X className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>

                            <label className="block space-y-1.5">
                              <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                                Discussion Notes / Minutes{' '}
                                <span className="text-rose-600 dark:text-rose-400">*</span>
                              </span>
                              <textarea
                                required
                                rows={4}
                                maxLength={10000}
                                value={minutesText}
                                onChange={(e) => setMinutesText(e.target.value)}
                                placeholder="Summarize the discussion points, member feedback, and key context covered during the meeting…"
                                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                              />
                            </label>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                              <label className="block space-y-1.5">
                                <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                                  Key Decisions{' '}
                                  <span className="font-normal text-slate-400 dark:text-slate-500">
                                    (optional)
                                  </span>
                                </span>
                                <textarea
                                  rows={3}
                                  maxLength={4000}
                                  value={keyDecisionsText}
                                  onChange={(e) => setKeyDecisionsText(e.target.value)}
                                  placeholder="List each resolution or decision approved…"
                                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                                />
                              </label>

                              <label className="block space-y-1.5">
                                <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                                  Action Items &amp; Next Steps{' '}
                                  <span className="font-normal text-slate-400 dark:text-slate-500">
                                    (optional)
                                  </span>
                                </span>
                                <textarea
                                  rows={3}
                                  maxLength={4000}
                                  value={actionItemsText}
                                  onChange={(e) => setActionItemsText(e.target.value)}
                                  placeholder="Assign follow-up tasks, owners, and deadlines…"
                                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                                />
                              </label>
                            </div>

                            <div className="flex flex-wrap items-end justify-between gap-3">
                              <label className="block space-y-1.5 w-full sm:max-w-[13rem]">
                                <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                                  Total Attendees{' '}
                                  <span className="font-normal text-slate-400 dark:text-slate-500">
                                    (optional)
                                  </span>
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={10000}
                                  step={1}
                                  inputMode="numeric"
                                  value={attendeesInput}
                                  onChange={(e) => setAttendeesInput(e.target.value)}
                                  placeholder="e.g. 18"
                                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                                />
                              </label>
                            </div>

                            {meeting.status === 'scheduled' && (
                              <label className="flex items-start gap-3 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white/90 dark:bg-slate-950/80 px-4 py-3 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={markCompletedCheck}
                                  onChange={(e) => setMarkCompletedCheck(e.target.checked)}
                                  className="w-4 h-4 mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-500 shrink-0"
                                />
                                <span className="text-[13px] leading-snug">
                                  <span className="font-semibold text-emerald-900 dark:text-emerald-200 block">
                                    Mark meeting as completed
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400">
                                    Moves this meeting card to Meeting History with its saved minutes.
                                  </span>
                                </span>
                              </label>
                            )}

                            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                              <button
                                type="button"
                                disabled={savingMinutes}
                                onClick={cancelEditingMinutes}
                                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-900 text-[13px] font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingMinutes}
                                className="min-h-[40px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-[13px] font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                              >
                                {savingMinutes ? (
                                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                                )}
                                {meeting.status === 'scheduled' && markCompletedCheck
                                  ? 'Complete & Save Minutes'
                                  : 'Save Minutes in Card'}
                              </button>
                            </div>
                          </form>
                        ) : hasMinutes ? (
                          <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 sm:p-5 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800">
                              <div className="flex items-center gap-2">
                                <FileText
                                  className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <h5 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                                  Meeting Minutes
                                </h5>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyMinutes(meeting)}
                                  className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                                >
                                  <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
                                  Copy Minutes
                                </button>
                                {canEditMinutes && (
                                  <button
                                    type="button"
                                    onClick={() => startEditingMinutes(meeting)}
                                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer"
                                  >
                                    <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
                                    Edit Minutes
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <div className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                                Discussion Summary
                              </div>
                              <p className="text-[13.5px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                                {meeting.minutes}
                              </p>
                            </div>

                            {meeting.keyDecisions && (
                              <div className="rounded-lg bg-emerald-50/60 dark:bg-emerald-950/25 border border-emerald-200/70 dark:border-emerald-900/50 px-3.5 py-3 space-y-1">
                                <div className="text-xs font-semibold uppercase tracking-[0.06em] text-emerald-800 dark:text-emerald-400 inline-flex items-center gap-1.5">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  Key Decisions
                                </div>
                                <p className="text-[13.5px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                                  {meeting.keyDecisions}
                                </p>
                              </div>
                            )}

                            {meeting.actionItems && (
                              <div className="rounded-lg bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-900/50 px-3.5 py-3 space-y-1">
                                <div className="text-xs font-semibold uppercase tracking-[0.06em] text-amber-900 dark:text-amber-400 inline-flex items-center gap-1.5">
                                  <ListChecks className="w-3.5 h-3.5" aria-hidden="true" />
                                  Action Items &amp; Next Steps
                                </div>
                                <p className="text-[13.5px] text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                                  {meeting.actionItems}
                                </p>
                              </div>
                            )}

                            {(meeting.minutesRecordedByName || meeting.minutesRecordedAt) && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/60 dark:border-slate-800 tabular-nums">
                                Minutes saved
                                {meeting.minutesRecordedByName ? ` by ${meeting.minutesRecordedByName}` : ''}
                                {meeting.minutesRecordedAt
                                  ? ` on ${formatDateTime(meeting.minutesRecordedAt)}`
                                  : ''}
                                .
                              </p>
                            )}
                          </div>
                        ) : (
                          meeting.status !== 'cancelled' && (
                            <div className="rounded-xl border border-dashed border-amber-300/80 dark:border-amber-900/70 bg-amber-50/50 dark:bg-amber-950/20 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="text-[13px] text-amber-900 dark:text-amber-200">
                                <span className="font-semibold">Meeting minutes not saved yet.</span>{' '}
                                <span className="text-amber-800/90 dark:text-amber-300/80">
                                  {canEditMinutes
                                    ? 'Write and save notes, decisions, and action items directly inside this card.'
                                    : 'Official notes will appear inside this card once posted.'}
                                </span>
                              </div>
                              {canEditMinutes && (
                                <button
                                  type="button"
                                  onClick={() => startEditingMinutes(meeting)}
                                  className="shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[13px] font-semibold transition-colors cursor-pointer"
                                >
                                  <PenLine className="w-4 h-4" aria-hidden="true" />
                                  Record Minutes
                                </button>
                              )}
                            </div>
                          )
                        )}

                        {/* RSVP Section (Scheduled Meetings Only) */}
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
                                      {active && (
                                        <Check
                                          className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                                          aria-hidden="true"
                                        />
                                      )}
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

                        {/* Scheduler / Admin / Assigned Minutes Taker Actions */}
                        {(canAssignTaker || (meeting.status === 'scheduled' && canEditMinutes)) &&
                          meeting.status !== 'cancelled' && (
                            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                              {canAssignTaker ? (
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 inline-flex items-center gap-1.5 shrink-0">
                                    <UserCheck className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                                    Minutes taker
                                  </span>
                                  <select
                                    aria-label="Assign member to record meeting minutes"
                                    disabled={assignBusyId === meeting.id}
                                    value={meeting.minutesAssigneeId || ''}
                                    onChange={(e) => void handleAssignMinutesTaker(meeting, e.target.value)}
                                    className="min-h-[36px] max-w-[14rem] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900 px-2.5 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:opacity-60"
                                  >
                                    <option value="">Host / Admin only</option>
                                    {directory.map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.name} ({m.memberCode})
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <div />
                              )}

                              {meeting.status === 'scheduled' && canEditMinutes && (
                                <div className="flex flex-wrap items-center gap-2">
                                  {canAssignTaker && (
                                    <button
                                      type="button"
                                      disabled={statusBusyId === meeting.id}
                                      onClick={() => void handleUpdateStatus(meeting, 'cancelled')}
                                      className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 dark:hover:bg-rose-950/30 dark:hover:text-rose-300 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors cursor-pointer disabled:opacity-60"
                                    >
                                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                                      Cancel Meeting
                                    </button>
                                  )}
                                  {!isEditingThisMinutes && (
                                    <button
                                      type="button"
                                      disabled={statusBusyId === meeting.id}
                                      onClick={() => startEditingMinutes(meeting)}
                                      className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
                                    >
                                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                                      Complete &amp; Record Minutes
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </article>
            );
          })}
                </div>
              </section>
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
                      <div className="space-y-1.5">
                        <label
                          htmlFor="meeting-datetime-picker"
                          className="block text-[13px] font-semibold text-slate-800 dark:text-slate-200"
                        >
                          Date &amp; Time <span className="text-rose-600 dark:text-rose-400">*</span>
                        </label>
                        <MeetingDateTimePicker
                          id="meeting-datetime-picker"
                          value={when}
                          onChange={setWhen}
                          disabled={submitting}
                        />
                      </div>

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
                            {selectedMemberIds.length} member
                            {selectedMemberIds.length === 1 ? '' : 's'} selected
                            {audienceMode === 'all_members' && selectedMemberIds.length > 0
                              ? ' · narrows broadcast to selected members'
                              : ''}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Section 4: Delegate Minutes Taker (Optional) */}
                    <div className="space-y-2.5 pt-5 border-t border-slate-100 dark:border-slate-800">
                      <div className="space-y-0.5">
                        <h4 className="text-xs font-semibold uppercase tracking-[0.07em] text-slate-500 dark:text-slate-400">
                          Minutes Taker{' '}
                          <span className="normal-case font-normal text-slate-400 dark:text-slate-500">
                            (optional)
                          </span>
                        </h4>
                        <p className="text-[13px] text-slate-500 dark:text-slate-400">
                          Assign another member to write and submit official meeting minutes after the session.
                        </p>
                      </div>
                      <select
                        value={minutesAssigneeId}
                        onChange={(e) => setMinutesAssigneeId(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/75 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-colors"
                      >
                        <option value="">Myself (scheduler) / Admin</option>
                        {directory.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.memberCode})
                          </option>
                        ))}
                      </select>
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
