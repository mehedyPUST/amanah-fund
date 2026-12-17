'use client';

import { Fragment } from 'react';
import {
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Video,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { CommunityPostLink, CommunityPostLinkKind } from '../types/coop.ts';
import { parseTextWithLinks } from '../utils/communityLinks.ts';
import { toSafeHref } from '../utils/safeUrl.ts';

interface FormattedCommunityTextProps {
  text: string;
  className?: string;
}

export function FormattedCommunityText({
  text,
  className = 'text-sm text-slate-700 dark:text-slate-200 leading-relaxed',
}: FormattedCommunityTextProps) {
  const segments = parseTextWithLinks(text);

  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        if (seg.type === 'link') {
          const safeHref = toSafeHref(seg.value, { allowRelative: false });
          if (safeHref) {
            return (
              <a
                key={`${idx}-${seg.value}`}
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-700 dark:text-emerald-400 underline underline-offset-2 hover:text-emerald-800 dark:hover:text-emerald-300 break-all font-medium"
              >
                {seg.value}
              </a>
            );
          }
        }
        return <Fragment key={`${idx}-text`}>{seg.value}</Fragment>;
      })}
    </p>
  );
}

interface CommunityPostLinksListProps {
  links?: CommunityPostLink[];
  legacyImageUrl?: string;
}

function getKindMeta(
  kind: CommunityPostLinkKind | undefined,
  t: (key: string) => string
) {
  switch (kind) {
    case 'photo':
      return {
        Icon: ImageIcon,
        label: t('links.kindPhoto'),
        badgeClass:
          'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70',
      };
    case 'video':
      return {
        Icon: Video,
        label: t('links.kindVideo'),
        badgeClass:
          'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/70',
      };
    case 'document':
      return {
        Icon: FileText,
        label: t('links.kindDocument'),
        badgeClass:
          'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
      };
    default:
      return {
        Icon: Link2,
        label: t('links.kindLink'),
        badgeClass:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
      };
  }
}

function formatLinkDisplayHost(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    const shortPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    const combined = `${parsed.hostname}${shortPath}`;
    return combined.length > 52 ? `${combined.slice(0, 49)}…` : combined;
  } catch {
    return urlStr.length > 52 ? `${urlStr.slice(0, 49)}…` : urlStr;
  }
}

export function CommunityPostLinksList({
  links,
  legacyImageUrl,
}: CommunityPostLinksListProps) {
  const t = useTranslations('Community');

  const combined: CommunityPostLink[] = Array.isArray(links) ? [...links] : [];
  const trimmedLegacy = String(legacyImageUrl || '').trim();
  if (trimmedLegacy && !combined.some((l) => l.url === trimmedLegacy)) {
    combined.push({
      url: trimmedLegacy,
      label: t('links.sharedPhotoLabel'),
      kind: 'photo',
    });
  }

  const safeItems = combined
    .map((item) => {
      const href = toSafeHref(item.url, { allowRelative: true });
      return href ? { ...item, href } : null;
    })
    .filter((item): item is CommunityPostLink & { href: string } => Boolean(item));

  if (safeItems.length === 0) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
      {safeItems.map((item, idx) => {
        const { Icon, label: kindLabel, badgeClass } = getKindMeta(item.kind, t);
        const displayTitle = item.label?.trim() || formatLinkDisplayHost(item.url);

        return (
          <a
            key={`${item.href}-${idx}`}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/75 dark:bg-slate-950/60 hover:bg-white dark:hover:bg-slate-900 px-3 py-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border shrink-0 ${badgeClass}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                  {displayTitle}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {kindLabel} · {formatLinkDisplayHost(item.url)}
                </div>
              </div>
            </div>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 shrink-0" />
          </a>
        );
      })}
    </div>
  );
}
