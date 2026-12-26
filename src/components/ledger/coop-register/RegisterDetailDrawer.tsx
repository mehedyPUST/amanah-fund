'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ExternalLink, ShieldCheck, X } from 'lucide-react';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../../../utils/modalLock.ts';

interface RegisterDetailDrawerProps {
  open: boolean;
  tone?: 'sky' | 'emerald';
  title: string;
  onClose: () => void;
  closeAriaLabel: string;
  privacyFooter: string;
  viewProfileLabel?: string;
  onViewProfile?: () => void;
  children: ReactNode;
}

export function RegisterDetailDrawer({
  open,
  tone = 'sky',
  title,
  onClose,
  closeAriaLabel,
  privacyFooter,
  viewProfileLabel,
  onViewProfile,
  children,
}: RegisterDetailDrawerProps) {
  const modalTokenRef = useRef<symbol | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const token = Symbol('coop-register-drawer');
    modalTokenRef.current = token;
    const unregister = registerTopModal(token);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && isTopModal(token)) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unregister();
      modalTokenRef.current = null;
    };
  }, [open, onClose]);

  if (!mounted) return null;

  const headerToneCls =
    tone === 'emerald'
      ? 'bg-gradient-to-r from-emerald-50/95 via-teal-50/75 to-white dark:from-[#023430]/90 dark:via-[#02232d] dark:to-[#001E2B]'
      : 'bg-gradient-to-r from-sky-50/95 via-teal-50/65 to-white dark:from-sky-950/60 dark:via-[#02232d] dark:to-[#001E2B]';

  const ctaToneCls =
    tone === 'emerald'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white dark:bg-[#00684A] dark:hover:bg-[#02805b] shadow-sm shadow-emerald-700/20'
      : 'bg-sky-600 hover:bg-sky-700 text-white dark:bg-sky-700 dark:hover:bg-sky-600 shadow-sm shadow-sky-700/20';

  return createPortal(
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.button
            type="button"
            aria-label={closeAriaLabel}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px] cursor-pointer"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-lg h-full bg-white dark:bg-[#001E2B] border-l border-slate-200/90 dark:border-[#163948] shadow-2xl flex flex-col"
          >
            <div
              className={`px-5 py-4 border-b border-slate-200/80 dark:border-[#163948] flex items-center justify-between gap-3 shrink-0 ${headerToneCls}`}
            >
              <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeAriaLabel}
                className="w-9 h-9 rounded-xl border border-slate-200/90 dark:border-[#1F4A5C] bg-white/85 dark:bg-[#001A24] text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-white dark:hover:bg-[#082B39] flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-2xs"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">{children}</div>

            <div className="px-5 py-3.5 border-t border-slate-200/80 dark:border-[#163948] bg-slate-50/85 dark:bg-[#001621] shrink-0 space-y-3">
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 flex items-start gap-2">
                <ShieldCheck
                  className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00ED64] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{privacyFooter}</span>
              </p>
              <div className="flex items-center justify-end gap-2">
                {onViewProfile && viewProfileLabel && (
                  <button
                    type="button"
                    onClick={onViewProfile}
                    className={`min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${ctaToneCls}`}
                  >
                    <span>{viewProfileLabel}</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-[#1F4A5C] bg-white dark:bg-[#02232d] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#082B39] transition-colors cursor-pointer"
                >
                  {closeAriaLabel}
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
