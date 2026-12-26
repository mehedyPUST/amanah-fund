'use client';

import type { FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Smartphone, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { RegisteredDeviceSummary } from '../../../types/cooperative.ts';
import { formatDateTime } from '../../../utils/format.ts';

export interface MobileDevicePinSectionProps {
  expanded: boolean;
  onToggle: () => void;
  cardClassName: string;
  headerButtonClassName: string;
  fieldLabelClassName: string;
  fieldInputClassName: string;
  devices: RegisteredDeviceSummary[];
  localDeviceId: string | null;
  deviceNameInput: string;
  devicePin: string;
  devicePinConfirm: string;
  devicePinBusy: boolean;
  onDeviceNameChange: (value: string) => void;
  onDevicePinChange: (value: string) => void;
  onDevicePinConfirmChange: (value: string) => void;
  onRegisterSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onRevokeDevice: (deviceId: string, deviceName: string) => void;
}

export function MobileDevicePinSection({
  expanded,
  onToggle,
  cardClassName,
  headerButtonClassName,
  fieldLabelClassName,
  fieldInputClassName,
  devices,
  localDeviceId,
  deviceNameInput,
  devicePin,
  devicePinConfirm,
  devicePinBusy,
  onDeviceNameChange,
  onDevicePinChange,
  onDevicePinConfirmChange,
  onRegisterSubmit,
  onRevokeDevice,
}: MobileDevicePinSectionProps) {
  const t = useTranslations('Profile');
  const tCommon = useTranslations('Common');
  const thisDeviceEntry = localDeviceId
    ? devices.find((d) => d.deviceId === localDeviceId) || null
    : null;

  return (
    <section className={cardClassName}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className={headerButtonClassName}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200/80 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Smartphone className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {t('mobileEyebrow')}
            </div>
            <h3 className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-white mt-0.5">
              {t('mobileHeading')}
            </h3>
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`text-xs font-mono tabular-nums font-semibold ${
              thisDeviceEntry
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {thisDeviceEntry
              ? t('thisDeviceActiveBadge')
              : t('registeredCountBadge', { count: devices.length })}
          </span>
          <span className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/80 flex items-center justify-center">
            <ChevronDown
              aria-hidden="true"
              className={`w-4 h-4 transition-transform duration-200 ${
                expanded
                  ? 'rotate-180 text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
          </span>
        </div>
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 space-y-5">
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('mobileSubheading')}
              </p>

              <form onSubmit={onRegisterSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="mobile-device-label" className={fieldLabelClassName}>
                      {t('labelDeviceLabel')}
                    </label>
                    <input
                      id="mobile-device-label"
                      type="text"
                      maxLength={60}
                      value={deviceNameInput}
                      onChange={(e) => onDeviceNameChange(e.target.value)}
                      placeholder={t('placeholderDeviceLabel')}
                      className={fieldInputClassName}
                    />
                  </div>
                  <div>
                    <label htmlFor="mobile-device-pin" className={fieldLabelClassName}>
                      {thisDeviceEntry ? t('labelNewPin') : t('labelPin')}
                    </label>
                    <input
                      id="mobile-device-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4}"
                      maxLength={4}
                      required
                      value={devicePin}
                      onChange={(e) => onDevicePinChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className={`${fieldInputClassName} font-mono tracking-widest tabular-nums`}
                    />
                  </div>
                  <div>
                    <label htmlFor="mobile-device-pin-confirm" className={fieldLabelClassName}>
                      {t('labelConfirmPin')}
                    </label>
                    <input
                      id="mobile-device-pin-confirm"
                      type="password"
                      inputMode="numeric"
                      pattern="\d{4}"
                      maxLength={4}
                      required
                      value={devicePinConfirm}
                      onChange={(e) =>
                        onDevicePinConfirmChange(e.target.value.replace(/\D/g, '').slice(0, 4))
                      }
                      placeholder="••••"
                      className={`${fieldInputClassName} font-mono tracking-widest tabular-nums`}
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={devicePinBusy}
                    className="w-full sm:w-auto justify-center min-h-[42px] px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium shadow-xs active:scale-[0.98] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center"
                  >
                    {devicePinBusy
                      ? t('savingPin')
                      : thisDeviceEntry
                        ? t('confirmUpdatePinBtn')
                        : t('confirmRegisterDeviceBtn')}
                  </button>
                </div>
              </form>

              {devices.length > 0 && (
                <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5 text-xs">
                  {devices.map((dev) => {
                    const isCurrent = dev.deviceId === localDeviceId;
                    return (
                      <div
                        key={dev.deviceId}
                        className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/45 px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center text-slate-500 dark:text-slate-400 shrink-0">
                            <Smartphone className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 dark:text-white flex items-center gap-2">
                              <span className="truncate">{dev.deviceName}</span>
                              {isCurrent && (
                                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                                  {t('thisDeviceTag')}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                              {t('lastUsed', { date: formatDateTime(dev.lastUsedAt) })}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={devicePinBusy}
                          onClick={() => onRevokeDevice(dev.deviceId, dev.deviceName)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-400 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{tCommon('remove')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
