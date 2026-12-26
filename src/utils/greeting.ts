export const STANDARD_GREETING = 'As-Salamu Alaikum';

const GREETING_VARIANT_RE =
  /\b(?:as[\s-]?salamu|assalamu|assalamualaykum|assalamualikum|salamu)\s+a(?:la|lay|li)kum\b/gi;

const LEADING_GREETING_RE =
  /^\s*(?:as[\s-]?salamu|assalamu|assalamualaykum|assalamualikum|salamu)\s+a(?:la|lay|li)kum\b([^\n,!]*)([,!]?)[ \t]*/i;

/**
 * Standardizes spelling of the Islamic greeting to "As-Salamu Alaikum"
 * and optionally ensures it appears at the start of notification/email copy.
 */
export function normalizeIslamicGreeting(
  text: string,
  options?: { ensurePrefix?: boolean; recipientName?: string }
): string {
  const raw = String(text || '');
  const trimmed = raw.trim();
  if (!trimmed) {
    if (!options?.ensurePrefix) return '';
    const cleanName = String(options.recipientName || '').trim();
    return cleanName ? `${STANDARD_GREETING} ${cleanName},` : `${STANDARD_GREETING},`;
  }

  const normalized = trimmed.replace(GREETING_VARIANT_RE, STANDARD_GREETING);

  if (LEADING_GREETING_RE.test(normalized)) {
    return normalized.replace(
      LEADING_GREETING_RE,
      (_match, rawTarget: string, punct: string) => {
        const target = String(rawTarget || '').trim();
        const safePunct = punct || ',';
        return target
          ? `${STANDARD_GREETING} ${target}${safePunct} `
          : `${STANDARD_GREETING}${safePunct} `;
      }
    ).trimEnd();
  }

  if (options?.ensurePrefix) {
    const cleanName = String(options.recipientName || '').trim();
    const prefix = cleanName ? `${STANDARD_GREETING} ${cleanName}, ` : `${STANDARD_GREETING}, `;
    return `${prefix}${normalized}`;
  }

  return normalized;
}
