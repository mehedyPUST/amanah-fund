'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  CheckCircle2,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  ShieldAlert,
  User as UserIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import Skeleton from 'react-loading-skeleton';
import { translateRoleLabel } from '../i18n/messages.ts';
import type {
  ActiveMemberDirectoryItem,
  FundConfig,
  MemberKycDossier,
  PublicUser,
  UserRole,
} from '../types/coop.ts';
import { api } from '../utils/api.ts';
import { downloadMembershipApplicationPdf } from '../utils/applicationFormPdf.ts';
import { formatMoney, formatShortDate } from '../utils/format.ts';
import { toSafeHref } from '../utils/safeUrl.ts';
import { ActionModal } from './ActionModal.tsx';
import { useCoopSession } from './AppProviders.tsx';
import { MemberAgreementPaperPreview } from './MemberAgreementPaperPreview.tsx';

interface ActiveMembersViewProps {
  user: PublicUser | null;
  config: FundConfig | null;
  onViewMemberProfile?: (userId: string) => void;
}

export function ActiveMembersView({
  user,
  config,
  onViewMemberProfile,
}: ActiveMembersViewProps) {
  const { locale } = useCoopSession();
  const t = useTranslations('Members');
  const tCommon = useTranslations('Common');
  const ccy = config?.currency || 'BDT';

  const [members, setMembers] = useState<ActiveMemberDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const [loadingKycMemberId, setLoadingKycMemberId] = useState<string | null>(null);
  const [kycPreview, setKycPreview] = useState<MemberKycDossier | null>(null);
  const [downloadingKycPdf, setDownloadingKycPdf] = useState(false);

  const getMembershipDuration = useCallback(
    (joinedAtIso: string): { label: string; monthsTotal: number } => {
      const joined = new Date(joinedAtIso);
      if (Number.isNaN(joined.getTime())) {
        return { label: t('newMember'), monthsTotal: 0 };
      }
      const now = new Date();
      const diffMs = Math.max(0, now.getTime() - joined.getTime());
      const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      let totalMonths =
        (now.getUTCFullYear() - joined.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - joined.getUTCMonth());
      if (now.getUTCDate() < joined.getUTCDate()) {
        totalMonths -= 1;
      }
      totalMonths = Math.max(0, totalMonths);

      if (totalDays < 1) return { label: t('joinedToday'), monthsTotal: 0 };
      if (totalDays < 30) {
        return {
          label: t('daysCount', {
            count: totalDays,
            unit: totalDays === 1 ? t('daySingular') : t('dayPlural'),
          }),
          monthsTotal: 0,
        };
      }
      const years = Math.floor(totalMonths / 12);
      const remMonths = totalMonths % 12;
      if (years > 0 && remMonths > 0) {
        return {
          label: t('yrMo', {
            years,
            yearUnit: years === 1 ? t('yrSingular') : t('yrPlural'),
            months: remMonths,
            monthUnit: remMonths === 1 ? t('moSingular') : t('moPlural'),
          }),
          monthsTotal: totalMonths,
        };
      }
      if (years > 0) {
        return {
          label: t('yrOnly', {
            years,
            yearUnit: years === 1 ? t('yrSingular') : t('yrPlural'),
          }),
          monthsTotal: totalMonths,
        };
      }
      return {
        label: t('moOnly', {
          months: Math.max(1, totalMonths),
          monthUnit: totalMonths === 1 ? t('moSingular') : t('moPlural'),
        }),
        monthsTotal: Math.max(1, totalMonths),
      };
    },
    [t]
  );

  const hasUser = Boolean(user);
  const tRef = useRef(t);
  tRef.current = t;

  const loadDirectory = useCallback(async () => {
    if (!hasUser) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.getActiveMembers();
      setMembers(res.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : tRef.current('loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [hasUser]);

  useEffect(() => {
    void loadDirectory();
    const handleGlobalRefresh = () => {
      void loadDirectory();
    };
    window.addEventListener('amanah:refresh', handleGlobalRefresh);
    return () => {
      window.removeEventListener('amanah:refresh', handleGlobalRefresh);
    };
  }, [loadDirectory]);

  const handleOpenKycPreview = useCallback(async (memberId: string) => {
    setLoadingKycMemberId(memberId);
    setError(null);
    try {
      const res = await api.getMemberKyc(memberId);
      setKycPreview(res.kyc);
    } catch (err) {
      setError(err instanceof Error ? err.message : tRef.current('kycLoadFailed'));
    } finally {
      setLoadingKycMemberId(null);
    }
  }, []);

  const handleDownloadKycPdf = useCallback(async () => {
    if (!kycPreview?.registrationDetails || downloadingKycPdf) return;
    setDownloadingKycPdf(true);
    try {
      await downloadMembershipApplicationPdf({
        applicantName: kycPreview.applicantName,
        email: kycPreview.email,
        memberCode: kycPreview.memberCode,
        status: kycPreview.status,
        submittedAt: kycPreview.submittedAt,
        fundName: kycPreview.fundName || 'Amanah Cooperative',
        registrationDetails: kycPreview.registrationDetails,
        locale,
      });
    } finally {
      setDownloadingKycPdf(false);
    }
  }, [kycPreview, downloadingKycPdf, locale]);

  const enriched = useMemo(() => {
    return members.map((m) => {
      const duration = getMembershipDuration(m.joinedAt);
      return { ...m, duration };
    });
  }, [members, getMembershipDuration]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.mobile.toLowerCase().includes(q) ||
        (m.occupation || '').toLowerCase().includes(q) ||
        (m.companyOrganization || '').toLowerCase().includes(q) ||
        (m.presentDistrict || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, search, roleFilter]);

  if (!user) {
    return (
      <section className="bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl border border-slate-200/85 dark:border-slate-800/85 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-6 sm:p-8 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t('authRequiredTitle')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t('authRequiredDesc')}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
      className="space-y-6"
    >
      {/* Search & Role Filter Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 sm:max-w-xs">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label={t('searchAria')}
              className="pl-8 pr-3 py-2 min-h-[44px] sm:min-h-0 text-sm sm:text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 w-full focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 shadow-xs transition-colors"
            />
          </div>

          {/* Role Filter Tabs */}
          <div className="flex flex-nowrap overflow-x-auto no-scrollbar items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/75 dark:border-slate-700/75 rounded-xl w-full sm:w-fit">
            {(
              [
                { id: 'all', label: t('tabAllRoles') },
                { id: 'admin', label: t('tabAdmins') },
                { id: 'manager', label: t('tabManagers') },
                { id: 'member', label: t('tabMembers') },
              ] as const
            ).map((tab) => {
              const active = roleFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoleFilter(tab.id)}
                  className={`relative px-3 py-1.5 min-h-[38px] sm:min-h-0 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="active-members-role-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white dark:bg-slate-900 shadow-xs ring-1 ring-emerald-500/20"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300"
          >
            {error}
          </div>
        )}
      </div>

      {/* Member Directory Table / Empty / Loading States */}
      {loading ? (
        <section className="bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl border border-slate-200/85 dark:border-slate-800/85 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-4 sm:p-6 space-y-3 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="grid grid-cols-12 gap-4 items-center py-2">
              <div className="col-span-4 flex items-center gap-3">
                <Skeleton width={40} height={40} borderRadius={8} />
                <div className="flex-1 space-y-1">
                  <Skeleton width="70%" height={14} />
                  <Skeleton width="45%" height={12} />
                </div>
              </div>
              <div className="col-span-4">
                <Skeleton height={16} />
              </div>
              <div className="col-span-2">
                <Skeleton height={16} />
              </div>
              <div className="col-span-2">
                <Skeleton height={16} />
              </div>
            </div>
          ))}
        </section>
      ) : filteredMembers.length === 0 ? (
        <section className="bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl border border-slate-200/85 dark:border-slate-800/85 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl p-8 text-center space-y-2 shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t('emptyTitle')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('emptyDesc')}
          </p>
          {(search || roleFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setRoleFilter('all');
              }}
              className="mt-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            >
              {tCommon('resetFilters')}
            </button>
          )}
        </section>
      ) : (
        <section className="bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl border border-slate-200/75 dark:border-slate-800/75 ring-1 ring-inset ring-white/75 dark:ring-white/5 rounded-2xl overflow-hidden shadow-[0_6px_28px_-14px_rgba(15,23,42,0.09)] dark:shadow-[0_10px_30px_-14px_rgba(0,0,0,0.45)]">
          {/* Mobile Directory Tap Cards (< lg) */}
          <div className="lg:hidden divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {filteredMembers.map((m) => {
              const photoBroken = brokenPhotos[m.id];
              const isKycLoading = loadingKycMemberId === m.id;
              return (
                <div
                  key={m.id}
                  className="p-3.5 space-y-3 odd:bg-white/85 even:bg-slate-50/75 dark:odd:bg-slate-900/35 dark:even:bg-slate-800/45 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {m.photoUrl && !photoBroken ? (
                        <img
                          src={m.photoUrl}
                          alt={m.name}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenPhotos((prev) => ({ ...prev, [m.id]: true }))
                          }
                          className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {m.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{m.name}</span>
                          {m.id === user.id && (
                            <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                              {t('youBadge')}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono">{m.memberCode}</span>
                          <span aria-hidden="true">·</span>
                          <span>{translateRoleLabel(m.role, locale)}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            <span>{t('verifiedBadge')}</span>
                          </span>
                        </div>
                        {(m.occupation || m.companyOrganization) && (
                          <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                            {[m.occupation, m.companyOrganization].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400 text-sm">
                        {formatMoney(m.totalContributed, ccy)}
                      </div>
                      <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {t('depositsCount', {
                          count: m.approvedContributionsCount,
                          label: m.approvedContributionsCount === 1 ? t('depositSingular') : t('depositPlural'),
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="pt-1 grid grid-cols-1 gap-1.5 text-xs">
                    <a
                      href={toSafeHref(`mailto:${m.email}`, { allowMailtoTel: true })}
                      className="flex items-center gap-2 text-slate-800 dark:text-slate-200 font-mono truncate hover:underline"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{m.email}</span>
                    </a>
                    <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-400">
                      <a
                        href={toSafeHref(`tel:${m.mobile}`, { allowMailtoTel: true })}
                        className="flex items-center gap-2 font-mono tabular-nums hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        <span>{m.mobile}</span>
                      </a>
                      <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {m.duration.label} · {formatShortDate(m.joinedAt)}
                      </span>
                    </div>
                    {m.presentDistrict && (
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <MapPin
                          className="w-3.5 h-3.5 text-slate-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{m.presentDistrict}</span>
                      </div>
                    )}
                  </div>

                  <div
                    className={`grid gap-2 ${
                      onViewMemberProfile ? 'grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {onViewMemberProfile && (
                      <button
                        type="button"
                        onClick={() => onViewMemberProfile(m.id)}
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 hover:border-teal-300 dark:hover:border-teal-700 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{t('viewMemberProfile')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isKycLoading}
                      onClick={() => void handleOpenKycPreview(m.id)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/75 dark:bg-emerald-950/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 hover:border-emerald-300 dark:hover:border-emerald-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      {isKycLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{t('viewKyc')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-800/70 bg-slate-50/90 dark:bg-slate-950/75 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 border-r border-slate-200/60 dark:border-slate-800/60">
                    {t('colVerifiedMember')}
                  </th>
                  <th className="py-3 px-4 border-r border-slate-200/60 dark:border-slate-800/60">
                    {t('colContactDetails')}
                  </th>
                  <th className="py-3 px-4 border-r border-slate-200/60 dark:border-slate-800/60">
                    {t('colMembershipDuration')}
                  </th>
                  <th className="py-3 px-4 text-right border-r border-slate-200/60 dark:border-slate-800/60">
                    {t('colTotalContributed')}
                  </th>
                  {onViewMemberProfile && (
                    <th className="py-3 px-4 text-right border-r border-slate-200/60 dark:border-slate-800/60">
                      {t('colProfile')}
                    </th>
                  )}
                  <th className="py-3 px-4 text-right">{t('colKyc')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((m) => {
                  const photoBroken = brokenPhotos[m.id];
                  const isKycLoading = loadingKycMemberId === m.id;
                  return (
                    <tr
                      key={m.id}
                      className="border-b last:border-b-0 border-slate-200/60 dark:border-slate-800/60 odd:bg-white/90 even:bg-slate-50/65 dark:odd:bg-slate-900/35 dark:even:bg-slate-800/45 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/30 transition-colors"
                    >
                      <td className="py-3.5 px-4 align-top border-r border-slate-200/60 dark:border-slate-800/60">
                        <div className="flex items-start gap-3">
                          {m.photoUrl && !photoBroken ? (
                            <img
                              src={m.photoUrl}
                              alt={m.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenPhotos((prev) => ({ ...prev, [m.id]: true }))
                              }
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {m.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{m.name}</span>
                              {m.id === user.id && (
                                <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                                  {t('youBadge')}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-mono">{m.memberCode}</span>
                              <span aria-hidden="true">·</span>
                              <span>{translateRoleLabel(m.role, locale)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                <span>{t('verifiedBadge')}</span>
                              </span>
                            </div>
                            {(m.occupation || m.companyOrganization) && (
                              <div className="text-xs text-slate-600 dark:text-slate-300">
                                {[m.occupation, m.companyOrganization].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top space-y-1 border-r border-slate-200/60 dark:border-slate-800/60">
                        <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-mono">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                          <a
                            href={toSafeHref(`mailto:${m.email}`, { allowMailtoTel: true })}
                            className="hover:underline"
                          >
                            {m.email}
                          </a>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                          <Phone className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                          <span>{m.mobile}</span>
                        </div>
                        {m.presentDistrict && (
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <MapPin
                              className="w-3 h-3 text-slate-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span>{m.presentDistrict}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-top whitespace-nowrap border-r border-slate-200/60 dark:border-slate-800/60">
                        <div className="font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
                          {m.duration.label}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {t('sinceDate', { date: formatShortDate(m.joinedAt) })}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap border-r border-slate-200/60 dark:border-slate-800/60">
                        <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white text-sm">
                          {formatMoney(m.totalContributed, ccy)}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {t('depositsCount', {
                            count: m.approvedContributionsCount,
                            label: m.approvedContributionsCount === 1 ? t('depositSingular') : t('depositPlural'),
                          })}
                        </div>
                      </td>

                      {onViewMemberProfile && (
                        <td className="py-3.5 px-4 align-top text-right whitespace-nowrap border-r border-slate-200/60 dark:border-slate-800/60">
                          <button
                            type="button"
                            onClick={() => onViewMemberProfile(m.id)}
                            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/30 hover:border-teal-300 dark:hover:border-teal-700 inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <UserIcon className="w-3 h-3" aria-hidden="true" />
                            <span>{t('viewProfile')}</span>
                          </button>
                        </td>
                      )}

                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isKycLoading}
                          onClick={() => void handleOpenKycPreview(m.id)}
                          className="px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/40 hover:border-emerald-300 dark:hover:border-emerald-700 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
                        >
                          {isKycLoading ? (
                            <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <FileText className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{t('viewKyc')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ActionModal
        open={Boolean(kycPreview)}
        mode="notice"
        tone="slate"
        maxWidthClass="max-w-4xl"
        title={kycPreview ? t('kycPreviewTitle', { name: kycPreview.applicantName }) : ''}
        description={t('kycPreviewDesc')}
        customContent={
          kycPreview ? (
            kycPreview.registrationDetails ? (
              <MemberAgreementPaperPreview
                applicantName={kycPreview.applicantName}
                email={kycPreview.email}
                memberCode={kycPreview.memberCode}
                status={kycPreview.status}
                submittedAt={kycPreview.submittedAt}
                fundName={kycPreview.fundName || 'Amanah Cooperative'}
                registrationDetails={kycPreview.registrationDetails}
                footerRightText={t('a4FormatFooter')}
              />
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 p-6 text-center space-y-1.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {t('kycUnavailableTitle')}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {t('kycUnavailableDesc')}
                </p>
              </div>
            )
          ) : undefined
        }
        secondaryAction={
          kycPreview?.registrationDetails
            ? {
                label: t('downloadKycPdf'),
                loading: downloadingKycPdf,
                onClick: () => {
                  void handleDownloadKycPdf();
                },
              }
            : undefined
        }
        confirmLabel={tCommon('close')}
        onClose={() => setKycPreview(null)}
      />
    </motion.div>
  );
}
