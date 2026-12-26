'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { DashboardSectionId } from '../../../types/cooperative.ts';
import {
  HomeTabIcon,
  MeetingsIcon,
  MemberRegistryIcon,
  MyAmanahIcon,
  NotificationBellIcon,
  SiteSettingsIcon,
} from '../../dashboard/MobileTileIcons.tsx';

export interface MobileFooterNavigationProps {
  isAdminOnly: boolean;
  activeSection: DashboardSectionId;
  hasAccessDeniedState: boolean;
  hasUnreadPriorityNotification: boolean;
  mobileTabTap: { id: string; seq: number } | null;
  getPendingBadgeCount: (section: DashboardSectionId) => number;
  onTriggerTabTap: (tabId: string) => void;
  onNavigate: (section: DashboardSectionId, closeMobile: boolean) => void;
}

export function MobileFooterNavigation({
  isAdminOnly,
  activeSection,
  hasAccessDeniedState,
  hasUnreadPriorityNotification,
  mobileTabTap,
  getPendingBadgeCount,
  onTriggerTabTap,
  onNavigate,
}: MobileFooterNavigationProps) {
  const tNav = useTranslations('Navigation');

  const tabs = isAdminOnly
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
          active: !hasAccessDeniedState && activeSection === 'member-registry',
          badge: getPendingBadgeCount('member-registry'),
          priorityBlink: false,
        },
        {
          id: 'site-settings',
          label: tNav('mobileTabs.settings'),
          ariaLabel: tNav('siteSettings'),
          Icon: SiteSettingsIcon,
          target: 'site-settings' as DashboardSectionId,
          active: !hasAccessDeniedState && activeSection === 'site-settings',
          badge: getPendingBadgeCount('site-settings'),
          priorityBlink: false,
        },
        {
          id: 'notifications',
          label: tNav('mobileTabs.alerts'),
          ariaLabel: tNav('notifications'),
          Icon: NotificationBellIcon,
          target: 'notifications' as DashboardSectionId,
          active: activeSection === 'notifications',
          badge: getPendingBadgeCount('notifications'),
          priorityBlink:
            getPendingBadgeCount('notifications') > 0 && hasUnreadPriorityNotification,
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
          active: !hasAccessDeniedState && activeSection === 'my-amanah',
          badge: getPendingBadgeCount('my-amanah'),
          priorityBlink: false,
        },
        {
          id: 'meetings',
          label: tNav('mobileTabs.meetings'),
          ariaLabel: tNav('meetings'),
          Icon: MeetingsIcon,
          target: 'meetings' as DashboardSectionId,
          active: !hasAccessDeniedState && activeSection === 'meetings',
          badge: getPendingBadgeCount('meetings'),
          priorityBlink: false,
        },
        {
          id: 'notifications',
          label: tNav('mobileTabs.alerts'),
          ariaLabel: tNav('notifications'),
          Icon: NotificationBellIcon,
          target: 'notifications' as DashboardSectionId,
          active: activeSection === 'notifications',
          badge: getPendingBadgeCount('notifications'),
          priorityBlink:
            getPendingBadgeCount('notifications') > 0 && hasUnreadPriorityNotification,
        },
      ];

  return (
    <nav
      aria-label={tNav('primaryNav')}
      className="lg:hidden shrink-0 z-30 bg-white/98 dark:bg-[#001E2B]/98 border-t border-slate-200/85 dark:border-[#163948] shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_-10px_28px_-12px_rgba(0,10,15,0.65)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      <div className="grid grid-cols-4 h-[64px] items-stretch px-1.5">
        {tabs.map((tab) => {
          const Icon = tab.Icon;
          const isTapActive = mobileTabTap?.id === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onPointerDown={() => onTriggerTabTap(tab.id)}
              onClick={(e) => {
                if (e.detail === 0) {
                  onTriggerTabTap(tab.id);
                }
                onNavigate(tab.target, false);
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
  );
}
