'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { isMobileBrowseMode, navigateWithHardFallback } from '../utils/mobileSession.ts';
import { AmanahLoadingLogo } from './AmanahLogo.tsx';
import { useCoopSession } from './AppProviders.tsx';

export function MobileVisitorGate() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, authChecking } = useCoopSession();
  const tAuth = useTranslations('Auth');
  const tCommon = useTranslations('Common');

  const [isMobile, setIsMobile] = useState(false);
  const [browseMode, setBrowseMode] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => {
      setIsMobile(mq.matches);
      setBrowseMode(isMobileBrowseMode());
    };
    sync();
    mq.addEventListener('change', sync);
    return () => {
      mq.removeEventListener('change', sync);
    };
  }, [pathname, user]);

  const shouldRedirectAuthenticatedMobileHome =
    isMobile &&
    !authChecking &&
    Boolean(user) &&
    pathname === '/' &&
    !browseMode;

  useEffect(() => {
    if (!shouldRedirectAuthenticatedMobileHome) return;
    return navigateWithHardFallback(router, '/dashboard');
  }, [shouldRedirectAuthenticatedMobileHome, router]);

  if (!shouldRedirectAuthenticatedMobileHome) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      aria-label={tAuth('mobileGate.checkingSessionAria')}
      className="lg:hidden fixed inset-0 z-[55] amanah-ambient-canvas flex flex-col items-center justify-center p-6 text-center"
    >
      <AmanahLoadingLogo variant="mark" size="md" decorative className="mb-3" />
      <div className="font-display font-bold text-base text-slate-900 dark:text-white">
        {tCommon('brandName')}
      </div>
      <div className="mt-1.5 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700 dark:text-emerald-400" />
        <span>{tAuth('mobileGate.openingDashboard')}</span>
      </div>
    </div>
  );
}
