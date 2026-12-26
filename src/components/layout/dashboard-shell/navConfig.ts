import {
  Activity,
  BellRing,
  CalendarClock,
  ChartColumn,
  CircleUserRound,
  ClipboardCheck,
  FileSpreadsheet,
  LayoutDashboard,
  ScrollText,
  Settings2,
  ShieldCheck,
  UserCheck,
  UserCog,
  UsersRound,
  Vote,
  Wallet,
} from 'lucide-react';
import type {
  Contribution,
  CoopMeeting,
  DashboardSectionId,
  DecisionPoll,
  EmailNotification,
  HalalProject,
  LoanRequest,
  P2pPaymentAssignment,
  ProfileChangeRequest,
} from '../../../types/cooperative.ts';
import type { CommitteeDeskUrlSlug } from '../../../utils/navigation.ts';

export const EMPTY_CONTRIBUTIONS: Contribution[] = [];
export const EMPTY_LOANS: LoanRequest[] = [];
export const EMPTY_HALAL_PROJECTS: HalalProject[] = [];
export const EMPTY_POLLS: DecisionPoll[] = [];
export const EMPTY_MEETINGS: CoopMeeting[] = [];
export const EMPTY_PROFILE_REQUESTS: ProfileChangeRequest[] = [];
export const EMPTY_NOTIFICATIONS: EmailNotification[] = [];
export const EMPTY_P2P_ASSIGNMENTS: P2pPaymentAssignment[] = [];

export type NavIconColor = 'emerald' | 'teal' | 'amber' | 'sky' | 'violet' | 'rose' | 'slate';
export type NavGroupKey = 'moneyTreasury' | 'cooperativeShura' | 'committeeDesks' | 'adminPanel' | 'accountApp';

export interface NavItemConfig {
  id: DashboardSectionId;
  key: string;
  label: string;
  Icon: typeof ChartColumn;
  group: NavGroupKey;
  iconColor: NavIconColor;
  deskSlug?: CommitteeDeskUrlSlug;
}

export const MONEY_NAV_ITEMS: NavItemConfig[] = [
  { id: 'fund-overview', key: 'fund-overview', label: 'Overview', Icon: LayoutDashboard, group: 'moneyTreasury', iconColor: 'emerald' },
  { id: 'my-amanah', key: 'my-amanah', label: 'My Amanah', Icon: Wallet, group: 'moneyTreasury', iconColor: 'teal' },
  { id: 'balance-sheet', key: 'balance-sheet', label: 'Balance Sheet', Icon: FileSpreadsheet, group: 'moneyTreasury', iconColor: 'teal' },
  { id: 'coop-register', key: 'coop-register', label: 'Amanah Registrar', Icon: ScrollText, group: 'moneyTreasury', iconColor: 'sky' },
  { id: 'statistics', key: 'statistics', label: 'Analytics', Icon: ChartColumn, group: 'moneyTreasury', iconColor: 'emerald' },
];

export const SHURA_NAV_ITEMS: NavItemConfig[] = [
  { id: 'voting', key: 'voting', label: 'Voting', Icon: Vote, group: 'cooperativeShura', iconColor: 'amber' },
  { id: 'meetings', key: 'meetings', label: 'Meetings', Icon: CalendarClock, group: 'cooperativeShura', iconColor: 'teal' },
  { id: 'members', key: 'members', label: 'Members', Icon: UsersRound, group: 'cooperativeShura', iconColor: 'sky' },
];

export const ACCOUNT_NAV_ITEMS: NavItemConfig[] = [
  { id: 'notifications', key: 'notifications', label: 'Notifications', Icon: BellRing, group: 'accountApp', iconColor: 'amber' },
  { id: 'my-profile', key: 'my-profile', label: 'Profile', Icon: CircleUserRound, group: 'accountApp', iconColor: 'slate' },
];

