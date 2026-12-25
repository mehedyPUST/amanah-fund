'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  ChevronRight,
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
import { AmanahLogo } from './AmanahLogo.tsx';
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
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  if (!modalTokenRef.current) {
    modalTokenRef.current = Symbol('PublicMobileLeftDrawerMenu');
  }

  const isAuthenticated = !authChecking && Boolean(user);
  const isLoginPage = pathname === '/login';
  const isHomeActive = pathname === '/';
  const isRulesActive = pathname === '/rules' || pathname.startsWith('/rules/');
  const isDashboardActive = pathname === '/dashboard' || pathname.startsWith('/dashboard/');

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

  // Left-to-right swipe gesture to open drawer (and right-to-left anywhere to close)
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

      if (menuOpen) {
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
          triggerHaptic('drawer');
          setMenuOpen(true);
        }
      } else if (tracking === 'close') {
        if (dx <= -40 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          triggered = true;
          tracking = null;
          triggerHaptic('drawer');
          setMenuOpen(false);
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
  }, [menuOpen]);

  // Hamburger sheet holds ONLY items NOT already on the bottom bar
  // (Charter, Dashboard, and Home live directly on the bottom bar)
  const sheetLinks = [
    {
      href: '/about',
      label: tNav('about'),
      Icon: Info,
      chipBox:
        'bg-sky-50/95 border-sky-200/85 dark:bg-sky-950/45 dark:border-sky-800/70 classic:bg-sky-50 classic:border-sky-200',
      chipIcon: 'text-sky-600 dark:text-sky-400 classic:text-sky-600',
    },
    {
      href: '/how-it-works',
      label: tNav('howItWorks'),
      Icon: Compass,
      chipBox:
        'bg-teal-50/95 border-teal-200/85 dark:bg-teal-950/45 dark:border-teal-800/70 classic:bg-teal-50 classic:border-teal-200',
      chipIcon: 'text-teal-600 dark:text-teal-400 classic:text-teal-600',
    },
    {
      href: '/#faq',
      label: tNav('faq'),
      Icon: HelpCircle,
      chipBox:
        'bg-amber-50/95 border-amber-200/85 dark:bg-amber-950/45 dark:border-amber-800/70 classic:bg-amber-50 classic:border-amber-200',
      chipIcon: 'text-amber-600 dark:text-amber-400 classic:text-amber-600',
    },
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

  const handleDrawerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleDrawerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!swipeStartRef.current || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - swipeStartRef.current.x;
    const dy = e.touches[0].clientY - swipeStartRef.current.y;
    if (dx < -56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      swipeStartRef.current = null;
      triggerHaptic('drawer');
      setMenuOpen(false);
    }
  };

  const handleDrawerTouchEnd = () => {
    swipeStartRef.current = null;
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
        className="lg:hidden fixed bottom-0 left-0 right-0 z-50 w-full bg-white/98 dark:bg-[#001E2B]/98 classic:bg-white backdrop-blur-md border-t border-slate-200/85 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_-8px_24px_-12px_rgba(15,23,42,0.12)] dark:shadow-[0_-10px_28px_-12px_rgba(0,10,15,0.65)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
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
            aria-controls="public-mobile-left-drawer"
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

          {/* 2. Charter */}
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

          {/* 3. Amanah Dashboard */}
          <Link
            href={isAuthenticated ? '/dashboard' : '/login'}
            onClick={() => {
              triggerHaptic('nav');
              setMobileBrowseMode(false);
              setMenuOpen(false);
            }}
            aria-label={tNav('dashboard')}
            aria-current={isDashboardActive && !menuOpen ? 'page' : undefined}
            className={`relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 transition-[color,background-color,transform] duration-150 select-none active:scale-[0.95] active:bg-slate-900/[0.06] dark:active:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
              isDashboardActive && !menuOpen
                ? 'text-emerald-700 dark:text-[#00ED64] classic:text-[#F85606]'
                : 'text-slate-600 dark:text-[#9FB3C0] hover:text-emerald-700 dark:hover:text-[#00ED64]'
            }`}
          >
            {isDashboardActive && !menuOpen && (
              <motion.span
                layoutId="public-mobile-footer-active-line"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-[2.5px] rounded-b-full bg-emerald-600 dark:bg-[#00ED64] classic:bg-[#F85606]"
              />
            )}
            <span className="inline-flex flex-col items-center justify-center gap-1 py-1.5 max-w-full">
              <span className="inline-flex items-center justify-center w-7 h-7">
                <LayoutDashboard
                  className="w-[22px] h-[22px]"
                  strokeWidth={isDashboardActive && !menuOpen ? 2 : 1.75}
                  aria-hidden="true"
                />
              </span>
              <span
                className={`max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight whitespace-nowrap ${
                  isDashboardActive && !menuOpen ? 'font-semibold' : 'font-medium'
                }`}
              >
                {tNav('mobilePublicBar.dashboard')}
              </span>
            </span>
          </Link>

          {/* 4. Home */}
          <Link
            href="/"
            onClick={() => {
              triggerHaptic('nav');
              setMenuOpen(false);
            }}
            aria-current={isHomeActive && !menuOpen ? 'page' : undefined}
            className={`relative overflow-hidden min-h-[44px] h-full flex items-center justify-center px-1.5 transition-[color,background-color,transform] duration-150 select-none active:scale-[0.95] active:bg-slate-900/[0.06] dark:active:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/60 ${
              isHomeActive && !menuOpen
                ? 'text-emerald-700 dark:text-[#00ED64] classic:text-[#F85606]'
                : 'text-slate-600 dark:text-[#9FB3C0] hover:text-emerald-700 dark:hover:text-[#00ED64]'
            }`}
          >
            {isHomeActive && !menuOpen && (
              <motion.span
                layoutId="public-mobile-footer-active-line"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-4 right-4 sm:left-6 sm:right-6 h-[2.5px] rounded-b-full bg-emerald-600 dark:bg-[#00ED64] classic:bg-[#F85606]"
              />
            )}
            <span className="inline-flex flex-col items-center justify-center gap-1 py-1.5 max-w-full">
              <span className="inline-flex items-center justify-center w-7 h-7">
                <Home
                  className="w-[22px] h-[22px]"
                  strokeWidth={isHomeActive && !menuOpen ? 2 : 1.75}
                  aria-hidden="true"
                />
              </span>
              <span
                className={`max-w-full truncate text-[11.5px] sm:text-xs leading-tight tracking-tight whitespace-nowrap ${
                  isHomeActive && !menuOpen ? 'font-semibold' : 'font-medium'
                }`}
              >
                {tNav('home')}
              </span>
            </span>
          </Link>
        </div>
      </nav>

      {/* Left-to-Right Sliding Drawer Menu (only items NOT on the bottom bar) */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {menuOpen && (
              <motion.div
                key="public-left-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => {
                  triggerHaptic('drawer');
                  setMenuOpen(false);
                }}
                aria-hidden="true"
                className="lg:hidden fixed inset-0 z-[55] bg-slate-950/28 dark:bg-slate-950/55 backdrop-blur-sm"
              />
            )}
            {menuOpen && (
              <motion.div
                key="public-left-drawer-panel"
                id="public-mobile-left-drawer"
                ref={sheetRef}
                role="dialog"
                aria-modal="true"
                aria-label={tNav('mobilePublicBar.menuSheetAria')}
                initial={{ x: 'calc(-100% - 1.5rem)', opacity: 0.92 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 'calc(-100% - 1.5rem)', opacity: 0.92 }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                onTouchStart={handleDrawerTouchStart}
                onTouchMove={handleDrawerTouchMove}
                onTouchEnd={handleDrawerTouchEnd}
                className="lg:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-[60] w-[min(84vw,320px)] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex flex-col gap-2 rounded-3xl overflow-hidden border border-slate-200/90 dark:border-[#163948] classic:border-[#e5e7eb] bg-white/96 dark:bg-[#001E2B]/96 classic:bg-white backdrop-blur-xl px-3.5 py-3 shadow-[0_18px_48px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.78)]"
              >
                {/* Compact Header matching Dashboard mobile drawer */}
                <div className="flex items-center gap-2 pb-2.5 pt-1 border-b border-slate-200/80 dark:border-[#163948] shrink-0">
                  {isAuthenticated && user ? (
                    <Link
                      href="/dashboard"
                      onClick={() => {
                        triggerHaptic('nav');
                        setMobileBrowseMode(false);
                        setMenuOpen(false);
                      }}
                      className="flex-1 text-left flex items-center gap-2.5 px-1 min-w-0 hover:opacity-90 active:scale-[0.99] transition-all"
                    >
                      {showPhoto ? (
                        <img
                          src={userPhotoUrl}
                          alt={user.name}
                          referrerPolicy="no-referrer"
                          onError={() => setFailedPhotoUrl(userPhotoUrl || null)}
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
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : (
                    <Link
                      href="/"
                      onClick={() => {
                        triggerHaptic('nav');
                        setMenuOpen(false);
                      }}
                      className="flex-1 inline-flex items-center gap-2.5 px-1 min-w-0"
                    >
                      <AmanahLogo size="sm" decorative className="inline-flex shrink-0" />
                      <span className="font-display font-bold text-[15px] tracking-tight text-slate-900 dark:text-white truncate">
                        {tCommon('brandName')}
                      </span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('drawer');
                      setMenuOpen(false);
                    }}
                    aria-label={tNav('mobilePublicBar.closeMenu')}
                    className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-slate-600 dark:text-[#9FB3C0] hover:bg-slate-100 dark:hover:bg-[#082B39] active:scale-[0.94] transition-all cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                {/* Content-sized Public Links matching Dashboard icon-chip rows */}
                <div className="min-h-0 py-0.5 space-y-0.5 overflow-y-auto overscroll-contain scrollbar-subtle">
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
                        className={`w-full min-h-[40px] px-2.5 py-2 text-[14px] leading-snug rounded-xl flex items-center gap-2.5 transition-colors ${
                          active
                            ? 'bg-emerald-50/95 dark:bg-[#023430] classic:bg-[#fff3eb] text-emerald-800 dark:text-[#00ED64] classic:text-[#D94400] font-semibold'
                            : 'text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                            active
                              ? 'bg-emerald-100/90 border-emerald-300/80 dark:bg-[#00684A]/35 dark:border-[#00ED64]/35 classic:bg-[#ffe4d3] classic:border-[#F85606]/35'
                              : `${link.chipBox} shadow-[inset_0_1px_0_rgba(255,255,255,0.8)] dark:shadow-none`
                          }`}
                        >
                          <Icon
                            className={`w-[15px] h-[15px] shrink-0 ${
                              active
                                ? 'text-emerald-700 dark:text-[#00ED64] classic:text-[#D94400]'
                                : link.chipIcon
                            }`}
                            strokeWidth={active ? 2 : 1.75}
                            aria-hidden="true"
                          />
                        </span>
                        <span className="truncate">{link.label}</span>
                      </Link>
                    );
                  })}
                </div>

                {/* Pinned Footer matching Dashboard mobile drawer order */}
                <div className="pt-1.5 border-t border-slate-200/80 dark:border-[#163948] flex flex-col gap-1.5 shrink-0">
                  <PwaUpdateButton
                    fullWidth
                    align="start"
                    popoverPlacement="top"
                    popoverAlign="left"
                  />

                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      disabled={signingOut}
                      className="w-full min-h-[40px] py-2 px-2.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white disabled:opacity-60 transition-colors text-[13.5px] font-medium flex items-center justify-start gap-2 cursor-pointer whitespace-nowrap"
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
                          className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-[13.5px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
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
                        className="min-h-[40px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[13.5px] font-semibold shadow-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <span className="truncate">{tNav('joinAmanah')}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </Link>
                    </div>
                  )}

                  <div className="pt-2 mt-0.5 border-t border-slate-200/75 dark:border-[#163948] grid grid-cols-2 gap-2">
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
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
