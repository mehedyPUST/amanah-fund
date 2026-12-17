import type {
  AiSpamCheckResult,
  CommunityPostLink,
  CommunityPostLinkKind,
} from '../types/coop.ts';

export const MAX_COMMUNITY_POST_LINKS = 8;

const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]/g;
const INLINE_URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
const TRAILING_PUNCT_REGEX = /[),.;!?]+$/;

const VIDEO_HOST_PATTERNS = [
  /(?:^|\.)youtube\.com$/i,
  /(?:^|\.)youtu\.be$/i,
  /(?:^|\.)vimeo\.com$/i,
  /(?:^|\.)dailymotion\.com$/i,
  /(?:^|\.)loom\.com$/i,
  /(?:^|\.)streamable\.com$/i,
  /(?:^|\.)tiktok\.com$/i,
  /(?:^|\.)facebook\.com$/i,
  /(?:^|\.)fb\.watch$/i,
];

const PHOTO_HOST_PATTERNS = [
  /(?:^|\.)ik\.imagekit\.io$/i,
  /(?:^|\.)ibb\.co$/i,
  /(?:^|\.)i\.ibb\.co$/i,
  /(?:^|\.)imgur\.com$/i,
  /(?:^|\.)i\.imgur\.com$/i,
  /(?:^|\.)images\.unsplash\.com$/i,
  /(?:^|\.)images\.pexels\.com$/i,
  /(?:^|\.)res\.cloudinary\.com$/i,
];

const DOCUMENT_HOST_PATTERNS = [
  /(?:^|\.)docs\.google\.com$/i,
  /(?:^|\.)drive\.google\.com$/i,
  /(?:^|\.)dropbox\.com$/i,
  /(?:^|\.)onedrive\.live\.com$/i,
  /(?:^|\.)1drv\.ms$/i,
  /(?:^|\.)notion\.so$/i,
];

const VIDEO_EXT_REGEX = /\.(?:mp4|webm|mov|m4v|mkv|avi)(?:$|\?)/i;
const PHOTO_EXT_REGEX = /\.(?:jpg|jpeg|png|webp|gif|avif|bmp|svg)(?:$|\?)/i;
const DOCUMENT_EXT_REGEX = /\.(?:pdf|doc|docx|xls|xlsx|ppt|pptx|csv|txt|rtf)(?:$|\?)/i;

