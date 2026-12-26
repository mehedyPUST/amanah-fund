import {
  Phone,
} from 'lucide-react';
import type {
  CoopMeeting,
  MeetingRsvpDecision,
  PublicUser,
  UserRole,
} from '../../../types/cooperative.ts';
import {
  formatDateTime,
} from '../../../utils/format.ts';
import {
  getMeetingMinutesEntries,
} from '../../../utils/meetings.ts';

export interface DirectoryMember {
  id: string;
  name: string;
  role: UserRole;
  memberCode: string;
  photoUrl?: string;
}

export interface CommunityMeetingsPanelProps {
  user: PublicUser;
  isShuraMember?: boolean;
  isAccountsMember?: boolean;
  directory: DirectoryMember[];
  initialMeetings?: CoopMeeting[];
  initialLoading?: boolean;
  initialError?: string | null;
  onRefreshMeetings?: () => void;
  onViewMemberProfile?: (memberId: string) => void;
}

export const PLATFORMS = [
  'Zoom',
  'Google Meet',
  'Microsoft Teams',
  'In person',
  'Phone call',
  'Other',
] as const;

export const RSVP_OPTIONS: Array<{
  id: MeetingRsvpDecision;
  label: string;
  labelBn: string;
  description: string;
  descriptionBn: string;
  tone: string;
}> = [
  {
    id: 'will_join',
    label: 'InshaAllah, I will attend',
    labelBn: 'ইনশাআল্লাহ, আমি উপস্থিত থাকবো',
    description: 'Count me in — I plan to join on time.',
    descriptionBn: 'যথাসময়ে সভায় অংশগ্রহণ করার চেষ্টা করবো।',
    tone: 'border-emerald-300 bg-emerald-50/80 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  {
    id: 'busy_respect',
    label: 'Unable to attend',
    labelBn: 'উপস্থিত থাকতে পারবো না',
    description: "Sorry I can't make it; I respect all decisions made by the group.",
    descriptionBn:
      'দুঃখিত, ব্যস্ততার কারণে থাকতে পারছি না; সভার সকল সিদ্ধান্তে আমার পূর্ণ শ্রদ্ধা থাকবে।',
    tone: 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300',
  },
  {
    id: 'request_reschedule',
    label: 'Request a different time',
    labelBn: 'সময় পরিবর্তনের অনুরোধ',
    description: "I'd really like to join — please consider rescheduling if possible.",
    descriptionBn:
      'আমি এই সভায় থাকতে আগ্রহী; সম্ভব হলে সময়টি পরিবর্তনের অনুরোধ করছি।',
    tone: 'border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300',
  },
  {
    id: 'other',
    label: 'Other / Share a note',
    labelBn: 'অন্যান্য / সংক্ষিপ্ত বার্তা',
    description: 'Leave a brief update for the host and members.',
    descriptionBn: 'আয়োজক ও সদস্যদের জন্য আপনার সংক্ষিপ্ত বার্তা লিখুন।',
    tone: 'border-sky-300 bg-sky-50/80 text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300',
  },
];

export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseLocalDateTimeInput(value: string): Date | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (match) {
    const d = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6] || 0),
      0
    );
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const parsed = new Date(trimmed);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export const MAX_AGENDA_PDF_BYTES = 10 * 1024 * 1024;

export function buildMinutesPlainText(meeting: CoopMeeting): string {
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
  if (meeting.agendaPdfUrl) {
    lines.push(`Agenda PDF: ${meeting.agendaPdfUrl}`);
  }
  const entries = getMeetingMinutesEntries(meeting);
  if (entries.length > 0) {
    lines.push('', `MEETING MINUTES (${entries.length} ${entries.length === 1 ? 'contributor' : 'contributors'})`);
    entries.forEach((entry, idx) => {
      const code = entry.authorCode ? ` (${entry.authorCode})` : '';
      const whenLabel = formatDateTime(entry.updatedAt || entry.recordedAt);
      lines.push(
        '',
        `--- ${idx + 1}. ${entry.authorName}${code} · ${whenLabel} ---`,
        entry.minutes
      );
      if (entry.keyDecisions) {
        lines.push('', `Key Decisions:`, entry.keyDecisions);
      }
      if (entry.actionItems) {
        lines.push('', `Action Items:`, entry.actionItems);
      }
    });
  }
  return lines.join('\n');
}

export type MeetingGroupKey =
  | 'selected_members'
  | 'shura_committee'
  | 'accounts_committee'
  | 'accounts_and_shura'
  | 'all_members';

export const MEETING_GROUP_ORDER: readonly MeetingGroupKey[] = [
  'selected_members',
  'accounts_and_shura',
  'shura_committee',
  'accounts_committee',
  'all_members',
] as const;

export function resolveMeetingGroupKey(meeting: CoopMeeting): MeetingGroupKey {
  const selected = Array.isArray(meeting.audienceMemberIds) ? meeting.audienceMemberIds : [];
  if (meeting.audience === 'selected_members' || selected.length > 0) {
    return 'selected_members';
  }
  if (meeting.audience === 'accounts_and_shura') return 'accounts_and_shura';
  if (meeting.audience === 'shura_committee') return 'shura_committee';
  if (meeting.audience === 'accounts_committee') return 'accounts_committee';
  return 'all_members';
}

