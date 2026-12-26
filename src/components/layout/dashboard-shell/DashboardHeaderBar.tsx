'use client';

import Link from 'next/link';
import { Home, Menu, RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { AppLocale } from '../../../i18n/config.ts';
import type {
  Contribution,
  DashboardOverview,
  DashboardSectionId,
  EmailNotification,
  LoanRequest,
  PublicUser,
  SessionRole,
} from '../../../types/cooperative.ts';
import {
  type CommitteeDeskUrlSlug,
  type DashboardRoleAccess,
  getCommitteeDeskSlugLabel,
  getDashboardSectionLabel,
} from '../../../utils/navigation.ts';
import { isMobileViewport, setMobileBrowseMode } from '../../../utils/mobileSession.ts';
import { triggerHaptic } from '../../../utils/haptics.ts';
import type { CommitteeDeskTab } from '../../governance/CommitteeDeskView.tsx';
import { HeaderNotificationBell } from '../../notifications/HeaderNotificationBell.tsx';
import { LanguageSwitcher } from '../LanguageSwitcher.tsx';
import { NavbarTodayDate } from '../NavbarTodayDate.tsx';
import { PwaUpdateButton } from '../PwaUpdateButton.tsx';
import { ThemeSwitcher } from '../ThemeSwitcher.tsx';
import { DASHBOARD_HEADER_TITLE_VARIANTS } from './navConfig.ts';

export interface DashboardHeaderBarProps {
  user: PublicUser;
  locale: AppLocale;
  roleAccess: DashboardRoleAccess;
  activeSessionRole: SessionRole;
  activeSection: DashboardSectionId;
  activeDeskSlug: CommitteeDeskUrlSlug | null;
  accessDeniedTargetSection: DashboardSectionId | null;
  navDirection: number;
  mobileNavOpen: boolean;
  dataLoading: boolean;
  overview: DashboardOverview | null;
  contributions: Contribution[];
  loans: LoanRequest[];
  notifications: EmailNotification[];
  notificationsLoading: boolean;
  onToggleMobileDrawer: () => void;
  onCloseMobileDrawer: () => void;
  onNavigate: (section: DashboardSectionId, pushHistory?: boolean) => void;
  onOpenManagerDeskTab: (tab: CommitteeDeskTab) => void;
  onOpenContributionMonth: (month: string) => void;
  onOpenMonthlyRateSettings: () => void;
  onDismissLoanDecisionAlert: (notificationId: string) => Promise<void>;
  onNotificationModalOpenChange: (open: boolean) => void;
  onRefresh: () => void;
}

export function DashboardHeaderBar({
  user,
  locale,
  roleAccess,
  activeSessionRole,
  activeSection,
  activeDeskSlug,
  accessDeniedTargetSection,
  navDirection,
  mobileNavOpen,
  dataLoading,
  overview,
  contributions,
  loans,
  notifications,
  notificationsLoading,
  onToggleMobileDrawer,
  onCloseMobileDrawer,
  onNavigate,
  onOpenManagerDeskTab,
  onOpenContributionMonth,
  onOpenMonthlyRateSettings,
  onDismissLoanDecisionAlert,
  onNotificationModalOpenChange,
  onRefresh,
}: DashboardHeaderBarProps) {
  const tCommon = useTranslations('Common');
  const tNav = useTranslations('Dashboard.nav');
  const tDash = useTranslations('Dashboard');

  return (
    <header className="lg:col-start-2 lg:row-start-1 h-[calc(54px+env(safe-area-inset-top))] sm:h-[calc(56px+env(safe-area-inset-top))] lg:h-[60px] pt-[env(safe-area-inset-top)] lg:pt-0 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] lg:px-5 shrink-0 bg-white/98 dark:bg-[#001E2B]/96 classic:bg-white lg:rounded-2xl border-b lg:border border-slate-300/80 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_4px_16px_-10px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_24px_-12px_rgba(0,10,15,0.62)] flex items-center justify-between gap-2 sm:gap-4 z-[45] lg:z-30 min-w-0">
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileDrawer}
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
                  accessDeniedTargetSection
                    ? `access-denied:${accessDeniedTargetSection}`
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
                {accessDeniedTargetSection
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
            onNavigate={(section) => onNavigate(section, false)}
            onOpenManagerDeskTab={onOpenManagerDeskTab}
            onOpenContributionMonth={onOpenContributionMonth}
            onOpenMonthlyRateSettings={onOpenMonthlyRateSettings}
            onMarkRead={onDismissLoanDecisionAlert}
            onOpenChange={(open) => {
              onNotificationModalOpenChange(open);
              if (open && mobileNavOpen) onCloseMobileDrawer();
            }}
          />
        </div>

        <PwaUpdateButton compact className="hidden lg:inline-flex" />

        <ThemeSwitcher variant="icon" className="sm:w-10 sm:h-10 lg:w-9 lg:h-9" />

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            onRefresh();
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
  );
}