export function normalizeCommunityLinkUrl(raw: unknown): URL | null {
  const cleaned = String(raw ?? '')
    .replace(CONTROL_CHARS_REGEX, '')
    .trim();
  if (!cleaned) return null;
  if (cleaned.startsWith('//')) return null;

  const schemeMatch = cleaned.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return null;
    }
  } else if (!/^[^\s/]+\.[^\s/]+/.test(cleaned)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return null;
    }
    if (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function inferCommunityLinkKind(
  url: URL,
  explicitKind?: unknown
): CommunityPostLinkKind {
  if (
    explicitKind === 'photo' ||
    explicitKind === 'video' ||
    explicitKind === 'document' ||
    explicitKind === 'link'
  ) {
    return explicitKind;
  }

  const host = url.hostname.toLowerCase();
  const pathWithQuery = `${url.pathname}${url.search}`;

  if (VIDEO_EXT_REGEX.test(pathWithQuery) || VIDEO_HOST_PATTERNS.some((rx) => rx.test(host))) {
    return 'video';
  }
  if (PHOTO_EXT_REGEX.test(pathWithQuery) || PHOTO_HOST_PATTERNS.some((rx) => rx.test(host))) {
    return 'photo';
  }
  if (
    DOCUMENT_EXT_REGEX.test(pathWithQuery) ||
    DOCUMENT_HOST_PATTERNS.some((rx) => rx.test(host))
  ) {
    return 'document';
  }
  return 'link';
}

export function normalizeAndValidatePostLinks(rawLinks: unknown): {
  links: CommunityPostLink[];
  error?: string;
} {
  if (rawLinks === undefined || rawLinks === null) {
    return { links: [] };
  }
  if (!Array.isArray(rawLinks)) {
    return { links: [], error: 'Post links must be provided as an array.' };
  }
  if (rawLinks.length > MAX_COMMUNITY_POST_LINKS) {
    return {
      links: [],
      error: `You can attach up to ${MAX_COMMUNITY_POST_LINKS} links per post.`,
    };
  }

  const normalized: CommunityPostLink[] = [];
  const seenUrls = new Set<string>();

  for (const item of rawLinks) {
    const rawUrl =
      typeof item === 'string'
        ? item
        : item && typeof item === 'object' && 'url' in item
          ? String((item as { url?: unknown }).url ?? '')
          : '';
    const trimmedUrl = rawUrl.trim();
    const rawLabel =
      item && typeof item === 'object' && 'label' in item
        ? String((item as { label?: unknown }).label ?? '').trim()
        : '';
    const explicitKind =
      item && typeof item === 'object' && 'kind' in item
        ? (item as { kind?: unknown }).kind
        : undefined;

    if (!trimmedUrl && !rawLabel) {
      continue;
    }

    const parsed = normalizeCommunityLinkUrl(trimmedUrl);
    if (!parsed) {
      return {
        links: [],
        error: `Invalid link URL "${trimmedUrl || '(empty)'}". Only valid http:// or https:// URLs are allowed.`,
      };
    }

    const canonicalUrl = parsed.toString();
    if (seenUrls.has(canonicalUrl)) {
      continue;
    }
    seenUrls.add(canonicalUrl);

    const kind = inferCommunityLinkKind(parsed, explicitKind);
    const label = rawLabel ? rawLabel.slice(0, 120) : undefined;

    normalized.push({
      url: canonicalUrl,
      ...(label ? { label } : {}),
      kind,
    });
  }

  return { links: normalized };
}

export interface TextLinkSegment {
  type: 'text' | 'link';
  value: string;
}

export function parseTextWithLinks(text: string): TextLinkSegment[] {
  const input = String(text ?? '');
  if (!input) return [];

  const segments: TextLinkSegment[] = [];
  const pushText = (chunk: string) => {
    if (!chunk) return;
    const prev = segments[segments.length - 1];
    if (prev && prev.type === 'text') {
      prev.value += chunk;
    } else {
      segments.push({ type: 'text', value: chunk });
    }
  };

  let lastIndex = 0;
  const regex = new RegExp(INLINE_URL_REGEX.source, 'gi');

  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    const start = match.index;
    const rawToken = match[0];
    const cleanUrl = rawToken.replace(TRAILING_PUNCT_REGEX, '');
    const parsed = normalizeCommunityLinkUrl(cleanUrl);

    if (start > lastIndex) {
      pushText(input.slice(lastIndex, start));
    }

    if (parsed) {
      segments.push({ type: 'link', value: cleanUrl });
      const trailing = rawToken.slice(cleanUrl.length);
      if (trailing) {
        pushText(trailing);
      }
    } else {
      pushText(rawToken);
    }

    lastIndex = start + rawToken.length;
  }

  if (lastIndex < input.length) {
    pushText(input.slice(lastIndex));
  }

  return segments;
}

export function extractPostUrlList(params: {
  title?: string;
  content?: string;
  links?: CommunityPostLink[];
}): string[] {
  const found = new Set<string>();
  const combined = `${params.title || ''}\n${params.content || ''}`;
  const inlineMatches = combined.match(INLINE_URL_REGEX) || [];
  for (const raw of inlineMatches) {
    const cleaned = raw.replace(TRAILING_PUNCT_REGEX, '').trim();
    if (cleaned) found.add(cleaned);
  }
  for (const link of params.links || []) {
    const trimmed = String(link?.url || '').trim();
    if (trimmed) found.add(trimmed);
  }
  return Array.from(found);
}

export function isSpamCheckBlockingPost(
  spamCheck: Pick<AiSpamCheckResult, 'isSpam' | 'riskLevel'> | null | undefined,
  hasLinks: boolean
): boolean {
  if (!spamCheck) return false;
  return Boolean(spamCheck.isSpam || (hasLinks && spamCheck.riskLevel === 'caution'));
}
