'use client';

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  createPortal,
} from 'react-dom';
import {
  ChevronRight,
  X,
} from 'lucide-react';
import {
  AnimatePresence,
  motion,
  useDragControls,
} from 'motion/react';
import {
  useTranslations,
} from 'next-intl';
import type {
  Contribution,
  CoopRegisterTab,
  DashboardOverview,
  DashboardSectionId,
  LoanRequest,
  PublicUser,
  SessionRole,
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
  type CommitteeDeskUrlSlug,
} from '../../../utils/navigation.ts';
import type {
  CommitteeDeskTab,
} from '../../governance/CommitteeDeskView.tsx';
import {
  AboutSecurityIcon,
  BalanceSheetIcon,
  CommitteesIcon,
  ContributionIcon,
  HomeTabIcon,
  ManagerDeskIcon,
  ManagerLoansIcon,
  MeetingsIcon,
  MemberRegistryIcon,
  MembersIcon,
  MonthlyPaymentOrdersIcon,
  MyAmanahIcon,
  NotificationBellIcon,
  ProfileIcon,
  QardHasanIcon,
  SiteActivityIcon,
  SiteSettingsIcon,
  StatisticsIcon,
  TransactionHistoryIcon,
  VotingIcon,
  type TileIconComponent,
} from '../../dashboard/MobileTileIcons.tsx';

export type MobileSidebarIconColor =
  | 'emerald'
  | 'teal'
  | 'amber'
  | 'sky'
  | 'violet'
  | 'rose'
  | 'slate';

export interface MobileSidebarNavGroupItem {
  id: DashboardSectionId;
  key: string;
  label: string;
  iconColor: MobileSidebarIconColor;
  deskSlug?: CommitteeDeskUrlSlug;
  badge?: number;
  badgeBlink?: 'amber' | 'red';
  active?: boolean;
  onClick: () => void;
}

export interface MobileSidebarNavGroup {
  key: string;
  title: string;
  items: MobileSidebarNavGroupItem[];
}

export const SIDEBAR_MEDALLION_STYLES: Record<
  MobileSidebarIconColor,
  { bg: string; icon: string }
> = {
  emerald: {
    bg: 'bg-gradient-to-br from-emerald-50 via-emerald-50/90 to-emerald-100/95 dark:bg-none dark:bg-[#023430] border-emerald-700/20 group-hover:border-emerald-600/45 dark:border-[#0B5340] dark:group-hover:border-[#00ED64]/50 dark:group-hover:bg-[#033F3A]',
    icon: 'text-emerald-700 mdb-icon-emerald',
  },
  teal: {
    bg: 'bg-gradient-to-br from-teal-50 via-teal-50/85 to-teal-100/95 dark:bg-none dark:bg-[#042E38] border-teal-700/20 group-hover:border-teal-600/45 dark:border-[#114B59] dark:group-hover:border-[#2DD4BF]/50 dark:group-hover:bg-[#063844]',
    icon: 'text-teal-700 mdb-icon-teal',
  },
  amber: {
    bg: 'bg-gradient-to-br from-amber-50 via-amber-50/90 to-amber-100/90 dark:bg-none dark:bg-[#291F05] border-amber-700/20 group-hover:border-amber-600/45 dark:border-[#5C4408] dark:group-hover:border-[#FFC010]/55 dark:group-hover:bg-[#332707]',
    icon: 'text-amber-700 mdb-icon-gold',
  },
  sky: {
    bg: 'bg-gradient-to-br from-sky-50 via-sky-50/85 to-sky-100/90 dark:bg-none dark:bg-[#06293B] border-sky-700/20 group-hover:border-sky-600/45 dark:border-[#134C6B] dark:group-hover:border-[#38BDF8]/55 dark:group-hover:bg-[#09344A]',
    icon: 'text-sky-700 mdb-icon-sky',
  },
  violet: {
    bg: 'bg-gradient-to-br from-purple-50 via-purple-50/80 to-purple-100/90 dark:bg-none dark:bg-[#1F163D] border-purple-700/20 group-hover:border-purple-600/45 dark:border-[#3E2C73] dark:group-hover:border-[#C4B5FD]/55 dark:group-hover:bg-[#271C4B]',
    icon: 'text-purple-700 mdb-icon-violet',
  },
  rose: {
    bg: 'bg-gradient-to-br from-rose-50 via-rose-50/90 to-rose-100/90 dark:bg-none dark:bg-[#360E14] border-rose-700/20 group-hover:border-rose-600/45 dark:border-[#6B1D28] dark:group-hover:border-[#FF6960]/55 dark:group-hover:bg-[#42121A]',
    icon: 'text-rose-700 mdb-icon-rose',
  },
  slate: {
    bg: 'bg-gradient-to-br from-slate-50 via-slate-50/90 to-slate-200/75 dark:bg-none dark:bg-[#112733] border-slate-300/80 group-hover:border-slate-400/80 dark:border-[#214152] dark:group-hover:border-[#889397]/55 dark:group-hover:bg-[#163140]',
    icon: 'text-slate-700 mdb-icon-slate',
  },
};

