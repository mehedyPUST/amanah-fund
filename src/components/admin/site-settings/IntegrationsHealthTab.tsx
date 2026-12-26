'use client';

import Skeleton from 'react-loading-skeleton';
import { Database, HardDrive, Lock, Mail, RefreshCw, Server } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FundConfig } from '../../../types/cooperative.ts';
import type { api } from '../../../utils/api.ts';
import type { WorkspaceSessionInfo } from '../../../utils/googleWorkspace.ts';
import { GoogleSheetSyncCard } from '../GoogleSheetSyncCard.tsx';
import { settingsGlassCardBase } from './types.ts';

export type AdminSystemStatusData = Awaited<ReturnType<typeof api.getAdminSystemStatus>>;

interface IntegrationsHealthTabProps {
  config: FundConfig | null;
  systemStatus: AdminSystemStatusData | null;
  loadingStatus: boolean;
  syncingMedia: boolean;
  workspace: WorkspaceSessionInfo;
  connectingGoogle: boolean;
  onRefreshStatus: () => void;
  onSyncMedia: () => void;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

export function IntegrationsHealthTab({
  config,
  systemStatus,
  loadingStatus,
  syncingMedia,
  workspace,
  connectingGoogle,
  onRefreshStatus,
  onSyncMedia,
  onConnectGoogle,
  onDisconnectGoogle,
  onRefreshAll,
}: IntegrationsHealthTabProps) {
  const t = useTranslations('Admin.siteSettings');

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Strip */}
      <section className={`${settingsGlassCardBase} amanah-card-violet p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-violet-100/90 dark:bg-violet-950/60 border border-violet-200/80 dark:border-violet-800/70 flex items-center justify-center shrink-0 mt-0.5">
            <Server className="w-4 h-4 text-violet-700 dark:text-violet-400" aria-hidden="true" />
          </span>
          <div className="space-y-0.5 min-w-0">
            <h3 className="text-[15px] sm:text-base font-bold text-slate-900 dark:text-white">
              {t('integrationsTitle')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{t('integrationsDesc')}</p>
          </div>
        </div>
        <button
          type="button"
          disabled={loadingStatus}
          onClick={onRefreshStatus}
          className="self-start sm:self-auto min-h-[40px] sm:min-h-[38px] px-4 py-2 rounded-xl border border-violet-200/90 dark:border-violet-800/70 bg-white/90 dark:bg-[#001A24] hover:bg-white dark:hover:bg-[#082B39] text-xs font-semibold text-violet-800 dark:text-violet-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors shadow-2xs"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>{t('refreshStatus')}</span>
        </button>
      </section>

      {/* 4 Tinted Diagnostic Cards */}
      {!systemStatus ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className={`${settingsGlassCardBase} amanah-card-slate p-5`}>
              <Skeleton height={86} borderRadius={12} />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
          {/* Database Vault */}
          {(() => {
            const isAtlas = systemStatus.storageEngine === 'mongodb_atlas';
            const isErr = systemStatus.storageReason === 'connection_failed';
            const cardTone = isAtlas
              ? 'amanah-card-emerald'
              : isErr
                ? 'amanah-card-rose'
                : 'amanah-card-amber';
            const badgeTone = isAtlas
              ? 'bg-emerald-100/90 dark:bg-[#023430] border-emerald-200/80 dark:border-[#0B5340] text-emerald-700 dark:text-[#00ED64]'
              : isErr
                ? 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-200/80 dark:border-rose-800/70 text-rose-700 dark:text-rose-400'
                : 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/70 text-amber-700 dark:text-amber-400';
            const statusTextTone = isAtlas
              ? 'text-emerald-700 dark:text-[#00ED64]'
              : isErr
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-amber-700 dark:text-amber-300';
            return (
              <div className={`${settingsGlassCardBase} ${cardTone} p-4 sm:p-5 space-y-2.5`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${badgeTone}`}>
                      <Database className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>{t('cardVaultTitle')}</span>
                  </span>
                  <span className={`text-xs font-bold ${statusTextTone}`}>
                    {isAtlas
                      ? t('statusOnline')
                      : isErr
                        ? t('statusConnectionError')
                        : t('statusLocalFallback')}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {isAtlas ? t('storageMongo') : t('storageLocal')}
                </div>
                {!isAtlas && (
                  <div className={`text-xs leading-snug ${statusTextTone}`}>
                    {isErr
                      ? t('storageConnectionFailedHint', {
                          code: systemStatus.connectionErrorCode || 'CONNECTION_ERROR',
                        })
                      : t('storageLocalHint')}
                  </div>
                )}
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 pt-0.5">
                  {t('storageTotals', {
                    savings: systemStatus.totals.contributionsCount,
                    loans: systemStatus.totals.loansCount,
                    audits: systemStatus.totals.auditLogsCount,
                  })}
                </div>
              </div>
            );
          })()}

          {/* Encryption */}
          {(() => {
            const mode = systemStatus.encryption.mode;
            const cardTone =
              mode === 'custom_aes256'
                ? 'amanah-card-emerald'
                : mode === 'jwt_derived'
                  ? 'amanah-card-teal'
                  : 'amanah-card-amber';
            const badgeTone =
              mode === 'custom_aes256'
                ? 'bg-emerald-100/90 dark:bg-[#023430] border-emerald-200/80 dark:border-[#0B5340] text-emerald-700 dark:text-[#00ED64]'
                : mode === 'jwt_derived'
                  ? 'bg-teal-100/90 dark:bg-teal-950/60 border-teal-200/80 dark:border-teal-800/70 text-teal-700 dark:text-teal-400'
                  : 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/70 text-amber-700 dark:text-amber-400';
            const statusTone =
              mode === 'custom_aes256'
                ? 'text-emerald-700 dark:text-[#00ED64]'
                : mode === 'jwt_derived'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-amber-700 dark:text-amber-300';
            return (
              <div className={`${settingsGlassCardBase} ${cardTone} p-4 sm:p-5 space-y-2.5`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${badgeTone}`}>
                      <Lock className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>{t('cardEncryptionTitle')}</span>
                  </span>
                  <span className={`text-xs font-bold ${statusTone}`}>
                    {mode === 'custom_aes256'
                      ? t('encDedicated')
                      : mode === 'jwt_derived'
                        ? t('encJwt')
                        : t('encDev')}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {systemStatus.encryption.configured ? t('encProdConfigured') : t('encSetKey')}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('encDesc')}
                </div>
              </div>
            );
          })()}

          {/* SMTP Email */}
          {(() => {
            const ok = systemStatus.smtp.configured;
            return (
              <div
                className={`${settingsGlassCardBase} ${
                  ok ? 'amanah-card-sky' : 'amanah-card-amber'
                } p-4 sm:p-5 space-y-2.5`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span
                      className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${
                        ok
                          ? 'bg-sky-100/90 dark:bg-sky-950/60 border-sky-200/80 dark:border-sky-800/70 text-sky-700 dark:text-sky-400'
                          : 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/70 text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      <Mail className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>{t('cardSmtpTitle')}</span>
                  </span>
                  <span
                    className={`text-xs font-bold ${
                      ok ? 'text-sky-700 dark:text-sky-400' : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {ok ? t('statusConfigured') : t('statusUnconfigured')}
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate font-mono">
                  {systemStatus.smtp.host
                    ? `${systemStatus.smtp.host}:${systemStatus.smtp.port}`
                    : t('noSmtpHost')}
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                  {t('smtpQueueMeta', {
                    sent: systemStatus.smtp.queueStats.sent,
                    failed: systemStatus.smtp.queueStats.failed,
                  })}
                </div>
              </div>
            );
          })()}

          {/* Media Storage */}
          {(() => {
            const media = systemStatus.mediaStorage;
            const ikStatus = media.imageKitStatus;
            const cardTone =
              ikStatus === 'connected'
                ? 'amanah-card-emerald'
                : ikStatus === 'auth_failed' || ikStatus === 'unreachable'
                  ? 'amanah-card-rose'
                  : ikStatus === 'partial_config' || media.provider === 'local_vault'
                    ? 'amanah-card-amber'
                    : 'amanah-card-teal';
            const badgeTone =
              ikStatus === 'connected'
                ? 'bg-emerald-100/90 dark:bg-[#023430] border-emerald-200/80 dark:border-[#0B5340] text-emerald-700 dark:text-[#00ED64]'
                : ikStatus === 'auth_failed' || ikStatus === 'unreachable'
                  ? 'bg-rose-100/90 dark:bg-rose-950/60 border-rose-200/80 dark:border-rose-800/70 text-rose-700 dark:text-rose-400'
                  : ikStatus === 'partial_config' || media.provider === 'local_vault'
                    ? 'bg-amber-100/90 dark:bg-amber-950/60 border-amber-200/80 dark:border-amber-800/70 text-amber-700 dark:text-amber-400'
                    : 'bg-teal-100/90 dark:bg-teal-950/60 border-teal-200/80 dark:border-teal-800/70 text-teal-700 dark:text-teal-400';
            const statusColor =
              ikStatus === 'connected'
                ? 'text-emerald-700 dark:text-[#00ED64]'
                : ikStatus === 'auth_failed' || ikStatus === 'unreachable'
                  ? 'text-rose-700 dark:text-rose-400'
                  : ikStatus === 'partial_config' || media.provider === 'local_vault'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-teal-700 dark:text-teal-400';
            const statusLabel =
              ikStatus === 'connected'
                ? t('mediaStatusConnected')
                : ikStatus === 'auth_failed'
                  ? t('mediaStatusAuthFailed')
                  : ikStatus === 'partial_config'
                    ? t('mediaStatusPartialConfig')
                    : ikStatus === 'unreachable'
                      ? t('mediaStatusUnreachable')
                      : media.provider.toUpperCase();
            return (
              <div className={`${settingsGlassCardBase} ${cardTone} p-4 sm:p-5 space-y-2.5`}>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span className={`w-8 h-8 rounded-[10px] border flex items-center justify-center shrink-0 ${badgeTone}`}>
                      <HardDrive className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <span>{t('cardMediaTitle')}</span>
                  </span>
                  <span className={`text-xs font-bold ${statusColor}`}>{statusLabel}</span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {media.provider === 'imagekit'
                    ? t('mediaImageKit')
                    : media.provider === 'imgbb'
                      ? t('mediaImgbb')
                      : t('mediaLocal')}
                </div>
                {(ikStatus === 'auth_failed' || ikStatus === 'unreachable') && (
                  <div className="text-xs leading-snug text-rose-700 dark:text-rose-400">
                    {media.imageKitError || t('mediaAuthFailedHint')}
                  </div>
                )}
                {ikStatus === 'partial_config' && (
                  <div className="text-xs leading-snug text-amber-700 dark:text-amber-300">
                    {t('mediaPartialConfigHint')}
                  </div>
                )}
                {media.endpointMismatch && (
                  <div className="text-xs leading-snug text-amber-700 dark:text-amber-300">
                    {t('mediaEndpointMismatchHint', {
                      expected: media.detectedEndpointOrigin || '',
                    })}
                  </div>
                )}
                {ikStatus === 'connected' && (media.mediaAudit?.localVaultCount || 0) > 0 && (
                  <div className="text-xs leading-snug text-amber-700 dark:text-amber-300">
                    {t('mediaLocalPendingSyncHint', {
                      count: media.mediaAudit?.localVaultCount || 0,
                    })}
                  </div>
                )}
                {media.mediaAudit && (
                  <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 truncate">
                    {t('mediaAuditCounts', {
                      imagekit: media.mediaAudit.imagekitCount,
                      local: media.mediaAudit.localVaultCount,
                      imgbb: media.mediaAudit.imgbbCount,
                    })}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate">
                    {media.folder
                      ? t('mediaFolder', { folder: media.folder })
                      : t('mediaFolderUnset')}
                  </div>
                  <button
                    type="button"
                    onClick={onSyncMedia}
                    disabled={syncingMedia}
                    className="min-h-[38px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 dark:bg-[#00684A] dark:hover:bg-[#02805b] text-xs font-bold text-white shadow-sm shadow-emerald-700/20 disabled:opacity-50 shrink-0 transition-colors cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingMedia ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{syncingMedia ? t('mediaSyncingButton') : t('mediaSyncButton')}</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      <GoogleSheetSyncCard
        config={config}
        workspace={workspace}
        connectingGoogle={connectingGoogle}
        onConnectGoogle={onConnectGoogle}
        onDisconnectGoogle={onDisconnectGoogle}
        onSynced={onRefreshAll}
      />
    </div>
  );
}
