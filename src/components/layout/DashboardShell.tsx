'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  BellRing,
  CalendarClock,
  ChartColumn,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  ClipboardCheck,
  FileSpreadsheet,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  ScrollText,
  Settings2,
  ShieldCheck,
  UserCheck,
  UserCog,
  UsersRound,
  Vote,
  X,
  XCircle,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import { AuditLogView } from '../ledger/AuditLogView.tsx';
import { AdminSiteSettingsView, type SettingsTabId } from '../admin/AdminSiteSettingsView.tsx';
import { AmanahLogo } from './AmanahLogo.tsx';
import { useCoopSession } from './AppProviders.tsx';
import { DirectoryView, type DirectoryTab } from '../public/DirectoryView.tsx';
import { CoopRegisterView } from '../ledger/CoopRegisterView.tsx';
import { FinancialLedgerView, type FinancialLedgerTab } from '../ledger/FinancialLedgerView.tsx';
import { MeetingsView } from '../governance/MeetingsView.tsx';
import { MobileDashboardShellSkeleton } from './DashboardSkeletons.tsx';
import { HeaderNotificationBell } from '../notifications/HeaderNotificationBell.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import { NavbarTodayDate } from './NavbarTodayDate.tsx';
import { CommitteeDeskView, type CommitteeDeskTab } from '../governance/CommitteeDeskView.tsx';
import { AccountProfileView } from '../members/AccountProfileView.tsx';
import { MemberPublicProfileView } from '../members/MemberPublicProfileView.tsx';
import { MemberRegistrySection } from '../members/MemberRegistrySection.tsx';
import {
  MobileDashboardHome,
  type MobileSidebarNavGroup,
} from './MobileDashboardHome.tsx';
import {
  HomeTabIcon,
  MeetingsIcon,
  MemberRegistryIcon,
  MyAmanahIcon,
  NotificationBellIcon,
  SiteSettingsIcon,
} from '../dashboard/MobileTileIcons.tsx';
import { MyAmanahView, type MyAmanahTab } from '../dashboard/MyAmanahView.tsx';
import {
  NotificationBlinkMarker,
  isMeetingOrNoticeBoardNotification,
  isNotificationForUser,
} from '../notifications/NotificationBlinkMarker.tsx';
import { NotificationsView } from '../notifications/NotificationsView.tsx';
import { OverviewView } from '../dashboard/OverviewView.tsx';
import { PullToRefreshIndicator, usePullToRefresh } from './PullToRefresh.tsx';
import { ActionModal } from '../forms/ActionModal.tsx';
import { PwaUpdateButton } from './PwaUpdateButton.tsx';
import { RequestQardHasanModal } from '../loans/RequestQardHasanModal.tsx';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';
import { StatisticsView } from '../dashboard/StatisticsView.tsx';
import { useToast } from './ToastProvider.tsx';
import { VotingView } from '../governance/VotingView.tsx';
import { translateRoleLabel } from '../../i18n/messages.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import { api } from '../../utils/api.ts';
import type {
  Contribution,
  CoopMeeting,
  DashboardOverview,
  DashboardSectionId,
  DecisionPoll,
  EmailNotification,
  HalalProject,
  LoanRequest,
  P2pPaymentAssignment,
  ProfileChangeRequest,
  SessionRole,
} from '../../types/cooperative.ts';
import { formatDateTime, formatMoney } from '../../utils/format.ts';
import { getWorkspaceToken } from '../../utils/googleWorkspace.ts';
import { triggerHaptic } from '../../utils/haptics.ts';
import { getMeetingTimestampMs, normalizeMeetingStatus } from '../../utils/meetings.ts';
import {
  isMobileViewport,
  navigateWithHardFallback,
  setMobileBrowseMode,
} from '../../utils/mobileSession.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../../utils/modalLock.ts';
import {
  ALL_COMMITTEE_DESK_TABS,
  type CommitteeDeskUrlSlug,
  canAccessCommitteeDeskTab,
  canAccessDashboardSection,
  canActiveRoleOpenDeskSlug,
  canActiveRoleOpenSection,
  getAllowedCommitteeDeskTabsForSlug,
  getAllowedSessionRolesForDeskSlug,
  getAllowedSessionRolesForDeskTab,
  getAllowedSessionRolesForSection,
  getAssignedCommitteeDeskSlugs,
  getCommitteeDeskSlugLabel,
  getCommitteeDeskUrlSlug,
  getDashboardSectionLabel,
  getDeskLabel,
  normalizeRequestedDashboardSection,
  resolveCommitteeDeskSlugToRole,
  resolveDashboardRoleAccess,
  resolveSectionAlias,
} from '../../utils/navigation.ts';
import { sessionRoleToBaseRole } from '../../utils/roles.ts';
import { collectIncomingP2pAckItems } from '../../utils/p2pAckItems.ts';
import { resolveProjectStartDate } from '../../utils/projectDates.ts';
import { subscribeRealtimeEvents, type RealtimeStreamStatus } from '../../utils/realtimeClient.ts';
import { AccessDeniedView } from '../auth/AccessDeniedView.tsx';
import { P2pRecipientAckModal } from '../contributions/P2pRecipientAckWindow.tsx';

const EMPTY_CONTRIBUTIONS: Contribution[] = [];
const EMPTY_LOANS: LoanRequest[] = [];
const EMPTY_HALAL_PROJECTS: HalalProject[] = [];
const EMPTY_POLLS: DecisionPoll[] = [];
const EMPTY_MEETINGS: CoopMeeting[] = [];
const EMPTY_PROFILE_REQUESTS: ProfileChangeRequest[] = [];
const EMPTY_NOTIFICATIONS: EmailNotification[] = [];
const EMPTY_P2P_ASSIGNMENTS: P2pPaymentAssignment[] = [];

type NavIconColor = 'emerald' | 'teal' | 'amber' | 'sky' | 'violet' | 'rose' | 'slate';
type NavGroupKey = 'moneyTreasury' | 'cooperativeShura' | 'committeeDesks' | 'adminPanel' | 'accountApp';

interface NavItemConfig {
  id: DashboardSectionId;
  key: string;
  label: string;
  Icon: typeof ChartColumn;
  group: NavGroupKey;
  iconColor: NavIconColor;
  deskSlug?: CommitteeDeskUrlSlug;
}

const MONEY_NAV_ITEMS: NavItemConfig[] = [
  { id: 'fund-overview', key: 'fund-overview', label: 'Overview', Icon: LayoutDashboard, group: 'moneyTreasury', iconColor: 'emerald' },
  { id: 'my-amanah', key: 'my-amanah', label: 'My Amanah', Icon: Wallet, group: 'moneyTreasury', iconColor: 'teal' },
  { id: 'balance-sheet', key: 'balance-sheet', label: 'Balance Sheet', Icon: FileSpreadsheet, group: 'moneyTreasury', iconColor: 'teal' },
  { id: 'coop-register', key: 'coop-register', label: 'Amanah Registrar', Icon: ScrollText, group: 'moneyTreasury', iconColor: 'sky' },
  { id: 'statistics', key: 'statistics', label: 'Analytics', Icon: ChartColumn, group: 'moneyTreasury', iconColor: 'emerald' },
];

const SHURA_NAV_ITEMS: NavItemConfig[] = [
  { id: 'voting', key: 'voting', label: 'Voting', Icon: Vote, group: 'cooperativeShura', iconColor: 'amber' },
  { id: 'meetings', key: 'meetings', label: 'Meetings', Icon: CalendarClock, group: 'cooperativeShura', iconColor: 'teal' },
  { id: 'members', key: 'members', label: 'Members', Icon: UsersRound, group: 'cooperativeShura', iconColor: 'sky' },
];

const ACCOUNT_NAV_ITEMS: NavItemConfig[] = [
  { id: 'notifications', key: 'notifications', label: 'Notifications', Icon: BellRing, group: 'accountApp', iconColor: 'amber' },
  { id: 'my-profile', key: 'my-profile', label: 'Profile', Icon: CircleUserRound, group: 'accountApp', iconColor: 'slate' },
];

const COMMITTEE_DESK_NAV_ITEMS: NavItemConfig[] = [
  { id: 'committee-desk', key: 'desk:shura-desk', deskSlug: 'shura-desk', label: 'Shura Desk', Icon: ClipboardCheck, group: 'committeeDesks', iconColor: 'amber' },
  { id: 'committee-desk', key: 'desk:accounts-desk', deskSlug: 'accounts-desk', label: 'Accounts Desk', Icon: ClipboardCheck, group: 'committeeDesks', iconColor: 'teal' },
  { id: 'committee-desk', key: 'desk:bank-desk', deskSlug: 'bank-desk', label: 'Bank Desk', Icon: ShieldCheck, group: 'committeeDesks', iconColor: 'emerald' },
  { id: 'member-registry', key: 'committee:member-registry', label: 'Member Registry', Icon: UserCheck, group: 'committeeDesks', iconColor: 'sky' },
];

const ADMIN_PANEL_NAV_ITEMS: NavItemConfig[] = [
  { id: 'committee-desk', key: 'admin:governance-desk', deskSlug: 'governance-desk', label: 'Governance Desk', Icon: ShieldCheck, group: 'adminPanel', iconColor: 'amber' },
  { id: 'site-settings', key: 'admin:site-settings', label: 'Site Settings', Icon: Settings2, group: 'adminPanel', iconColor: 'slate' },
  { id: 'member-registry', key: 'admin:user-management', label: 'User Management', Icon: UserCog, group: 'adminPanel', iconColor: 'sky' },
  { id: 'site-activity', key: 'admin:site-activity', label: 'Site Activity', Icon: Activity, group: 'adminPanel', iconColor: 'rose' },
];

