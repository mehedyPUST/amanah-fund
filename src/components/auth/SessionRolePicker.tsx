'use client';

import { useTranslations } from 'next-intl';
import {
  Building2,
  Calculator,
  CheckCircle2,
  Scale,
  ShieldCheck,
  User,
} from 'lucide-react';
import { translateRoleLabel } from '../../i18n/messages.ts';
import type { SessionRole } from '../../types/cooperative.ts';
import { resolveAvailableSessionRoles, sanitizeSessionRoleArray } from '../../utils/roles.ts';
import { useCoopSession } from '../layout/AppProviders.tsx';

function RoleIcon({ role, className = 'w-4 h-4' }: { role: SessionRole; className?: string }) {
  switch (role) {
    case 'admin':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'shura_member':
      return <Scale className={className} aria-hidden="true" />;
    case 'accounts_committee':
      return <Calculator className={className} aria-hidden="true" />;
    case 'bank_holder':
      return <Building2 className={className} aria-hidden="true" />;
    case 'member':
    default:
      return <User className={className} aria-hidden="true" />;
  }
}

const ROLE_ICON_TONE: Record<SessionRole, string> = {
  admin:
    'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-700/50',
  shura_member:
    'bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300 border-amber-200/80 dark:border-amber-700/50',
  accounts_committee:
    'bg-teal-500/12 text-teal-700 dark:bg-teal-400/15 dark:text-teal-300 border-teal-200/80 dark:border-teal-700/50',
  bank_holder:
    'bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-700/50',
  member:
    'bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300 border-sky-200/80 dark:border-sky-700/50',
};

function normalizeRoleList(selectedRole: SessionRole, roles?: SessionRole[]): SessionRole[] {
  const sanitized = sanitizeSessionRoleArray(roles);
  if (sanitized.length > 0) {
    return sanitized.includes(selectedRole)
      ? sanitized
      : sanitizeSessionRoleArray([...sanitized, selectedRole]);
  }
  return resolveAvailableSessionRoles({ role: selectedRole === 'admin' ? 'admin' : 'member', availableSessionRoles: [selectedRole] });
}

export function SessionRolePicker({
  roles,
  selectedRole,
  onSelect,
  disabled = false,
}: {
  roles: SessionRole[];
  selectedRole: SessionRole;
  onSelect: (role: SessionRole) => void;
  disabled?: boolean;
}) {
  const { locale } = useCoopSession();
  const tAuth = useTranslations('Auth');
  const normalized = normalizeRoleList(selectedRole, roles);

  return (
    <div className="space-y-2.5 text-left">
      <div className="space-y-0.5">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-emerald-700 dark:text-emerald-400">
          {tAuth('selectSessionRoleTitle')}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {tAuth('selectSessionRoleHint')}
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label={tAuth('selectSessionRoleTitle')}
        className="grid grid-cols-1 gap-2"
      >
        {normalized.map((roleOption) => {
          const isSelected = selectedRole === roleOption;
          return (
            <button
              key={roleOption}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => onSelect(roleOption)}
              className={`w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-3 transition-all duration-150 cursor-pointer disabled:opacity-60 ${
                isSelected
                  ? 'border-emerald-500/80 dark:border-[#00ED64]/65 bg-emerald-50/75 dark:bg-[#00684A]/25 ring-2 ring-emerald-500/20 dark:ring-[#00ED64]/20 shadow-xs'
                  : 'border-slate-200/90 dark:border-[#163948] bg-slate-50/70 dark:bg-[#00151F]/70 hover:border-emerald-300/80 dark:hover:border-emerald-700/60 hover:bg-white dark:hover:bg-[#02232D]'
              }`}
            >
              <span
                className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${ROLE_ICON_TONE[roleOption]}`}
              >
                <RoleIcon role={roleOption} className="w-4 h-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-semibold text-slate-900 dark:text-white leading-snug">
                  {translateRoleLabel(roleOption, locale)}
                </span>
                <span className="block text-xs text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
                  {tAuth(`roleDescriptions.${roleOption}`)}
                </span>
              </span>
              <span className="shrink-0 flex items-center justify-center w-5 h-5">
                {isSelected ? (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-[#00ED64]"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-600"
                    aria-hidden="true"
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
