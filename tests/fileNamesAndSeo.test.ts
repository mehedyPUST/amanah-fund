import { describe, expect, it } from 'vitest';
import {
  buildContentDispositionHeader,
  buildSemanticDownloadFileName,
  sanitizeFileSegment,
  sanitizeHeaderFileName,
} from '../src/utils/fileNames.ts';
import { buildAbsoluteUrl, resolveSiteUrl } from '../src/utils/siteUrl.ts';

describe('semantic download filenames and header safety', () => {
  it('normalizes arbitrary text into lowercase kebab-case segments', () => {
    expect(sanitizeFileSegment('AMN_001 / Rahim Uddin!!')).toBe('amn-001-rahim-uddin');
    expect(sanitizeFileSegment('../../../etc/passwd')).toBe('etc-passwd');
  });

  it('builds consistent semantic download names with Title Case for PDFs', () => {
    expect(
      buildSemanticDownloadFileName({
        category: 'Qard Hasan Dossier',
        scope: 'LN-2026-004',
        dateStamp: '2026-12-14',
        ext: '.PDF',
      })
    ).toBe('Amanah-Qard-Hasan-Dossier-LN-2026-004-2026-12-14.pdf');
    expect(
      buildSemanticDownloadFileName({
        category: 'statement-of-account',
        scope: 'coop-all',
        dateStamp: '2026-12-14',
        ext: 'pdf',
      })
    ).toBe('Amanah-Statement-of-Account-Coop-All-2026-12-14.pdf');
  });

  it('strips CRLF, quotes, and path separators from Content-Disposition headers', () => {
    expect(sanitizeHeaderFileName('..\\evil\r\n"report";.pdf')).toBe('evil-report--.pdf');
    const header = buildContentDispositionHeader('attachment', 'amanah-statement-2026-12-14.pdf');
    expect(header).toBe(
      `attachment; filename="amanah-statement-2026-12-14.pdf"; filename*=UTF-8''amanah-statement-2026-12-14.pdf`
    );
  });
});

describe('canonical shareable URL resolution', () => {
  it('returns an HTTPS origin and builds absolute paths', () => {
    const origin = resolveSiteUrl();
    expect(origin).toMatch(/^https?:\/\//);
    expect(buildAbsoluteUrl('/rules')).toBe(`${origin}/rules`);
    expect(buildAbsoluteUrl('verify')).toBe(`${origin}/verify`);
  });
});
