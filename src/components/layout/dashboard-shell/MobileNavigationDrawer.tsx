'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { BadgeCheck, ChevronRight, Home, LogOut, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { translateRoleLabel } from '../../../i18n/messages.ts';
import type { DashboardSectionId, PublicUser, SessionRole } from '../../../types/cooperative.ts';
import { triggerHaptic } from '../../../utils/haptics.ts';
import { LanguageSwitcher } from '../LanguageSwitcher.tsx';
import { PwaUpdateButton } from '../PwaUpdateButton.tsx';
import { ThemeSwitcher } from '../ThemeSwitcher.tsx';

export interface MobileNavigationDrawerProps {
  portalMounted: boolean;
  open: boolean;
  user: PublicUser;
  grantedRoles: SessionRole[];
  locale: 'en' | 'bn';
  signingOut: boolean;
  failedPhotoUrl: string | null;
  onPhotoError: (url: string | null) => void;
  navItems: ReactNode;
  onNavigate: (section: DashboardSectionId, closeMobile: boolean) => void;
  onClose: () => void;
  onBrowseHome: () => void;
  onSignOut: () => void;
}

export function MobileNavigationDrawer({
  portalMounted,
  open,
  user,
  grantedRoles,
  locale,
  signingOut,
  failedPhotoUrl,
  onPhotoError,
  navItems,
  onNavigate,
  onClose,
  onBrowseHome,
  onSignOut,
}: MobileNavigationDrawerProps) {
  const tCommon = useTranslations('Common');
  const tNav = useTranslations('Navigation');

  if (!portalMounted) return null;

  const drawerPhotoUrl = user.registrationDetails?.photoUrl || user.photoUrl;
  const showPhoto = Boolean(drawerPhotoUrl && failedPhotoUrl !== drawerPhotoUrl);
  const userInitials = (user.name || 'AM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="dashboard-mobile-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[55] lg:hidden bg-slate-950/28 dark:bg-slate-950/55 backdrop-blur-sm"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      {open && (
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
              onClick={() => onNavigate('my-profile', true)}
              className="flex-1 text-left flex items-center gap-2.5 px-1 min-w-0 hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
            >
              {showPhoto ? (
                <img
                  src={drawerPhotoUrl}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  onError={() => onPhotoError(drawerPhotoUrl || null)}
                  className="w-9 h-9 rounded-full object-cover ring-2 ring-emerald-500/30 shrink-0"
                />
              ) : (
                <span className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-600 to-emerald-800 dark:from-emerald-500 dark:to-emerald-700 classic:from-[#F85606] classic:to-[#C43C00] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitials}
                </span>
              )}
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
              onClick={onClose}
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
            {navItems}
          </nav>

          <div className="pt-1.5 border-t border-slate-200/80 dark:border-[#163948] flex flex-col gap-1.5 shrink-0">
            <Link
              href="/?browse=1"
              onClick={() => {
                triggerHaptic('nav');
                onBrowseHome();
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
              onClick={onSignOut}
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
  );
}
