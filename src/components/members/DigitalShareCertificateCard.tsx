'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ExternalLink, Printer, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { PublicUser } from '../../types/cooperative.ts';
import { formatShortDate } from '../../utils/format.ts';
import { AmanahLogo } from '../layout/AmanahLogo.tsx';

interface DigitalShareCertificateCardProps {
  user: PublicUser;
  fundName?: string;
}

export function DigitalShareCertificateCard({
  user,
  fundName,
}: DigitalShareCertificateCardProps) {
  const t = useTranslations('Dashboard.shareCard');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const rawCode = user.memberCode?.trim() || '';
  const verificationToken =
    user.registrationDetails?.digitalAgreement?.agreementId?.trim() ||
    (rawCode && rawCode.toUpperCase() !== 'PENDING' ? rawCode : '');
  const verifyPath = verificationToken
    ? `/verify/${encodeURIComponent(verificationToken)}`
    : '/verify';

  useEffect(() => {
    let cancelled = false;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : '';
    const targetUrl = origin ? `${origin}${verifyPath}` : verifyPath;

    QRCode.toDataURL(targetUrl, {
      width: 140,
      margin: 1,
      color: {
        dark: '#064e3b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [verifyPath]);

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div className="rounded-2xl border border-emerald-700/20 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 bg-[linear-gradient(135deg,#f4fbf8_0%,#e4f5ed_100%)] dark:bg-[linear-gradient(135deg,#001721_0%,#032b34_100%)] classic:bg-[linear-gradient(135deg,#fffdfc_0%,#fff2e8_100%)] p-4 sm:p-5 space-y-4 shadow-xs print:shadow-none print:border-slate-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AmanahLogo size="sm" decorative />
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white classic:text-[#212121] truncate">
              {t('title')}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 classic:text-[#5c534e] truncate">
              {fundName || t('officialSeal')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <Link
            href={verifyPath}
            className="min-h-[34px] px-3 py-1.5 rounded-lg border border-emerald-700/20 dark:border-[#13aa52]/35 classic:border-[#f85606]/25 bg-white/80 dark:bg-[#042330]/80 classic:bg-white text-xs font-semibold text-emerald-900 dark:text-[#71f6a8] classic:text-[#b43900] hover:bg-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('verifyCta')}</span>
          </Link>
          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[34px] px-3 py-1.5 rounded-lg border border-emerald-700/20 dark:border-[#13aa52]/35 classic:border-[#f85606]/25 bg-white/80 dark:bg-[#042330]/80 classic:bg-white text-xs font-semibold text-slate-800 dark:text-slate-100 classic:text-[#212121] hover:bg-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('printCta')}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-emerald-900/12 dark:border-white/12 classic:border-[#f85606]/15">
        <div className="space-y-2 min-w-0">
          <div className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white classic:text-[#212121] truncate">
            {user.name}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-2 text-xs">
            <div>
              <div className="text-slate-500 dark:text-slate-400 classic:text-[#6e5c52]">
                {t('memberIdLabel')}
              </div>
              <div className="font-mono font-bold text-emerald-800 dark:text-[#71f6a8] classic:text-[#c43c00]">
                {user.memberCode}
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 classic:text-[#6e5c52]">
                {t('statusLabel')}
              </div>
              <div className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-[#71f6a8] classic:text-[#b43900]">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{user.status === 'active' ? t('statusActive') : user.status}</span>
              </div>
            </div>
            <div>
              <div className="text-slate-500 dark:text-slate-400 classic:text-[#6e5c52]">
                {t('joinedLabel')}
              </div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 classic:text-[#212121] tabular-nums">
                {formatShortDate(user.joinedAt)}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-1 shrink-0 self-start sm:self-center">
          <div className="w-24 h-24 rounded-xl bg-white p-1.5 border border-emerald-700/18 dark:border-[#13aa52]/30 classic:border-[#f85606]/22 shadow-xs flex items-center justify-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={t('qrCaption')}
                className="w-full h-full object-contain"
              />
            ) : (
              <ShieldCheck
                className="w-8 h-8 text-emerald-700/40"
                aria-hidden="true"
              />
            )}
          </div>
          <span className="text-[10.5px] font-medium text-slate-600 dark:text-slate-400 classic:text-[#6e5c52]">
            {t('qrCaption')}
          </span>
        </div>
      </div>
    </div>
  );
}
