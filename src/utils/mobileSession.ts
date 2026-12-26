'use client';

const MOBILE_BROWSE_KEY = 'amanah_mobile_browse';

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(max-width: 1023px)').matches;
}

export function setMobileBrowseMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.sessionStorage.setItem(MOBILE_BROWSE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(MOBILE_BROWSE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

export function navigateWithHardFallback(
  router: { replace: (href: string) => void },
  target: string,
  fallbackMs = 2200
): () => void {
  router.replace(target);
  if (typeof window === 'undefined') {
    return () => undefined;
  }
  const targetPath = target.split('?')[0].split('#')[0];
  const timer = window.setTimeout(() => {
    if (window.location.pathname !== targetPath) {
      window.location.replace(target);
    }
  }, fallbackMs);
  return () => {
    window.clearTimeout(timer);
  };
}
