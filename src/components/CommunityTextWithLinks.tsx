'use client';

import { useTranslations } from 'next-intl';
import { ExternalLink, FileText, Image as ImageIcon, Link2, Video } from 'lucide-react';
import type { CommunityPostLink, CommunityPostLinkKind } from '../types/coop.ts';
import {
  COMMUNITY_EMOJIS,
  getCommunityLinkHost,
  normalizeCommunityLinkUrl,
  parseTextWithLinks,
} from '../utils/communityLinks.ts';
import { toSafeHref } from '../utils/safeUrl.ts';

function getLinkIcon(kind?: CommunityPostLinkKind) {
  switch (kind) {
    case 'photo':
      return ImageIcon;
    case 'video':
      return Video;
    case 'document':
      return FileText;
    default:
      return Link2;
  }
}

export function FormattedCommunityText({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const segments = parseTextWithLinks(text);
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {segments.map((seg, idx) => {
        const safeUrl = seg.type === 'link' ? toSafeHref(seg.value, { allowRelative: false }) : undefined;
        return safeUrl ? (
          <a
            key={`${idx}-${seg.value}`}
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-700 dark:text-emerald-400 underline underline-offset-2 hover:text-emerald-800 dark:hover:text-emerald-300 break-all"
          >
            {seg.value}
          </a>
        ) : (
          <span key={idx}>{seg.value}</span>
        );
      })}
    </p>
  );
}

export function CommunityPostLinksList({
  links,
  legacyImageUrl,
}: {
  links?: CommunityPostLink[];
  legacyImageUrl?: string;
}) {
  const tLinks = useTranslations('Community.links');
  const combined: CommunityPostLink[] = [...(Array.isArray(links) ? links : [])];
  if (legacyImageUrl) {
    const parsedLegacy = normalizeCommunityLinkUrl(legacyImageUrl);
    if (
      parsedLegacy &&
      !combined.some((item) => item.url === parsedLegacy.toString())
    ) {
      combined.push({
        url: parsedLegacy.toString(),
        label: tLinks('sharedPhotoLabel'),
        kind: 'photo',
      });
    }
  }

  if (combined.length === 0) return null;

  const getKindLabel = (kind?: CommunityPostLinkKind) => {
    switch (kind) {
      case 'photo':
        return tLinks('kindPhoto');
      case 'video':
        return tLinks('kindVideo');
      case 'document':
        return tLinks('kindDocument');
      default:
        return tLinks('kindLink');
    }
  };

  return (
    <div className="space-y-2">
      {combined.map((item) => {
        const safeHref = toSafeHref(item.url, { allowRelative: false });
        if (!safeHref) return null;
        const Icon = getLinkIcon(item.kind);
        const host = getCommunityLinkHost(safeHref);
        const kindLabel = getKindLabel(item.kind);
        return (
          <a
            key={item.url}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 hover:border-emerald-300 dark:hover:border-emerald-700/70 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 px-3.5 py-2.5 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white/75 dark:bg-slate-900/75 backdrop-blur-sm text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-slate-900 dark:text-white truncate group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                  {item.label || host}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                  <span className="shrink-0">{kindLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate font-mono">{item.url}</span>
                </div>
              </div>
            </div>
            <ExternalLink
              className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 shrink-0"
              aria-hidden="true"
            />
          </a>
        );
      })}
    </div>
  );
}

export function CommunityEmojiPicker({
  onSelect,
  compact = false,
}: {
  onSelect: (emoji: string) => void;
  compact?: boolean;
}) {
  const tLinks = useTranslations('Community.links');
  const tEmojis = useTranslations('Community.emojis');

  return (
    <div
      role="group"
      aria-label={tLinks('insertEmojiAria')}
      className={`rounded-xl border border-slate-200/85 dark:border-slate-700/85 bg-white/94 dark:bg-slate-900/94 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.2)] p-2.5 ${
        compact ? 'max-w-sm' : ''
      }`}
    >
      <div className="flex flex-wrap gap-1">
        {COMMUNITY_EMOJIS.map((item) => {
          const localizedLabel = tEmojis(item.label);
          return (
            <button
              key={item.emoji}
              type="button"
              title={localizedLabel}
              aria-label={tLinks('insertNamedEmojiAria', { label: localizedLabel })}
              onClick={() => onSelect(item.emoji)}
              className="w-8 h-8 rounded-lg text-base hover:bg-emerald-50 dark:hover:bg-emerald-950/50 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            >
              {item.emoji}
            </button>
          );
        })}
      </div>
    </div>
  );
}