export const COMMITTEE_DESK_NAV_ITEMS: NavItemConfig[] = [
  { id: 'committee-desk', key: 'desk:shura-desk', deskSlug: 'shura-desk', label: 'Shura Desk', Icon: ClipboardCheck, group: 'committeeDesks', iconColor: 'amber' },
  { id: 'committee-desk', key: 'desk:accounts-desk', deskSlug: 'accounts-desk', label: 'Accounts Desk', Icon: ClipboardCheck, group: 'committeeDesks', iconColor: 'teal' },
  { id: 'committee-desk', key: 'desk:bank-desk', deskSlug: 'bank-desk', label: 'Bank Desk', Icon: ShieldCheck, group: 'committeeDesks', iconColor: 'emerald' },
  { id: 'member-registry', key: 'committee:member-registry', label: 'Member Registry', Icon: UserCheck, group: 'committeeDesks', iconColor: 'sky' },
];

export const ADMIN_PANEL_NAV_ITEMS: NavItemConfig[] = [
  { id: 'committee-desk', key: 'admin:governance-desk', deskSlug: 'governance-desk', label: 'Governance Desk', Icon: ShieldCheck, group: 'adminPanel', iconColor: 'amber' },
  { id: 'site-settings', key: 'admin:site-settings', label: 'Site Settings', Icon: Settings2, group: 'adminPanel', iconColor: 'slate' },
  { id: 'member-registry', key: 'admin:user-management', label: 'User Management', Icon: UserCog, group: 'adminPanel', iconColor: 'sky' },
  { id: 'site-activity', key: 'admin:site-activity', label: 'Site Activity', Icon: Activity, group: 'adminPanel', iconColor: 'rose' },
];

export const SECTION_ICON_COLOR_MAP: Partial<Record<DashboardSectionId, NavIconColor>> = {
  'fund-overview': 'emerald',
  'monthly-contribution': 'emerald',
  'qard-hasan': 'amber',
  'my-amanah': 'teal',
  'transaction-history': 'violet',
  'balance-sheet': 'teal',
  'coop-register': 'sky',
  'monthly-payment-orders': 'sky',
  voting: 'amber',
  meetings: 'teal',
  members: 'sky',
  committees: 'emerald',
  statistics: 'emerald',
  'committee-desk': 'amber',
  'member-registry': 'sky',
  'site-settings': 'slate',
  'site-activity': 'rose',
  notifications: 'amber',
  'my-profile': 'slate',
};

export const NAV_ICON_CHIP_STYLES: Record<NavIconColor, { box: string; icon: string }> = {
  emerald: {
    box: 'bg-emerald-50/90 dark:bg-[#023430] border-emerald-200/80 dark:border-[#0B5340] group-hover:bg-emerald-100/90 dark:group-hover:bg-[#033F3A] group-hover:border-emerald-300/90 dark:group-hover:border-[#00ED64]/45',
    icon: 'text-emerald-700 dark:text-[#00ED64]',
  },
  teal: {
    box: 'bg-teal-50/90 dark:bg-[#042E38] border-teal-200/80 dark:border-[#114B59] group-hover:bg-teal-100/90 dark:group-hover:bg-[#063844] group-hover:border-teal-300/90 dark:group-hover:border-[#2DD4BF]/45',
    icon: 'text-teal-700 dark:text-[#2DD4BF]',
  },
  amber: {
    box: 'bg-amber-50/95 dark:bg-[#291F05] border-amber-200/85 dark:border-[#5C4408] group-hover:bg-amber-100/90 dark:group-hover:bg-[#332707] group-hover:border-amber-300/90 dark:group-hover:border-[#FFC010]/45',
    icon: 'text-amber-700 dark:text-[#FFC010]',
  },
  sky: {
    box: 'bg-sky-50/95 dark:bg-[#06293B] border-sky-200/85 dark:border-[#134C6B] group-hover:bg-sky-100/90 dark:group-hover:bg-[#09344A] group-hover:border-sky-300/90 dark:group-hover:border-[#38BDF8]/45',
    icon: 'text-sky-700 dark:text-[#38BDF8]',
  },
  violet: {
    box: 'bg-violet-50/95 dark:bg-[#1F163D] border-violet-200/85 dark:border-[#3E2C73] group-hover:bg-violet-100/90 dark:group-hover:bg-[#271C4B] group-hover:border-violet-300/90 dark:group-hover:border-[#C4B5FD]/45',
    icon: 'text-violet-700 dark:text-[#C4B5FD]',
  },
  rose: {
    box: 'bg-rose-50/95 dark:bg-[#360E14] border-rose-200/85 dark:border-[#6B1D28] group-hover:bg-rose-100/90 dark:group-hover:bg-[#42121A] group-hover:border-rose-300/90 dark:group-hover:border-[#FF6960]/45',
    icon: 'text-rose-700 dark:text-[#FF6960]',
  },
  slate: {
    box: 'bg-slate-100/90 dark:bg-[#112733] border-slate-200/85 dark:border-[#214152] group-hover:bg-slate-200/75 dark:group-hover:bg-[#163140] group-hover:border-slate-300/90 dark:group-hover:border-[#889397]/45',
    icon: 'text-slate-600 dark:text-[#C1C7C6]',
  },
};

