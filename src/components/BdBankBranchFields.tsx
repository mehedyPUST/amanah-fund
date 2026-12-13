'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown, MapPin, PenLine, Search } from 'lucide-react';
import {
  BD_BANK_CATEGORY_ORDER,
  findBranchRoutingNumber,
  getBanksByCategory,
  getBranchDistrictsForBank,
  getBranchEntriesForBank,
  isKnownBdBank,
  type BdBankCategory,
  type BdBranchEntry,
} from '../utils/bdBanks.ts';
import { containsBanglaScript } from '../utils/inputLanguage.ts';
import { isTopModal, registerTopModal } from '../utils/modalLock.ts';

const CATEGORY_TRANSLATION_KEY: Record<BdBankCategory, string> = {
  islamic: 'bankCategoryIslamic',
  state_owned: 'bankCategoryStateOwned',
  private_commercial: 'bankCategoryPrivateCommercial',
  specialized: 'bankCategorySpecialized',
  foreign: 'bankCategoryForeign',
};

const MAX_RENDERED_BRANCHES = 150;

interface DropdownCoords {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxListHeight: number;
}

function computePortalCoords(triggerEl: HTMLElement, minPopoverWidth = 300): DropdownCoords {
  const rect = triggerEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(Math.max(rect.width, minPopoverWidth), vw - 16);
  const left = Math.max(8, Math.min(rect.left, vw - width - 8));
  const spaceBelow = vh - rect.bottom - 12;
  const spaceAbove = rect.top - 12;
  const openUpward = spaceBelow < 260 && spaceAbove > spaceBelow;
  const availableSpace = openUpward ? spaceAbove : spaceBelow;
  const maxListHeight = Math.max(130, Math.min(240, availableSpace - 108));

  return {
    left,
    width,
    ...(openUpward ? { bottom: vh - rect.top + 4 } : { top: rect.bottom + 4 }),
    maxListHeight,
  };
}

interface BdBankBranchFieldsProps {
  bankName: string;
  branchName: string;
  onBankNameChange: (value: string) => void;
  onBranchNameChange: (value: string) => void;
  required?: boolean;
  idPrefix?: string;
  compact?: boolean;
  resetTrigger?: number;
}