export function resolveSidebarTileIcon(item: MobileSidebarNavGroupItem): TileIconComponent {
  switch (item.key) {
    case 'desk:shura-desk':
      return ManagerLoansIcon;
    case 'desk:accounts-desk':
      return ManagerDeskIcon;
    case 'desk:bank-desk':
    case 'admin:governance-desk':
      return AboutSecurityIcon;
    default:
      break;
  }
  switch (item.id) {
    case 'fund-overview':
      return HomeTabIcon;
    case 'my-amanah':
      return MyAmanahIcon;
    case 'monthly-contribution':
      return ContributionIcon;
    case 'qard-hasan':
      return QardHasanIcon;
    case 'balance-sheet':
      return BalanceSheetIcon;
    case 'coop-register':
      return BalanceSheetIcon;
    case 'monthly-payment-orders':
      return MonthlyPaymentOrdersIcon;
    case 'transaction-history':
      return TransactionHistoryIcon;
    case 'statistics':
      return StatisticsIcon;
    case 'voting':
      return VotingIcon;
    case 'meetings':
      return MeetingsIcon;
    case 'members':
      return MembersIcon;
    case 'committees':
      return CommitteesIcon;
    case 'committee-desk':
      return ManagerDeskIcon;
    case 'member-registry':
      return MemberRegistryIcon;
    case 'site-settings':
      return SiteSettingsIcon;
    case 'site-activity':
      return SiteActivityIcon;
    case 'notifications':
      return NotificationBellIcon;
    case 'my-profile':
      return ProfileIcon;
    default:
      return HomeTabIcon;
  }
}

export interface DashboardIconTile {
  id: string;
  label: string;
  Icon: TileIconComponent;
  iconBgClass: string;
  iconColorClass: string;
  badge?: number;
  badgeBlink?: 'amber' | 'red';
  active?: boolean;
  onClick: () => void;
}

export type MobileSheetId =
  | 'pulse'
  | 'queues'
  | 'borrowers'
  | null;

export interface MobileDashboardHomeProps {
  overview: DashboardOverview | null;
  contributions: Contribution[];
  loans: LoanRequest[];
  user: PublicUser;
  activeSessionRole?: SessionRole;
  availableSessionRoles?: SessionRole[];
  switchingRole?: boolean;
  onSwitchRole?: (nextRole: SessionRole) => void | Promise<void>;
  loading: boolean;
  overviewError?: boolean;
  overviewErrorMessage?: string;
  onRetryOverview?: () => void;
  activityLoading?: boolean;
  isAdminOnly?: boolean;
  sidebarNavGroups?: MobileSidebarNavGroup[];
  pendingBadgeCount: (sectionId: DashboardSectionId) => number;
  hasUnreadPriorityNotification?: boolean;
  onNavigate: (section: DashboardSectionId) => void;
  onOpenManagerDeskTab?: (tab: CommitteeDeskTab) => void;
  onOpenCoopRegisterTab?: (tab: CoopRegisterTab) => void;
  onOpenLoanModal?: () => void;
  onViewMemberProfile?: (userId: string) => void;
  onOpenP2pAckWindow?: (focusedKey?: string) => void;
  onRefresh: () => Promise<void>;
}

