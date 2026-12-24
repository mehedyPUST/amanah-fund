'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowRight,
  LayoutDashboard,
  LogOut,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import Skeleton from 'react-loading-skeleton';
import { useCoopSession } from './AppProviders.tsx';
import { AmanahLogo } from './AmanahLogo.tsx';
import { LanguageSwitcher } from './LanguageSwitcher.tsx';
import { triggerHaptic } from '../../utils/haptics.ts';
import { setMobileBrowseMode } from '../../utils/mobileSession.ts';
import { PwaUpdateButton } from './PwaUpdateButton.tsx';
import { ThemeSwitcher } from './ThemeSwitcher.tsx';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const tCommon = useTranslations('Common');
  const tNav = useTranslations('Navigation');
  const { user, authChecking, logout } = useCoopSession();
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const isAuthenticated = !authChecking && Boolean(user);
  const isLoginPage = pathname === '/login';

  const navLinks = [
    { href: '/', label: tNav('home') },
    { href: '/about', label: tNav('about') },
    { href: '/rules', label: tNav('rules') },
  ];

  function isLinkActive(href: string): boolean {
    if (href === '/') return pathname === '/';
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
      // Always continue redirecting to login even if teardown reported an error
    } finally {
      if (typeof window !== 'undefined') {
        window.location.replace('/login');
      } else {
        router.replace('/login');
      }
      setSigningOut(false);
    }
  }

  const userPhotoUrl = user?.registrationDetails?.photoUrl || user?.photoUrl;
  const showPhoto = Boolean(userPhotoUrl && failedPhotoUrl !== userPhotoUrl);
  const userInitials = (user?.name || 'AM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <header className="relative shrink-0 z-40 w-full">
      <div className="relative z-[45] w-full min-h-[54px] sm:min-h-[58px] bg-white/95 dark:bg-[#001E2B]/94 classic:bg-white backdrop-blur-xl rounded-2xl border border-slate-200/80 dark:border-[#163948] classic:border-[#e5e7eb] shadow-[0_4px_20px_-12px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_28px_-12px_rgba(0,10,15,0.68)] px-3.5 sm:px-5 lg:px-6 xl:px-7 py-2 flex items-center justify-between xl:grid xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 sm:gap-3 lg:gap-4 animate__animated animate__fadeInDown animate__faster">
        {/* Zone 1: Brand Logo + Site Name (all viewports) */}
        <div className="flex items-center min-w-0 xl:justify-self-start">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 min-w-0 group"
          >
            <AmanahLogo
              size="sm"
              decorative
              className="inline-flex shrink-0"
            />
            <span className="font-display font-bold text-[15px] sm:text-base tracking-tight text-slate-900 dark:text-white truncate">
              {tCommon('brandName')}
            </span>
          </Link>
        </div>

        {/* Zone 2: Centered typographic nav links (desktop only) */}
        <nav
          className="hidden lg:flex items-center justify-center gap-1 xl:gap-1.5 xl:justify-self-center shrink-0"
          aria-label={tNav('primaryNav')}
        >
          {navLinks.map((link) => {
            const active = isLinkActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={`relative px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-emerald-800 dark:text-[#00ED64] font-semibold bg-emerald-50/90 dark:bg-[#00684A]/25'
                    : 'text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-[#00ED64] hover:bg-slate-100/75 dark:hover:bg-[#082B39]/75'
                }`}
              >
                <span>{link.label}</span>
                {active && (
                  <motion.span
                    layoutId="public-navbar-underline"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    className="absolute left-3.5 right-3.5 -bottom-0.5 h-[2px] rounded-full bg-emerald-600 dark:bg-[#00ED64]"
                    aria-hidden="true"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Zone 3: Mobile shows User Avatar (if logged in) OR Join Amanah (if logged out).
            Desktop retains full Language, PWA Update, Theme & Primary Actions. */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 xl:justify-self-end">
          {/* Desktop Controls */}
          <LanguageSwitcher
            variant="compact"
            className="hidden lg:inline-flex"
          />

          <PwaUpdateButton compact className="hidden lg:inline-flex" />

          <ThemeSwitcher
            variant="icon"
            className="hidden lg:inline-flex"
          />

          {/* Mobile Right Slot: Profile Avatar (logged in) or Join Amanah (logged out) */}
          <div className="lg:hidden flex items-center shrink-0">
            {authChecking ? (
              <Skeleton circle width={36} height={36} />
            ) : isAuthenticated && user ? (
              <Link
                href="/dashboard"
                onClick={() => {
                  triggerHaptic('nav');
                  setMobileBrowseMode(false);
                }}
                aria-label={tNav('dashboard')}
                title={user.name}
                className="relative inline-flex items-center justify-center w-9 h-9 rounded-full ring-2 ring-emerald-500/35 hover:ring-emerald-500/70 active:scale-95 transition-all overflow-hidden shrink-0"
              >
                {showPhoto ? (
                  <img
                    src={userPhotoUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedPhotoUrl(userPhotoUrl || null)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="w-full h-full bg-gradient-to-br from-emerald-500 via-emerald-600 to-emerald-800 classic:from-[#F85606] classic:via-[#FF702E] classic:to-[#C43C00] text-white text-xs font-bold flex items-center justify-center">
                    {userInitials}
                  </span>
                )}
              </Link>
            ) : (
              <Link
                href="/signup-and-agreement"
                onClick={() => triggerHaptic('nav')}
                className="group inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 dark:from-[#00684A] dark:to-[#05875C] dark:hover:from-[#05875C] dark:hover:to-[#13AA52] text-white text-[13px] font-semibold shadow-sm shadow-emerald-600/20 active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0"
              >
                <span>{tNav('joinAmanah')}</span>
                <ArrowRight
                  className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            )}
          </div>

          {/* Desktop Auth Actions */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <>
                <Link
                  href="/dashboard"
                  onClick={() => setMobileBrowseMode(false)}
                  aria-label={tNav('dashboard')}
                  title={tNav('dashboard')}
                  className="relative inline-flex items-center justify-start gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 dark:from-[#00ED64] dark:to-[#05875C] dark:hover:from-[#7DFFB3] dark:hover:to-[#13AA52] text-white dark:text-[#00151F] text-[13px] font-bold shadow-sm shadow-emerald-600/20 active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{tNav('dashboard')}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  title={tNav('signOut')}
                  aria-label={tNav('signOut')}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200/85 dark:border-[#163948] bg-white dark:bg-[#02232D] text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-800 transition-colors duration-150 shrink-0 cursor-pointer disabled:opacity-60 shadow-2xs"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                {!isLoginPage && (
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center h-9 px-3 rounded-xl border border-transparent bg-transparent font-medium text-[13px] text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-[#00ED64] hover:bg-slate-100/75 dark:hover:bg-[#082B39]/75 active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0"
                  >
                    {tNav('signIn')}
                  </Link>
                )}
                <Link
                  href="/signup-and-agreement"
                  className="group inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 dark:from-[#00684A] dark:to-[#05875C] dark:hover:from-[#05875C] dark:hover:to-[#13AA52] text-white text-[13px] font-semibold shadow-sm shadow-emerald-600/20 active:scale-[0.98] transition-all duration-150 whitespace-nowrap shrink-0"
                >
                  <span>{tNav('joinAmanah')}</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