export function BdBankBranchFields({
  bankName,
  branchName,
  onBankNameChange,
  onBranchNameChange,
  required = true,
  idPrefix = 'signup',
  compact = false,
  resetTrigger = 0,
}: BdBankBranchFieldsProps) {
  const t = useTranslations('Auth.signUpPage');

  const trimmedBank = bankName.trim();
  const knownBank = isKnownBdBank(trimmedBank);
  const branchEntries = useMemo<BdBranchEntry[]>(
    () => (knownBank ? getBranchEntriesForBank(trimmedBank) : []),
    [knownBank, trimmedBank]
  );
  const branchDistricts = useMemo<string[]>(
    () => (knownBank ? getBranchDistrictsForBank(trimmedBank) : []),
    [knownBank, trimmedBank]
  );
  const districtCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of branchEntries) {
      if (entry.district) {
        counts.set(entry.district, (counts.get(entry.district) || 0) + 1);
      }
    }
    return counts;
  }, [branchEntries]);

  const trimmedBranch = branchName.trim();
  const knownBranch = useMemo(
    () => Boolean(trimmedBranch) && branchEntries.some((entry) => entry.name === trimmedBranch),
    [trimmedBranch, branchEntries]
  );
  const selectedRouting = useMemo(
    () => (knownBank && knownBranch ? findBranchRoutingNumber(trimmedBank, trimmedBranch) : null),
    [knownBank, knownBranch, trimmedBank, trimmedBranch]
  );

  const [customBankMode, setCustomBankMode] = useState<boolean>(
    () => Boolean(trimmedBank && !knownBank)
  );
  const [customBranchMode, setCustomBranchMode] = useState<boolean>(
    () => Boolean(trimmedBank && !knownBank) || Boolean(trimmedBranch && !knownBranch)
  );

  const [mounted, setMounted] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [branchOpen, setBranchOpen] = useState(false);
  const [bankQuery, setBankQuery] = useState('');
  const [branchQuery, setBranchQuery] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [bankCoords, setBankCoords] = useState<DropdownCoords | null>(null);
  const [branchCoords, setBranchCoords] = useState<DropdownCoords | null>(null);

  const bankTriggerRef = useRef<HTMLButtonElement | null>(null);
  const branchTriggerRef = useRef<HTMLButtonElement | null>(null);
  const bankDropdownRef = useRef<HTMLDivElement | null>(null);
  const branchDropdownRef = useRef<HTMLDivElement | null>(null);
  const bankSearchRef = useRef<HTMLInputElement | null>(null);
  const branchSearchRef = useRef<HTMLInputElement | null>(null);
  const bankModalTokenRef = useRef<symbol | null>(null);
  const branchModalTokenRef = useRef<symbol | null>(null);

  if (!bankModalTokenRef.current) {
    bankModalTokenRef.current = Symbol('BdBankSelect');
  }
  if (!branchModalTokenRef.current) {
    branchModalTokenRef.current = Symbol('BdBranchSelect');
  }

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (resetTrigger > 0) {
      setCustomBankMode(false);
      setCustomBranchMode(false);
      setBankOpen(false);
      setBranchOpen(false);
      setBankQuery('');
      setBranchQuery('');
      setSelectedDistrict('');
    }
  }, [resetTrigger]);

  // Keep synced if external value changes to a known bank/branch (e.g. async profile hydration)
  useEffect(() => {
    if (trimmedBank && knownBank) {
      setCustomBankMode(false);
      if (trimmedBranch && branchEntries.some((entry) => entry.name === trimmedBranch)) {
        setCustomBranchMode(false);
      } else if (trimmedBranch) {
        setCustomBranchMode(true);
      }
    } else if (trimmedBank && !knownBank) {
      setCustomBankMode(true);
      setCustomBranchMode(true);
    }
  }, [trimmedBank, trimmedBranch, knownBank, branchEntries]);

  const updateBankCoords = useCallback(() => {
    if (!bankTriggerRef.current || typeof window === 'undefined') return;
    setBankCoords(computePortalCoords(bankTriggerRef.current, 320));
  }, []);

  const updateBranchCoords = useCallback(() => {
    if (!branchTriggerRef.current || typeof window === 'undefined') return;
    setBranchCoords(computePortalCoords(branchTriggerRef.current, 330));
  }, []);

  useEffect(() => {
    if (!bankOpen || !bankModalTokenRef.current) return;
    const token = bankModalTokenRef.current;
    const unregister = registerTopModal(token);
    updateBankCoords();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !bankTriggerRef.current?.contains(target) &&
        !bankDropdownRef.current?.contains(target)
      ) {
        setBankOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token)) {
        e.stopPropagation();
        setBankOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', updateBankCoords);
    window.addEventListener('scroll', updateBankCoords, true);
    window.setTimeout(() => bankSearchRef.current?.focus(), 30);

    return () => {
      unregister();
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', updateBankCoords);
      window.removeEventListener('scroll', updateBankCoords, true);
    };
  }, [bankOpen, updateBankCoords]);

  useEffect(() => {
    if (!branchOpen || !branchModalTokenRef.current) return;
    const token = branchModalTokenRef.current;
    const unregister = registerTopModal(token);
    updateBranchCoords();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !branchTriggerRef.current?.contains(target) &&
        !branchDropdownRef.current?.contains(target)
      ) {
        setBranchOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token)) {
        e.stopPropagation();
        setBranchOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    window.addEventListener('resize', updateBranchCoords);
    window.addEventListener('scroll', updateBranchCoords, true);
    window.setTimeout(() => branchSearchRef.current?.focus(), 30);

    return () => {
      unregister();
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
      window.removeEventListener('resize', updateBranchCoords);
      window.removeEventListener('scroll', updateBranchCoords, true);
    };
  }, [branchOpen, updateBranchCoords]);

  const filteredBankGroups = useMemo(() => {
    const q = bankQuery.trim().toLowerCase();
    return BD_BANK_CATEGORY_ORDER.map((category) => {
      const banks = getBanksByCategory(category).filter((bank) =>
        q ? bank.name.toLowerCase().includes(q) : true
      );
      return { category, banks };
    }).filter((group) => group.banks.length > 0);
  }, [bankQuery]);

  const filteredBranches = useMemo(() => {
    const q = branchQuery.trim().toLowerCase();
    return branchEntries.filter((entry) => {
      if (selectedDistrict && entry.district !== selectedDistrict) {
        return false;
      }
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.district.toLowerCase().includes(q) ||
        entry.routingNumber.includes(q)
      );
    });
  }, [branchEntries, branchQuery, selectedDistrict]);

  const visibleBranches = useMemo(
    () => filteredBranches.slice(0, MAX_RENDERED_BRANCHES),
    [filteredBranches]
  );

  const baseControlClass = compact
    ? 'w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm rounded-lg border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 transition-colors'
    : 'w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 transition-colors';

  const normalControlClass = `${baseControlClass} border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600`;
  const invalidControlClass = `${baseControlClass} border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500`;

  const bankDisplayLabel = customBankMode
    ? t('otherBankOption')
    : knownBank
      ? trimmedBank
      : t('selectBank');

  const branchDisplayLabel = customBranchMode
    ? t('otherBranchOption')
    : knownBranch
      ? trimmedBranch
      : knownBank
        ? t('selectBranch')
        : t('selectBankFirst');

  const bankHasBn = containsBanglaScript(bankName);
  const branchHasBn = containsBanglaScript(branchName);

  function selectKnownBank(nextBank: string) {
    setCustomBankMode(false);
    setCustomBranchMode(false);
    setBankOpen(false);
    setBankQuery('');
    setBranchQuery('');
    setSelectedDistrict('');
    if (nextBank !== trimmedBank) {
      onBankNameChange(nextBank);
      onBranchNameChange('');
    }
  }

  function enableCustomBank() {
    setCustomBankMode(true);
    setCustomBranchMode(true);
    setBankOpen(false);
    setBankQuery('');
    setSelectedDistrict('');
    onBankNameChange('');
    onBranchNameChange('');
  }

  function selectKnownBranch(nextBranch: string) {
    setCustomBranchMode(false);
    setBranchOpen(false);
    setBranchQuery('');
    onBranchNameChange(nextBranch);
  }

  function enableCustomBranch() {
    setCustomBranchMode(true);
    setBranchOpen(false);
    setBranchQuery('');
    onBranchNameChange('');
  }

  return (
    <>
      <div>
        <label
          htmlFor={`${idPrefix}-bank-name`}
          className={`block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 ${
            compact ? 'mb-1' : 'mb-1.5'
          }`}
        >
          {t('bankNameLabel')} {required && <span className="text-red-500">*</span>}
        </label>
        <div className="space-y-2">
          <div className="relative">
            <button
              ref={bankTriggerRef}
              id={`${idPrefix}-bank-name`}
              type="button"
              aria-haspopup="listbox"
              aria-expanded={bankOpen}
              onClick={() => {
                setBranchOpen(false);
                setBankOpen((prev) => !prev);
                setBankQuery('');
              }}
              className={`${normalControlClass} text-left flex items-center justify-between gap-2 cursor-pointer ${
                knownBank || customBankMode
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <span className="truncate">{bankDisplayLabel}</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  bankOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
            {!customBankMode && (
              <input
                tabIndex={-1}
                aria-hidden="true"
                required={required}
                value={knownBank ? trimmedBank : ''}
                onChange={() => {}}
                onInvalid={(e) => {
                  e.preventDefault();
                  bankTriggerRef.current?.focus();
                  setBankOpen(true);
                }}
                className="opacity-0 absolute inset-x-0 bottom-0 h-px w-full pointer-events-none"
              />
            )}
          </div>

          {customBankMode && (
            <div>
              <input
                id={`${idPrefix}-bank-name-custom`}
                type="text"
                required={required}
                value={bankName}
                onChange={(e) => onBankNameChange(e.target.value)}
                placeholder={t('customBankPh')}
                className={bankHasBn ? invalidControlClass : normalControlClass}
              />
              {bankHasBn && (
                <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {t('errEnglishOnlyHint')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-branch-name`}
          className={`block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 ${
            compact ? 'mb-1' : 'mb-1.5'
          }`}
        >
          {t('branchNameLabel')} {required && <span className="text-red-500">*</span>}
        </label>

        {customBankMode ? (
          <div>
            <input
              id={`${idPrefix}-branch-name`}
              type="text"
              required={required}
              value={branchName}
              onChange={(e) => onBranchNameChange(e.target.value)}
              placeholder={t('customBranchPh')}
              className={branchHasBn ? invalidControlClass : normalControlClass}
            />
            {branchHasBn && (
              <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {t('errEnglishOnlyHint')}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="relative">
              <button
                ref={branchTriggerRef}
                id={`${idPrefix}-branch-name`}
                type="button"
                disabled={!knownBank}
                aria-haspopup="listbox"
                aria-expanded={branchOpen}
                onClick={() => {
                  if (!knownBank) return;
                  setBankOpen(false);
                  setBranchOpen((prev) => !prev);
                  setBranchQuery('');
                }}
                className={`${normalControlClass} text-left flex items-center justify-between gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
                  knownBranch || customBranchMode
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <span className="truncate">{branchDisplayLabel}</span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                    branchOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
              {!customBranchMode && (
                <input
                  tabIndex={-1}
                  aria-hidden="true"
                  required={required && knownBank}
                  value={knownBranch ? trimmedBranch : ''}
                  onChange={() => {}}
                  onInvalid={(e) => {
                    e.preventDefault();
                    branchTriggerRef.current?.focus();
                    if (knownBank) setBranchOpen(true);
                  }}
                  className="opacity-0 absolute inset-x-0 bottom-0 h-px w-full pointer-events-none"
                />
              )}
            </div>

            {selectedRouting && !customBranchMode && (
              <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                {t('routingNoHint', { routing: selectedRouting })}
              </p>
            )}
            {knownBank && !knownBranch && !customBranchMode && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('branchCountBadge', { count: branchEntries.length })}
              </p>
            )}

            {customBranchMode && (
              <div>
                <input
                  id={`${idPrefix}-branch-name-custom`}
                  type="text"
                  required={required}
                  value={branchName}
                  onChange={(e) => onBranchNameChange(e.target.value)}
                  placeholder={t('customBranchPh')}
                  className={branchHasBn ? invalidControlClass : normalControlClass}
                />
                {branchHasBn && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {t('errEnglishOnlyHint')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {bankOpen && bankCoords && (
              <motion.div
                ref={bankDropdownRef}
                initial={{ opacity: 0, y: bankCoords.bottom !== undefined ? 4 : -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: bankCoords.bottom !== undefined ? 4 : -4, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                style={{
                  position: 'fixed',
                  left: bankCoords.left,
                  width: bankCoords.width,
                  ...(bankCoords.top !== undefined ? { top: bankCoords.top } : {}),
                  ...(bankCoords.bottom !== undefined ? { bottom: bankCoords.bottom } : {}),
                }}
                className="z-[65] rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl shadow-[0_16px_40px_-14px_rgba(15,23,42,0.22)] overflow-hidden"
              >
                <div className="p-2 border-b border-slate-100 dark:border-slate-800 relative">
                  <Search
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 absolute left-4.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    ref={bankSearchRef}
                    type="text"
                    value={bankQuery}
                    onChange={(e) => setBankQuery(e.target.value)}
                    placeholder={t('searchBankPh')}
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>

                <div
                  role="listbox"
                  style={{ maxHeight: bankCoords.maxListHeight }}
                  className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 text-xs"
                >
                  {filteredBankGroups.length === 0 ? (
                    <div className="px-3 py-4 text-center text-slate-500 dark:text-slate-400">
                      {t('noBankMatch', { query: bankQuery })}
                    </div>
                  ) : (
                    filteredBankGroups.map((group) => (
                      <div key={group.category}>
                        <div className="sticky top-0 z-10 px-3 py-1.5 bg-slate-100/95 dark:bg-slate-900/95 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b border-slate-200/70 dark:border-slate-800">
                          {t(CATEGORY_TRANSLATION_KEY[group.category])}
                        </div>
                        {group.banks.map((bank) => {
                          const selected = !customBankMode && bank.name === trimmedBank;
                          return (
                            <button
                              key={bank.name}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              onClick={() => selectKnownBank(bank.name)}
                              className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-300 font-semibold'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900'
                              }`}
                            >
                              <span className="truncate">{bank.name}</span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                  {bank.branches.length}
                                </span>
                                {selected && (
                                  <Check
                                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                    aria-hidden="true"
                                  />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>

                <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
                  <button
                    type="button"
                    onClick={enableCustomBank}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <PenLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('otherBankOption')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {mounted &&
        createPortal(
          <AnimatePresence>
            {branchOpen && branchCoords && knownBank && (
              <motion.div
                ref={branchDropdownRef}
                initial={{
                  opacity: 0,
                  y: branchCoords.bottom !== undefined ? 4 : -4,
                  scale: 0.98,
                }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: branchCoords.bottom !== undefined ? 4 : -4,
                  scale: 0.98,
                }}
                transition={{ duration: 0.15 }}
                style={{
                  position: 'fixed',
                  left: branchCoords.left,
                  width: branchCoords.width,
                  ...(branchCoords.top !== undefined ? { top: branchCoords.top } : {}),
                  ...(branchCoords.bottom !== undefined ? { bottom: branchCoords.bottom } : {}),
                }}
                className="z-[65] rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl shadow-[0_16px_40px_-14px_rgba(15,23,42,0.22)] overflow-hidden"
              >
                <div className="p-2 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      ref={branchSearchRef}
                      type="text"
                      value={branchQuery}
                      onChange={(e) => setBranchQuery(e.target.value)}
                      placeholder={t('searchBranchPh')}
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>

                  {branchDistricts.length > 1 && (
                    <div className="relative">
                      <MapPin
                        className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <select
                        value={selectedDistrict}
                        onChange={(e) => setSelectedDistrict(e.target.value)}
                        aria-label={t('district')}
                        className="w-full pl-7 pr-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                      >
                        <option value="">
                          {t('allDistrictsFilter', { count: branchEntries.length })}
                        </option>
                        {branchDistricts.map((dist) => (
                          <option key={dist} value={dist}>
                            {dist} ({districtCounts.get(dist) || 0})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {filteredBranches.length > MAX_RENDERED_BRANCHES && (
                  <div className="px-3 py-1 bg-amber-50/80 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/50 text-[10.5px] text-amber-800 dark:text-amber-300">
                    {t('showingBranchesCount', {
                      shown: visibleBranches.length,
                      total: filteredBranches.length,
                    })}
                  </div>
                )}

                <ul
                  role="listbox"
                  style={{ maxHeight: branchCoords.maxListHeight }}
                  className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70 text-xs"
                >
                  {visibleBranches.length === 0 ? (
                    <li className="px-3 py-4 text-slate-500 dark:text-slate-400 text-center">
                      {t('noBranchMatch', { query: branchQuery || selectedDistrict })}
                    </li>
                  ) : (
                    visibleBranches.map((branch) => {
                      const selected = !customBranchMode && branch.name === trimmedBranch;
                      return (
                        <li key={`${branch.name}-${branch.routingNumber}`}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => selectKnownBranch(branch.name)}
                            className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              selected
                                ? 'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-800 dark:text-emerald-300 font-semibold'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-900'
                            }`}
                          >
                            <span className="truncate">{branch.name}</span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {branch.routingNumber && (
                                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                                  {branch.routingNumber}
                                </span>
                              )}
                              {selected && (
                                <Check
                                  className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                  aria-hidden="true"
                                />
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>

                <div className="p-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60">
                  <button
                    type="button"
                    onClick={enableCustomBranch}
                    className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <PenLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('otherBranchOption')}</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