export function MobileBottomSheet({
  open,
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const tCommon = useTranslations('Common');
  const dragControls = useDragControls();
  const [mounted, setMounted] = useState(false);
  const modalTokenRef = useRef<symbol | null>(null);
  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('MobileBottomSheet');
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
      if (e.key === 'Escape' && isTopModal(token)) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] lg:hidden flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs"
            aria-hidden="true"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.5 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 85 || info.velocity.y > 420) {
                triggerHaptic('sheet');
                onClose();
              }
            }}
            className="relative z-10 w-full max-h-[88dvh] bg-white/98 dark:bg-[#001E2B]/98 backdrop-blur-xl rounded-t-3xl border-t border-slate-200/90 dark:border-[#163948] shadow-2xl flex flex-col overflow-hidden"
          >
            <div
              onPointerDown={(e) => dragControls.start(e)}
              className="touch-none cursor-grab active:cursor-grabbing shrink-0"
            >
              <div className="pt-2.5 pb-1">
                <div
                  className="w-10 h-1 rounded-full bg-slate-300 dark:bg-[#1c4b5e] mx-auto"
                  aria-hidden="true"
                />
              </div>

              <div className="px-4 py-2 border-b border-slate-100 dark:border-[#163948] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('sheet');
                    onClose();
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label={tCommon('closeItem', { title })}
                  className="min-w-[44px] min-h-[44px] -mr-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#082B39] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              className={`flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-subtle pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-4 space-y-4 ${
                footer ? 'pb-6' : 'pb-[max(1.5rem,calc(env(safe-area-inset-bottom)+1rem))]'
              }`}
            >
              {children}
            </div>

            {footer && (
              <div className="pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] border-t border-slate-200/80 dark:border-[#163948] bg-white/95 dark:bg-[#001E2B]/95 backdrop-blur-md shrink-0">
                {footer}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}

export const MFS_TAP_SPRING = {
  type: 'spring' as const,
  stiffness: 540,
  damping: 28,
  mass: 0.6,
};

export const TILE_SURFACE_CLASS =
  'border-slate-300/80 dark:border-[#163948] bg-gradient-to-b from-white via-white to-slate-50/90 dark:bg-none dark:bg-[#001E2B] hover:border-emerald-400/85 dark:hover:border-[#00ED64]/45 dark:hover:bg-[#042634] active:bg-emerald-50/60 dark:active:bg-[#082B39]';

export function getAdaptiveTileLayout(
  count: number,
  index: number
): { spanClass: string; horizontal: boolean; fullWidth: boolean } {
  if (count === 1) {
    return { spanClass: 'col-span-12', horizontal: true, fullWidth: true };
  }
  if (count === 2) {
    return { spanClass: 'col-span-6', horizontal: true, fullWidth: false };
  }
  if (count === 3 || count === 6) {
    return { spanClass: 'col-span-4', horizontal: false, fullWidth: false };
  }
  if (count === 4 || count === 8) {
    return { spanClass: 'col-span-3', horizontal: false, fullWidth: false };
  }
  if (count === 5) {
    return index < 3
      ? { spanClass: 'col-span-4', horizontal: false, fullWidth: false }
      : { spanClass: 'col-span-6', horizontal: true, fullWidth: false };
  }
  if (count === 7) {
    return index < 4
      ? { spanClass: 'col-span-3', horizontal: false, fullWidth: false }
      : { spanClass: 'col-span-4', horizontal: false, fullWidth: false };
  }
  if (count % 3 === 0) {
    return { spanClass: 'col-span-4', horizontal: false, fullWidth: false };
  }
  const rem = count % 4;
  if (rem === 0 || index < count - rem) {
    return { spanClass: 'col-span-3', horizontal: false, fullWidth: false };
  }
  if (rem === 1) {
    return { spanClass: 'col-span-12', horizontal: true, fullWidth: true };
  }
  if (rem === 2) {
    return { spanClass: 'col-span-6', horizontal: true, fullWidth: false };
  }
  return { spanClass: 'col-span-4', horizontal: false, fullWidth: false };
}

export function MfsGridTileButton({
  tile,
  compact = false,
  labelWeight = 'medium',
  singleLine = false,
  adaptive = false,
  spanClass = '',
  horizontal = false,
  showChevron = false,
}: {
  tile: DashboardIconTile;
  compact?: boolean;
  labelWeight?: 'medium' | 'semibold';
  singleLine?: boolean;
  adaptive?: boolean;
  spanClass?: string;
  horizontal?: boolean;
  showChevron?: boolean;
}) {
  const Icon = tile.Icon;
  const hasBadge = typeof tile.badge === 'number' && tile.badge > 0;

  const renderBadge = (inline = false) =>
    hasBadge ? (
      <span
        className={
          inline
            ? 'relative z-10 flex items-center justify-center shrink-0'
            : 'absolute top-1.5 right-1.5 z-10 flex items-center justify-center'
        }
      >
        {tile.badgeBlink && (
          <span
            aria-hidden="true"
            className={`absolute inset-0 rounded-full pointer-events-none ${
              tile.badgeBlink === 'red'
                ? 'bg-red-500 amanah-blink-ring-urgent'
                : 'bg-amber-500 amanah-blink-ring'
            }`}
          />
        )}
        <span
          className={`relative min-w-[18px] h-[18px] px-1 rounded-full ring-2 ring-white dark:ring-slate-900 font-mono text-[10px] font-bold tabular-nums flex items-center justify-center shadow-xs ${
            tile.badgeBlink === 'red'
              ? 'bg-red-600 dark:bg-red-500 text-white'
              : 'bg-amber-600 text-white'
          }`}
        >
          {tile.badge! > 99 ? '99+' : tile.badge}
        </span>
      </span>
    ) : null;

  if (horizontal) {
    return (
      <motion.button
        type="button"
        onClick={() => {
          triggerHaptic('tap');
          tile.onClick();
        }}
        aria-current={tile.active ? 'page' : undefined}
        whileTap={{ scale: 0.97, y: 1 }}
        transition={MFS_TAP_SPRING}
        className={`group relative ${spanClass} min-h-[58px] px-3 py-2.5 rounded-2xl border shadow-[0_4px_14px_-6px_rgba(15,23,42,0.12)] dark:shadow-[0_6px_18px_-8px_rgba(0,10,15,0.58)] hover:shadow-[0_8px_20px_-8px_rgba(15,23,42,0.18)] flex items-center gap-2.5 text-left transition-all cursor-pointer touch-manipulation select-none min-w-0 ${TILE_SURFACE_CLASS} ${
          tile.active
            ? 'border-emerald-400/90 dark:border-[#00ED64]/55 ring-1 ring-emerald-500/20 dark:ring-[#00ED64]/20'
            : ''
        }`}
      >
        <span
          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5 ${tile.iconBgClass}`}
        >
          <Icon
            className={`w-5 h-5 ${tile.iconColorClass}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </span>

        <span
          className={`flex-1 min-w-0 text-[13px] leading-snug ${
            labelWeight === 'semibold'
              ? 'font-semibold text-slate-800 dark:text-slate-100'
              : 'font-medium text-slate-700 dark:text-slate-200'
          } line-clamp-2`}
        >
          {tile.label}
        </span>

        {showChevron ? (
          <span className="flex items-center gap-2 shrink-0">
            {renderBadge(true)}
            <ChevronRight
              className="w-4 h-4 text-slate-400 dark:text-slate-500 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        ) : (
          renderBadge(true)
        )}
      </motion.button>
    );
  }

  return (
    <motion.button
      type="button"
      onClick={() => {
        triggerHaptic('tap');
        tile.onClick();
      }}
      aria-current={tile.active ? 'page' : undefined}
      whileTap={{ scale: 0.94, y: 1.5 }}
      transition={MFS_TAP_SPRING}
      className={`group relative ${spanClass} ${
        adaptive
          ? 'w-full min-h-[92px] sm:min-h-[98px] px-2 py-2.5 gap-1.5 rounded-2xl touch-manipulation select-none'
          : compact
            ? 'mfs-tile-compact gap-1.5 rounded-2xl'
            : 'mfs-tile gap-2 rounded-2xl'
      } border shadow-[0_4px_14px_-6px_rgba(15,23,42,0.12)] dark:shadow-[0_6px_18px_-8px_rgba(0,10,15,0.58)] hover:shadow-[0_8px_20px_-8px_rgba(15,23,42,0.18)] flex flex-col items-center justify-center transition-all cursor-pointer min-w-0 ${TILE_SURFACE_CLASS} ${
        tile.active
          ? 'border-emerald-400/90 dark:border-[#00ED64]/55 ring-1 ring-emerald-500/20 dark:ring-[#00ED64]/20'
          : ''
      }`}
    >
      {renderBadge(false)}

      <span
        className={`${
          adaptive ? 'w-11 h-11 rounded-[14px]' : 'mfs-tile-icon-box'
        } border flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5 ${tile.iconBgClass}`}
      >
        <Icon
          className={`${adaptive ? 'w-[22px] h-[22px]' : 'mfs-tile-icon'} ${tile.iconColorClass}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </span>

      <span
        className={`${
          adaptive ? 'text-[12.5px] leading-tight' : 'mfs-tile-label'
        } w-full px-0.5 ${
          labelWeight === 'semibold'
            ? 'font-semibold text-slate-800 dark:text-slate-100'
            : 'font-medium text-slate-700 dark:text-slate-200'
        } text-center ${singleLine ? 'line-clamp-1' : 'line-clamp-2'}`}
      >
        {tile.label}
      </span>
    </motion.button>
  );
}

