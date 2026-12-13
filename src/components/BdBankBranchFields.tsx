'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  BD_BANK_CATEGORY_ORDER,
  getBanksByCategory,
  getBranchesForBank,
  isKnownBdBank,
  type BdBankCategory,
} from '../utils/bdBanks.ts';
import { containsBanglaScript } from '../utils/inputLanguage.ts';

const OTHER_BANK_VALUE = '__OTHER__';
const OTHER_BRANCH_VALUE = '__OTHER__';

const CATEGORY_TRANSLATION_KEY: Record<BdBankCategory, string> = {
  islamic: 'bankCategoryIslamic',
  state_owned: 'bankCategoryStateOwned',
  private_commercial: 'bankCategoryPrivateCommercial',
  specialized: 'bankCategorySpecialized',
  foreign: 'bankCategoryForeign',
};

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
  const availableBranches = knownBank ? getBranchesForBank(trimmedBank) : [];
  const trimmedBranch = branchName.trim();
  const knownBranch = Boolean(trimmedBranch) && availableBranches.includes(trimmedBranch);

  const [customBankMode, setCustomBankMode] = useState<boolean>(
    () => Boolean(trimmedBank && !knownBank)
  );
  const [customBranchMode, setCustomBranchMode] = useState<boolean>(
    () => Boolean(trimmedBank && !knownBank) || Boolean(trimmedBranch && !knownBranch)
  );

  useEffect(() => {
    if (resetTrigger > 0) {
      setCustomBankMode(false);
      setCustomBranchMode(false);
    }
  }, [resetTrigger]);

  // Keep synced if external value changes to a known bank/branch (e.g. async profile hydration)
  useEffect(() => {
    if (trimmedBank && knownBank) {
      setCustomBankMode(false);
      if (trimmedBranch && availableBranches.includes(trimmedBranch)) {
        setCustomBranchMode(false);
      } else if (trimmedBranch && !availableBranches.includes(trimmedBranch)) {
        setCustomBranchMode(true);
      }
    } else if (trimmedBank && !knownBank) {
      setCustomBankMode(true);
      setCustomBranchMode(true);
    }
  }, [trimmedBank, trimmedBranch, knownBank, availableBranches]);

  const baseControlClass = compact
    ? 'w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-sm rounded-lg border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 transition-colors'
    : 'w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 transition-colors';

  const normalControlClass = `${baseControlClass} border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600`;
  const invalidControlClass = `${baseControlClass} border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500`;

  const bankSelectValue = customBankMode
    ? OTHER_BANK_VALUE
    : knownBank
      ? trimmedBank
      : '';

  const branchSelectValue = customBranchMode
    ? OTHER_BRANCH_VALUE
    : knownBranch
      ? trimmedBranch
      : '';

  const bankHasBn = containsBanglaScript(bankName);
  const branchHasBn = containsBanglaScript(branchName);

  function handleBankSelectChange(nextValue: string) {
    if (nextValue === OTHER_BANK_VALUE) {
      setCustomBankMode(true);
      setCustomBranchMode(true);
      onBankNameChange('');
      onBranchNameChange('');
      return;
    }

    setCustomBankMode(false);
    setCustomBranchMode(false);
    onBankNameChange(nextValue);
    onBranchNameChange('');
  }

  function handleBranchSelectChange(nextValue: string) {
    if (nextValue === OTHER_BRANCH_VALUE) {
      setCustomBranchMode(true);
      onBranchNameChange('');
      return;
    }

    setCustomBranchMode(false);
    onBranchNameChange(nextValue);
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
          <select
            id={`${idPrefix}-bank-name`}
            required={required && !customBankMode}
            value={bankSelectValue}
            onChange={(e) => handleBankSelectChange(e.target.value)}
            className={normalControlClass}
          >
            <option value="">{t('selectBank')}</option>
            {BD_BANK_CATEGORY_ORDER.map((category) => {
              const banks = getBanksByCategory(category);
              if (banks.length === 0) return null;
              return (
                <optgroup key={category} label={t(CATEGORY_TRANSLATION_KEY[category])}>
                  {banks.map((bank) => (
                    <option key={bank.name} value={bank.name}>
                      {bank.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
            <option value={OTHER_BANK_VALUE}>{t('otherBankOption')}</option>
          </select>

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
          <div className="space-y-2">
            <select
              id={`${idPrefix}-branch-name`}
              required={required && !customBranchMode}
              disabled={!knownBank}
              value={branchSelectValue}
              onChange={(e) => handleBranchSelectChange(e.target.value)}
              className={`${normalControlClass} disabled:opacity-60 disabled:cursor-not-allowed`}
            >
              <option value="">
                {knownBank ? t('selectBranch') : t('selectBankFirst')}
              </option>
              {availableBranches.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
              {knownBank && (
                <option value={OTHER_BRANCH_VALUE}>{t('otherBranchOption')}</option>
              )}
            </select>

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
    </>
  );
}
