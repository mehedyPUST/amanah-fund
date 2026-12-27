/**
 * Scrolls a horizontal filter/tab bar smoothly when an option is activated so
 * that up to `neighborCount` (default: 2) consecutive buttons on both the left
 * and right sides of the active button remain visible/available inside the bar.
 *
 * Progressive fit strategy:
 * 1. If [idx - 2 .. idx .. idx + 2] fits inside the container, scroll just
 *    enough to bring both outer neighbors comfortably inside the viewport.
 * 2. Otherwise, if [idx - 1 .. idx .. idx + 1] fits, keep both immediate
 *    neighbors fully visible and center the wider 2-neighbor window as much
 *    as possible so portions of the 2nd neighbors show on both sides.
 * 3. On very narrow screens where even [idx - 1 .. idx + 1] exceeds the
 *    container width, center the active button so adjacent options remain
 *    discoverable on both sides.
 */
export function scrollFilterButtonWithNeighbors(
  clickedEl: HTMLElement | null | undefined,
  containerEl?: HTMLElement | null,
  neighborCount = 2
): void {
  if (!clickedEl) return;
  const container = containerEl ?? clickedEl.parentElement;
  if (!container) return;

  const clientWidth = container.clientWidth;
  const scrollWidth = container.scrollWidth;
  if (scrollWidth <= clientWidth + 1) return;

  const buttons = Array.from(container.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.offsetWidth > 0 &&
      el.matches('button, [role="tab"]')
  );
  const idx = buttons.indexOf(clickedEl);
  if (idx === -1) return;

  const cRect = container.getBoundingClientRect();
  const currentScroll = container.scrollLeft;
  const maxScroll = Math.max(0, scrollWidth - clientWidth);
  const edgePad = 10;

  const spanBounds = (radius: number) => {
    const leftEl = buttons[Math.max(0, idx - radius)];
    const rightEl = buttons[Math.min(buttons.length - 1, idx + radius)];
    const leftRect = leftEl.getBoundingClientRect();
    const rightRect = rightEl.getBoundingClientRect();
    const groupLeft = leftRect.left - cRect.left + currentScroll;
    const groupRight = rightRect.right - cRect.left + currentScroll;
    return { groupLeft, groupRight, groupWidth: groupRight - groupLeft };
  };

  const fullWindow = spanBounds(Math.max(1, neighborCount));
  let targetScroll = currentScroll;

  if (fullWindow.groupWidth + edgePad * 2 <= clientWidth) {
    // Full [idx - 2 .. idx + 2] window fits: scroll just enough to reveal both sides.
    if (fullWindow.groupLeft - edgePad < currentScroll) {
      targetScroll = fullWindow.groupLeft - edgePad;
    } else if (fullWindow.groupRight + edgePad > currentScroll + clientWidth) {
      targetScroll = fullWindow.groupRight + edgePad - clientWidth;
    }
  } else {
    const innerWindow = spanBounds(1);
    if (innerWindow.groupWidth + edgePad * 2 <= clientWidth) {
      // Fit [idx - 1 .. idx + 1] completely, centered on the wider 2-neighbor span
      // so the 2nd neighbors peek cleanly from both edges.
      const desiredCenter = (fullWindow.groupLeft + fullWindow.groupRight) / 2;
      let candidate = desiredCenter - clientWidth / 2;
      const minForInner = innerWindow.groupRight + edgePad - clientWidth;
      const maxForInner = innerWindow.groupLeft - edgePad;
      if (candidate < minForInner) candidate = minForInner;
      if (candidate > maxForInner) candidate = maxForInner;
      targetScroll = candidate;
    } else {
      // Very narrow screen: center the active button so both neighbors peek.
      const clickedRect = clickedEl.getBoundingClientRect();
      const clickedCenter =
        clickedRect.left - cRect.left + currentScroll + clickedRect.width / 2;
      targetScroll = clickedCenter - clientWidth / 2;
    }
  }

  const clamped = Math.max(0, Math.min(maxScroll, Math.round(targetScroll)));
  if (Math.abs(clamped - currentScroll) <= 1) return;

  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (typeof container.scrollTo === 'function') {
    container.scrollTo({ left: clamped, behavior: prefersReduced ? 'auto' : 'smooth' });
  } else {
    container.scrollLeft = clamped;
  }
}

function findHorizontalFilterBar(clickedEl: HTMLElement): HTMLElement | null {
  const parent = clickedEl.parentElement;
  if (!parent) return null;
  if (
    parent.dataset.filterScroll === 'false' ||
    parent.dataset.ptrIgnore === 'true' ||
    clickedEl.closest('table, td, th, [data-sheet-cell]')
  ) {
    return null;
  }
  const style = window.getComputedStyle(parent);
  const isScrollableX = style.overflowX === 'auto' || style.overflowX === 'scroll';
  if (!isScrollableX || parent.scrollWidth <= parent.clientWidth + 1) {
    return null;
  }
  const directButtons = Array.from(parent.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el.matches('button, [role="tab"]') && el.offsetWidth > 0
  );
  if (directButtons.length < 3 || !directButtons.includes(clickedEl)) {
    return null;
  }
  return parent;
}

/**
 * Installs a single delegated click listener that keeps two consecutive buttons
 * on both sides of the active button visible inside every horizontally
 * scrollable filter/tab bar across the app.
 */
export function installGlobalFilterBarAutoScroll(): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  let rafId: number | null = null;

  const handleClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const clickedEl = target.closest<HTMLElement>('button, [role="tab"]');
    if (!clickedEl) return;
    if (clickedEl.hasAttribute('disabled') || clickedEl.getAttribute('aria-disabled') === 'true') {
      return;
    }

    const container = findHorizontalFilterBar(clickedEl);
    if (!container) return;

    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
    }
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      scrollFilterButtonWithNeighbors(clickedEl, container, 2);
    });
  };

  document.addEventListener('click', handleClick, { passive: true });
  return () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
    }
    document.removeEventListener('click', handleClick);
  };
}