export type SectionAccentTone = 'emerald' | 'amber';

export const SECTION_TONE_MAP: Record<DashboardSectionId, SectionAccentTone> = {
  'fund-overview': 'emerald',
  'monthly-contribution': 'emerald',
  'my-amanah': 'emerald',
  'qard-hasan': 'emerald',
  statistics: 'emerald',
  'transaction-history': 'emerald',
  voting: 'amber',
  notifications: 'amber',
  committees: 'emerald',
  'committee-desk': 'amber',
  'my-profile': 'emerald',
  members: 'emerald',
  'balance-sheet': 'emerald',
  'coop-register': 'emerald',
  'monthly-payment-orders': 'emerald',
  'member-profile': 'emerald',
  meetings: 'emerald',
  'member-registry': 'emerald',
  'site-settings': 'emerald',
  'site-activity': 'emerald',
};

export const SIDEBAR_TONE_STYLES: Record<
  SectionAccentTone,
  {
    pillBg: string;
    activeText: string;
    activeIcon: string;
    activeIconBox: string;
  }
> = {
  emerald: {
    pillBg:
      'bg-emerald-500/12 dark:bg-[#023430]/75 border border-emerald-500/25 dark:border-[#0B5340]',
    activeText: 'text-emerald-800 dark:text-[#E3FCF7] font-semibold',
    activeIcon: 'text-emerald-600 dark:text-[#00ED64]',
    activeIconBox:
      'bg-emerald-500/15 dark:bg-[#033F3A] border-emerald-500/30 dark:border-[#00ED64]/45',
  },
  amber: {
    pillBg:
      'bg-amber-500/12 dark:bg-[#291F05]/75 border border-amber-500/25 dark:border-[#5C4408]',
    activeText: 'text-amber-800 dark:text-[#FEF7DB] font-semibold',
    activeIcon: 'text-amber-600 dark:text-[#FFC010]',
    activeIconBox:
      'bg-amber-500/15 dark:bg-[#332707] border-amber-500/30 dark:border-[#FFC010]/45',
  },
};

export function playSubtleAlertChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.09 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.26);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => { });
    }, 500);
  } catch {
    // Web Audio may be blocked prior to user gesture
  }
}

export const DASHBOARD_VIEW_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir !== 0 ? dir * 14 : 0,
    y: dir === 0 ? 8 : 0,
    scale: 0.992,
  }),
  center: {
    opacity: 1,
    x: 0,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.22,
      ease: [0.16, 1, 0.3, 1] as const,
    },
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir !== 0 ? dir * -10 : 0,
    y: dir === 0 ? -4 : 0,
    scale: 0.995,
    transition: {
      duration: 0.13,
      ease: [0.4, 0, 1, 1] as const,
    },
  }),
};

export const DASHBOARD_HEADER_TITLE_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    y: dir >= 0 ? 5 : -5,
  }),
  center: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.15,
      ease: [0.16, 1, 0.3, 1] as const,
    },
  },
  exit: (dir: number) => ({
    opacity: 0,
    y: dir >= 0 ? -4 : 4,
    transition: {
      duration: 0.09,
      ease: [0.4, 0, 1, 1] as const,
    },
  }),
};

