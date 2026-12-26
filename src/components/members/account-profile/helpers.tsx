'use client';

import {
  useEffect,
  useMemo,
  useState,
} from 'react';
import type {
  PublicUser,
  UserRegistrationDetails,
} from '../../../types/cooperative.ts';
import {
  buildDigitalAgreementQrPayload,
  generateAgreementQrDataUrl,
} from '../../../utils/agreementQr.ts';

export const ALLOWED_IDENTITY_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export function isValidIdentityImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (ALLOWED_IDENTITY_MIME_TYPES.has(mime)) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

export function AgreementQrThumbnail({
  applicantName,
  memberCode,
  status,
  submittedAt,
  registrationDetails,
  alt,
  caption,
  onClick,
}: {
  applicantName: string;
  memberCode?: string;
  status?: PublicUser['status'];
  submittedAt?: string;
  registrationDetails: UserRegistrationDetails;
  alt: string;
  caption: string;
  onClick: () => void;
}) {
  const payload = useMemo(
    () =>
      buildDigitalAgreementQrPayload({
        applicantName,
        memberCode,
        status,
        submittedAt,
        registrationDetails,
      }),
    [applicantName, memberCode, status, submittedAt, registrationDetails]
  );

  const [qrUrl, setQrUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void generateAgreementQrDataUrl(payload, 180).then((url) => {
      if (!cancelled) {
        setQrUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [payload]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={alt}
      title={alt}
      className="group/qr shrink-0 flex flex-col items-center gap-1 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-white dark:bg-slate-900 p-1.5 shadow-2xs hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors cursor-pointer"
    >
      <div className="w-14 h-14 rounded-lg bg-white p-0.5 flex items-center justify-center overflow-hidden">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={alt}
            className="w-full h-full object-contain group-hover/qr:scale-[1.03] transition-transform"
          />
        ) : (
          <div className="w-full h-full rounded bg-slate-100 animate-pulse" />
        )}
      </div>
      <span className="text-xs font-mono font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
        {caption}
      </span>
    </button>
  );
}

export interface AccountProfileViewProps {
  user: PublicUser;
  onRefresh: () => Promise<void>;
}