const SECTION_ICON_COLOR_MAP: Partial<Record<DashboardSectionId, NavIconColor>> = {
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

const NAV_ICON_CHIP_STYLES: Record<NavIconColor, { box: string; icon: string }> = {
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

type SectionAccentTone = 'emerald' | 'amber';

const SECTION_TONE_MAP: Record<DashboardSectionId, SectionAccentTone> = {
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

const SIDEBAR_TONE_STYLES: Record<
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

function playSubtleAlertChime() {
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

const DASHBOARD_VIEW_VARIANTS = {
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

const DASHBOARD_HEADER_TITLE_VARIANTS = {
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

export function DashboardShell() {
  const router = useRouter();
  const tCommon = useTranslations('Common');
  const tNav = useTranslations('Navigation');
  const tDash = useTranslations('Dashboard');
  const toast = useToast();
  const {
    user,
    authChecking,
    refreshUser,
    logout,
    locale,
    workspace,
    connectingGoogle,
    googleAuthError,
    clearGoogleAuthError,
    handleConnectGoogle,
    handleDisconnectGoogle,
  } = useCoopSession();

  const [activeSection, setActiveSection] = useState<DashboardSectionId>('fund-overview');
  const [activeDeskSlug, setActiveDeskSlug] = useState<CommitteeDeskUrlSlug | null>(null);
  const [navDirection, setNavDirection] = useState(0);
  const activeSectionRef = useRef<DashboardSectionId>('fund-overview');
  activeSectionRef.current = activeSection;
  const activeDeskSlugRef = useRef<CommitteeDeskUrlSlug | null>(null);
  activeDeskSlugRef.current = activeDeskSlug;
  const [notificationModalOpen, setNotificationModalOpen] = useState(false);
  const [viewingMemberId, setViewingMemberId] = useState<string | null>(null);
  const [profileReturnSection, setProfileReturnSection] =
    useState<DashboardSectionId>('fund-overview');
  const [preselectedBillingMonth, setPreselectedBillingMonth] = useState<string | null>(null);
  const [myAmanahTabRequest, setMyAmanahTabRequest] = useState<{
    tab: MyAmanahTab;
    key: number;
  } | null>(null);
  const [ledgerTabRequest, setLedgerTabRequest] = useState<{
    tab: FinancialLedgerTab;
    key: number;
  } | null>(null);
  const [activeLedgerTab, setActiveLedgerTab] = useState<FinancialLedgerTab>('sheet');
  const [directoryTabRequest, setDirectoryTabRequest] = useState<{
    tab: DirectoryTab;
    key: number;
  } | null>(null);
  const [managerDeskTabRequest, setManagerDeskTabRequest] = useState<{
    tab: CommitteeDeskTab;
    key: number;
  } | null>(null);
  const [coopRegisterTabRequest, setCoopRegisterTabRequest] = useState<{
    tab: 'qard-hasan' | 'savings';
    key: number;
  } | null>(null);
  const [settingsTabRequest, setSettingsTabRequest] = useState<{
    tab: SettingsTabId;
    focus?: 'monthly-contribution';
    key: number;
  } | null>(null);
  const [accessDeniedState, setAccessDeniedState] = useState<{
    targetSection: DashboardSectionId;
    deskSlug?: CommitteeDeskUrlSlug;
    deskTab?: CommitteeDeskTab;
    myAmanahTab?: MyAmanahTab;
    targetLabel: string;
    allowedRoles: SessionRole[];
  } | null>(null);
  const [portalMounted, setPortalMounted] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileTabTap, setMobileTabTap] = useState<{ id: string; seq: number } | null>(null);
  const mobileTabTapTimerRef = useRef<number | null>(null);
  const [failedDrawerPhotoUrl, setFailedDrawerPhotoUrl] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const drawerHistoryPushedRef = useRef(false);
  const drawerModalTokenRef = useRef<symbol | null>(null);
  if (!drawerModalTokenRef.current) {
    drawerModalTokenRef.current = Symbol('DashboardMobileDrawer');
  }

  const triggerMobileTabTap = useCallback((id: string) => {
    setMobileTabTap((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
    if (mobileTabTapTimerRef.current !== null) {
      window.clearTimeout(mobileTabTapTimerRef.current);
    }
    mobileTabTapTimerRef.current = window.setTimeout(() => {
      setMobileTabTap(null);
      mobileTabTapTimerRef.current = null;
    }, 440);
  }, []);

  useEffect(() => {
    return () => {
      if (mobileTabTapTimerRef.current !== null) {
        window.clearTimeout(mobileTabTapTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setPortalMounted(true);
  }, []);

  useBodyScrollLock(mobileNavOpen);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('amanah.dashboard.sidebarCollapsed') === '1') {
        setSidebarCollapsed(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('amanah.dashboard.sidebarCollapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const openMobileDrawer = useCallback(() => {
    triggerHaptic('drawer');
    setMobileNavOpen(true);
    if (typeof window !== 'undefined' && !drawerHistoryPushedRef.current) {
      window.history.pushState(
        { ...(window.history.state || {}), mobileDrawer: true },
        '',
        window.location.href
      );
      drawerHistoryPushedRef.current = true;
    }
  }, []);

  const closeMobileDrawer = useCallback(() => {
    triggerHaptic('drawer');
    setMobileNavOpen(false);
    if (typeof window !== 'undefined' && drawerHistoryPushedRef.current) {
      drawerHistoryPushedRef.current = false;
      window.history.back();
    }
  }, []);

  useEffect(() => {
    if (!mobileNavOpen || !drawerModalTokenRef.current) return;
    const token = drawerModalTokenRef.current;
    const unregister = registerTopModal(token);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token)) {
        e.preventDefault();
        e.stopPropagation();
        closeMobileDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [mobileNavOpen, closeMobileDrawer]);

  // Allow mobile users to open the hamburger menu by sliding left-to-right (and close right-to-left)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let startX = 0;
    let startY = 0;
    let tracking: 'open' | 'close' | null = null;
    let isEdgeStart = false;
    let triggered = false;

    const isInsideBlockedOrHorizontalScroller = (target: EventTarget | null): boolean => {
      let el = target instanceof HTMLElement ? target : null;
      while (el && el !== document.body) {
        const tag = el.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
          return true;
        }
        if (
          el.getAttribute('role') === 'dialog' ||
          el.getAttribute('aria-modal') === 'true' ||
          el.hasAttribute('data-no-drawer-swipe')
        ) {
          return true;
        }
        const style = window.getComputedStyle(el);
        const overflowX = style.overflowX;
        if (
          (overflowX === 'auto' || overflowX === 'scroll') &&
          el.scrollWidth > el.clientWidth + 4
        ) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024 || e.touches.length !== 1) {
        tracking = null;
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      triggered = false;

      if (mobileNavOpen) {
        tracking = 'close';
        return;
      }

      if (document.querySelector('[data-no-drawer-swipe], [role="dialog"]')) {
        tracking = null;
        return;
      }

      const vw = window.innerWidth;
      isEdgeStart = startX <= 36;
      if (isEdgeStart) {
        tracking = 'open';
        return;
      }

      if (startX <= vw * 0.5 && !isInsideBlockedOrHorizontalScroller(e.target)) {
        tracking = 'open';
        return;
      }

      tracking = null;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!tracking || triggered || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      // Abort gesture if user is scrolling vertically
      if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx) * 0.85) {
        tracking = null;
        return;
      }

      if (tracking === 'open') {
        const minDistance = isEdgeStart ? 32 : 52;
        const horizontalRatio = isEdgeStart ? 1.25 : 1.5;
        if (dx >= minDistance && Math.abs(dx) > Math.abs(dy) * horizontalRatio) {
          triggered = true;
          tracking = null;
          openMobileDrawer();
        }
      } else if (tracking === 'close') {
        if (dx <= -40 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          triggered = true;
          tracking = null;
          closeMobileDrawer();
        }
      }
    };

    const handleTouchEnd = () => {
      tracking = null;
      triggered = false;
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [mobileNavOpen, openMobileDrawer, closeMobileDrawer]);

  const queryClient = useQueryClient();
  const activeUserId = user?.id ?? null;
  const workspaceEnabled = Boolean(activeUserId);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStreamStatus>('connecting');
  const serverlessPollingMode =
    realtimeStatus === 'disabled' || realtimeStatus === 'reconnecting';
  const activeSectionPollMs = serverlessPollingMode ? 45_000 : 120_000;
  const passivePollMs = serverlessPollingMode ? 90_000 : 180_000;

  const overviewQuery = useQuery({
    queryKey: queryKeys.dashboard.overview(),
    queryFn: () => api.getDashboard(),
    enabled: workspaceEnabled,
    refetchInterval: serverlessPollingMode ? 45_000 : 120_000,
    refetchIntervalInBackground: false,
  });
  const contributionsQuery = useQuery({
    queryKey: queryKeys.dashboard.contributions(),
    queryFn: () => api.getContributions(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'monthly-contribution' ||
      activeSection === 'my-amanah' ||
      activeSection === 'committee-desk' ||
      activeSection === 'balance-sheet' ||
      activeSection === 'transaction-history' ||
      activeSection === 'fund-overview'
        ? activeSectionPollMs
        : false,
    refetchIntervalInBackground: false,
  });
  const loansQuery = useQuery({
    queryKey: queryKeys.dashboard.loans(),
    queryFn: () => api.getLoans(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'qard-hasan' ||
      activeSection === 'voting' ||
      activeSection === 'committee-desk' ||
      activeSection === 'balance-sheet' ||
      activeSection === 'my-amanah' ||
      activeSection === 'fund-overview'
        ? activeSectionPollMs
        : false,
    refetchIntervalInBackground: false,
  });
  const halalProjectsQuery = useQuery({
    queryKey: queryKeys.dashboard.halalProjects(),
    queryFn: () => api.getHalalProjects(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'voting' ||
      activeSection === 'committee-desk' ||
      activeSection === 'fund-overview'
        ? passivePollMs
        : false,
    refetchIntervalInBackground: false,
  });
  const notificationsQuery = useQuery({
    queryKey: queryKeys.dashboard.notifications(),
    queryFn: () => api.getNotifications(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'notifications'
        ? serverlessPollingMode
          ? 45_000
          : 90_000
        : passivePollMs,
    refetchIntervalInBackground: false,
  });
  const pollsQuery = useQuery({
    queryKey: queryKeys.dashboard.polls(),
    queryFn: () => api.getPolls(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'voting' || activeSection === 'committee-desk'
        ? activeSectionPollMs
        : false,
    refetchIntervalInBackground: false,
  });
  const meetingsQuery = useQuery({
    queryKey: queryKeys.dashboard.meetings(),
    queryFn: () => api.getMeetings(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'meetings' ||
      activeSection === 'committee-desk' ||
      activeSection === 'notifications'
        ? passivePollMs
        : false,
    refetchIntervalInBackground: false,
  });
  const profileChangeRequestsQuery = useQuery({
    queryKey: queryKeys.dashboard.profileChangeRequests(),
    queryFn: () => api.getProfileChangeRequests(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'my-profile' ||
      activeSection === 'committee-desk' ||
      activeSection === 'member-registry'
        ? activeSectionPollMs
        : false,
    refetchIntervalInBackground: false,
  });
  const p2pAssignmentsQuery = useQuery({
    queryKey: queryKeys.dashboard.p2pAssignments(),
    queryFn: () => api.getP2pAssignments(),
    enabled: workspaceEnabled,
    refetchInterval:
      activeSection === 'committee-desk' ||
      activeSection === 'my-amanah' ||
      activeSection === 'monthly-contribution' ||
      activeSection === 'qard-hasan' ||
      activeSection === 'fund-overview'
        ? activeSectionPollMs
        : false,
    refetchIntervalInBackground: false,
  });

  const overview = overviewQuery.data ?? null;
  const roleAccess = useMemo(
    () => resolveDashboardRoleAccess(user, overview?.personal),
    [user, overview?.personal]
  );
  const {
    availableSessionRoles: grantedRoles,
    activeSessionRole,
    isAdmin,
    hasMemberRole,
    isAdminOnly,
    isAccountsMember,
    isShuraMember,
    isBankHolderMember,
    isSmsReceiver,
    isGovernanceCommittee,
    isCommitteeMember,
    isStaff,
  } = roleAccess;
  const contributions = contributionsQuery.data?.contributions ?? EMPTY_CONTRIBUTIONS;
  const loans = loansQuery.data?.loans ?? EMPTY_LOANS;
  const halalProjects = halalProjectsQuery.data?.projects ?? EMPTY_HALAL_PROJECTS;
  const polls = pollsQuery.data?.polls ?? EMPTY_POLLS;
  const meetings = meetingsQuery.data?.meetings ?? EMPTY_MEETINGS;
  const profileChangeRequests =
    profileChangeRequestsQuery.data?.requests ?? EMPTY_PROFILE_REQUESTS;
  const p2pAssignments = p2pAssignmentsQuery.data?.assignments ?? EMPTY_P2P_ASSIGNMENTS;
  const notifications = notificationsQuery.data?.notifications ?? EMPTY_NOTIFICATIONS;
  const notificationsLoaded = notificationsQuery.data !== undefined;
  const notificationsLoading = workspaceEnabled && notificationsQuery.isPending && !notificationsLoaded;
  const userUnreadCount = useMemo(() => {
    if (!user) return 0;
    return notifications.filter(
      (n) => !n.readByRecipient && isNotificationForUser(n, user, isCommitteeMember)
    ).length;
  }, [notifications, user, isCommitteeMember]);
  const hasUnreadPriorityNotification = useMemo(() => {
    if (!user) return false;
    return notifications.some(
      (n) =>
        !n.readByRecipient &&
        isNotificationForUser(n, user, isCommitteeMember) &&
        isMeetingOrNoticeBoardNotification(n)
    );
  }, [notifications, user, isCommitteeMember]);

  const overviewLoading = workspaceEnabled && overviewQuery.isPending && !overview;
  const contributionsLoading =
    workspaceEnabled && contributionsQuery.isPending && contributionsQuery.data === undefined;
  const loansLoading = workspaceEnabled && loansQuery.isPending && loansQuery.data === undefined;
  const halalProjectsLoading =
    workspaceEnabled && halalProjectsQuery.isPending && halalProjectsQuery.data === undefined;
  const pollsLoading = workspaceEnabled && pollsQuery.isPending && pollsQuery.data === undefined;
  const meetingsLoading =
    workspaceEnabled && meetingsQuery.isPending && meetingsQuery.data === undefined;
  const profileChangeRequestsLoading =
    workspaceEnabled &&
    profileChangeRequestsQuery.isPending &&
    profileChangeRequestsQuery.data === undefined;

  const [manualRefreshing, setManualRefreshing] = useState(false);
  const dataLoading =
    manualRefreshing || overviewLoading || contributionsLoading || loansLoading;

  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [resubmitLoanTarget, setResubmitLoanTarget] = useState<LoanRequest | null>(null);
  const [loanGateNotice, setLoanGateNotice] = useState<{
    title: string;
    description: string;
    /** When set, confirm button withdraws this pending loan then opens the form */
    withdrawLoanId?: string;
  } | null>(null);
  const [loanGateChecking, setLoanGateChecking] = useState(false);
  const [loanGateBusy, setLoanGateBusy] = useState(false);
  const [dismissedLoanAlertIds, setDismissedLoanAlertIds] = useState<string[]>([]);
  const [liveLoanPulseId, setLiveLoanPulseId] = useState<string | null>(null);
  const [p2pAckModalOpen, setP2pAckModalOpen] = useState(false);
  const [focusedP2pAckKey, setFocusedP2pAckKey] = useState<string | null>(null);
  const [dismissedP2pAckKeys, setDismissedP2pAckKeys] = useState<string[]>([]);
  const dismissedP2pAckKeySet = useMemo(
    () => new Set(dismissedP2pAckKeys),
    [dismissedP2pAckKeys]
  );
  const projectStartDate = resolveProjectStartDate(overview?.config);
  const incomingP2pAckItems = useMemo(() => {
    if (!user || !hasMemberRole || user.status !== 'active') return [];
    return collectIncomingP2pAckItems({
      contributions,
      loans,
      recipientUserId: user.id,
      projectStartDate,
      p2pAssignments,
    });
  }, [user, hasMemberRole, contributions, loans, projectStartDate, p2pAssignments]);
  const hasUndismissedP2pAck = useMemo(
    () => incomingP2pAckItems.some((item) => !dismissedP2pAckKeySet.has(item.key)),
    [incomingP2pAckItems, dismissedP2pAckKeySet]
  );
  const p2pAckWindowVisible =
    hasMemberRole &&
    incomingP2pAckItems.length > 0 &&
    (p2pAckModalOpen || (hasUndismissedP2pAck && !loanModalOpen && !loanGateNotice));
  const handleOpenP2pAckWindow = useCallback((focusedKey?: string) => {
    setFocusedP2pAckKey(focusedKey ?? null);
    setP2pAckModalOpen(true);
  }, []);
  const handleDismissP2pAckWindow = useCallback((keys: string[]) => {
    setP2pAckModalOpen(false);
    setFocusedP2pAckKey(null);
    setDismissedP2pAckKeys((prev) => Array.from(new Set([...prev, ...keys])));
  }, []);
  useEffect(() => {
    if (incomingP2pAckItems.length === 0) {
      setP2pAckModalOpen(false);
      setFocusedP2pAckKey(null);
    }
  }, [incomingP2pAckItems.length]);
  const autoSyncBusyRef = useRef(false);
  const signingOutRef = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const soundEnabledRef = useRef(false);
  soundEnabledRef.current = Boolean(user?.notificationPreferences?.soundEnabled);

  useEffect(() => {
    if (signingOutRef.current) return;
    if (!authChecking && !user) {
      setMobileBrowseMode(false);
      const target = isMobileViewport() ? '/' : '/login';
      return navigateWithHardFallback(router, target);
    } else if (!authChecking && user) {
      setMobileBrowseMode(false);
    }
    return undefined;
  }, [authChecking, user, router]);

  const refreshWorkspace = useCallback(
    async (silent = false): Promise<DashboardOverview | null> => {
      if (!silent) setManualRefreshing(true);
      try {
        await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
        const freshOverview = await queryClient.fetchQuery({
          queryKey: queryKeys.dashboard.overview(),
          queryFn: () => api.getDashboard(),
          staleTime: 0,
        });
        return freshOverview;
      } catch (err) {
        console.error('Workspace sync error:', err);
        return queryClient.getQueryData<DashboardOverview>(queryKeys.dashboard.overview()) ?? null;
      } finally {
        if (!silent) setManualRefreshing(false);
      }
    },
    [queryClient]
  );

  const triggerAutoSheetSyncIfEnabled = useCallback(
    async (ov: DashboardOverview | null) => {
      if (autoSyncBusyRef.current) return;
      if (!ov?.config.autoSyncSheet || !ov.config.googleSheetId) return;
      if (!user || (!isAdmin && !isAccountsMember && !isShuraMember)) {
        return;
      }
      const token = getWorkspaceToken();
      if (!token) return;

      autoSyncBusyRef.current = true;
      try {
        await api.syncGoogleSheet(token);
      } catch {
        // fail silently on background auto-sync; manual sync reports explicit errors
      } finally {
        autoSyncBusyRef.current = false;
      }
    },
    [user, isAdmin, isAccountsMember, isShuraMember]
  );

  useEffect(() => {
    if (!activeUserId) return;

    const invalidateDashboardKeys = (keys: ReadonlyArray<readonly unknown[]>) => {
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
    };
    const handleSyncAll = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.members.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.admin.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.public.all });
    };
    const handleMembersSync = () => {
      handleSyncAll();
      void refreshUser();
    };
    const handleLoanSync = () => {
      invalidateDashboardKeys([
        queryKeys.dashboard.overview(),
        queryKeys.dashboard.loans(),
        queryKeys.dashboard.p2pAssignments(),
        queryKeys.dashboard.notifications(),
      ]);
    };
    const handleContributionSync = () => {
      invalidateDashboardKeys([
        queryKeys.dashboard.overview(),
        queryKeys.dashboard.contributions(),
        queryKeys.dashboard.p2pAssignments(),
        queryKeys.dashboard.notifications(),
      ]);
    };
    const handleP2pAssignmentSync = () => {
      invalidateDashboardKeys([
        queryKeys.dashboard.p2pAssignments(),
        queryKeys.dashboard.contributions(),
        queryKeys.dashboard.loans(),
        queryKeys.dashboard.overview(),
        queryKeys.dashboard.notifications(),
      ]);
    };
    const handleInvestmentSync = () => {
      invalidateDashboardKeys([
        queryKeys.dashboard.overview(),
        queryKeys.dashboard.halalProjects(),
        queryKeys.dashboard.notifications(),
      ]);
    };
    const handlePollSync = () => {
      invalidateDashboardKeys([queryKeys.dashboard.polls(), queryKeys.dashboard.overview()]);
    };
    const handleMeetingSync = () => {
      invalidateDashboardKeys([queryKeys.dashboard.meetings(), queryKeys.dashboard.notifications()]);
    };
    const handleProfileRequestSync = () => {
      invalidateDashboardKeys([
        queryKeys.dashboard.profileChangeRequests(),
        queryKeys.dashboard.overview(),
        queryKeys.members.all,
      ]);
      void refreshUser();
    };
    const handleNoticeSync = () => {
      invalidateDashboardKeys([
        queryKeys.public.notices(),
        queryKeys.dashboard.notifications(),
        queryKeys.dashboard.overview(),
      ]);
    };
    const handleFaqSync = () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.public.faqs() });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('amanah:faq-updated'));
      }
    };
    const handlePreApprovedPhonesSync = () => {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('amanah:preapproved-phones-updated'));
      }
    };
    const handleLoanCreated = (evt: MessageEvent) => {
      try {
        const data = JSON.parse(evt.data) as { loanId?: string; borrowerId?: string };
        if (data.loanId && data.borrowerId !== activeUserId) {
          setLiveLoanPulseId(data.loanId);
          setDismissedLoanAlertIds((prev) => prev.filter((id) => id !== data.loanId));
        }
      } catch {
        // ignore malformed payload
      }
      handleLoanSync();
    };
    const playAlertIfEnabled = (evt: MessageEvent) => {
      if (soundEnabledRef.current) {
        try {
          const payload = JSON.parse(evt.data || '{}') as { senderId?: string };
          if (!payload.senderId || payload.senderId !== activeUserId) {
            playSubtleAlertChime();
          }
        } catch {
          playSubtleAlertChime();
        }
      }
    };
    const handleMeetingAlert = (evt: MessageEvent) => {
      playAlertIfEnabled(evt);
      handleMeetingSync();
    };
    const handleNotificationAlert = (evt: MessageEvent) => {
      playAlertIfEnabled(evt);
      invalidateDashboardKeys([
        queryKeys.dashboard.notifications(),
        queryKeys.dashboard.overview(),
      ]);
    };

    let hiddenSince: number | null = null;
    const handleVisibilitySync = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        hiddenSince = Date.now();
        return;
      }
      const awayMs = hiddenSince !== null ? Date.now() - hiddenSince : 0;
      hiddenSince = null;
      if (awayMs >= 45_000) {
        handleSyncAll();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('amanah:refresh'));
        }
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilitySync);
    }

    const unsubscribeRealtime = subscribeRealtimeEvents(
      {
        'investment:voted': handleInvestmentSync,
        'investment:created': handleInvestmentSync,
        'investment:distributed': handleInvestmentSync,
        'investment:revealed': handleInvestmentSync,
        'loan:created': handleLoanCreated,
        'loan:updated': handleLoanSync,
        'loan:reviewed': handleLoanSync,
        'loan:accounts_decision': handleLoanSync,
        'loan:voted': handleLoanSync,
        'loan:vote_initiated': handleLoanSync,
        'loan:vote_revealed': handleLoanSync,
        'poll:created': handlePollSync,
        'poll:voted': handlePollSync,
        'poll:revealed': handlePollSync,
        'poll:updated': handlePollSync,
        'meeting:scheduled': handleMeetingAlert,
        'meeting:updated': handleMeetingSync,
        'notice:updated': handleNoticeSync,
        'faq:updated': handleFaqSync,
        'preapproved-phones:updated': handlePreApprovedPhonesSync,
        'profile:updated': handleProfileRequestSync,
        'profile:update_requested': handleProfileRequestSync,
        'profile:update_reviewed': handleProfileRequestSync,
        'contribution:submitted': handleContributionSync,
        'contribution:reviewed': handleContributionSync,
        'contribution:p2p_acknowledged': handleContributionSync,
        'repayment:submitted': handleLoanSync,
        'repayment:p2p_acknowledged': handleLoanSync,
        'repayment:verified': handleLoanSync,
        'repayment:overdue': handleLoanSync,
        'p2p:assignment-updated': handleP2pAssignmentSync,
        'payment-order:issued': () => {
          invalidateDashboardKeys([
            ['dashboard', 'monthly-payment-orders'],
            queryKeys.dashboard.notifications(),
            queryKeys.dashboard.overview(),
          ]);
        },
        'config:updated': handleSyncAll,
        'notification:created': handleNotificationAlert,
        'email-queue:updated': handleSyncAll,
        'members:updated': handleMembersSync,
        'committee:updated': () => {
          invalidateDashboardKeys([
            queryKeys.members.committees(),
            queryKeys.dashboard.overview(),
          ]);
          void refreshUser();
        },
        'sheet:synced': handleSyncAll,
      },
      setRealtimeStatus
    );

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilitySync);
      }
      unsubscribeRealtime();
    };
  }, [activeUserId, queryClient, refreshUser]);

  const visibleCommitteeDeskItems = useMemo(() => {
    return COMMITTEE_DESK_NAV_ITEMS.filter((item) => {
      if (item.deskSlug === 'shura-desk') return isShuraMember;
      if (item.deskSlug === 'accounts-desk') return isAccountsMember;
      if (item.deskSlug === 'bank-desk') return isBankHolderMember;
      if (item.id === 'member-registry') return !isAdmin && isGovernanceCommittee;
      return false;
    });
  }, [isAdmin, isAccountsMember, isBankHolderMember, isGovernanceCommittee, isShuraMember]);

  const visibleAdminPanelItems = useMemo(() => {
    if (!isAdmin) return [];
    return ADMIN_PANEL_NAV_ITEMS.filter((item) =>
      item.id === 'committee-desk' ? true : canAccessDashboardSection(item.id, roleAccess)
    );
  }, [isAdmin, roleAccess]);

  const visiblePrimaryNavItems = useMemo(() => {
    return [...MONEY_NAV_ITEMS, ...SHURA_NAV_ITEMS, ...ACCOUNT_NAV_ITEMS].filter((item) =>
      canAccessDashboardSection(item.id, roleAccess)
    );
  }, [roleAccess]);

  const visibleNav = useMemo(() => {
    return [
      ...visiblePrimaryNavItems,
      ...visibleCommitteeDeskItems,
      ...visibleAdminPanelItems,
    ];
  }, [visiblePrimaryNavItems, visibleCommitteeDeskItems, visibleAdminPanelItems]);

  const resolveNavDirection = useCallback(
    (fromId: DashboardSectionId, toId: DashboardSectionId): number => {
      if (fromId === toId) return 0;
      if (toId === 'member-profile') return 1;
      if (fromId === 'member-profile') return -1;

      const mobileOrder: DashboardSectionId[] = isAdminOnly
        ? ['fund-overview', 'member-registry', 'site-settings', 'notifications']
        : ['fund-overview', 'my-amanah', 'meetings', 'notifications'];
      const fromMobileIdx = mobileOrder.indexOf(fromId);
      const toMobileIdx = mobileOrder.indexOf(toId);
      if (isMobileViewport() && fromMobileIdx !== -1 && toMobileIdx !== -1) {
        return toMobileIdx > fromMobileIdx ? 1 : -1;
      }

      const fromIdx = visibleNav.findIndex((item) => item.id === fromId);
      const toIdx = visibleNav.findIndex((item) => item.id === toId);
      if (fromIdx !== -1 && toIdx !== -1) {
        return toIdx > fromIdx ? 1 : -1;
      }
      return 0;
    },
    [isAdminOnly, visibleNav]
  );

  const openAccessDeniedView = useCallback(
    (
      targetSection: DashboardSectionId,
      options?: {
        deskSlug?: CommitteeDeskUrlSlug;
        deskTab?: CommitteeDeskTab;
        myAmanahTab?: MyAmanahTab;
      }
    ) => {
      const deskTab = options?.deskTab;
      const deskSlug = options?.deskSlug;
      const isDeskTabDenied = Boolean(deskTab);
      const allowedRoles = deskSlug
        ? isDeskTabDenied && deskTab
          ? getAllowedSessionRolesForDeskSlug(deskSlug).filter((role) =>
              getAllowedSessionRolesForDeskTab(deskTab).includes(role)
            )
          : getAllowedSessionRolesForDeskSlug(deskSlug)
        : isDeskTabDenied && deskTab
          ? getAllowedSessionRolesForDeskTab(deskTab)
          : getAllowedSessionRolesForSection(targetSection);
      const effectiveAllowedRoles =
        allowedRoles.length > 0
          ? allowedRoles
          : isDeskTabDenied && deskTab
            ? getAllowedSessionRolesForDeskTab(deskTab)
            : getAllowedSessionRolesForSection(targetSection);
      const deskDisplayLabel = deskSlug
        ? getCommitteeDeskSlugLabel(deskSlug, locale)
        : canActiveRoleOpenSection('committee-desk', roleAccess)
          ? getDeskLabel(roleAccess.baseRole, locale, activeSessionRole)
          : getDashboardSectionLabel('committee-desk', 'member', locale, null);
      const targetLabel =
        isDeskTabDenied && deskTab
          ? `${deskDisplayLabel} · ${tDash(`accessDenied.deskTabs.${deskTab}`)}`
          : deskSlug
            ? deskDisplayLabel
            : getDashboardSectionLabel(
                targetSection,
                sessionRoleToBaseRole(effectiveAllowedRoles[0] ?? 'member'),
                locale,
                effectiveAllowedRoles[0]
              );

      triggerHaptic('warning');
      drawerHistoryPushedRef.current = false;
      setMobileNavOpen(false);
      setAccessDeniedState({
        targetSection,
        deskSlug,
        deskTab,
        myAmanahTab: options?.myAmanahTab,
        targetLabel,
        allowedRoles: effectiveAllowedRoles,
      });
    },
    [activeSessionRole, locale, roleAccess, tDash]
  );

  const resolvePreferredDeskSlug = useCallback(
    (deskTab?: CommitteeDeskTab): CommitteeDeskUrlSlug => {
      if (deskTab) {
        const assignedSlugs = getAssignedCommitteeDeskSlugs(roleAccess);
        const matchingAssigned = assignedSlugs.find((slug) =>
          getAllowedCommitteeDeskTabsForSlug(slug).includes(deskTab)
        );
        if (matchingAssigned) return matchingAssigned;
        if (roleAccess.isAdmin) return 'governance-desk';
      }
      const assigned = getAssignedCommitteeDeskSlugs(roleAccess);
      if (assigned.length > 0) return assigned[0];
      return getCommitteeDeskUrlSlug(roleAccess.activeSessionRole, roleAccess.baseRole);
    },
    [roleAccess]
  );

  const navigateToPage = useCallback(
    (
      sectionId: DashboardSectionId,
      closeMobile = true,
      pushHistory = true,
      preserveBillingMonth = false,
      deskTabOverride?: CommitteeDeskTab,
      deskSlugOverride?: CommitteeDeskUrlSlug
    ) => {
      const requestedAmanahTab: MyAmanahTab | null =
        hasMemberRole && sectionId === 'monthly-contribution'
          ? 'savings'
          : hasMemberRole && sectionId === 'qard-hasan'
            ? 'qard-hasan'
            : hasMemberRole && sectionId === 'my-amanah'
              ? 'payment-assignment'
              : null;
      const requestedLedgerTab: FinancialLedgerTab | null =
        sectionId === 'transaction-history'
          ? 'transactions'
          : sectionId === 'monthly-payment-orders'
            ? 'payment-orders'
            : sectionId === 'balance-sheet'
              ? 'sheet'
              : null;
      const requestedDirectoryTab: DirectoryTab | null =
        sectionId === 'committees'
          ? 'committees'
          : sectionId === 'members'
            ? 'members'
            : null;

      if (
        !canActiveRoleOpenSection(sectionId, roleAccess) ||
        (sectionId === 'committee-desk' &&
          deskSlugOverride &&
          !canActiveRoleOpenDeskSlug(deskSlugOverride, roleAccess))
      ) {
        openAccessDeniedView(sectionId, {
          deskSlug: sectionId === 'committee-desk' ? deskSlugOverride : undefined,
          myAmanahTab: requestedAmanahTab ?? undefined,
        });
        return;
      }

      const mappedSectionId: DashboardSectionId = requestedAmanahTab
        ? 'my-amanah'
        : requestedLedgerTab
          ? 'balance-sheet'
          : requestedDirectoryTab
            ? 'members'
            : sectionId;
      const targetId = visibleNav.some((item) => item.id === mappedSectionId)
        ? mappedSectionId
        : 'fund-overview';
      const resolvedDeskSlug: CommitteeDeskUrlSlug | null =
        targetId === 'committee-desk'
          ? deskSlugOverride ?? resolvePreferredDeskSlug(deskTabOverride)
          : null;

      triggerHaptic('nav');
      setAccessDeniedState(null);
      setNavDirection(resolveNavDirection(activeSectionRef.current, targetId));
      setActiveSection(targetId);
      setActiveDeskSlug(resolvedDeskSlug);
      if (targetId === 'my-amanah' && requestedAmanahTab) {
        setMyAmanahTabRequest({ tab: requestedAmanahTab, key: Date.now() });
      }
      if (targetId === 'balance-sheet' && requestedLedgerTab) {
        setActiveLedgerTab(requestedLedgerTab);
        setLedgerTabRequest({ tab: requestedLedgerTab, key: Date.now() });
      }
      if (targetId === 'members' && requestedDirectoryTab) {
        setDirectoryTabRequest({ tab: requestedDirectoryTab, key: Date.now() });
      }
      if (!preserveBillingMonth || requestedAmanahTab !== 'savings') {
        setPreselectedBillingMonth(null);
      }
      if (targetId === 'committee-desk' && !deskTabOverride) {
        setManagerDeskTabRequest(null);
      }
      if (closeMobile) {
        setMobileNavOpen(false);
      }
      if (pushHistory && typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        const pageParam =
          targetId === 'committee-desk' && resolvedDeskSlug
            ? resolvedDeskSlug
            : targetId;
        const expectedTabParam =
          targetId === 'committee-desk' && deskTabOverride
            ? deskTabOverride
            : targetId === 'my-amanah' &&
                requestedAmanahTab &&
                requestedAmanahTab !== 'payment-assignment'
              ? requestedAmanahTab
              : targetId === 'balance-sheet' &&
                  requestedLedgerTab &&
                  requestedLedgerTab !== 'sheet'
                ? requestedLedgerTab
                : targetId === 'members' &&
                    requestedDirectoryTab &&
                    requestedDirectoryTab !== 'members'
                  ? requestedDirectoryTab
                  : null;
        const alreadyOnTarget =
          url.searchParams.get('page') === pageParam &&
          (url.searchParams.get('tab') || null) === expectedTabParam &&
          !url.searchParams.has('memberId') &&
          !url.searchParams.has('dm');

        if (drawerHistoryPushedRef.current) {
          drawerHistoryPushedRef.current = false;
          if (alreadyOnTarget || (targetId === 'fund-overview' && !expectedTabParam && !url.searchParams.get('page') && !url.searchParams.has('memberId') && !url.searchParams.has('dm'))) {
            window.history.back();
          } else {
            url.searchParams.set('page', pageParam);
            if (expectedTabParam) {
              url.searchParams.set('tab', expectedTabParam);
            } else {
              url.searchParams.delete('tab');
            }
            url.searchParams.delete('memberId');
            url.searchParams.delete('dm');
            window.history.replaceState({ page: pageParam, tab: expectedTabParam }, '', url);
          }
        } else if (!alreadyOnTarget) {
          url.searchParams.set('page', pageParam);
          if (expectedTabParam) {
            url.searchParams.set('tab', expectedTabParam);
          } else {
            url.searchParams.delete('tab');
          }
          url.searchParams.delete('memberId');
          url.searchParams.delete('dm');
          window.history.pushState({ page: pageParam, tab: expectedTabParam }, '', url);
        }
      } else if (closeMobile && drawerHistoryPushedRef.current && typeof window !== 'undefined') {
        drawerHistoryPushedRef.current = false;
        window.history.back();
      }
      if (typeof window !== 'undefined') {
        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [hasMemberRole, roleAccess, visibleNav, resolveNavDirection, resolvePreferredDeskSlug, openAccessDeniedView]
  );

  /** Gate the loan application modal on eligibility BEFORE open.
   *  Once open, the form submits without re-checking eligibility client-side. */
  const openLoanRequestModal = useCallback(async () => {
    if (loanGateChecking) return;
    if (!user || isAdminOnly) {
      setLoanGateNotice({
        title: tDash('alerts.adminsCannotBorrow'),
        description: tDash('alerts.adminsCannotBorrowDesc'),
      });
      return;
    }
    if (user.status !== 'active') {
      setLoanGateNotice({
        title: tDash('alerts.verificationRequired'),
        description: tDash('alerts.verificationRequiredDesc'),
      });
      return;
    }

    setLoanGateChecking(true);
    try {
      const returnedLoan = loans.find(
        (l) =>
          (l.borrowerId === user.id || (Boolean(user.memberCode) && l.borrowerCode === user.memberCode)) &&
          l.status === 'shura_declined'
      );
      if (returnedLoan) {
        setResubmitLoanTarget(returnedLoan);
        setLoanModalOpen(true);
        return;
      }

      let eligibility = overview?.personal.eligibility ?? null;
      if (!eligibility) {
        const res = await api.getEligibility();
        eligibility = res.eligibility;
      }
      if (!eligibility.eligible) {
        const reason =
          eligibility.reasons?.[0] || tDash('alerts.eligibilityDefaultReason');
        const pendingLoan =
          loans.find(
            (l) =>
              (l.borrowerId === user.id || (Boolean(user.memberCode) && l.borrowerCode === user.memberCode)) &&
              (l.status === 'pending_shura_review' ||
                l.status === 'pending_accounts_decision' ||
                l.status === 'deferred_next_month' ||
                l.status === 'pending_manager_review')
          ) || null;
        const withdrawId =
          pendingLoan?.id ||
          eligibility.activeLoanId ||
          undefined;
        const canWithdraw =
          Boolean(withdrawId) &&
          (!eligibility.noActiveLoan ||
            /existing loan/i.test(reason) ||
            /pending/i.test(reason));

        setLoanGateNotice({
          title: tDash('alerts.eligibilityNotMet'),
          description: canWithdraw
            ? tDash('alerts.withdrawHint', { reason })
            : reason,
          withdrawLoanId: canWithdraw ? withdrawId : undefined,
        });
        return;
      }
      setResubmitLoanTarget(null);
      setLoanModalOpen(true);
    } catch (err) {
      setLoanGateNotice({
        title: tDash('alerts.eligibilityFailed'),
        description:
          err instanceof Error
            ? err.message
            : tDash('alerts.eligibilityFailed'),
      });
    } finally {
      setLoanGateChecking(false);
    }
  }, [loanGateChecking, user, isAdminOnly, overview, loans, tDash]);

  const openManagerDeskTab = useCallback(
    (tab: CommitteeDeskTab) => {
      if (
        !canAccessDashboardSection('committee-desk', roleAccess) ||
        !canActiveRoleOpenSection('committee-desk', roleAccess) ||
        !canAccessCommitteeDeskTab(tab, roleAccess)
      ) {
        openAccessDeniedView('committee-desk', { deskTab: tab });
        return;
      }
      const targetSlug = resolvePreferredDeskSlug(tab);
      setManagerDeskTabRequest({ tab, key: Date.now() });
      navigateToPage('committee-desk', true, true, false, tab, targetSlug);
    },
    [navigateToPage, openAccessDeniedView, resolvePreferredDeskSlug, roleAccess]
  );

  const openCoopRegisterTab = useCallback(
    (tab: 'qard-hasan' | 'savings') => {
      setCoopRegisterTabRequest({ tab, key: Date.now() });
      setAccessDeniedState(null);
      setNavDirection(resolveNavDirection(activeSectionRef.current, 'coop-register'));
      setActiveSection('coop-register');
      setActiveDeskSlug(null);
      setMobileNavOpen(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('page', 'coop-register');
        if (tab === 'qard-hasan') {
          url.searchParams.delete('tab');
        } else {
          url.searchParams.set('tab', tab);
        }
        url.searchParams.delete('memberId');
        url.searchParams.delete('dm');
        if (drawerHistoryPushedRef.current) {
          drawerHistoryPushedRef.current = false;
          window.history.replaceState({ page: 'coop-register', tab }, '', url);
        } else {
          window.history.pushState({ page: 'coop-register', tab }, '', url);
        }
        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [resolveNavDirection]
  );

  const handleViewMemberProfile = useCallback(
    (memberId: string) => {
      if (!memberId) return;
      setProfileReturnSection((prev) =>
        activeSection !== 'member-profile' ? activeSection : prev
      );
      setNavDirection(
        activeSectionRef.current === 'member-profile' && viewingMemberId !== memberId
          ? 1
          : resolveNavDirection(activeSectionRef.current, 'member-profile')
      );
      setViewingMemberId(memberId);
      setActiveSection('member-profile');
      setMobileNavOpen(false);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (
          url.searchParams.get('page') !== 'member-profile' ||
          url.searchParams.get('memberId') !== memberId
        ) {
          url.searchParams.set('page', 'member-profile');
          url.searchParams.set('memberId', memberId);
          url.searchParams.delete('dm');
          if (drawerHistoryPushedRef.current) {
            drawerHistoryPushedRef.current = false;
            window.history.replaceState({ page: 'member-profile', memberId }, '', url);
          } else {
            window.history.pushState({ page: 'member-profile', memberId }, '', url);
          }
        }
        mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeSection, viewingMemberId, resolveNavDirection]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromUrl = () => {
      const isDrawerState = Boolean(
        (window.history.state as { mobileDrawer?: boolean } | null)?.mobileDrawer
      );
      if (!isDrawerState) {
        drawerHistoryPushedRef.current = false;
        setMobileNavOpen(false);
      }

      const params = new URLSearchParams(window.location.search);
      const rawRequested = params.get('page');
      const rawTab = params.get('tab');
      const rawRequestedRole = params.get('role');
      const requestedMemberId = params.get('memberId');
      const roleReady = !authChecking && !overviewLoading && Boolean(user);

      // Strip legacy ?role= query param cleanly without switching or locking session roles
      if (rawRequestedRole) {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('role');
        window.history.replaceState(window.history.state, '', nextUrl);
      }

      const aliasedSection = resolveSectionAlias(rawRequested, roleAccess);
      const requestedDeskSlug: CommitteeDeskUrlSlug | null =
        rawRequested && resolveCommitteeDeskSlugToRole(rawRequested) !== null
          ? (rawRequested as CommitteeDeskUrlSlug)
          : null;
      const defaultDeskSlug = resolvePreferredDeskSlug();

      // Defer access checks until session and committee overview finish loading so
      // committee members do not get a false Access Denied flash on hard reload.
      if (
        !roleReady &&
        aliasedSection &&
        (!canActiveRoleOpenSection(aliasedSection, roleAccess) ||
          (requestedDeskSlug && !canActiveRoleOpenDeskSlug(requestedDeskSlug, roleAccess)))
      ) {
        return;
      }

      if (
        roleReady &&
        aliasedSection &&
        !(aliasedSection === 'member-profile' && !requestedMemberId) &&
        (!canActiveRoleOpenSection(aliasedSection, roleAccess) ||
          (requestedDeskSlug && !canActiveRoleOpenDeskSlug(requestedDeskSlug, roleAccess)))
      ) {
        const deniedDeskTab =
          aliasedSection === 'committee-desk' &&
          rawTab &&
          ALL_COMMITTEE_DESK_TABS.includes(rawTab as CommitteeDeskTab)
            ? (rawTab as CommitteeDeskTab)
            : undefined;
        const deniedAmanahTab: MyAmanahTab | undefined =
          aliasedSection === 'my-amanah'
            ? rawRequested === 'monthly-contribution' ||
              rawRequested === 'savings' ||
              rawTab === 'savings' ||
              rawTab === 'contributions'
              ? 'savings'
              : rawRequested === 'qard-hasan' ||
                  rawRequested === 'quard-hasan' ||
                  rawTab === 'qard-hasan'
                ? 'qard-hasan'
                : rawTab === 'overview'
                  ? 'overview'
                  : 'payment-assignment'
            : undefined;

        setViewingMemberId(null);
        openAccessDeniedView(aliasedSection, {
          deskSlug: requestedDeskSlug ?? undefined,
          deskTab: deniedDeskTab,
          myAmanahTab: deniedAmanahTab,
        });
        return;
      }

      const requestedDeskTab =
        aliasedSection === 'committee-desk' &&
        rawTab &&
        ALL_COMMITTEE_DESK_TABS.includes(rawTab as CommitteeDeskTab)
          ? (rawTab as CommitteeDeskTab)
          : null;

      const resolvedDeskSlugForTab: CommitteeDeskUrlSlug | null =
        aliasedSection === 'committee-desk'
          ? requestedDeskSlug ?? resolvePreferredDeskSlug(requestedDeskTab ?? undefined)
          : null;

      const deskTabAllowedForSlug =
        !requestedDeskTab ||
        !resolvedDeskSlugForTab ||
        getAllowedCommitteeDeskTabsForSlug(resolvedDeskSlugForTab).includes(requestedDeskTab);

      if (
        roleReady &&
        requestedDeskTab &&
        (!canAccessCommitteeDeskTab(requestedDeskTab, roleAccess) || !deskTabAllowedForSlug)
      ) {
        setViewingMemberId(null);
        setActiveDeskSlug(resolvedDeskSlugForTab);
        openAccessDeniedView('committee-desk', {
          deskSlug: requestedDeskSlug ?? resolvedDeskSlugForTab ?? undefined,
          deskTab: requestedDeskTab,
        });
        return;
      }

      const normalizedTarget = normalizeRequestedDashboardSection(rawRequested, rawTab, roleAccess);

      if (normalizedTarget.section === 'member-profile' && requestedMemberId) {
        setAccessDeniedState(null);
        setNavDirection(resolveNavDirection(activeSectionRef.current, 'member-profile'));
        setViewingMemberId(requestedMemberId);
        setActiveSection('member-profile');
        setActiveDeskSlug(null);
        setPreselectedBillingMonth(null);
        return;
      }

      setViewingMemberId(null);
      setAccessDeniedState(null);
      const canOpenTransactions = canActiveRoleOpenSection('transaction-history', roleAccess);
      const canOpenCommittees = canAccessDashboardSection('committees', roleAccess);

      const urlLedgerTab: FinancialLedgerTab | null =
        normalizedTarget.section === 'transaction-history' && canOpenTransactions
          ? 'transactions'
          : normalizedTarget.section === 'monthly-payment-orders'
            ? 'payment-orders'
            : normalizedTarget.section === 'balance-sheet'
              ? rawTab === 'transactions' && canOpenTransactions
                ? 'transactions'
                : rawTab === 'payment-orders'
                  ? 'payment-orders'
                  : 'sheet'
              : null;
      const urlDirectoryTab: DirectoryTab | null =
        normalizedTarget.section === 'committees' && canOpenCommittees
          ? 'committees'
          : normalizedTarget.section === 'members'
            ? rawTab === 'committees' && canOpenCommittees
              ? 'committees'
              : 'members'
            : null;
      const mappedCandidate: DashboardSectionId = urlLedgerTab
        ? 'balance-sheet'
        : urlDirectoryTab
          ? 'members'
          : normalizedTarget.section;

      const valid: DashboardSectionId =
        mappedCandidate !== 'member-profile' &&
        visibleNav.some((item) => item.id === mappedCandidate)
          ? mappedCandidate
          : 'fund-overview';

      const keepDeskTabParam = Boolean(
        valid === 'committee-desk' &&
          requestedDeskTab &&
          canAccessCommitteeDeskTab(requestedDeskTab, roleAccess) &&
          deskTabAllowedForSlug
      );

      const canonicalSubTab: string | null =
        valid === 'my-amanah' &&
        normalizedTarget.myAmanahTab &&
        normalizedTarget.myAmanahTab !== 'payment-assignment'
          ? normalizedTarget.myAmanahTab
          : keepDeskTabParam && requestedDeskTab
            ? requestedDeskTab
            : valid === 'balance-sheet' && urlLedgerTab && urlLedgerTab !== 'sheet'
              ? urlLedgerTab
              : valid === 'coop-register' &&
                  normalizedTarget.coopRegisterTab &&
                  normalizedTarget.coopRegisterTab !== 'qard-hasan'
                ? normalizedTarget.coopRegisterTab
                : valid === 'members' && urlDirectoryTab && urlDirectoryTab !== 'members'
                  ? urlDirectoryTab
                  : null;

      const canonicalDeskSlug: CommitteeDeskUrlSlug | null =
        valid === 'committee-desk'
          ? requestedDeskSlug && canActiveRoleOpenDeskSlug(requestedDeskSlug, roleAccess)
            ? requestedDeskSlug
            : resolvedDeskSlugForTab ?? defaultDeskSlug
          : null;

      const canonicalPageSlug =
        valid === 'committee-desk' && canonicalDeskSlug
          ? canonicalDeskSlug
          : valid;

      if (
        (rawRequested && rawRequested !== canonicalPageSlug) ||
        normalizedTarget.wasRedirected ||
        (normalizedTarget.section === 'member-profile' && !requestedMemberId) ||
        (valid === 'committee-desk' && rawTab && !keepDeskTabParam) ||
        (valid === 'balance-sheet' && rawTab && rawTab !== canonicalSubTab) ||
        (valid === 'coop-register' && rawTab && rawTab !== canonicalSubTab) ||
        (valid === 'members' && rawTab && rawTab !== canonicalSubTab) ||
        (valid === 'statistics' && rawTab)
      ) {
        const canonicalUrl = new URL(window.location.href);
        canonicalUrl.searchParams.set('page', canonicalPageSlug);
        if (canonicalSubTab) {
          canonicalUrl.searchParams.set('tab', canonicalSubTab);
        } else {
          canonicalUrl.searchParams.delete('tab');
        }
        canonicalUrl.searchParams.delete('memberId');
        canonicalUrl.searchParams.delete('dm');
        window.history.replaceState(
          {
            page: canonicalPageSlug,
            tab: canonicalSubTab,
          },
          '',
          canonicalUrl
        );
      }

      setNavDirection(resolveNavDirection(activeSectionRef.current, valid));
      setActiveSection(valid);
      setActiveDeskSlug(canonicalDeskSlug);
      if (valid === 'my-amanah' && normalizedTarget.myAmanahTab) {
        setMyAmanahTabRequest({ tab: normalizedTarget.myAmanahTab, key: Date.now() });
      }
      if (valid === 'balance-sheet' && urlLedgerTab) {
        setActiveLedgerTab(urlLedgerTab);
        setLedgerTabRequest({ tab: urlLedgerTab, key: Date.now() });
      }
      if (valid === 'coop-register' && normalizedTarget.coopRegisterTab) {
        setCoopRegisterTabRequest({ tab: normalizedTarget.coopRegisterTab, key: Date.now() });
      }
      if (valid === 'members' && urlDirectoryTab) {
        setDirectoryTabRequest({ tab: urlDirectoryTab, key: Date.now() });
      }
      if (keepDeskTabParam && requestedDeskTab) {
        setManagerDeskTabRequest({ tab: requestedDeskTab, key: Date.now() });
      }
      if (normalizedTarget.settingsTab === 'email' && valid === 'site-settings') {
        setSettingsTabRequest({ tab: 'email', key: Date.now() });
      }
      if (valid !== 'my-amanah' || normalizedTarget.myAmanahTab !== 'savings') {
        setPreselectedBillingMonth(null);
      }
    };

    syncFromUrl();
    const handlePushNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ url?: string }>).detail;
      if (!detail?.url) return;
      try {
        const parsed = new URL(detail.url, window.location.origin);
        if (parsed.origin !== window.location.origin || !parsed.pathname.startsWith('/dashboard')) {
          return;
        }
        const currentUrl = new URL(window.location.href);
        if (currentUrl.pathname + currentUrl.search !== parsed.pathname + parsed.search) {
          window.history.pushState(
            { page: parsed.searchParams.get('page') || 'fund-overview' },
            '',
            parsed.pathname + parsed.search + parsed.hash
          );
        }
        syncFromUrl();
      } catch {
        // ignore malformed push URL
      }
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('amanah:push-navigate', handlePushNavigate);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('amanah:push-navigate', handlePushNavigate);
    };
  }, [
    roleAccess,
    visibleNav,
    resolveNavDirection,
    resolvePreferredDeskSlug,
    authChecking,
    overviewLoading,
    user,
    openAccessDeniedView,
  ]);

  const handleBackToOverview = useCallback(() => {
    setAccessDeniedState(null);
    setViewingMemberId(null);
    setManagerDeskTabRequest(null);
    navigateToPage('fund-overview', true, true);
  }, [navigateToPage]);

  async function handleSignOut() {
    if (signingOutRef.current) return;
    triggerHaptic('warning');
    signingOutRef.current = true;
    setSigningOut(true);
    drawerHistoryPushedRef.current = false;
    setMobileNavOpen(false);
    setMobileBrowseMode(false);
    try {
      await logout();
    } catch {
      // Always continue redirecting to login even if teardown reported a client error
    } finally {
      if (typeof window !== 'undefined') {
        window.location.replace('/login');
      } else {
        router.replace('/login');
      }
      window.setTimeout(() => {
        signingOutRef.current = false;
        setSigningOut(false);
      }, 1500);
    }
  }

  const handleRefreshWithAutoSync = useCallback(async () => {
    const [, freshOverview] = await Promise.all([
      refreshUser(),
      refreshWorkspace(false),
    ]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.members.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.admin.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.public.all }),
    ]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('amanah:refresh'));
    }
    await triggerAutoSheetSyncIfEnabled(freshOverview);
  }, [queryClient, refreshUser, refreshWorkspace, triggerAutoSheetSyncIfEnabled]);

  const pullToRefresh = usePullToRefresh({
    scrollRef: mainScrollRef,
    onRefresh: handleRefreshWithAutoSync,
  });

  const handleLoanCreatedOptimistic = useCallback(
    (createdLoan: LoanRequest) => {
      queryClient.setQueryData<{ loans: LoanRequest[] }>(queryKeys.dashboard.loans(), (prev) => {
        const list = prev?.loans ?? [];
        const idx = list.findIndex((l) => l.id === createdLoan.id);
        if (idx >= 0) {
          const next = [...list];
          next[idx] = createdLoan;
          return { loans: next };
        }
        return { loans: [createdLoan, ...list] };
      });
      queryClient.setQueryData<DashboardOverview>(queryKeys.dashboard.overview(), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          personal: {
            ...prev.personal,
            eligibility: {
              ...prev.personal.eligibility,
              eligible: false,
              noActiveLoan: false,
              activeLoanId: createdLoan.id,
              activeApplicationId: createdLoan.applicationId || createdLoan.id,
              returnedLoanId: undefined,
              returnedApplicationId: undefined,
              reasons: [
                `Existing loan (${createdLoan.applicationId || createdLoan.id}) is currently "${createdLoan.status.replace(/_/g, ' ')}". Only one active or pending Qard Hasan loan is permitted at a time.`,
                ...(prev.personal.eligibility.reasons || []).filter(
                  (r) => !r.startsWith('Existing loan') && !r.startsWith('No active')
                ),
              ],
            },
          },
          treasury: {
            ...prev.treasury,
            pendingShuraReviewCount:
              createdLoan.status === 'pending_shura_review'
                ? (prev.treasury.pendingShuraReviewCount || 0) + 1
                : prev.treasury.pendingShuraReviewCount,
            pendingLoansReviewCount:
              createdLoan.status === 'pending_manager_review'
                ? (prev.treasury.pendingLoansReviewCount || 0) + 1
                : prev.treasury.pendingLoansReviewCount,
          },
        };
      });
    },
    [queryClient]
  );

  async function handleDismissLoanDecisionAlert(notificationId: string) {
    let wasUnread = false;
    queryClient.setQueryData<{ notifications: EmailNotification[] }>(
      queryKeys.dashboard.notifications(),
      (prev) => {
        const list = prev?.notifications ?? [];
        const target = list.find((n) => n.id === notificationId);
        wasUnread = Boolean(target && !target.readByRecipient);
        return {
          notifications: list.map((n) =>
            n.id === notificationId ? { ...n, readByRecipient: true } : n
          ),
        };
      }
    );
    if (wasUnread) {
      queryClient.setQueryData<DashboardOverview>(queryKeys.dashboard.overview(), (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          treasury: {
            ...prev.treasury,
            unreadNotificationsCount: Math.max(0, (prev.treasury.unreadNotificationsCount || 0) - 1),
          },
        };
      });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('amanah:notification-read', { detail: { id: notificationId } })
      );
    }
    try {
      await api.markNotificationRead(notificationId);
    } catch {
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.notifications() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.overview() });
    }
  }

  async function handleOpenLoanFromDecisionAlert(notificationId: string) {
    navigateToPage('qard-hasan');
    await handleDismissLoanDecisionAlert(notificationId);
  }

  if (authChecking || !user) {
    return (
      <div
        className="h-dvh overflow-hidden w-full amanah-ambient-canvas p-0 lg:p-3 flex flex-col gap-0 lg:grid lg:grid-cols-[252px_minmax(0,1fr)] lg:grid-rows-[60px_minmax(0,1fr)] lg:gap-3"
        role="status"
        aria-live="polite"
        aria-label={authChecking ? tCommon('verifyingSession') : tCommon('redirectingSignIn')}
      >
        <div className="amanah-route-progress" aria-hidden="true" />
        <MobileDashboardShellSkeleton />

        <div className="hidden lg:flex lg:col-start-1 lg:row-start-1 h-[60px] shrink-0 px-4 items-center gap-2.5 bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 shadow-2xs">
          <AmanahLogo size="sm" decorative />
          <div className="min-w-0 flex-1 space-y-1">
            <Skeleton width={96} height={14} />
            <Skeleton width={72} height={10} />
          </div>
        </div>
        <div className="hidden lg:flex lg:col-start-2 lg:row-start-1 h-[60px] shrink-0 bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 shadow-2xs px-4 sm:px-6 items-center justify-between gap-4">
          <Skeleton width={190} height={20} />
          <div className="flex items-center gap-2">
            <Skeleton width={76} height={32} borderRadius={8} />
            <Skeleton width={32} height={32} borderRadius={8} />
            <Skeleton width={32} height={32} borderRadius={8} />
            <Skeleton width={140} height={34} borderRadius={8} />
          </div>
        </div>
        <aside className="hidden lg:flex lg:col-start-1 lg:row-start-2 lg:flex-col justify-between min-h-0 overflow-hidden bg-white/95 dark:bg-slate-900/95 rounded-3xl border border-slate-200/85 dark:border-slate-800/85 shadow-2xs p-3.5">
          <div className="space-y-2">
            {Array.from({ length: 10 }).map((_, idx) => (
              <Skeleton key={idx} height={34} borderRadius={8} />
            ))}
          </div>
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <Skeleton width="75%" height={16} />
            <Skeleton width="60%" height={12} />
            <Skeleton height={34} borderRadius={8} />
          </div>
        </aside>
        <main className="hidden lg:block lg:col-start-2 lg:row-start-2 flex-1 min-h-0 overflow-hidden bg-white/95 dark:bg-slate-900/95 rounded-2xl border border-slate-200/85 dark:border-slate-800/85 shadow-2xs p-4 space-y-3">
          <Skeleton height={82} borderRadius={12} />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} height={112} borderRadius={12} />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            <Skeleton height={220} borderRadius={12} />
            <Skeleton height={220} borderRadius={12} />
          </div>
          <Skeleton height={240} borderRadius={12} />
        </main>
      </div>
    );
  }

  const pendingBadgeCount = (
    sectionId: DashboardSectionId,
    deskSlug?: CommitteeDeskUrlSlug
  ): number => {
    if (!overview) return 0;
    const openPlacementVotes = halalProjects.filter((p) => p.votingStatus === 'open').length;
    const openPollsCount = polls.filter((p) => p.status === 'open').length;
    const hasDesignatedSmsReceiver = Boolean(overview.personal.hasDesignatedSmsReceiver);
    if (sectionId === 'voting') {
      const staffDisbursements =
        isAdmin || isAccountsMember ? overview.treasury.pendingDisbursementsCount : 0;
      return (
        overview.treasury.pendingVotesCount +
        staffDisbursements +
        openPlacementVotes +
        openPollsCount
      );
    }
    if (sectionId === 'committee-desk' && isStaff) {
      if (deskSlug === 'shura-desk') {
        return (
          overview.treasury.pendingShuraReviewCount +
          overview.treasury.pendingLoansReviewCount
        );
      }
      if (deskSlug === 'accounts-desk') {
        return (
          overview.treasury.pendingLoansReviewCount +
          overview.treasury.pendingDisbursementsCount +
          (!hasDesignatedSmsReceiver
            ? overview.treasury.pendingContributionsCount +
              overview.treasury.pendingRepaymentsCount
            : 0)
        );
      }
      if (deskSlug === 'bank-desk') {
        return (
          overview.treasury.pendingContributionsCount +
          overview.treasury.pendingRepaymentsCount
        );
      }
      if (deskSlug === 'governance-desk' || (!deskSlug && isAdmin)) {
        return (
          overview.treasury.pendingContributionsCount +
          overview.treasury.pendingShuraReviewCount +
          overview.treasury.pendingLoansReviewCount +
          overview.treasury.pendingDisbursementsCount +
          overview.treasury.pendingRepaymentsCount +
          overview.treasury.pendingProfileRequestsCount
        );
      }
      if (isShuraMember) {
        return (
          overview.treasury.pendingShuraReviewCount +
          overview.treasury.pendingLoansReviewCount
        );
      }
      if (isAccountsMember) {
        return (
          overview.treasury.pendingLoansReviewCount +
          overview.treasury.pendingDisbursementsCount +
          (!hasDesignatedSmsReceiver
            ? overview.treasury.pendingContributionsCount +
              overview.treasury.pendingRepaymentsCount
            : 0)
        );
      }
      if (isSmsReceiver) {
        return (
          overview.treasury.pendingContributionsCount +
          overview.treasury.pendingRepaymentsCount
        );
      }
      return 0;
    }
    if ((sectionId === 'monthly-contribution' || sectionId === 'my-amanah') && hasMemberRole) {
      const assignedP2pCount = p2pAssignments.filter(
        (a) => a.payerUserId === user?.id && a.status === 'assigned'
      ).length;
      return assignedP2pCount + (overview.personal.pendingP2pAckCount || 0);
    }
    if (sectionId === 'notifications') {
      return notificationsLoaded
        ? userUnreadCount
        : overview.treasury.unreadNotificationsCount;
    }
    if (sectionId === 'member-registry' && (isAdmin || isGovernanceCommittee)) {
      return (
        (isAdmin ? overview.treasury.pendingMembersCount : 0) +
        (isAdmin ? overview.treasury.pendingProfileRequestsCount : 0)
      );
    }
    if (sectionId === 'site-settings' && isAdmin) {
      return overview.treasury.emailQueueAttentionCount || 0;
    }
    if (sectionId === 'meetings') {
      const cutoffMs = Date.now() - 2 * 60 * 60 * 1000;
      return meetings.filter(
        (m) =>
          normalizeMeetingStatus(m.status) === 'scheduled' &&
          getMeetingTimestampMs(m.scheduledFor) > cutoffMs
      ).length;
    }
    return 0;
  };

  function getNavItemLabel(item: NavItemConfig): string {
    if (item.id === 'committee-desk' && item.deskSlug) {
      return getCommitteeDeskSlugLabel(item.deskSlug, locale);
    }
    if (item.id === 'member-registry') {
      return item.group === 'adminPanel'
        ? tNav('userManagement')
        : tNav('memberRegistry');
    }
    return getDashboardSectionLabel(item.id, roleAccess.baseRole, locale, activeSessionRole);
  }

  function isNavItemActive(item: NavItemConfig): boolean {
    if (accessDeniedState) return false;
    if (item.id === 'committee-desk') {
      return activeSection === 'committee-desk' && activeDeskSlug === item.deskSlug;
    }
    return activeSection === item.id;
  }

  function renderNavButton(item: NavItemConfig, isMobile = false) {
    const Icon = item.Icon;
    const active = isNavItemActive(item);
    const count = pendingBadgeCount(item.id, item.deskSlug);
    const toneStyle = SIDEBAR_TONE_STYLES[SECTION_TONE_MAP[item.id] || 'emerald'];
    const chipTone = NAV_ICON_CHIP_STYLES[item.iconColor || 'emerald'];
    const collapsed = !isMobile && sidebarCollapsed;
    const label = getNavItemLabel(item);
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => navigateToPage(item.id, isMobile, true, false, undefined, item.deskSlug)}
        aria-current={active ? 'page' : undefined}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        className={`relative group w-full rounded-xl flex items-center overflow-hidden transition-colors duration-150 cursor-pointer whitespace-nowrap ${
          isMobile
            ? 'px-2.5 py-1.5 justify-between gap-2.5 text-left'
            : 'px-[13px] py-[7px] justify-between gap-2.5 text-left'
        } text-[13.5px] ${active
          ? toneStyle.activeText
          : 'text-slate-600 dark:text-slate-300 font-medium hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/75 dark:hover:bg-slate-800/45'
          }`}
      >
        {active && (
          <motion.span
            layoutId={isMobile ? 'sidebar-active-mobile' : 'sidebar-active-desktop'}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className={`absolute inset-0 rounded-xl ${toneStyle.pillBg}`}
            aria-hidden="true"
          />
        )}
        <span className="relative z-10 flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-150 ${active
              ? toneStyle.activeIconBox
              : `${chipTone.box} shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-none group-hover:scale-[1.03]`
              }`}
          >
            <Icon
              className={`w-[15px] h-[15px] shrink-0 transition-colors ${active
                ? toneStyle.activeIcon
                : chipTone.icon
                }`}
              strokeWidth={active ? 2 : 1.75}
              aria-hidden="true"
            />
          </span>
          {isMobile ? (
            <span className="truncate">{label}</span>
          ) : (
            <span
              aria-hidden={collapsed || undefined}
              className={`truncate transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                collapsed
                  ? 'opacity-0 -translate-x-2 pointer-events-none'
                  : 'opacity-100 translate-x-0 delay-75'
              }`}
            >
              {label}
            </span>
          )}
        </span>
        {count > 0 && (
          isMobile ? (
            item.id === 'notifications' ? (
              <span className="relative z-10 inline-flex items-center gap-1.5 shrink-0">
                <NotificationBlinkMarker
                  variant={hasUnreadPriorityNotification ? 'red' : 'amber'}
                  size="sm"
                />
                <span
                  className={`font-mono text-xs tabular-nums font-semibold ${
                    hasUnreadPriorityNotification
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {count}
                </span>
              </span>
            ) : (
              <span className="relative z-10 font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                {count}
              </span>
            )
          ) : (
            <>
              {item.id === 'notifications' ? (
                <NotificationBlinkMarker
                  variant={hasUnreadPriorityNotification ? 'red' : 'amber'}
                  size="sm"
                  className={`absolute top-1.5 right-2 z-10 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    collapsed
                      ? 'opacity-100 scale-100 delay-75'
                      : 'opacity-0 scale-75 pointer-events-none'
                  }`}
                />
              ) : (
                <span
                  aria-hidden="true"
                  className={`absolute top-1.5 right-2 z-10 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    collapsed
                      ? 'opacity-100 scale-100 delay-75'
                      : 'opacity-0 scale-75 pointer-events-none'
                  }`}
                />
              )}
              {item.id === 'notifications' ? (
                <span
                  aria-hidden={collapsed || undefined}
                  className={`relative z-10 inline-flex items-center gap-1.5 shrink-0 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    collapsed
                      ? 'opacity-0 translate-x-1 pointer-events-none'
                      : 'opacity-100 translate-x-0 delay-75'
                  }`}
                >
                  <NotificationBlinkMarker
                    variant={hasUnreadPriorityNotification ? 'red' : 'amber'}
                    size="sm"
                  />
                  <span
                    className={`font-mono text-xs tabular-nums font-semibold ${
                      hasUnreadPriorityNotification
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {count}
                  </span>
                </span>
              ) : (
                <span
                  aria-hidden={collapsed || undefined}
                  className={`relative z-10 font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400 font-semibold shrink-0 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    collapsed
                      ? 'opacity-0 translate-x-1 pointer-events-none'
                      : 'opacity-100 translate-x-0 delay-75'
                  }`}
                >
                  {count}
                </span>
              )}
            </>
          )
        )}
      </button>
    );
  }

  function getSidebarNavSections(): Array<{
    key: NavGroupKey;
    title: string;
    items: NavItemConfig[];
  }> {
    const moneyItems = visiblePrimaryNavItems.filter((item) => item.group === 'moneyTreasury');
    const shuraItems = visiblePrimaryNavItems.filter((item) => item.group === 'cooperativeShura');
    const accountItems = visiblePrimaryNavItems.filter((item) => item.group === 'accountApp');

    return [
      { key: 'moneyTreasury' as const, title: tNav('groups.moneyTreasury'), items: moneyItems },
      { key: 'cooperativeShura' as const, title: tNav('groups.cooperativeShura'), items: shuraItems },
      ...(visibleCommitteeDeskItems.length > 0
        ? [{ key: 'committeeDesks' as const, title: tNav('groups.committeeDesks'), items: visibleCommitteeDeskItems }]
        : []),
      ...(visibleAdminPanelItems.length > 0
        ? [{ key: 'adminPanel' as const, title: tNav('groups.adminPanel'), items: visibleAdminPanelItems }]
        : []),
      { key: 'accountApp' as const, title: tNav('groups.accountApp'), items: accountItems },
    ].filter((section) => section.items.length > 0);
  }

  function renderDashboardNavItems(isMobile = false) {
    const collapsed = !isMobile && sidebarCollapsed;

    const renderGroup = (
      groupTitle: string,
      items: NavItemConfig[],
      withTopBorder: boolean
    ) => {
      if (items.length === 0) return null;
      return (
        <div
          key={groupTitle}
          className={`${withTopBorder ? 'pt-2.5 border-t border-slate-200/75 dark:border-slate-800/80' : ''}`}
        >
          {isMobile ? (
            <div className="px-2.5 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate">
              {groupTitle}
            </div>
          ) : (
            <div
              aria-hidden={collapsed || undefined}
              className={`grid transition-[grid-template-rows,opacity,margin] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                collapsed
                  ? 'grid-rows-[0fr] opacity-0 mb-0 pointer-events-none'
                  : 'grid-rows-[1fr] opacity-100 mb-1 delay-[40ms]'
              }`}
            >
              <div className="overflow-hidden">
                <div className="px-2.5 pb-0.5 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 truncate whitespace-nowrap">
                  {groupTitle}
                </div>
              </div>
            </div>
          )}
          <div className="space-y-0.5">
            {items.map((item) => renderNavButton(item, isMobile))}
          </div>
        </div>
      );
    };

    const sections = getSidebarNavSections();

    return (
      <div className="space-y-2.5">
        {sections.map((section, idx) =>
          renderGroup(section.title, section.items, idx > 0)
        )}
      </div>
    );
  }

  function renderMobileDrawerSection(
    title: string,
    items: Array<{
      id: string;
      label: string;
      Icon: typeof LayoutDashboard;
      iconColor?: NavIconColor;
      badge?: number;
      blink?: 'amber' | 'red';
      active?: boolean;
      accent?: 'emerald' | 'amber';
      onClick: () => void;
    }>
  ) {
    return (
      <div className="space-y-1">
        <div className="px-2.5 pb-0.5 text-xs font-semibold tracking-tight text-slate-500 dark:text-slate-400 truncate">
          {title}
        </div>
        <div className="space-y-0.5">
          {items.map((item) => {
            const Icon = item.Icon;
            const toneStyle = SIDEBAR_TONE_STYLES[item.accent || 'emerald'];
            const chipTone =
              NAV_ICON_CHIP_STYLES[
                item.iconColor ||
                  SECTION_ICON_COLOR_MAP[item.id as DashboardSectionId] ||
                  'emerald'
              ];
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`relative group w-full min-h-[40px] px-2.5 py-2 text-[14px] leading-snug rounded-xl flex items-center justify-between gap-2 transition-colors cursor-pointer text-left ${
                  item.active
                    ? toneStyle.activeText
                    : 'text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                }`}
              >
                {item.active && (
                  <motion.span
                    layoutId="mobile-drawer-active-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className={`absolute inset-0 rounded-xl ${toneStyle.pillBg}`}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      item.active
                        ? toneStyle.activeIconBox
                        : `${chipTone.box} shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-none`
                    }`}
                  >
                    <Icon
                      className={`w-[15px] h-[15px] shrink-0 ${
                        item.active ? toneStyle.activeIcon : chipTone.icon
                      }`}
                      strokeWidth={item.active ? 2 : 1.75}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  item.blink ? (
                    <span className="relative z-10 inline-flex items-center gap-1.5 shrink-0">
                      <NotificationBlinkMarker variant={item.blink} size="sm" />
                      <span
                        className={`font-mono text-xs tabular-nums font-semibold ${
                          item.blink === 'red'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    </span>
                  ) : (
                    <span className="relative z-10 font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400 font-semibold shrink-0">
                      {item.badge}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  function renderMobileDrawerNav() {
    const toDrawerItem = (item: NavItemConfig) => {
      const count = pendingBadgeCount(item.id, item.deskSlug);
      return {
        id: item.key,
        label: getNavItemLabel(item),
        Icon: item.Icon,
        iconColor: item.iconColor,
        badge: count,
        blink:
          item.id === 'notifications' && count > 0
            ? hasUnreadPriorityNotification
              ? ('red' as const)
              : ('amber' as const)
            : undefined,
        active: isNavItemActive(item),
        accent: SECTION_TONE_MAP[item.id] || 'emerald',
        onClick: () => navigateToPage(item.id, true, true, false, undefined, item.deskSlug),
      };
    };

    const sections = getSidebarNavSections().map((section) => ({
      title: section.title,
      items: section.items.map(toDrawerItem),
    }));

    return (
      <div className="space-y-2.5">
        {sections.map((section, idx) => (
          <div
            key={section.title}
            className={
              idx > 0
                ? 'pt-2 border-t border-slate-200/80 dark:border-slate-800/80'
                : undefined
            }
          >
            {renderMobileDrawerSection(section.title, section.items)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      inert={notificationModalOpen}
      aria-hidden={notificationModalOpen || undefined}
      className={`h-dvh overflow-hidden amanah-ambient-canvas text-slate-900 dark:text-slate-100 p-0 lg:p-3 flex flex-col lg:grid ${
        sidebarCollapsed
          ? 'lg:grid-cols-[76px_minmax(0,1fr)]'
          : 'lg:grid-cols-[252px_minmax(0,1fr)]'
      } lg:grid-rows-[60px_minmax(0,1fr)] lg:gap-3 lg:transition-[grid-template-columns] lg:duration-[260ms] lg:ease-[cubic-bezier(0.22,1,0.36,1)] ${
        notificationModalOpen ? 'pointer-events-none select-none' : ''
      }`}
    >
      {/* GRID 1 */}
      <div className="hidden lg:flex lg:col-start-1 lg:row-start-1 h-[60px] shrink-0 items-center justify-start gap-2.5 px-[21px] overflow-hidden bg-white/98 dark:bg-[#001E2B]/96 classic:bg-white rounded-2xl border border-slate-300/80 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_4px_16px_-10px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-12px_rgba(0,10,15,0.62)] z-30">
        <AmanahLogo size="sm" decorative />
        <div
          aria-hidden={sidebarCollapsed || undefined}
          className={`min-w-0 flex-1 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            sidebarCollapsed
              ? 'opacity-0 -translate-x-2 pointer-events-none'
              : 'opacity-100 translate-x-0 delay-75'
          }`}
        >
          <div className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white truncate whitespace-nowrap">
            {tCommon('brandName')}
          </div>
          <div className="text-xs text-emerald-700 dark:text-emerald-400 font-medium truncate whitespace-nowrap">
            {tCommon('dashboard')}
          </div>
        </div>
      </div>

      {/* GRID 2 */}
      <header className="lg:col-start-2 lg:row-start-1 h-[calc(54px+env(safe-area-inset-top))] sm:h-[calc(56px+env(safe-area-inset-top))] lg:h-[60px] pt-[env(safe-area-inset-top)] lg:pt-0 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] lg:px-5 shrink-0 bg-white/98 dark:bg-[#001E2B]/96 classic:bg-white lg:rounded-2xl border-b lg:border border-slate-300/80 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_4px_16px_-10px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-12px_rgba(0,10,15,0.62)] flex items-center justify-between gap-2 sm:gap-4 z-[45] lg:z-30 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => (mobileNavOpen ? closeMobileDrawer() : openMobileDrawer())}
            aria-label={mobileNavOpen ? tCommon('closeNavigationMenu') : tCommon('openNavigationMenu')}
            aria-expanded={mobileNavOpen}
            className="lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200/85 dark:border-[#1c4b5e] bg-white/90 dark:bg-[#02232D] text-slate-700 dark:text-slate-200 hover:bg-emerald-50/70 dark:hover:bg-[#082B39] active:scale-95 flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-2xs"
          >
            {mobileNavOpen ? (
              <X className="w-[18px] h-[18px]" aria-hidden="true" />
            ) : (
              <Menu className="w-[18px] h-[18px]" aria-hidden="true" />
            )}
          </button>
          <div className="flex flex-col lg:flex-row lg:items-baseline lg:gap-2 min-w-0">
            <span className="text-slate-500 dark:text-slate-400 hidden lg:inline text-sm">
              {tCommon('brandName')}
            </span>
            <span className="text-slate-300 dark:text-slate-700 hidden lg:inline text-sm">/</span>
            <div className="relative overflow-hidden min-w-0">
              <AnimatePresence mode="wait" initial={false} custom={navDirection}>
                <motion.h1
                  key={
                    accessDeniedState
                      ? `access-denied:${accessDeniedState.targetSection}`
                      : activeSection === 'committee-desk' && activeDeskSlug
                        ? `committee-desk:${activeDeskSlug}`
                        : activeSection
                  }
                  custom={navDirection}
                  variants={DASHBOARD_HEADER_TITLE_VARIANTS}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  className="font-display font-bold text-slate-900 dark:text-white truncate text-base sm:text-[17px] lg:text-lg tracking-tight leading-snug"
                >
                  {accessDeniedState
                    ? tDash('accessDenied.title')
                    : activeSection === 'committee-desk' && activeDeskSlug
                      ? getCommitteeDeskSlugLabel(activeDeskSlug, locale)
                      : getDashboardSectionLabel(
                          activeSection,
                          roleAccess.baseRole,
                          locale,
                          activeSessionRole
                        )}
                </motion.h1>
              </AnimatePresence>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <NavbarTodayDate className="hidden lg:inline-flex" />

          <Link
            href="/"
            onClick={() => {
              if (isMobileViewport()) setMobileBrowseMode(true);
            }}
            title={tNav('publicWebsite')}
            className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200/85 dark:border-[#1c4b5e] bg-white/85 dark:bg-[#02232D] text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-[#082B39] hover:text-slate-900 dark:hover:text-white shadow-2xs transition-colors whitespace-nowrap shrink-0"
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{tNav('home')}</span>
          </Link>

          <LanguageSwitcher
            variant="segmented"
            layoutId="dash-header-lang-pill"
            className="hidden xl:inline-flex"
          />
          <LanguageSwitcher variant="compact" className="hidden lg:inline-flex xl:hidden" />

          <div className="hidden lg:block">
            <HeaderNotificationBell
              user={user}
              overview={overview}
              contributions={contributions}
              loans={loans}
              notifications={notifications}
              notificationsLoading={notificationsLoading}
              onNavigate={(section) => navigateToPage(section, false)}
              onOpenManagerDeskTab={openManagerDeskTab}
              onOpenContributionMonth={(month) => {
                setPreselectedBillingMonth(month);
                navigateToPage('monthly-contribution', false, true, true);
              }}
              onOpenMonthlyRateSettings={() => {
                setSettingsTabRequest({
                  tab: 'policy',
                  focus: 'monthly-contribution',
                  key: Date.now(),
                });
                navigateToPage('site-settings', false);
              }}
              onMarkRead={handleDismissLoanDecisionAlert}
              onOpenChange={(open) => {
                setNotificationModalOpen(open);
                if (open && mobileNavOpen) closeMobileDrawer();
              }}
            />
          </div>

          <PwaUpdateButton compact className="hidden lg:inline-flex" />

          <ThemeSwitcher
            variant="icon"
            className="sm:w-10 sm:h-10 lg:w-9 lg:h-9"
          />

          <button
            type="button"
            onClick={() => {
              triggerHaptic('selection');
              void handleRefreshWithAutoSync();
            }}
            disabled={dataLoading}
            title={tCommon('refreshDashboardTitle')}
            aria-label={tCommon('refreshDashboard')}
            className="hidden lg:flex w-9 h-9 rounded-xl border border-slate-200/85 dark:border-[#1c4b5e] bg-white/85 dark:bg-[#02232D] text-slate-600 dark:text-slate-300 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 hover:border-emerald-300 dark:hover:border-emerald-800 hover:text-emerald-700 dark:hover:text-emerald-300 active:scale-95 shadow-2xs transition-all items-center justify-center cursor-pointer shrink-0 disabled:opacity-70"
          >
            <RefreshCw
              className={`w-4 h-4 shrink-0 ${dataLoading ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      {/* GRID 3 */}
      <div className="group/sidebar relative hidden lg:flex lg:col-start-1 lg:row-start-2 min-h-0 h-full z-30">
        <aside
          id="dashboard-desktop-sidebar"
          className="w-full h-full flex flex-col min-h-0 overflow-hidden bg-white/98 dark:bg-[#001E2B]/96 classic:bg-white rounded-3xl border border-slate-300/80 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_6px_22px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_10px_28px_-14px_rgba(0,10,15,0.68)]"
        >
          <nav
            className="flex-1 min-h-0 px-2.5 py-3.5 overflow-y-auto overflow-x-hidden scrollbar-subtle"
            aria-label={tNav('primaryNav')}
          >
            {renderDashboardNavItems(false)}
          </nav>

          <div className="border-t border-slate-200/75 dark:border-[#163948] p-2.5 space-y-2">
            <button
              type="button"
              onClick={() => navigateToPage('my-profile', false)}
              title={sidebarCollapsed ? `${user.name} · ${user.memberCode}` : undefined}
              aria-label={sidebarCollapsed ? user.name : undefined}
              className={`w-full text-left min-w-0 rounded-xl border px-[10px] py-2 flex items-center gap-2.5 overflow-hidden transition-[background-color,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                sidebarCollapsed
                  ? 'border-transparent bg-transparent hover:bg-slate-100/80 dark:hover:bg-[#082B39]'
                  : 'border-slate-200/75 dark:border-[#163948] bg-slate-50/80 dark:bg-[#00151F]/65 hover:bg-slate-100/80 dark:hover:bg-[#082B39]'
              }`}
            >
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 dark:from-emerald-500 dark:to-emerald-700 classic:from-[#F85606] classic:to-[#C43C00] text-white text-xs font-bold flex items-center justify-center shadow-2xs shrink-0">
                {(user.name || 'AM')
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase() || '')
                  .join('')}
              </span>
              <div
                aria-hidden={sidebarCollapsed || undefined}
                className={`min-w-0 flex-1 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  sidebarCollapsed
                    ? 'opacity-0 -translate-x-2 pointer-events-none'
                    : 'opacity-100 translate-x-0 delay-75'
                }`}
              >
                <div className="flex items-center gap-1 min-w-0">
                  <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate whitespace-nowrap">
                    {user.name}
                  </span>
                  {user.status === 'active' && (
                    <BadgeCheck
                      className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                      aria-label={tCommon('verified')}
                    />
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate whitespace-nowrap">
                  {grantedRoles.map((role) => translateRoleLabel(role, locale)).join(' · ')} ·{' '}
                  <span className="font-mono">{user.memberCode}</span>
                </div>
              </div>
            </button>

            {sidebarCollapsed ? (
              <div className="flex justify-center">
                <ThemeSwitcher variant="icon" />
              </div>
            ) : (
              <ThemeSwitcher variant="labeled" fullWidth showDots />
            )}

            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              title={sidebarCollapsed ? tNav('signOut') : undefined}
              aria-label={sidebarCollapsed ? tNav('signOut') : undefined}
              className="w-full h-9 px-3 rounded-xl border border-red-200/90 dark:border-red-900/70 bg-red-50/75 dark:bg-red-950/30 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-600 hover:text-white hover:border-red-600 dark:hover:bg-red-600 dark:hover:text-white disabled:opacity-60 transition-colors duration-200 flex items-center justify-start gap-2.5 overflow-hidden cursor-pointer whitespace-nowrap"
            >
              <span className="w-7 h-7 flex items-center justify-center shrink-0">
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              </span>
              <span
                aria-hidden={sidebarCollapsed || undefined}
                className={`truncate transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  sidebarCollapsed
                    ? 'opacity-0 -translate-x-2 pointer-events-none'
                    : 'opacity-100 translate-x-0 delay-75'
                }`}
              >
                {signingOut ? tNav('signingOut') : tNav('signOut')}
              </span>
            </button>
          </div>
        </aside>

        {/* Sidebar Scrollbar-Edge Seam Guide & Collapse/Expand Handle */}
        <div className="group/seam absolute -right-3.5 inset-y-4 w-7 z-30 flex items-center justify-center pointer-events-none">
          <div
            aria-hidden="true"
            className="w-[1.5px] h-20 rounded-full bg-gradient-to-b from-transparent via-emerald-500/45 to-transparent dark:via-emerald-400/40 opacity-0 group-hover/seam:opacity-100 transition-opacity duration-200"
          />
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-expanded={!sidebarCollapsed}
            aria-controls="dashboard-desktop-sidebar"
            aria-label={
              sidebarCollapsed
                ? locale === 'bn'
                  ? 'সাইডবার প্রসারিত করুন'
                  : 'Expand sidebar'
                : locale === 'bn'
                  ? 'সাইডবার সংকুচিত করুন (শুধু আইকন)'
                  : 'Collapse sidebar (icons only)'
            }
            className="peer pointer-events-none group-hover/sidebar:pointer-events-auto focus-visible:pointer-events-auto opacity-0 scale-90 group-hover/sidebar:opacity-100 group-hover/sidebar:scale-100 focus-visible:opacity-100 focus-visible:scale-100 absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-full border border-slate-200/95 dark:border-[#1c4657] bg-white dark:bg-[#02232D] ring-1 ring-inset ring-white/80 dark:ring-white/5 text-slate-500 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-300 hover:border-emerald-400/75 dark:hover:border-emerald-400/50 hover:bg-emerald-50/95 dark:hover:bg-[#03323e] hover:scale-105 active:scale-95 transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] flex items-center justify-center cursor-pointer shadow-[0_2px_8px_-2px_rgba(15,23,42,0.14),0_1px_2px_rgba(15,23,42,0.06)] dark:shadow-[0_4px_12px_-2px_rgba(0,0,0,0.65)] hover:shadow-[0_4px_14px_-3px_rgba(5,150,105,0.28)]"
          >
            <ChevronLeft
              strokeWidth={2.1}
              className={`w-3.5 h-3.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                sidebarCollapsed ? 'rotate-180' : 'rotate-0'
              }`}
              aria-hidden="true"
            />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none invisible opacity-0 peer-hover:visible peer-hover:opacity-100 -translate-x-1.5 peer-hover:translate-x-0 absolute left-full ml-1.5 top-1/2 -translate-y-1/2 z-50 px-2.5 py-1 rounded-lg bg-slate-900/95 dark:bg-[#041f2a]/95 backdrop-blur-md text-white text-xs font-medium tracking-tight whitespace-nowrap shadow-lg shadow-slate-950/25 border border-slate-700/80 dark:border-[#1b4658] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]"
          >
            {sidebarCollapsed
              ? locale === 'bn'
                ? 'সাইডবার প্রসারিত করুন'
                : 'Expand sidebar'
              : locale === 'bn'
                ? 'সাইডবার সংকুচিত করুন'
                : 'Collapse sidebar'}
          </span>
        </div>
      </div>

      {/* Mobile Floating Navigation Drawer (matches homepage glassmorphic emerald menu card) */}
      {portalMounted &&
        createPortal(
          <AnimatePresence>
            {mobileNavOpen && (
              <motion.div
                key="dashboard-mobile-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[55] lg:hidden bg-slate-950/28 dark:bg-slate-950/55 backdrop-blur-sm"
                onClick={closeMobileDrawer}
                aria-hidden="true"
              />
            )}
            {mobileNavOpen && (
              <motion.aside
                key="dashboard-mobile-drawer"
                initial={{ x: 'calc(-100% - 1.5rem)', opacity: 0.92 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 'calc(-100% - 1.5rem)', opacity: 0.92 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                aria-label={tCommon('dashboardMenuAria')}
                className="fixed top-[max(0.75rem,env(safe-area-inset-top))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] w-[min(84vw,320px)] max-w-[calc(100vw-1.5rem)] z-[60] lg:hidden rounded-3xl overflow-hidden bg-white/96 dark:bg-[#001E2B]/96 classic:bg-white backdrop-blur-xl border border-slate-200/90 dark:border-[#163948] classic:border-[#e5e7eb] px-3.5 py-3 flex flex-col gap-2 shadow-[0_18px_48px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.78)]"
              >
              {/* Compact User Profile Header + Close Button */}
              <div className="flex items-center gap-2 pb-2.5 pt-1 border-b border-slate-200/80 dark:border-[#163948] shrink-0">
              <button
                type="button"
                onClick={() => navigateToPage('my-profile', true)}
                className="flex-1 text-left flex items-center gap-2.5 px-1 min-w-0 hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
              >
                {(() => {
                  const drawerPhotoUrl = user.registrationDetails?.photoUrl || user.photoUrl;
                  const showPhoto = Boolean(
                    drawerPhotoUrl && failedDrawerPhotoUrl !== drawerPhotoUrl
                  );
                  return showPhoto ? (
                    <img
                      src={drawerPhotoUrl}
                      alt={user.name}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedDrawerPhotoUrl(drawerPhotoUrl || null)}
                      className="w-9 h-9 rounded-full object-cover ring-2 ring-emerald-500/30 shrink-0"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-600 to-emerald-800 dark:from-emerald-500 dark:to-emerald-700 classic:from-[#F85606] classic:to-[#C43C00] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                      {(user.name || 'AM')
                        .split(/\s+/)
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() || '')
                        .join('')}
                    </span>
                  );
                })()}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold text-slate-900 dark:text-white truncate leading-snug">
                    {user.name}
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 min-w-0 text-xs text-slate-600 dark:text-slate-400">
                    <span className="truncate">
                      {grantedRoles.map((role) => translateRoleLabel(role, locale)).join(' · ')}
                    </span>
                    {user.status === 'active' ? (
                      <BadgeCheck
                        className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-label={tCommon('verified')}
                      />
                    ) : (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-600 dark:text-amber-400 font-medium shrink-0">
                          {tCommon('pending')}
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <ChevronRight
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={closeMobileDrawer}
                aria-label={tCommon('closeDialog')}
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-600 dark:text-[#9FB3C0] hover:bg-slate-100 dark:hover:bg-[#082B39] active:scale-[0.94] transition-all cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
              </div>

              <nav
                className="flex-1 min-h-0 py-0.5 pr-1 -mr-1 overflow-y-auto overscroll-contain scrollbar-subtle"
                aria-label={tNav('primaryNav')}
              >
                {renderMobileDrawerNav()}
              </nav>

              <div className="pt-1.5 border-t border-slate-200/80 dark:border-[#163948] flex flex-col gap-1.5 shrink-0">
                <Link
                  href="/?browse=1"
                  onClick={() => {
                    triggerHaptic('nav');
                    drawerHistoryPushedRef.current = false;
                    setMobileBrowseMode(true);
                    setMobileNavOpen(false);
                  }}
                  className="w-full min-h-[40px] py-2 px-2.5 rounded-xl border border-slate-200 dark:border-[#1c4b5e] bg-white/80 dark:bg-[#02232D] text-[13.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#082B39] transition-colors flex items-center justify-start gap-2 whitespace-nowrap"
                >
                  <Home className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tNav('home')}</span>
                </Link>
                <PwaUpdateButton
                  fullWidth
                  align="start"
                  popoverPlacement="top"
                  popoverAlign="left"
                />
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="w-full min-h-[40px] py-2 px-2.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white disabled:opacity-60 transition-colors text-[13.5px] font-medium flex items-center justify-start gap-2 cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{signingOut ? tNav('signingOut') : tNav('signOut')}</span>
                </button>
                <div className="pt-2 mt-0.5 border-t border-slate-200/75 dark:border-[#163948] grid grid-cols-2 gap-2">
                  <LanguageSwitcher variant="compact" fullWidth showDots className="h-9" />
                  <ThemeSwitcher variant="labeled" fullWidth showDots className="h-9" />
                </div>
              </div>
            </motion.aside>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* GRID 4: Multi-Page Dashboard Content */}
      <main
        data-surface="app"
        className="lg:col-start-2 lg:row-start-2 min-w-0 min-h-0 w-full flex-1 flex flex-col lg:pl-4 lg:pr-2.5 lg:bg-[#eaf0f6]/68 lg:dark:bg-[#001E2B]/62 classic:lg:bg-[#eff0f5]/68 lg:rounded-2xl lg:border lg:border-slate-300/80 lg:dark:border-[#163948] classic:lg:border-[#e5e7eb] lg:shadow-[0_8px_26px_-14px_rgba(15,23,42,0.09)] dark:lg:shadow-[0_10px_28px_-14px_rgba(0,10,15,0.68)] overflow-hidden"
      >
        <div
          ref={mainScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain scrollbar-subtle pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-3 pb-6 sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] sm:pt-4 sm:pb-6 lg:px-0 lg:pr-1.5 lg:pt-4 lg:pb-5"
        >
          <PullToRefreshIndicator {...pullToRefresh} />
          <div className="w-full space-y-3 sm:space-y-4 overflow-x-clip">
          {/* Top Alerts: Loan Decisions & Live Pending Ballots */}
          {(() => {
            const loanDecisionAlerts = notifications.filter(
              (n) =>
                !n.readByRecipient &&
                (n.type === 'loan_approved_confirmation' ||
                  n.type === 'loan_rejected_notice' ||
                  n.type === 'loan_shura_declined' ||
                  n.type === 'loan_shura_all_signed' ||
                  n.type === 'loan_accounts_handover' ||
                  n.type === 'loan_disbursed_active') &&
                (n.recipientUserId === user.id ||
                  n.recipientEmail.toLowerCase() === user.email.toLowerCase())
            );
            if (loanDecisionAlerts.length === 0) return null;

            return (
              <div className="space-y-3" aria-live="polite">
                {loanDecisionAlerts.map((alert) => {
                  const isApproved =
                    alert.type === 'loan_approved_confirmation' ||
                    alert.type === 'loan_shura_all_signed' ||
                    alert.type === 'loan_accounts_handover' ||
                    alert.type === 'loan_disbursed_active';
                  return (
                    <motion.section
                      key={alert.id}
                      role="alert"
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18 }}
                      className={`rounded-xl border backdrop-blur-md p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs transition-colors duration-200 ${isApproved
                        ? 'bg-emerald-50/75 dark:bg-emerald-950/40 border-emerald-200/80 dark:border-emerald-900/60'
                        : 'bg-red-50/75 dark:bg-red-950/40 border-red-200/80 dark:border-red-900/60'
                        }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${isApproved
                            ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-400'
                            : 'bg-red-600/15 text-red-700 dark:text-red-400'
                            }`}
                        >
                          {isApproved ? (
                            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <XCircle className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div
                            className={`flex flex-wrap items-center gap-2 text-xs font-semibold ${isApproved
                              ? 'text-emerald-900 dark:text-emerald-200'
                              : 'text-red-900 dark:text-red-200'
                              }`}
                          >
                            <span>
                              {alert.type === 'loan_shura_all_signed'
                                ? tDash('alerts.loanShuraAllSigned')
                                : alert.type === 'loan_accounts_handover'
                                  ? tDash('alerts.loanAccountsHandover')
                                  : alert.type === 'loan_disbursed_active'
                                    ? tDash('alerts.loanDisbursedActive')
                                    : alert.type === 'loan_shura_declined'
                                      ? tDash('alerts.loanShuraDeclined')
                                      : isApproved
                                        ? tDash('alerts.loanApproved')
                                        : tDash('alerts.loanDeclined')}
                            </span>
                            <span aria-hidden="true" className="opacity-50">
                              ·
                            </span>
                            <span className="font-mono font-normal">
                              {formatDateTime(alert.createdAt)}
                            </span>
                          </div>
                          <p
                            className={`text-xs font-medium ${isApproved
                              ? 'text-emerald-900 dark:text-emerald-100'
                              : 'text-red-900 dark:text-red-100'
                              }`}
                          >
                            {alert.subject}
                          </p>
                          <p
                            className={`text-xs leading-relaxed ${isApproved
                              ? 'text-emerald-800 dark:text-emerald-300'
                              : 'text-red-800 dark:text-red-300'
                              }`}
                          >
                            {alert.body}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canAccessDashboardSection('qard-hasan', roleAccess) && (
                          <button
                            type="button"
                            onClick={() => void handleOpenLoanFromDecisionAlert(alert.id)}
                            className={`px-3.5 py-2 rounded-lg text-white text-xs font-medium transition-all duration-200 hover:shadow-sm inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${isApproved
                              ? 'bg-emerald-600 hover:bg-emerald-700'
                              : 'bg-red-600 hover:bg-red-700'
                              }`}
                          >
                            <span>{tDash('alerts.openQardHasan')}</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => navigateToPage('notifications', false)}
                          className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#1c4b5e] bg-white/80 dark:bg-[#02232D] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#082B39] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {tNav('notifications')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDismissLoanDecisionAlert(alert.id)}
                          aria-label={tDash('alerts.markReadDismiss')}
                          title={tDash('alerts.markReadDismiss')}
                          className="p-2 rounded-lg border border-slate-200 dark:border-[#1c4b5e] bg-white/80 dark:bg-[#02232D] text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-[#082B39] transition-colors cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.section>
                  );
                })}
              </div>
            );
          })()}

          {(() => {
            if (!isShuraMember) return null;
            const unvotedLoanProposals = loans.filter(
              (l) =>
                l.status === 'pending_vote' &&
                !l.voteResultRevealed &&
                !l.votes.some((v) => v.isSelf || v.voterId === user.id) &&
                !dismissedLoanAlertIds.includes(l.id)
            );
            if (activeSection === 'voting' || unvotedLoanProposals.length === 0) {
              return null;
            }
            const featuredLoan =
              unvotedLoanProposals.find((l) => l.id === liveLoanPulseId) || unvotedLoanProposals[0];
            const totalBallotsCast = featuredLoan.totalVotesCast ?? featuredLoan.votes.length;
            const ccy = overview?.config.currency || 'BDT';

            return (
              <motion.section
                role="status"
                aria-live="polite"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="bg-amber-50/75 dark:bg-amber-950/40 backdrop-blur-md border border-amber-200/80 dark:border-amber-900/60 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs transition-colors duration-200"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-amber-600/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Vote className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                      <span>
                        {unvotedLoanProposals.length === 1
                          ? tDash('alerts.singleProposalOpen')
                          : tDash('alerts.multiProposalsOpen', { count: unvotedLoanProposals.length })}
                      </span>
                      <span aria-hidden="true" className="text-amber-400 dark:text-amber-700">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {tDash('alerts.pollOngoing', { count: totalBallotsCast })}
                      </span>
                    </div>
                    <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                      <strong className="font-semibold">{featuredLoan.borrowerName}</strong> (
                      <span className="font-mono">{featuredLoan.id}</span>) ·{' '}
                      <strong className="font-mono tabular-nums">
                        {formatMoney(featuredLoan.amount, ccy)}
                      </strong>{' '}
                      / {featuredLoan.installmentMonths} {tCommon('monthsShort')} — &ldquo;{featuredLoan.purpose}&rdquo;
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigateToPage('voting', false);
                      setLiveLoanPulseId(null);
                    }}
                    className="group px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium shadow-xs hover:shadow-sm transition-all duration-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <span>{tDash('alerts.openVoting')}</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedLoanAlertIds((prev) => [
                        ...prev,
                        ...unvotedLoanProposals.map((l) => l.id),
                      ])
                    }
                    aria-label={tDash('alerts.dismissVoteAlert')}
                    title={tDash('alerts.dismissVoteAlert')}
                    className="p-2 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.section>
            );
          })()}

          <AnimatePresence mode="wait" initial={false} custom={navDirection}>
            <motion.div
              key={
                accessDeniedState
                  ? `access-denied:${accessDeniedState.targetSection}:${accessDeniedState.deskSlug || ''}:${accessDeniedState.deskTab || ''}`
                  : activeSection === 'committee-desk' && activeDeskSlug
                    ? `committee-desk:${activeDeskSlug}`
                    : activeSection === 'member-profile' && viewingMemberId
                      ? `member-profile:${viewingMemberId}`
                      : activeSection
              }
              custom={navDirection}
              variants={DASHBOARD_VIEW_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              className="w-full"
            >
              {accessDeniedState && (
                <AccessDeniedView
                  targetLabel={accessDeniedState.targetLabel}
                  assignedRoles={grantedRoles}
                  requiredRoles={accessDeniedState.allowedRoles}
                  onBackToOverview={handleBackToOverview}
                />
              )}

              {!accessDeniedState && activeSection === 'fund-overview' && (
                <section id="fund-overview" className="space-y-4">
                  <div className="lg:hidden">
                    <MobileDashboardHome
                      overview={overview}
                      contributions={contributions}
                      loans={loans}
                      user={user}
                      activeSessionRole={activeSessionRole}
                      availableSessionRoles={grantedRoles}
                      loading={overviewLoading}
                      overviewError={overviewQuery.isError && !overview}
                      overviewErrorMessage={
                        overviewQuery.error instanceof Error ? overviewQuery.error.message : undefined
                      }
                      onRetryOverview={() => void refreshWorkspace(false)}
                      activityLoading={contributionsLoading || loansLoading}
                      isAdminOnly={isAdminOnly}
                      sidebarNavGroups={getSidebarNavSections().map(
                        (section): MobileSidebarNavGroup => ({
                          key: section.key,
                          title: section.title,
                          items: section.items.map((item) => {
                            const count = pendingBadgeCount(item.id, item.deskSlug);
                            return {
                              id: item.id,
                              key: item.key,
                              label: getNavItemLabel(item),
                              iconColor: item.iconColor,
                              deskSlug: item.deskSlug,
                              badge: count,
                              badgeBlink:
                                item.id === 'notifications' && count > 0
                                  ? hasUnreadPriorityNotification
                                    ? 'red'
                                    : 'amber'
                                  : undefined,
                              active: isNavItemActive(item),
                              onClick: () => {
                                if (
                                  item.id === 'fund-overview' &&
                                  activeSection === 'fund-overview' &&
                                  !accessDeniedState
                                ) {
                                  return;
                                }
                                navigateToPage(
                                  item.id,
                                  false,
                                  true,
                                  false,
                                  undefined,
                                  item.deskSlug
                                );
                              },
                            };
                          }),
                        })
                      )}
                      pendingBadgeCount={pendingBadgeCount}
                      hasUnreadPriorityNotification={hasUnreadPriorityNotification}
                      onNavigate={(sec) => navigateToPage(sec, false)}
                      onOpenManagerDeskTab={openManagerDeskTab}
                      onOpenCoopRegisterTab={openCoopRegisterTab}
                      onOpenLoanModal={() => void openLoanRequestModal()}
                      onViewMemberProfile={handleViewMemberProfile}
                      onOpenP2pAckWindow={handleOpenP2pAckWindow}
                      onRefresh={handleRefreshWithAutoSync}
                    />
                  </div>
                  <div className="hidden lg:block space-y-4">
                    <OverviewView
                      overview={overview}
                      contributions={contributions}
                      loans={loans}
                      user={user}
                      loading={overviewLoading}
                      overviewError={overviewQuery.isError && !overview}
                      overviewErrorMessage={
                        overviewQuery.error instanceof Error ? overviewQuery.error.message : undefined
                      }
                      onRetryOverview={() => void refreshWorkspace(false)}
                      onNavigate={(sec) => navigateToPage(sec, false)}
                      onOpenCoopRegisterTab={openCoopRegisterTab}
                      onOpenManagerDeskTab={openManagerDeskTab}
                      onOpenMonthlyRateSettings={() => {
                        setSettingsTabRequest({
                          tab: 'policy',
                          focus: 'monthly-contribution',
                          key: Date.now(),
                        });
                        navigateToPage('site-settings', false);
                      }}
                      onViewMemberProfile={handleViewMemberProfile}
                      onOpenP2pAckWindow={handleOpenP2pAckWindow}
                    />
                  </div>
                </section>
              )}

              {!accessDeniedState && activeSection === 'statistics' && (
                <section id="statistics" className="space-y-4">
                  <StatisticsView
                    overview={overview}
                    contributions={contributions}
                    loans={loans}
                    user={user}
                    loading={overviewLoading || contributionsLoading || loansLoading}
                    onNavigate={(sec) => navigateToPage(sec, false)}
                    onViewMemberProfile={handleViewMemberProfile}
                  />
                </section>
              )}

              {!accessDeniedState && hasMemberRole && activeSection === 'my-amanah' && (
                <section id="my-amanah" className="space-y-4">
                  <MyAmanahView
                    overview={overview}
                    contributions={contributions}
                    loans={loans}
                    user={user}
                    loading={overviewLoading || loansLoading}
                    contributionsLoading={contributionsLoading}
                    loansLoading={loansLoading || overviewLoading}
                    initialBillingMonth={preselectedBillingMonth}
                    requestedTab={myAmanahTabRequest}
                    onTabChange={(tab) => {
                      if (tab !== 'savings') {
                        setPreselectedBillingMonth(null);
                      }
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        url.searchParams.set('page', 'my-amanah');
                        if (tab === 'payment-assignment') {
                          url.searchParams.delete('tab');
                        } else {
                          url.searchParams.set('tab', tab);
                        }
                        window.history.replaceState({ page: 'my-amanah', tab }, '', url);
                      }
                    }}
                    onOpenLoanModal={() => void openLoanRequestModal()}
                    onResubmitLoan={(loan) => {
                      setResubmitLoanTarget(loan);
                      setLoanModalOpen(true);
                    }}
                    onViewMemberProfile={handleViewMemberProfile}
                    onRefresh={handleRefreshWithAutoSync}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'my-profile' && (
                <section id="my-profile" className="space-y-4">
                  <AccountProfileView user={user} onRefresh={handleRefreshWithAutoSync} />
                </section>
              )}

              {!accessDeniedState && activeSection === 'notifications' && (
                <section id="notifications" className="space-y-4">
                  <NotificationsView
                    user={user}
                    isCommitteeStaff={isGovernanceCommittee}
                    isAccountsMember={isAccountsMember}
                    isShuraMember={isShuraMember}
                    isBankHolderMember={isBankHolderMember}
                    isSmsReceiver={isSmsReceiver}
                    workspace={workspace}
                    meetings={meetings}
                    connectingGoogle={connectingGoogle}
                    onConnectGoogle={handleConnectGoogle}
                    onDisconnectGoogle={handleDisconnectGoogle}
                    onNavigate={(sec) => navigateToPage(sec, false)}
                    onOpenManagerDeskTab={openManagerDeskTab}
                    onRefresh={handleRefreshWithAutoSync}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'voting' && (
                <section id="voting" className="space-y-4">
                  <VotingView
                    loans={loans}
                    projects={halalProjects}
                    polls={polls}
                    availableLiquidity={overview?.treasury.availableLiquidity || 0}
                    config={overview?.config || null}
                    user={user}
                    isCommitteeStaff={isGovernanceCommittee}
                    isShuraMember={isShuraMember}
                    loading={loansLoading || halalProjectsLoading || pollsLoading}
                    onRefresh={handleRefreshWithAutoSync}
                    onViewMemberProfile={handleViewMemberProfile}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'members' && (
                <section id="members" className="space-y-4 pb-8">
                  <DirectoryView
                    user={user}
                    config={overview?.config || null}
                    canViewCommittees={canAccessDashboardSection('committees', roleAccess)}
                    requestedTab={directoryTabRequest}
                    onTabChange={(tab) => {
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        url.searchParams.set('page', 'members');
                        if (tab === 'members') {
                          url.searchParams.delete('tab');
                        } else {
                          url.searchParams.set('tab', tab);
                        }
                        window.history.replaceState({ page: 'members', tab }, '', url);
                      }
                    }}
                    onViewMemberProfile={handleViewMemberProfile}
                    onNavigate={(sec) => navigateToPage(sec, false)}
                    onRefresh={handleRefreshWithAutoSync}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'balance-sheet' && (
                <section id="balance-sheet" className="space-y-4 pb-8">
                  <FinancialLedgerView
                    user={user}
                    contributions={contributions}
                    loans={loans}
                    config={overview?.config || null}
                    fundSources={overview?.treasury.fundSources || null}
                    monthlyLiquidityPlan={overview?.treasury.monthlyLiquidityPlan || null}
                    contributionsLoading={contributionsLoading}
                    loansLoading={loansLoading}
                    isCommitteeStaff={isCommitteeMember}
                    isGovernanceCommittee={isAdmin || isGovernanceCommittee}
                    canViewTransactions={canActiveRoleOpenSection(
                      'transaction-history',
                      roleAccess
                    )}
                    canNavigateToCommittees={canAccessDashboardSection('committees', roleAccess)}
                    canNavigateToP2pDesk={canAccessCommitteeDeskTab('p2p-routing', roleAccess)}
                    requestedTab={ledgerTabRequest}
                    onTabChange={(tab) => {
                      setActiveLedgerTab(tab);
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        url.searchParams.set('page', 'balance-sheet');
                        if (tab === 'sheet') {
                          url.searchParams.delete('tab');
                        } else {
                          url.searchParams.set('tab', tab);
                        }
                        window.history.replaceState({ page: 'balance-sheet', tab }, '', url);
                      }
                    }}
                    onNavigate={(sec) => navigateToPage(sec, false)}
                    onNavigateToMyPayment={
                      hasMemberRole ? () => navigateToPage('my-amanah', false) : undefined
                    }
                    onNavigateToCommittees={
                      canAccessDashboardSection('committees', roleAccess)
                        ? () => navigateToPage('committees', false)
                        : undefined
                    }
                    onNavigateToNotifications={() => navigateToPage('notifications', false)}
                    onNavigateToP2pDesk={
                      canAccessCommitteeDeskTab('p2p-routing', roleAccess)
                        ? () => openManagerDeskTab('p2p-routing')
                        : undefined
                    }
                    onViewMemberProfile={handleViewMemberProfile}
                    workspace={workspace}
                    connectingGoogle={connectingGoogle}
                    googleAuthError={googleAuthError}
                    onClearGoogleAuthError={clearGoogleAuthError}
                    onConnectGoogle={handleConnectGoogle}
                    onDisconnectGoogle={handleDisconnectGoogle}
                    onConfigUpdated={async () => {
                      await refreshWorkspace(true);
                    }}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'coop-register' && (
                <section id="coop-register" className="space-y-4 pb-8">
                  <CoopRegisterView
                    config={overview?.config || null}
                    requestedTab={coopRegisterTabRequest}
                    onTabChange={(tab) => {
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        url.searchParams.set('page', 'coop-register');
                        if (tab === 'qard-hasan') {
                          url.searchParams.delete('tab');
                        } else {
                          url.searchParams.set('tab', tab);
                        }
                        window.history.replaceState({ page: 'coop-register', tab }, '', url);
                      }
                    }}
                    onViewMemberProfile={handleViewMemberProfile}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'meetings' && (
                <section id="meetings" className="space-y-4 pb-8">
                  <MeetingsView
                    user={user}
                    isShuraMember={isShuraMember}
                    isAccountsMember={isAccountsMember}
                    meetings={meetings}
                    loading={meetingsLoading}
                    error={
                      meetingsQuery.isError
                        ? meetingsQuery.error instanceof Error
                          ? meetingsQuery.error.message
                          : 'Failed to load scheduled meetings.'
                        : null
                    }
                    onRefreshMeetings={() => {
                      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.meetings() });
                      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.overview() });
                      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.notifications() });
                    }}
                    onViewMemberProfile={handleViewMemberProfile}
                  />
                </section>
              )}

              {!accessDeniedState && activeSection === 'member-profile' && viewingMemberId && (
                <section id="member-profile" className="space-y-4 pb-8">
                  <MemberPublicProfileView
                    memberId={viewingMemberId}
                    currentUser={user}
                    onBack={() => navigateToPage(profileReturnSection, false)}
                    onOpenOwnProfile={() => navigateToPage('my-profile', false)}
                    onViewMemberProfile={handleViewMemberProfile}
                  />
                </section>
              )}

              {!accessDeniedState && isStaff && activeSection === 'committee-desk' && (
                <section id="committee-desk" className="space-y-4 pb-8">
                  <CommitteeDeskView
                    user={user}
                    config={overview?.config || null}
                    treasury={overview?.treasury || null}
                    isAccountsMember={isAccountsMember}
                    isShuraMember={isShuraMember}
                    isBankHolderMember={isBankHolderMember}
                    isSmsReceiver={isSmsReceiver}
                    hasDesignatedSmsReceiver={Boolean(overview?.personal.hasDesignatedSmsReceiver)}
                    smsReceiverMemberName={overview?.personal.smsReceiverMemberName}
                    smsReceiverMemberCode={overview?.personal.smsReceiverMemberCode}
                    isCommitteeStaff={isCommitteeMember}
                    hasSeatedAccountsCommittee={Boolean(overview?.personal.hasSeatedAccountsCommittee)}
                    loading={
                      overviewLoading ||
                      contributionsLoading ||
                      loansLoading ||
                      halalProjectsLoading ||
                      pollsLoading ||
                      meetingsLoading ||
                      profileChangeRequestsLoading
                    }
                    availableLiquidity={overview?.treasury.availableLiquidity || 0}
                    contributions={contributions}
                    loans={loans}
                    halalProjects={halalProjects}
                    polls={polls}
                    meetings={meetings}
                    profileChangeRequests={profileChangeRequests}
                    deskSlug={activeDeskSlug}
                    requestedTab={managerDeskTabRequest}
                    onTabChange={(tab) => {
                      setManagerDeskTabRequest({ tab, key: Date.now() });
                      if (typeof window !== 'undefined') {
                        const url = new URL(window.location.href);
                        const deskSlug = activeDeskSlug ?? resolvePreferredDeskSlug(tab);
                        url.searchParams.set('page', deskSlug);
                        url.searchParams.set('tab', tab);
                        window.history.replaceState({ page: deskSlug, tab }, '', url);
                      }
                    }}
                    onViewMemberProfile={handleViewMemberProfile}
                    onNavigateToMeetings={() => navigateToPage('meetings', false)}
                    onNavigateToVoting={() => navigateToPage('voting', false)}
                    onRefresh={handleRefreshWithAutoSync}
                  />
                </section>
              )}

              {!accessDeniedState && isAdmin && activeSection === 'site-activity' && (
                <section id="site-activity" className="space-y-4">
                  <AuditLogView user={user} isCommitteeStaff={isCommitteeMember} />
                </section>
              )}

              {!accessDeniedState && (isAdmin || isGovernanceCommittee) && activeSection === 'member-registry' && (
                <section id="member-registry" className="space-y-4">
                  <MemberRegistrySection
                    user={user}
                    isCommitteeStaff={isGovernanceCommittee}
                    config={overview?.config || null}
                    onViewMemberProfile={handleViewMemberProfile}
                    onRefresh={handleRefreshWithAutoSync}
                  />
                </section>
              )}

              {!accessDeniedState && isAdmin && activeSection === 'site-settings' && (
                <section id="site-settings" className="space-y-4 pb-8">
                  <AdminSiteSettingsView
                    overview={overview}
                    config={overview?.config || null}
                    user={user}
                    loans={loans}
                    projects={halalProjects}
                    loading={overviewLoading || halalProjectsLoading}
                    workspace={workspace}
                    connectingGoogle={connectingGoogle}
                    onConnectGoogle={handleConnectGoogle}
                    onDisconnectGoogle={handleDisconnectGoogle}
                    onRefresh={handleRefreshWithAutoSync}
                    onNavigateSection={(sectionId) => navigateToPage(sectionId, false)}
                    requestedTab={settingsTabRequest}
                  />
                </section>
              )}
            </motion.div>
          </AnimatePresence>
          </div>
        </div>
      </main>

      {/* Sticky Mobile Footer Navigation Bar */}
      <nav
        aria-label={tNav('primaryNav')}
        className="lg:hidden shrink-0 z-30 bg-white/98 dark:bg-[#001E2B]/98 border-t border-slate-200/85 dark:border-[#163948] shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_-10px_28px_-12px_rgba(0,10,15,0.65)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      >
        <div className="grid grid-cols-4 h-[64px] items-stretch px-1.5">
          {(isAdminOnly
            ? [
                {
                  id: 'overview',
                  label: tNav('mobileTabs.home'),
                  ariaLabel: tNav('overview'),
                  Icon: HomeTabIcon,
                  target: 'fund-overview' as DashboardSectionId,
                  active: activeSection === 'fund-overview',
                  badge: 0,
                  priorityBlink: false,
                },
                {
                  id: 'member-registry',
                  label: tNav('mobileTabs.users'),
                  ariaLabel: tNav('userManagement'),
                  Icon: MemberRegistryIcon,
                  target: 'member-registry' as DashboardSectionId,
                  active: !accessDeniedState && activeSection === 'member-registry',
                  badge: pendingBadgeCount('member-registry'),
                  priorityBlink: false,
                },
                {
                  id: 'site-settings',
                  label: tNav('mobileTabs.settings'),
                  ariaLabel: tNav('siteSettings'),
                  Icon: SiteSettingsIcon,
                  target: 'site-settings' as DashboardSectionId,
                  active: !accessDeniedState && activeSection === 'site-settings',
                  badge: pendingBadgeCount('site-settings'),
                  priorityBlink: false,
                },
                {
                  id: 'notifications',
                  label: tNav('mobileTabs.alerts'),
                  ariaLabel: tNav('notifications'),
                  Icon: NotificationBellIcon,
                  target: 'notifications' as DashboardSectionId,
                  active: activeSection === 'notifications',
                  badge: pendingBadgeCount('notifications'),
                  priorityBlink:
                    pendingBadgeCount('notifications') > 0 && hasUnreadPriorityNotification,
                },
              ]
            : [
                {
                  id: 'overview',
                  label: tNav('mobileTabs.home'),
                  ariaLabel: tNav('overview'),
                  Icon: HomeTabIcon,
                  target: 'fund-overview' as DashboardSectionId,
                  active: activeSection === 'fund-overview',
                  badge: 0,
                  priorityBlink: false,
                },
                {
                  id: 'my-amanah',
                  label: tNav('mobileTabs.amanah'),
                  ariaLabel: tNav('myAmanah'),
                  Icon: MyAmanahIcon,
                  target: 'my-amanah' as DashboardSectionId,
                  active: !accessDeniedState && activeSection === 'my-amanah',
                  badge: pendingBadgeCount('my-amanah'),
                  priorityBlink: false,
                },
                {
                  id: 'meetings',
                  label: tNav('mobileTabs.meetings'),
                  ariaLabel: tNav('meetings'),
                  Icon: MeetingsIcon,
                  target: 'meetings' as DashboardSectionId,
                  active: !accessDeniedState && activeSection === 'meetings',
                  badge: pendingBadgeCount('meetings'),
                  priorityBlink: false,
                },
                {
                  id: 'notifications',
                  label: tNav('mobileTabs.alerts'),
                  ariaLabel: tNav('notifications'),
                  Icon: NotificationBellIcon,
                  target: 'notifications' as DashboardSectionId,
                  active: activeSection === 'notifications',
                  badge: pendingBadgeCount('notifications'),
                  priorityBlink:
                    pendingBadgeCount('notifications') > 0 && hasUnreadPriorityNotification,
                },
              ]
          ).map((tab) => {
            const Icon = tab.Icon;
            const isTapActive = mobileTabTap?.id === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onPointerDown={() => triggerMobileTabTap(tab.id)}
                onClick={(e) => {
                  if (e.detail === 0) {
                    triggerMobileTabTap(tab.id);
                  }
                  navigateToPage(tab.target, false);
                }}
                aria-label={tab.badge > 0 ? `${tab.ariaLabel} (${tab.badge})` : tab.ariaLabel}
                aria-current={tab.active ? 'page' : undefined}
                className={`relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 transition-[color,background-color,transform] duration-150 cursor-pointer select-none active:scale-[0.95] active:bg-slate-900/[0.06] dark:active:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
                  tab.active
                    ? 'text-emerald-700 dark:text-[#00ED64] [--amanah-icon-accent:#059669] dark:[--amanah-icon-accent:#13AA52]'
                    : 'text-slate-500 dark:text-[#9FB3C0] hover:text-slate-700 dark:hover:text-[#E3FCF7] [--amanah-icon-accent:currentColor]'
                }`}
              >
                <AnimatePresence>
                  {isTapActive && mobileTabTap && (
                    <motion.span
                      key={mobileTabTap.seq}
                      aria-hidden="true"
                      initial={{ opacity: 0.65, scale: 0.35 }}
                      animate={{ opacity: 0, scale: 1.45 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                      className="pointer-events-none absolute inset-0 m-auto w-22 h-22 rounded-full bg-[radial-gradient(circle,rgba(5,150,105,0.28)_0%,rgba(5,150,105,0.1)_48%,transparent_72%)] dark:bg-[radial-gradient(circle,rgba(0,237,100,0.2)_0%,rgba(19,170,82,0.06)_48%,transparent_72%)]"
                    />
                  )}
                </AnimatePresence>
                {tab.active && (
                  <motion.span
                    layoutId="mobile-footer-active-line"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-[2.5px] rounded-b-full bg-emerald-600 dark:bg-[#00ED64] shadow-[0_1px_6px_rgba(5,150,105,0.35)] dark:shadow-none"
                  />
                )}
                <span className="relative z-10 h-full max-w-full inline-flex flex-col items-center justify-center gap-1 pt-1.5 pb-1.5">
                  <span className="relative inline-flex items-center justify-center w-7 h-7 transition-transform duration-150">
                    <Icon
                      strokeWidth={tab.active ? 2 : 1.7}
                      className={`w-[22px] h-[22px] transition-transform duration-150 ${
                        tab.active ? 'scale-[1.05]' : ''
                      }`}
                      aria-hidden="true"
                    />
                    {tab.badge > 0 && (
                      <span className="absolute -top-0.5 -right-1.5 flex items-center justify-center">
                        {tab.id === 'notifications' && (
                          <span
                            aria-hidden="true"
                            className={`absolute inset-0 rounded-full pointer-events-none ${
                              tab.priorityBlink
                                ? 'bg-red-500 amanah-blink-ring-urgent'
                                : 'bg-amber-500 amanah-blink-ring'
                            }`}
                          />
                        )}
                        <span
                          className={`relative min-w-[17px] h-[17px] px-1 rounded-full font-mono text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white dark:ring-[#001E2B] shadow-xs ${
                            tab.priorityBlink
                              ? 'bg-red-600 dark:bg-red-500 text-white'
                              : 'bg-amber-600 dark:bg-amber-500 text-white dark:text-slate-950'
                          }`}
                        >
                          {tab.badge > 99 ? '99+' : tab.badge}
                        </span>
                      </span>
                    )}
                  </span>
                  <span
                    className={`max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight whitespace-nowrap ${
                      tab.active ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    {tab.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {hasMemberRole && (
        <ActionModal
          open={Boolean(loanGateNotice)}
          mode={loanGateNotice?.withdrawLoanId ? 'confirm' : 'notice'}
          tone="amber"
          title={loanGateNotice?.title || ''}
          description={loanGateNotice?.description || ''}
          confirmLabel={
            loanGateNotice?.withdrawLoanId
              ? tDash('alerts.withdrawPendingApp')
              : tDash('alerts.understood')
          }
          cancelLabel={tCommon('close')}
          busy={loanGateBusy}
          onConfirm={
            loanGateNotice?.withdrawLoanId
              ? async () => {
                  const id = loanGateNotice.withdrawLoanId!;
                  setLoanGateBusy(true);
                  try {
                    await api.withdrawLoan(id);
                    queryClient.setQueryData<{ loans: LoanRequest[] }>(
                      queryKeys.dashboard.loans(),
                      (prev) => ({
                        loans: (prev?.loans ?? []).map((l) =>
                          l.id === id
                            ? {
                                ...l,
                                status: 'rejected',
                                adminReviewNote:
                                  'Withdrawn by borrower before vote initiation.',
                              }
                            : l
                        ),
                      })
                    );
                    queryClient.setQueryData<DashboardOverview>(
                      queryKeys.dashboard.overview(),
                      (prev) => {
                        if (!prev) return prev;
                        return {
                          ...prev,
                          personal: {
                            ...prev.personal,
                            eligibility: {
                              ...prev.personal.eligibility,
                              eligible: true,
                              noActiveLoan: true,
                              activeLoanId: undefined,
                              activeApplicationId: undefined,
                              reasons: [
                                'No active or pending Qard Hasan loan.',
                                ...(prev.personal.eligibility.reasons || []).filter(
                                  (r) => !r.startsWith('Existing loan')
                                ),
                              ],
                            },
                          },
                        };
                      }
                    );
                    setLoanGateNotice(null);
                    setLoanModalOpen(true);
                    try {
                      await handleRefreshWithAutoSync();
                    } catch {
                      /* optimistic state already applied */
                    }
                  } catch (err) {
                    setLoanGateNotice({
                      title: tDash('alerts.couldNotWithdraw'),
                      description:
                        err instanceof Error
                          ? err.message
                          : tDash('alerts.withdrawFailed'),
                    });
                  } finally {
                    setLoanGateBusy(false);
                  }
                }
              : undefined
          }
          onClose={() => {
            if (!loanGateBusy) setLoanGateNotice(null);
          }}
        />
      )}

      {hasMemberRole && (
        <RequestQardHasanModal
          open={loanModalOpen}
          onClose={() => {
            setLoanModalOpen(false);
            setResubmitLoanTarget(null);
          }}
          user={user}
          eligibility={overview?.personal.eligibility || null}
          config={overview?.config || null}
          availableLiquidity={overview?.treasury.availableLiquidity || 0}
          resubmitLoan={resubmitLoanTarget}
          onSubmitted={async (createdLoan) => {
            setResubmitLoanTarget(null);
            handleLoanCreatedOptimistic(createdLoan);
            navigateToPage('qard-hasan');
            try {
              await handleRefreshWithAutoSync();
            } catch (err) {
              console.error('Post-loan workspace refresh failed:', err);
            }
          }}
        />
      )}

      {hasMemberRole && (
        <P2pRecipientAckModal
          open={p2pAckWindowVisible}
          items={incomingP2pAckItems}
          focusedItemKey={focusedP2pAckKey}
          currency={overview?.config.currency || 'BDT'}
          onDismiss={handleDismissP2pAckWindow}
          onRefresh={handleRefreshWithAutoSync}
        />
      )}

    </div>
  );
}
