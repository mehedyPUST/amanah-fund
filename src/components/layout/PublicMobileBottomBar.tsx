'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Compass,
  HelpCircle,
  Home,
  Info,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { translateRoleLabel } from '../../i18n/messages.ts';
import { triggerHaptic } from '../../utils/haptics.ts';
import { setMobileBrowseMode } from '../../utils/mobileSession.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../../utils/modalLock.ts';
import { useCoopSession } from './AppProviders.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import { PwaUpdateButton } from './PwaUpdateButton.tsx';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';

export function PublicMobileBottomBar() {
  const pathname = usePathname();
  const router = useRouter();
  const tCommon = useTranslations('Common');
  const tNav = useTranslations('Navigation');
  const { user, authChecking, locale, logout } = useCoopSession();

  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLElement | null>(null);
  const modalTokenRef = useRef<symbol | null>(null);
  const swipeStartYRef = useRef<number | null>(null);

  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('PublicMobileBottomSheetMenu');
  }

  const isAuthenticated = !authChecking && Boolean(user);
  const isLoginPage = pathname === '/login';
  const isRulesActive = pathname === '/rules' || pathname.startsWith('/rules/');
  const isAboutActive = pathname === '/about' || pathname.startsWith('/about/');

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(menuOpen);

  // Close sheet on route change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  // Close sheet on Escape or resizing to desktop
  useEffect(() => {
    if (!menuOpen || typeof window === 'undefined' || !modalTokenRef.current) return;
    const token = modalTokenRef.current;
    const unregister = registerTopModal(token);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopModal(token)) {
        event.preventDefault();
        event.stopPropagation();
        triggerHaptic('drawer');
        setMenuOpen(false);
      }
    };

    const mq = window.matchMedia('(min-width: 1024px)');
    const handleResize = () => {
      if (mq.matches) {
        setMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    mq.addEventListener('change', handleResize);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
      mq.removeEventListener('change', handleResize);
    };
  }, [menuOpen]);

  // Hamburger sheet holds ONLY items NOT already on the bottom bar
  // (Rules, About, and Dashboard live directly on the bottom bar)
  const sheetLinks = [
    { href: '/', label: tNav('home'), Icon: Home },
    { href: '/how-it-works', label: tNav('howItWorks'), Icon: Compass },
    { href: '/#faq', label: tNav('faq'), Icon: HelpCircle },
  ];

  function isLinkActive(href: string): boolean {
    if (href === '/') return pathname === '/';
    if (href.startsWith('/#')) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  async function handleSignOut() {
    if (signingOut) return;
    triggerHaptic('warning');
    setSigningOut(true);
    try {
      setMobileBrowseMode(false);
      await logout();
    } catch {
      // Always redirect to login even if teardown reported an error
    } finally {
      setMenuOpen(false);
      if (typeof window !== 'undefined') {
        window.location.replace('/login');
      } else {
        router.replace('/login');
      }
      setSigningOut(false);
    }
  }

  const handleSheetTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const el = sheetRef.current;
    if (!el || e.touches.length !== 1) return;
    if (el.scrollTop <= 2) {
      swipeStartYRef.current = e.touches[0].clientY;
    } else {
      swipeStartYRef.current = null;
    }
  };

  const handleSheetTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (swipeStartYRef.current === null || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - swipeStartYRef.current;
    if (dy > 64) {
      swipeStartYRef.current = null;
      triggerHaptic('drawer');
      setMenuOpen(false);
    }
  };

  const handleSheetTouchEnd = () => {
    swipeStartYRef.current = null;
  };

  const userPhotoUrl = user?.registrationDetails?.photoUrl || user?.photoUrl;
  const showPhoto = Boolean(userPhotoUrl && failedPhotoUrl !== userPhotoUrl);
  const userInitials = (user?.name || 'AM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <>
      <nav
        ref={barRef}
        aria-label={tNav('mobilePublicBar.bottomBarAria')}
        className="lg:hidden relative z-50 shrink-0 w-full bg-white/98 dark:bg-[#001E2B]/98 classic:bg-white border-t border-slate-200/85 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_-10px_28px_-12px_rgba(0,10,15,0.65)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      >
        <div className="grid grid-cols-4 h-[64px] items-stretch px-1.5">
          {/* 1. Hamburger Menu (opens upward bottom sheet with remaining items) */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('drawer');
              setMenuOpen((prev) => !prev);
            }}
            aria-label={menuOpen ? tNav('mobilePublicBar.closeMenu') : tCommon('toggleNavigationMenu')}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-bottom-sheet"
            className={`relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 transition-[color,background-color,transform] duration-150 cursor-pointer select-none active:scale-[0.95] active:bg-slate-900/[0.06] dark:active:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
              menuOpen
                ? 'text-emerald-700 dark:text-[#00ED64] classic:text-[#F85606]'
                : 'text-slate-600 dark:text-[#9FB3C0] hover:text-slate-900 dark:hover:text-[#E3FCF7]'
            }`}
          >
            {menuOpen && (
              <motion.span
                layoutId="public-mobile-footer-active-line"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-[2.5px] rounded-b-full bg-emerald-600 dark:bg-[#00ED64] classic:bg-[#F85606]"
              />
            )}
            <span className="inline-flex flex-col items-center justify-center gap-1 py-1.5 max-w-full">
              <span className="inline-flex items-center justify-center w-7 h-7">
                {menuOpen ? (
                  <X className="w-[22px] h-[22px]" strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Menu className="w-[22px] h-[22px]" strokeWidth={1.75} aria-hidden="true" />
                )}
              </span>
              <span
                className={`max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight whitespace-nowrap ${
                  menuOpen ? 'font-semibold' : 'font-medium'
                }`}
              >
                {tNav('mobilePublicBar.menu')}
              </span>
            </span>
          </button>

          {/* 2. Rules */}
          <Link
            href="/rules"
            onClick={() => {
              triggerHaptic('nav');
              setMenuOpen(false);
            }}
            aria-current={isRulesActive && !menuOpen ? 'page' : undefined}
            className={`relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 transition-[color,background-color,transform] duration-150 select-none active:scale-[0.95] active:bg-slate-900/[0.06] dark:active:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
              isRulesActive && !menuOpen
                ? 'text-emerald-700 dark:text-[#00ED64] classic:text-[#F85606]'
                : 'text-slate-600 dark:text-[#9FB3C0] hover:text-emerald-700 dark:hover:text-[#00ED64]'
            }`}
          >
            {isRulesActive && !menuOpen && (
              <motion.span
                layoutId="public-mobile-footer-active-line"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-[2.5px] rounded-b-full bg-emerald-600 dark:bg-[#00ED64] classic:bg-[#F85606]"
              />
            )}
            <span className="inline-flex flex-col items-center justify-center gap-1 py-1.5 max-w-full">
              <span className="inline-flex items-center justify-center w-7 h-7">
                <BookOpen
                  className="w-[22px] h-[22px]"
                  strokeWidth={isRulesActive && !menuOpen ? 2 : 1.75}
                  aria-hidden="true"
                />
              </span>
              <span
                className={`max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight whitespace-nowrap ${
                  isRulesActive && !menuOpen ? 'font-semibold' : 'font-medium'
                }`}
              >
                {tNav('mobilePublicBar.rules')}
              </span>
            </span>
          </Link>

          {/* 3. About */}
          <Link
            href="/about"
            onClick={() => {
              triggerHaptic('nav');
              setMenuOpen(false);
            }}
            aria-current={isAboutActive && !menuOpen ? 'page' : undefined}
            className={`relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 transition-[color,background-color,transform] duration-150 select-none active:scale-[0.95] active:bg-slate-900/[0.06] dark:active:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
              isAboutActive && !menuOpen
                ? 'text-emerald-700 dark:text-[#00ED64] classic:text-[#F85606]'
                : 'text-slate-600 dark:text-[#9FB3C0] hover:text-emerald-700 dark:hover:text-[#00ED64]'
            }`}
          >
            {isAboutActive && !menuOpen && (
              <motion.span
                layoutId="public-mobile-footer-active-line"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-[2.5px] rounded-b-full bg-emerald-600 dark:bg-[#00ED64] classic:bg-[#F85606]"
              />
            )}
            <span className="inline-flex flex-col items-center justify-center gap-1 py-1.5 max-w-full">
              <span className="inline-flex items-center justify-center w-7 h-7">
                <Info
                  className="w-[22px] h-[22px]"
                  strokeWidth={isAboutActive && !menuOpen ? 2 : 1.75}
                  aria-hidden="true"
                />
              </span>
              <span
                className={`max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight whitespace-nowrap ${
                  isAboutActive && !menuOpen ? 'font-semibold' : 'font-medium'
                }`}
              >
                {tNav('mobilePublicBar.about')}
              </span>
            </span>
          </Link>

          {/* 4. Amanah Dashboard */}
          <Link
            href={isAuthenticated ? '/dashboard' : '/login'}
            onClick={() => {
              triggerHaptic('nav');
              setMobileBrowseMode(false);
              setMenuOpen(false);
            }}
            aria-label={tNav('dashboard')}
            className="relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 text-emerald-700 dark:text-[#00ED64] classic:text-[#F85606] hover:text-emerald-800 dark:hover:text-[#7DFFB3] transition-[color,background-color,transform] duration-150 select-none active:scale-[0.95] active:bg-emerald-500/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60"
          >
            <span className="inline-flex flex-col items-center justify-center gap-1 py-1.5 max-w-full">
              <span className="inline-flex items-center justify-center w-7 h-7">
                <LayoutDashboard className="w-[22px] h-[22px]" strokeWidth={1.85} aria-hidden="true" />
              </span>
              <span className="max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight font-semibold whitespace-nowrap">
                {tNav('mobilePublicBar.dashboard')}
              </span>
            </span>
          </Link>
        </div>
      </nav>

      {/* Upward-Sliding Bottom Sheet Menu (only items NOT on the bottom bar) */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {menuOpen && (
              <motion.div
                key="public-bottom-sheet-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                onClick={() => {
                  triggerHaptic('drawer');
                  setMenuOpen(false);
                }}
                aria-hidden="true"
                className="lg:hidden fixed inset-0 z-40 bg-slate-950/30 dark:bg-slate-950/55 backdrop-blur-xs"
              />
            )}
            {menuOpen && (
              <motion.div
                key="public-bottom-sheet-panel"
                id="public-mobile-bottom-sheet"
                ref={sheetRef}
                role="dialog"
                aria-modal="true"
                aria-label={tNav('mobilePublicBar.menuSheetAria')}
                initial={{ y: '100%', opacity: 0.85 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: '100%', opacity: 0.85 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                onTouchStart={handleSheetTouchStart}
                onTouchMove={handleSheetTouchMove}
                onTouchEnd={handleSheetTouchEnd}
                style={{
                  bottom: 'calc(64px + env(safe-area-inset-bottom))',
                  maxHeight:
                    'min(76dvh, calc(100dvh - 128px - env(safe-area-inset-top) - env(safe-area-inset-bottom)))',
                }}
                className="lg:hidden fixed left-0 right-0 z-[45] overflow-y-auto overscroll-contain rounded-t-3xl border-t border-x border-slate-200/90 dark:border-[#163948] classic:border-[#e5e7eb] bg-white/98 dark:bg-[#001E2B]/98 classic:bg-white shadow-[0_-16px_44px_-12px_rgba(15,23,42,0.22)] dark:shadow-[0_-18px_48px_-12px_rgba(0,0,0,0.75)] px-4 pt-2.5 pb-4 space-y-3"
              >
                {/* Grab Handle */}
                <div className="flex justify-center pb-1" aria-hidden="true">
                  <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
                </div>

                {/* Member identity summary (no duplicate dashboard button) */}
                {isAuthenticated && user && (
                  <div className="flex items-center gap-3 p-3 rounded-2xl border border-slate-200/80 dark:border-[#163948] bg-slate-50/80 dark:bg-[#02232D] min-w-0">
                    {showPhoto ? (
                      <img
                        src={userPhotoUrl}
                        alt={user.name}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedPhotoUrl(userPhotoUrl || null)}
                        className="w-10 h-10 rounded-full object-cover ring-2 ring-emerald-500/35 shrink-0"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-500 via-emerald-600 to-emerald-800 classic:from-[#F85606] classic:via-[#FF702E] classic:to-[#C43C00] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {userInitials}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-[14.5px] font-bold text-slate-900 dark:text-white truncate leading-snug">
                        {user.name}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1 min-w-0 text-xs text-slate-600 dark:text-slate-400">
                        <span className="truncate">
                          {translateRoleLabel(user.activeSessionRole || user.role, locale)}
                        </span>
                        {user.status === 'active' && (
                          <BadgeCheck
                            className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                            aria-label={tCommon('verified')}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Remaining Public Links (Rules & About excluded — on bottom bar) */}
                <div className="grid grid-cols-1 gap-1">
                  {sheetLinks.map((link) => {
                    const Icon = link.Icon;
                    const active = isLinkActive(link.href);
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          triggerHaptic('nav');
                          setMenuOpen(false);
                        }}
                        className={`flex items-center gap-3 w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-[15px] font-medium transition-colors ${
                          active
                            ? 'bg-emerald-50/95 dark:bg-[#023430] classic:bg-[#fff3eb] text-emerald-800 dark:text-[#00ED64] classic:text-[#D94400] font-semibold'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-[#082B39]'
                        }`}
                      >
                        <Icon className="w-[18px] h-[18px] shrink-0 opacity-85" aria-hidden="true" />
                        <span className="truncate">{link.label}</span>
                      </Link>
                    );
                  })}
                </div>

                {/* PWA Update */}
                <div className="pt-2 border-t border-slate-200/80 dark:border-[#163948]">
                  <PwaUpdateButton
                    fullWidth
                    align="start"
                    popoverPlacement="top"
                    popoverAlign="left"
                  />
                </div>

                {/* Matching Single-Button Language & Theme Switchers */}
                <div className="grid grid-cols-2 gap-2">
                  <LanguageSwitcher
                    variant="compact"
                    fullWidth
                    showDots
                    className="h-9"
                  />
                  <ThemeSwitcher
                    variant="labeled"
                    fullWidth
                    showDots
                    className="h-9"
                  />
                </div>

                {/* Auth Action (Sign Out if logged in, Sign In / Join if logged out) */}
                <div className="pt-2 border-t border-slate-200/80 dark:border-[#163948]">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      disabled={signingOut}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 active:scale-[0.98] transition-all whitespace-nowrap"
                    >
                      {signingOut ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      ) : (
                        <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">
                        {signingOut ? tNav('signingOut') : tNav('signOut')}
                      </span>
                    </button>
                  ) : (
                    <div className={`grid gap-2 ${isLoginPage ? 'grid-cols-1' : 'grid-cols-2'}`}>
                      {!isLoginPage && (
                        <Link
                          href="/login"
                          onClick={() => {
                            triggerHaptic('nav');
                            setMenuOpen(false);
                          }}
                          className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
                        >
                          <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{tNav('signIn')}</span>
                        </Link>
                      )}
                      <Link
                        href="/signup-and-agreement"
                        onClick={() => {
                          triggerHaptic('nav');
                          setMenuOpen(false);
                        }}
                        className="min-h-[44px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-sm font-semibold shadow-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <span className="truncate">{tNav('joinAmanah')}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
