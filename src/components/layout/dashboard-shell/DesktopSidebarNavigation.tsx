'use client';

import type { ReactNode } from 'react';
import { BadgeCheck, ChevronLeft, LogOut } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { translateRoleLabel } from '../../../i18n/messages.ts';
import type { DashboardSectionId, PublicUser, SessionRole } from '../../../types/cooperative.ts';
import { ThemeSwitcher } from '../ThemeSwitcher.tsx';

export interface DesktopSidebarNavigationProps {
  user: PublicUser;
  grantedRoles: SessionRole[];
  locale: 'en' | 'bn';
  sidebarCollapsed: boolean;
  signingOut: boolean;
  navItems: ReactNode;
  onNavigate: (section: DashboardSectionId, closeMobile: boolean) => void;
  onSignOut: () => void;
  onToggleCollapse: () => void;
}

export function DesktopSidebarNavigation({
  user,
  grantedRoles,
  locale,
  sidebarCollapsed,
  signingOut,
  navItems,
  onNavigate,
  onSignOut,
  onToggleCollapse,
}: DesktopSidebarNavigationProps) {
  const tCommon = useTranslations('Common');
  const tNav = useTranslations('Navigation');

  const userInitials = (user.name || 'AM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="group/sidebar relative hidden lg:flex lg:col-start-1 lg:row-start-2 min-h-0 h-full z-30">
      <aside
        id="dashboard-desktop-sidebar"
        className="w-full h-full flex flex-col min-h-0 overflow-hidden bg-white/98 dark:bg-[#001E2B]/96 classic:bg-white rounded-3xl border border-slate-300/80 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_6px_22px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_10px_28px_-14px_rgba(0,10,15,0.68)]"
      >
        <nav
          className="flex-1 min-h-0 px-2.5 py-3.5 overflow-y-auto overflow-x-hidden scrollbar-subtle"
          aria-label={tNav('primaryNav')}
        >
          {navItems}
        </nav>

        <div className="border-t border-slate-200/75 dark:border-[#163948] p-2.5 space-y-2">
          <button
            type="button"
            onClick={() => onNavigate('my-profile', false)}
            title={sidebarCollapsed ? `${user.name} · ${user.memberCode}` : undefined}
            aria-label={sidebarCollapsed ? user.name : undefined}
            className={`w-full text-left min-w-0 rounded-xl border px-[10px] py-2 flex items-center gap-2.5 overflow-hidden transition-[background-color,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
              sidebarCollapsed
                ? 'border-transparent bg-transparent hover:bg-slate-100/80 dark:hover:bg-[#082B39]'
                : 'border-slate-200/75 dark:border-[#163948] bg-slate-50/80 dark:bg-[#00151F]/65 hover:bg-slate-100/80 dark:hover:bg-[#082B39]'
            }`}
          >
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-800 dark:from-emerald-500 dark:to-emerald-700 classic:from-[#F85606] classic:to-[#C43C00] text-white text-xs font-bold flex items-center justify-center shadow-2xs shrink-0">
              {userInitials}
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
            onClick={onSignOut}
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
          onClick={onToggleCollapse}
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
  );
}
