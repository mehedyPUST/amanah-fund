'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { triggerHaptic } from '../../utils/haptics.ts';

const PULL_THRESHOLD = 62;
const MAX_PULL = 96;
const REFRESH_REST_HEIGHT = 56;
const MIN_SPIN_MS = 550;

function hasScrollableParentBeforeRoot(target: EventTarget | null, root: HTMLElement): boolean {
  let node = target instanceof HTMLElement ? target : null;
  while (node && node !== root) {
    if (
      node.getAttribute('role') === 'dialog' ||
      node.dataset.ptrIgnore === 'true' ||
      node.tagName === 'INPUT' ||
      node.tagName === 'TEXTAREA' ||
      node.tagName === 'SELECT' ||
      node.isContentEditable
    ) {
      return true;
    }
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 2 &&
      node.scrollTop > 1
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

export interface UsePullToRefreshOptions {
  scrollRef: RefObject<HTMLDivElement | null>;
  onRefresh: () => Promise<unknown> | void;
  disabled?: boolean;
}

export interface PullToRefreshState {
  pullDistance: number;
  pullProgress: number;
  isPulling: boolean;
  isRefreshing: boolean;
  isReady: boolean;
}

export function usePullToRefresh({
  scrollRef,
  onRefresh,
  disabled = false,
}: UsePullToRefreshOptions): PullToRefreshState {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const isRefreshingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    let active = false;
    let lockedPull = false;
    let reachedThreshold = false;
    let startX = 0;
    let startY = 0;

    const resetGesture = () => {
      active = false;
      lockedPull = false;
      reachedThreshold = false;
      setIsPulling(false);
      if (!isRefreshingRef.current) {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (disabledRef.current || isRefreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (document.body.style.overflow === 'hidden') return;
      if (el.scrollTop > 1) return;
      if (hasScrollableParentBeforeRoot(e.target, el)) return;

      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      active = true;
      lockedPull = false;
      reachedThreshold = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active || isRefreshingRef.current || disabledRef.current) return;
      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!lockedPull) {
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 0.9) {
          active = false;
          return;
        }
        if (dy > 8 && el.scrollTop <= 1) {
          lockedPull = true;
          setIsPulling(true);
        } else {
          return;
        }
      }

      if (el.scrollTop > 1) {
        resetGesture();
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const damped = MAX_PULL * (1 - Math.exp(-Math.max(0, dy - 8) / 145));
      const nowReady = damped >= PULL_THRESHOLD;
      if (nowReady && !reachedThreshold) {
        triggerHaptic('pullReady');
      }
      reachedThreshold = nowReady;

      if (Math.abs(damped - pullDistanceRef.current) >= 0.5) {
        pullDistanceRef.current = damped;
        setPullDistance(damped);
      }
    };

    const onTouchEnd = () => {
      if (!active) return;
      const wasPulling = lockedPull;
      const distance = pullDistanceRef.current;
      active = false;
      lockedPull = false;
      reachedThreshold = false;
      setIsPulling(false);

      if (!wasPulling) return;

      if (distance >= PULL_THRESHOLD && !isRefreshingRef.current) {
        triggerHaptic('selection');
        isRefreshingRef.current = true;
        setIsRefreshing(true);
        pullDistanceRef.current = REFRESH_REST_HEIGHT;
        setPullDistance(REFRESH_REST_HEIGHT);

        let refreshSucceeded = true;
        void Promise.all([
          Promise.resolve(onRefreshRef.current()).catch(() => {
            refreshSucceeded = false;
          }),
          new Promise<void>((resolve) => window.setTimeout(resolve, MIN_SPIN_MS)),
        ]).finally(() => {
          isRefreshingRef.current = false;
          setIsRefreshing(false);
          pullDistanceRef.current = 0;
          setPullDistance(0);
          if (refreshSucceeded) {
            triggerHaptic('success');
          }
        });
      } else {
        pullDistanceRef.current = 0;
        setPullDistance(0);
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [scrollRef]);

  const pullProgress = Math.min(1, pullDistance / PULL_THRESHOLD);
  return {
    pullDistance,
    pullProgress,
    isPulling,
    isRefreshing,
    isReady: pullDistance >= PULL_THRESHOLD,
  };
}

export function PullToRefreshIndicator({
  pullDistance,
  pullProgress,
  isPulling,
  isRefreshing,
  isReady,
}: PullToRefreshState) {
  const tCommon = useTranslations('Common');
  const visible = pullDistance > 1 || isRefreshing;

  // Slide down from hidden (-52px) as the user pulls; rest crisply at +12px while refreshing.
  const translateY = isRefreshing
    ? 12
    : visible
      ? Math.min(68, -48 + pullDistance * 0.96)
      : -56;
  const opacity = isRefreshing ? 1 : visible ? Math.min(1, pullProgress * 1.35) : 0;
  const scale = isRefreshing ? 1 : 0.78 + 0.22 * pullProgress;

  // Single unified circular arc (r=10, circumference ≈ 62.83)
  const radius = 10;
  const circumference = 2 * Math.PI * radius;
  const arcOffset = circumference * (1 - Math.max(0.08, pullProgress * 0.85));

  return (
    <div
      aria-live="polite"
      aria-hidden={!visible}
      className="absolute top-0 inset-x-0 z-30 flex justify-center pointer-events-none select-none print-hidden"
    >
      <div
        role={isRefreshing ? 'status' : undefined}
        aria-label={isRefreshing ? tCommon('loading') : tCommon('refreshPage')}
        style={{
          opacity,
          transform: `translate3d(0, ${translateY}px, 0) scale(${scale})`,
          transition: isPulling
            ? 'opacity 100ms ease'
            : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
        }}
        className={`w-9 h-9 rounded-full flex items-center justify-center border backdrop-blur-md transition-colors will-change-transform ${
          isReady || isRefreshing
            ? 'bg-white/95 dark:bg-slate-900/95 border-emerald-500/35 dark:border-emerald-400/45 shadow-[0_8px_22px_-6px_rgba(15,23,42,0.22)] dark:shadow-[0_8px_24px_-6px_rgba(0,0,0,0.65)]'
            : 'bg-white/92 dark:bg-slate-900/92 border-slate-200/90 dark:border-slate-700/80 shadow-[0_6px_16px_-6px_rgba(15,23,42,0.16)] dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.55)]'
        }`}
      >
        <svg
          viewBox="0 0 28 28"
          className={`w-6 h-6 ${isRefreshing ? 'animate-spin' : ''}`}
          style={
            isRefreshing
              ? { animationDuration: '0.78s' }
              : { transform: `rotate(${Math.round(-90 + pullProgress * 220)}deg)` }
          }
          fill="none"
          aria-hidden="true"
        >
          {/* Subtle track ring */}
          <circle
            cx="14"
            cy="14"
            r={radius}
            stroke="currentColor"
            strokeWidth="2.5"
            className="text-emerald-500/15 dark:text-emerald-400/18"
          />
          {/* Progress / spinning arc */}
          <circle
            cx="14"
            cy="14"
            r={radius}
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={isRefreshing ? circumference * 0.28 : arcOffset}
            className={`transition-colors duration-150 ${
              isReady || isRefreshing
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-emerald-600/75 dark:text-emerald-400/75'
            }`}
          />
          {/* Subtle center arrowhead only while pulling (clears cleanly when spinning) */}
          {!isRefreshing && (
            <path
              d="M11.5 14L14 16.5L16.5 14M14 11.2V16"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{
                transformOrigin: '14px 14px',
                transform: `rotate(${Math.round(90 - pullProgress * 220 + (isReady ? 180 : 0))}deg)`,
                transition: isPulling ? 'transform 160ms ease' : 'none',
              }}
              className={
                isReady
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-300'
              }
            />
          )}
        </svg>
      </div>
    </div>
  );
}

