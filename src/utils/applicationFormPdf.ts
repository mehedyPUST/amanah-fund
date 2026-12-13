import { jsPDF } from 'jspdf';
import type { AppLocale } from '../i18n/config.ts';
import type {
  StructuredBdAddress,
  UserRegistrationDetails,
  UserStatus,
} from '../types/coop.ts';
import {
  buildDigitalAgreementQrPayload,
  generateAgreementQrDataUrl,
} from './agreementQr.ts';
import { isoToDdMmYyyy } from './dateInput.ts';
import { formatDateTime } from './format.ts';
import {
  normalizeGenderToEnglish,
  normalizeMaritalStatusToEnglish,
  normalizeRelationToEnglish,
} from './inputLanguage.ts';

export interface ApplicationFormPdfInput {
  applicantName: string;
  email: string;
  memberCode?: string;
  status?: UserStatus;
  submittedAt?: string;
  fundName?: string;
  registrationDetails: UserRegistrationDetails;
  locale?: AppLocale;
}

interface LoadedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

function formatStatusEnglish(status?: UserStatus): string {
  switch (status) {
    case 'active':
      return 'Active Member';
    case 'pending_activation':
      return 'Approved — Awaiting Activation';
    case 'suspended':
      return 'Suspended';
    case 'pending_approval':
    default:
      return 'Pending Admin Review';
  }
}

function sanitizeFileSegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

/**
 * Loads an image URL (same-origin, ImageKit CORS, or data URL) and converts it
 * via canvas to a jsPDF-safe PNG/JPEG data URL with natural dimensions.
 * Returns null gracefully on error or timeout so PDF export never blocks.
 */
async function loadImageForPdf(
  url?: string,
  preferPng = false,
  maxDimOverride?: number
): Promise<LoadedPdfImage | null> {
  if (!url || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  return new Promise<LoadedPdfImage | null>((resolve) => {
    let settled = false;
    const finish = (val: LoadedPdfImage | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), 5000);

    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 300;
        const h = img.naturalHeight || 300;
        const maxDim = maxDimOverride ?? (preferPng ? 600 : 520);
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);

        const format: 'PNG' | 'JPEG' = preferPng ? 'PNG' : 'JPEG';
        const dataUrl = preferPng
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', maxDimOverride ? 0.92 : 0.9);
        finish({ dataUrl, format, width: cw, height: ch });
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

/**
 * Renders a Bangla name string onto a high-DPI offscreen canvas as a crisp PNG
 * so jsPDF displays authentic Bengali Unicode glyphs alongside English names
 * without font corruption.
 */
async function renderBanglaNameImage(text?: string): Promise<LoadedPdfImage | null> {
  const trimmed = String(text || '').trim();
  if (!trimmed || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  try {
    const fontsApi = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
    if (fontsApi?.ready) {
      await Promise.race([
        fontsApi.ready.catch(() => undefined),
        new Promise<void>((resolve) => window.setTimeout(resolve, 400)),
      ]);
    }

    const fontSpec = '600 28px "Anek Bangla", "Noto Sans Bengali", "Hind Siliguri", system-ui, sans-serif';
    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) return null;
    measureCtx.font = fontSpec;
    const measuredWidth = Math.ceil(measureCtx.measureText(trimmed).width);
    if (measuredWidth <= 0) return null;

    const padX = 4;
    const width = measuredWidth + padX * 2;
    const height = 40;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.font = fontSpec;
    ctx.fillStyle = '#334155';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(trimmed, padX, 29);

    return {
      dataUrl: canvas.toDataURL('image/png'),
      format: 'PNG',
      width,
      height,
    };
  } catch {
    return null;
  }
}

function drawFittedImage(
  doc: jsPDF,
  img: LoadedPdfImage,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  padding = 2
) {
  const availW = Math.max(1, boxW - padding * 2);
  const availH = Math.max(1, boxH - padding * 2);
  const scale = Math.min(availW / img.width, availH / img.height);
  const drawW = img.width * scale;
  const drawH = img.height * scale;
  const dx = boxX + (boxW - drawW) / 2;
  const dy = boxY + (boxH - drawH) / 2;
  doc.addImage(img.dataUrl, img.format, dx, dy, drawW, drawH, undefined, 'FAST');
}

function drawLeftAlignedTextImage(
  doc: jsPDF,
  img: LoadedPdfImage,
  x: number,
  y: number,
  maxW: number,
  targetH = 10.5
): number {
  let drawH = targetH;
  let drawW = (img.width / img.height) * drawH;
  if (drawW > maxW) {
    const scale = maxW / drawW;
    drawW = maxW;
    drawH *= scale;
  }
  doc.addImage(img.dataUrl, img.format, x, y, drawW, drawH, undefined, 'FAST');
  return drawH;
}

/**
 * Generates and downloads a well-organized, official A4 PDF of a
 * submitted Amanah Cooperative Membership Application Form, laid out compactly so
 * maximum content fits cleanly onto a single page.
 *
 * All labels and dropdown values (gender, marital status, relation, addresses)
 * are always rendered in English — even if selected while the UI was toggled
 * to Bangla — while dual English + Bangla person names (Applicant, Father,
 * Mother, Spouse, Nominee) render crisply together when provided.
 */
export async function downloadMembershipApplicationPdf(
  input: ApplicationFormPdfInput
): Promise<void> {
  const {
    applicantName,
    email,
    memberCode,
    status,
    submittedAt,
    fundName = 'Amanah Cooperative',
    registrationDetails: reg,
  } = input;

  const nominees = reg.nominees || [];
  const qrPayload = buildDigitalAgreementQrPayload({
    applicantName,
    memberCode,
    status,
    submittedAt,
    fundName,
    registrationDetails: reg,
  });

  // Load logo, photos, QR seal, identity scans, and render optional Bangla names to high-DPI PNGs in parallel
  const [
    projectLogoImg,
    qrDataUrl,
    memberPhoto,
    signatureImg,
    nidFrontImg,
    nidBackImg,
    nameBnImg,
    fatherNameBnImg,
    motherNameBnImg,
    spouseNameBnImg,
    nomineePhotos,
    nomineeIdentityImgs,
    nomineeNameBnImgs,
  ] = await Promise.all([
    loadImageForPdf('/brand-logo.png', true),
    generateAgreementQrDataUrl(qrPayload, 240),
    reg.gender === 'female' ? Promise.resolve(null) : loadImageForPdf(reg.photoUrl, false),
    loadImageForPdf(reg.signatureUrl, true),
    loadImageForPdf(reg.nidFrontUrl, false, 1200),
    loadImageForPdf(reg.nidBackUrl, false, 1200),
    renderBanglaNameImage(reg.nameBn),
    renderBanglaNameImage(reg.fatherNameBn),
    renderBanglaNameImage(reg.motherNameBn),
    renderBanglaNameImage(reg.spouseNameBn),
    Promise.all(
      nominees.map((n) =>
        n.gender === 'female' ? Promise.resolve(null) : loadImageForPdf(n.photoUrl, false)
      )
    ),
    Promise.all(
      nominees.map((n) =>
        Promise.all([
          loadImageForPdf(n.identityFrontUrl, false, 1200),
          loadImageForPdf(n.identityBackUrl, false, 1200),
        ])
      )
    ),
    Promise.all(nominees.map((n) => renderBanglaNameImage(n.nameBn))),
  ]);

  // Standard A4 (595.28 × 841.89 pt) kept compact for clean single-page dossier fit
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 595.28
  const pageHeight = doc.internal.pageSize.getHeight(); // 841.89
  const margin = 24;
  const contentWidth = pageWidth - margin * 2; // 547.28
  const bottomLimit = pageHeight - 30; // 811.89 (leaves clean clearance above footer)
  let y = margin;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      y = margin;
    }
  };

  const drawSectionBar = (sectionNum: string, title: string) => {
    ensureSpace(22);
    doc.setFillColor(236, 253, 245); // emerald-50
    doc.setDrawColor(167, 243, 208); // emerald-200
    doc.setLineWidth(0.6);
    doc.roundedRect(margin, y, contentWidth, 16.5, 3, 3, 'FD');

    doc.setFillColor(5, 150, 105); // emerald-600 inset accent pill (preserves rounded corners)
    doc.roundedRect(margin + 3.5, y + 3.2, 2.6, 10.1, 1.3, 1.3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(6, 95, 70); // emerald-800
    doc.text(`${sectionNum}. ${title}`, margin + 10.5, y + 11.2);
    y += 20;
  };

  // Header Left: Project Logo + Cooperative Identity (Dynamic vertical flow — zero overlap)
  const refBoxW = 204;
  const headerTopY = y;
  const logoSize = projectLogoImg ? 36 : 0;
  const headerTextX = margin + (projectLogoImg ? logoSize + 10 : 0);
  const headerLeftW = contentWidth - refBoxW - 14 - (projectLogoImg ? logoSize + 10 : 0);

  if (projectLogoImg) {
    doc.setFillColor(4, 120, 87); // #047857 institutional emerald tile matching AmanahLogo
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(0.5);
    doc.roundedRect(margin, headerTopY + 2, logoSize, logoSize, 6, 6, 'FD');
    drawFittedImage(doc, projectLogoImg, margin + 1, headerTopY + 3, logoSize - 2, logoSize - 2, 1);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.6);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(fundName, headerLeftW) as string[];
  const titleLineH = 13.5;
  doc.text(titleLines, headerTextX, headerTopY + 11);

  const subtitleY = headerTopY + 11 + (titleLines.length - 1) * titleLineH + 11;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  doc.setTextColor(5, 150, 105);
  doc.text('OFFICIAL MEMBERSHIP APPLICATION & DIGITAL AGREEMENT', headerTextX, subtitleY);

  const charterY = subtitleY + 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const charterLines = doc.splitTextToSize(
    'Shariah-Compliant · Interest-Free Qard Hasan · Constitution (Articles 1–22 · Rev. Dec 2026 · VISION-36)',
    headerLeftW
  ) as string[];
  doc.text(charterLines, headerTextX, charterY);
  const leftBottomY = Math.max(
    headerTopY + 2 + logoSize + 2,
    charterY + (charterLines.length - 1) * 9 + 3
  );

  // Header Right: Application Reference Box
  const refBoxX = pageWidth - margin - refBoxW;
  const refBoxY = headerTopY;
  const refBoxH = Math.max(46, leftBottomY - headerTopY);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.75);
  doc.roundedRect(refBoxX, refBoxY, refBoxW, refBoxH, 4, 4, 'FD');

  const submittedLabel = formatDateTime(submittedAt || new Date().toISOString());
  const refLines = [
    { k: 'Ref / Member ID:', v: memberCode || 'Pending' },
    { k: 'Status:', v: formatStatusEnglish(status) },
    { k: 'Submitted:', v: submittedLabel },
  ];
  const refStep = 12.5;
  const refStartY = refBoxY + (refBoxH - (refLines.length - 1) * refStep) / 2 + 2.5;
  refLines.forEach((line, idx) => {
    const ry = refStartY + idx * refStep;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(100, 116, 139);
    doc.text(line.k, refBoxX + 9, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(line.v, refBoxX + refBoxW - 9, ry, {
      align: 'right',
      maxWidth: refBoxW - 80,
    });
  });

  y = Math.max(leftBottomY, refBoxY + refBoxH) + 7;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  // =========================================================================
  // SECTION 01: Personal, Account & Employment Details + Passport Photo Box
  // =========================================================================
  drawSectionBar('01', 'PERSONAL, ACCOUNT & EMPLOYMENT INFORMATION');

  const photoBoxW = 92;
  const detailsGridW = contentWidth - photoBoxW - 10;
  const photoBoxX = margin + detailsGridW + 10;
  const section1TopY = y;

  type KeyValuePair = {
    label: string;
    value: string;
    mono?: boolean;
    banglaImg?: LoadedPdfImage | null;
  };

  const measureKeyValueRow = (w: number, pairs: KeyValuePair[]) => {
    const colW = w / pairs.length;
    let maxContentH = 9;
    const wrappedPerCol = pairs.map((p) => {
      doc.setFont(p.mono ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(7.9);
      const lines = doc.splitTextToSize(p.value || '—', colW - 11) as string[];
      const textH = lines.length * 8.8;
      const bnH = p.banglaImg ? 11.5 : 0;
      maxContentH = Math.max(maxContentH, textH + bnH);
      return lines;
    });
    const rowH = Math.max(22, 10 + maxContentH + 3.4);
    return { colW, wrappedPerCol, rowH };
  };

  const drawKeyValueRow = (
    x: number,
    w: number,
    pairs: KeyValuePair[],
    rowY: number
  ): number => {
    const { colW, wrappedPerCol, rowH } = measureKeyValueRow(w, pairs);

    pairs.forEach((p, idx) => {
      const cx = x + idx * colW;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.rect(cx, rowY, colW, rowH, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(p.label.toUpperCase(), cx + 5.5, rowY + 7.8);

      doc.setFont(p.mono ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(7.9);
      doc.setTextColor(15, 23, 42);
      doc.text(wrappedPerCol[idx], cx + 5.5, rowY + 16.8);

      if (p.banglaImg) {
        const bnY = rowY + 16.8 + (wrappedPerCol[idx].length - 1) * 8.8 + 2;
        drawLeftAlignedTextImage(doc, p.banglaImg, cx + 5.5, bnY, colW - 11, 9.5);
      }
    });

    return rowY + rowH;
  };

  const formattedApplicantDob = isoToDdMmYyyy(reg.dateOfBirth) || reg.dateOfBirth || '—';

  y = drawKeyValueRow(
    margin,
    detailsGridW,
    [
      { label: 'Full Legal Name', value: applicantName, banglaImg: nameBnImg },
      { label: 'Gender', value: normalizeGenderToEnglish(reg.gender) },
    ],
    y
  );
  y = drawKeyValueRow(
    margin,
    detailsGridW,
    [
      { label: "Father's Name", value: reg.fatherName || '—', banglaImg: fatherNameBnImg },
      { label: "Mother's Name", value: reg.motherName || '—', banglaImg: motherNameBnImg },
    ],
    y
  );
  y = drawKeyValueRow(
    margin,
    detailsGridW,
    reg.spouseName || reg.spouseNameBn
      ? [
          { label: 'Date of Birth', value: formattedApplicantDob, mono: true },
          {
            label: 'Marital Status',
            value: normalizeMaritalStatusToEnglish(reg.maritalStatus),
          },
          {
            label: 'Spouse Name',
            value: reg.spouseName || '—',
            banglaImg: spouseNameBnImg,
          },
        ]
      : [
          { label: 'Date of Birth', value: formattedApplicantDob, mono: true },
          {
            label: 'Marital Status',
            value: normalizeMaritalStatusToEnglish(reg.maritalStatus),
          },
        ],
    y
  );
  y = drawKeyValueRow(
    margin,
    detailsGridW,
    reg.secondaryEmail
      ? [
          { label: 'Primary Email', value: email, mono: true },
          { label: 'Secondary Email (Optional)', value: reg.secondaryEmail, mono: true },
          { label: 'Mobile Number', value: reg.mobile, mono: true },
        ]
      : [
          { label: 'Primary Email', value: email, mono: true },
          { label: 'Mobile Number', value: reg.mobile, mono: true },
        ],
    y
  );
  y = drawKeyValueRow(
    margin,
    detailsGridW,
    [
      { label: 'National ID (NID)', value: reg.nid, mono: true },
      { label: 'Reference (Existing Member)', value: reg.referenceMemberName },
    ],
    y
  );
  y = drawKeyValueRow(
    margin,
    detailsGridW,
    [
      { label: 'Occupation', value: reg.occupation },
      { label: 'Company / Organization', value: reg.companyOrganization },
    ],
    y
  );

  // Draw Passport Photo Frame on the right, flush with Section 01 table bottom
  const section1GridH = y - section1TopY;
  const photoFrameH = Math.max(120, section1GridH);
  const photoFooterH = 16;
  const photoAvailH = photoFrameH - photoFooterH;
  const innerSlotH = Math.min(118, photoAvailH - 12);
  const innerSlotW = photoBoxW - 12;
  const innerSlotX = photoBoxX + 6;
  const innerSlotY = section1TopY + (photoAvailH - innerSlotH) / 2 + 1;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.7);
  doc.roundedRect(photoBoxX, section1TopY, photoBoxW, photoFrameH, 4, 4, 'FD');

  if (memberPhoto) {
    drawFittedImage(doc, memberPhoto, innerSlotX - 2, innerSlotY - 2, innerSlotW + 4, innerSlotH + 4, 1);
  } else if (reg.gender === 'female') {
    doc.setDrawColor(167, 243, 208);
    doc.setLineDashPattern([3, 2], 0);
    doc.rect(innerSlotX, innerSlotY, innerSlotW, innerSlotH);
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(5, 150, 105);
    doc.text('Female', photoBoxX + photoBoxW / 2, innerSlotY + innerSlotH / 2 - 3, {
      align: 'center',
    });
    doc.text('Photo Exempt', photoBoxX + photoBoxW / 2, innerSlotY + innerSlotH / 2 + 7, {
      align: 'center',
    });
  } else {
    doc.setDrawColor(203, 213, 225);
    doc.setLineDashPattern([3, 2], 0);
    doc.rect(innerSlotX, innerSlotY, innerSlotW, innerSlotH);
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    doc.text('Applicant', photoBoxX + photoBoxW / 2, innerSlotY + innerSlotH / 2 - 3, {
      align: 'center',
    });
    doc.text('Photo', photoBoxX + photoBoxW / 2, innerSlotY + innerSlotH / 2 + 7, {
      align: 'center',
    });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text('APPLICANT PHOTO', photoBoxX + photoBoxW / 2, section1TopY + photoFrameH - 6, {
    align: 'center',
  });

  y = Math.max(y, section1TopY + photoFrameH) + 8;

  // =========================================================================
  // PRIMARY TRANSACTION BANK INFORMATION (if provided)
  // =========================================================================
  let nextSectionNumber = 2;
  const bank = reg.primaryBankInfo;
  const hasBankInfo = Boolean(
    bank?.bankName || bank?.branchName || bank?.accountName || bank?.accountNo
  );
  if (hasBankInfo) {
    ensureSpace(72);
    drawSectionBar(`0${nextSectionNumber}`, 'PRIMARY TRANSACTION BANK INFORMATION');
    nextSectionNumber += 1;

    y = drawKeyValueRow(
      margin,
      contentWidth,
      [
        { label: 'Bank Name', value: bank?.bankName || '—' },
        { label: 'Branch Name', value: bank?.branchName || '—' },
      ],
      y
    );
    y = drawKeyValueRow(
      margin,
      contentWidth,
      [
        { label: 'Account Name', value: bank?.accountName || '—' },
        { label: 'Account No', value: bank?.accountNo || '—', mono: Boolean(bank?.accountNo) },
      ],
      y
    );
    y += 8;
  }

  // =========================================================================
  // OPTIONAL SECTION: Social Media Profiles (if provided)
  // =========================================================================
  const social = reg.socialMedia;
  const hasSocial = Boolean(social?.whatsapp || social?.facebook || social?.linkedin);
  if (hasSocial) {
    ensureSpace(46);
    drawSectionBar(`0${nextSectionNumber}`, 'SOCIAL MEDIA PROFILES (OPTIONAL)');
    nextSectionNumber += 1;

    y = drawKeyValueRow(
      margin,
      contentWidth,
      [
        { label: 'WhatsApp', value: social?.whatsapp || '—', mono: Boolean(social?.whatsapp) },
        { label: 'Facebook Profile', value: social?.facebook || '—' },
        { label: 'LinkedIn Profile', value: social?.linkedin || '—' },
      ],
      y
    );
    y += 8;
  }

  // =========================================================================
  // RESIDENTIAL ADDRESSES
  // =========================================================================
  drawSectionBar(`0${nextSectionNumber}`, 'RESIDENTIAL ADDRESSES');
  nextSectionNumber += 1;

  const addrGap = 10;
  const addrColW = (contentWidth - addrGap) / 2;

  const buildAddressRows = (
    details: StructuredBdAddress | undefined,
    fallback: string
  ): Array<{ label: string; value: string }> => {
    if (details && (details.careOf || details.villageRoadHouse || details.district)) {
      return [
        { label: 'Care Of (C/O)', value: details.careOf || '—' },
        { label: 'Village / Road / House', value: details.villageRoadHouse || '—' },
        {
          label: 'Division / District',
          value: [details.division, details.district].filter(Boolean).join(' · ') || '—',
        },
        { label: 'Upazila / P.S.', value: details.upazila || '—' },
        {
          label: 'Post Office & Code',
          value: details.postOffice
            ? `${details.postOffice}${details.postCode ? ` (${details.postCode})` : ''}`
            : details.postCode || '—',
        },
      ];
    }
    return [{ label: 'Full Address', value: fallback || '—' }];
  };

  const presentRows = buildAddressRows(reg.presentAddressDetails, reg.presentAddress);
  const permanentRows = buildAddressRows(reg.permanentAddressDetails, reg.permanentAddress);

  const measureAddrCardHeight = (rows: Array<{ label: string; value: string }>) => {
    let h = 16; // title bar
    for (const r of rows) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      const valLines = doc.splitTextToSize(r.value, addrColW - 98) as string[];
      h += Math.max(14, valLines.length * 9 + 5);
    }
    return h + 3;
  };

  const addrBoxH = Math.max(
    measureAddrCardHeight(presentRows),
    measureAddrCardHeight(permanentRows)
  );
  ensureSpace(addrBoxH + 8);

  const drawAddressCard = (
    cardX: number,
    cardY: number,
    cardTitle: string,
    rows: Array<{ label: string; value: string }>,
    fixedH: number
  ) => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.65);
    doc.roundedRect(cardX, cardY, addrColW, fixedH, 4, 4, 'FD');

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(cardX, cardY, addrColW, 16, 4, 4, 'F');
    doc.rect(cardX, cardY + 10, addrColW, 6, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(cardX, cardY + 16, cardX + addrColW, cardY + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(30, 41, 59);
    doc.text(cardTitle, cardX + 8.5, cardY + 10.8);

    let ry = cardY + 16;
    rows.forEach((r, idx) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      const valLines = doc.splitTextToSize(r.value, addrColW - 98) as string[];
      const lineH = Math.max(14, valLines.length * 9 + 5);

      if (idx > 0) {
        doc.setDrawColor(241, 245, 249);
        doc.setLineWidth(0.45);
        doc.line(cardX + 6, ry, cardX + addrColW - 6, ry);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(100, 116, 139);
      doc.text(r.label, cardX + 8.5, ry + 9.8);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.7);
      doc.setTextColor(15, 23, 42);
      doc.text(valLines, cardX + 90, ry + 9.8);

      ry += lineH;
    });
  };

  drawAddressCard(margin, y, 'Present Address', presentRows, addrBoxH);
  drawAddressCard(margin + addrColW + addrGap, y, 'Permanent Address', permanentRows, addrBoxH);
  y += addrBoxH + 8;

  // =========================================================================
  // NOMINEE INFORMATION
  // =========================================================================
  drawSectionBar(
    `0${nextSectionNumber}`,
    `NOMINEE INFORMATION (${nominees.length} ${nominees.length === 1 ? 'NOMINEE' : 'NOMINEES'} · 100% SHARE ALLOCATION)`
  );
  nextSectionNumber += 1;

  if (nominees.length === 0) {
    ensureSpace(20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.9);
    doc.setTextColor(100, 116, 139);
    doc.text('No nominee details attached.', margin + 4, y + 9);
    y += 18;
  } else {
    nominees.forEach((nominee, idx) => {
      const nomPhoto = nomineePhotos[idx] || null;
      const nomNameBnImg = nomineeNameBnImgs[idx] || null;
      const nomPhotoW = 62;
      const nomPadX = 9;
      const nomInfoW = contentWidth - nomPadX * 2 - nomPhotoW - 10;
      const nomColGap = 10;
      const nomColW = (nomInfoW - nomColGap) / 2;
      const nomLblW = 62;
      const nomValMaxW = nomColW - nomLblW - 2;

      const wrapNomVal = (val: string, mono = false, maxW = nomValMaxW) => {
        doc.setFont(mono ? 'courier' : 'helvetica', 'normal');
        doc.setFontSize(7.7);
        return doc.splitTextToSize(val || '—', maxW) as string[];
      };

      const formattedNomDob =
        isoToDdMmYyyy(nominee.dateOfBirth) || nominee.dateOfBirth || '—';
      const nameLines = wrapNomVal(nominee.name);
      const relationLines = wrapNomVal(normalizeRelationToEnglish(nominee.relation));
      const dobLines = wrapNomVal(formattedNomDob, true);
      const genderLines = wrapNomVal(normalizeGenderToEnglish(nominee.gender));
      const occLines = wrapNomVal(nominee.occupation);
      const nidLines = wrapNomVal(nominee.nidOrBirthReg, true);
      const mobileLines = wrapNomVal(nominee.mobile || '—', true);
      const addrLines = wrapNomVal(nominee.address || '—', false, nomInfoW - nomLblW - 2);

      const extraBnH = nomNameBnImg ? 11 : 0;
      const row1H = Math.max(nameLines.length, relationLines.length) * 9 + 3 + extraBnH;
      const row2H = Math.max(dobLines.length, genderLines.length) * 9 + 3;
      const row3H = Math.max(occLines.length, nidLines.length) * 9 + 3;
      const row4H = mobileLines.length * 9 + 3;
      const row5H = Math.max(12.5, addrLines.length * 9 + 3);
      const nomHeaderH = 16;
      const cardH = Math.max(
        84 + extraBnH,
        nomHeaderH + 10 + row1H + row2H + row3H + row4H + row5H + 5
      );
      ensureSpace(cardH + 6);

      const cardY = y;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.65);
      doc.roundedRect(margin, cardY, contentWidth, cardH, 4, 4, 'FD');

      // Nominee card header bar
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, cardY, contentWidth, nomHeaderH, 4, 4, 'F');
      doc.rect(margin, cardY + 10, contentWidth, 6, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, cardY + nomHeaderH, margin + contentWidth, cardY + nomHeaderH);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      const nomTitle = nominees.length > 1 ? `Nominee #${idx + 1}` : 'Nominee';
      doc.text(nomTitle, margin + nomPadX, cardY + 10.8);

      // Share badge on right
      const shareText = `${nominee.sharePercentage}% Share`;
      doc.setFillColor(209, 250, 229);
      doc.roundedRect(margin + contentWidth - 65, cardY + 2.75, 56, 10.5, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(6, 95, 70);
      doc.text(shareText, margin + contentWidth - 37, cardY + 10.1, { align: 'center' });

      // Nominee details grid
      const colA = margin + nomPadX;
      const colB = colA + nomColW + nomColGap;
      let ny = cardY + nomHeaderH + 10;

      const drawNomFieldLines = (
        fx: number,
        fy: number,
        lbl: string,
        lines: string[],
        mono = false
      ) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text(`${lbl}:`, fx, fy);
        doc.setFont(mono ? 'courier' : 'helvetica', 'normal');
        doc.setFontSize(7.7);
        doc.setTextColor(15, 23, 42);
        doc.text(lines, fx + nomLblW, fy);
      };

      drawNomFieldLines(colA, ny, 'Full Name', nameLines);
      drawNomFieldLines(colB, ny, 'Relation', relationLines);
      if (nomNameBnImg) {
        const bnY = ny + (nameLines.length - 1) * 9 + 2;
        drawLeftAlignedTextImage(doc, nomNameBnImg, colA + nomLblW, bnY, nomValMaxW, 9);
      }
      ny += row1H;

      drawNomFieldLines(colA, ny, 'Date of Birth', dobLines, true);
      drawNomFieldLines(colB, ny, 'Gender', genderLines);
      ny += row2H;

      drawNomFieldLines(colA, ny, 'Occupation', occLines);
      drawNomFieldLines(colB, ny, 'NID / Birth Reg', nidLines, true);
      ny += row3H;

      drawNomFieldLines(colA, ny, 'Mobile', mobileLines, true);
      ny += row4H;

      drawNomFieldLines(colA, ny, 'Address', addrLines);

      // Nominee photo box on the right, vertically centered inside card body
      const nPhotoX = margin + contentWidth - nomPhotoW - nomPadX;
      const bodyTopY = cardY + nomHeaderH;
      const bodyH = cardH - nomHeaderH;
      const nPhotoH = Math.min(62, Math.max(50, bodyH - 12));
      const nPhotoY = bodyTopY + (bodyH - nPhotoH) / 2;

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(nPhotoX, nPhotoY, nomPhotoW, nPhotoH, 3, 3, 'FD');

      if (nominee.gender === 'female') {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(5, 150, 105);
        doc.text('Female', nPhotoX + nomPhotoW / 2, nPhotoY + nPhotoH / 2 - 2, {
          align: 'center',
        });
        doc.text('Photo Exempt', nPhotoX + nomPhotoW / 2, nPhotoY + nPhotoH / 2 + 7, {
          align: 'center',
        });
      } else if (nomPhoto) {
        drawFittedImage(doc, nomPhoto, nPhotoX + 2, nPhotoY + 2, nomPhotoW - 4, nPhotoH - 4, 1);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(148, 163, 184);
        doc.text('Nominee', nPhotoX + nomPhotoW / 2, nPhotoY + nPhotoH / 2 - 2, {
          align: 'center',
        });
        doc.text('Photo', nPhotoX + nomPhotoW / 2, nPhotoY + nPhotoH / 2 + 7, {
          align: 'center',
        });
      }

      y = cardY + cardH + 6;
    });
    y += 2;
  }

  // =========================================================================
  // DIGITAL AGREEMENT DECLARATION, ATTACHMENTS CHECKLIST & 300x80 SIGNATURE BLOCK
  // Pre-measure full block so Section 04 stays intact with signatures
  // =========================================================================
  const agreement = reg.digitalAgreement;
  const declarationText =
    agreement?.declarationText ||
    `I hereby declare that all personal, address, employment, and nominee information provided in this membership application is true, accurate, and complete. By signing and submitting this application, I execute my official Digital Membership Agreement with ${fundName} and agree to abide by the Constitution Charter (Articles 1–22 · Rev. Dec 2026 · VISION-36) and governance policies, including monthly savings obligations and Shariah-compliant interest-free Qard Hasan principles.`;
  const agreementMetaLine = agreement
    ? `Agreement ID: ${agreement.agreementId}  ·  Signed: ${formatDateTime(agreement.signedAt)}${
        agreement.activatedAt ? `  ·  Activated: ${formatDateTime(agreement.activatedAt)}` : ''
      }  ·  SHA-256: ${agreement.sha256Hash.slice(0, 16).toUpperCase()}…`
    : null;

  const checklistPairs: KeyValuePair[] = [
    {
      label: 'Member Portrait Photo',
      value: reg.photoUrl
        ? 'Attached'
        : reg.gender === 'female'
          ? 'Exempt (Female)'
          : 'Not Attached',
    },
    {
      label: 'Applicant NID Scans',
      value:
        reg.nidFrontUrl && reg.nidBackUrl
          ? 'Attached (Front & Back)'
          : reg.nidFrontUrl || reg.nidBackUrl
            ? 'Partial Upload'
            : 'Not Attached',
    },
    {
      label: 'Signature (300 × 80 px)',
      value: reg.signatureUrl ? 'Attached (Verified)' : 'Not Attached',
    },
    {
      label: 'Digital Membership Agreement',
      value: agreement
        ? `Saved · ${agreement.agreementId}`
        : reg.agreementPhotoUrl
          ? 'Attached (Legacy Upload)'
          : 'Saved (Encrypted Record)',
      mono: Boolean(agreement),
    },
  ];
  const checklistRowH = measureKeyValueRow(contentWidth, checklistPairs).rowH;

  const hasQr = Boolean(qrDataUrl);
  const qrColW = hasQr ? 74 : 0;
  const declPadX = 9;
  const declTextW = contentWidth - declPadX * 2 - (hasQr ? qrColW + 10 : 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  const declLines = doc.splitTextToSize(declarationText, declTextW) as string[];
  const declLineH = 9.4;

  let metaLines: string[] = [];
  if (agreementMetaLine) {
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.4);
    metaLines = doc.splitTextToSize(agreementMetaLine, declTextW) as string[];
  }

  const declBodyBottomY = 11.5 + (declLines.length - 1) * declLineH;
  const declTextH = agreementMetaLine
    ? declBodyBottomY + 6.5 + 9.5 + (metaLines.length - 1) * 8 + 7.5
    : declBodyBottomY + 8.5;
  const declH = Math.max(declTextH, hasQr ? 70 : 0);
  const sigBoxH = 68;
  const totalSection4H = 20 + checklistRowH + 6 + declH + 6 + sigBoxH;

  ensureSpace(totalSection4H);
  drawSectionBar(`0${nextSectionNumber}`, 'DIGITAL AGREEMENT DECLARATION, VERIFICATION & SIGNATURES');

  // Attachments & Digital Agreement Verification Strip
  y = drawKeyValueRow(margin, contentWidth, checklistPairs, y);
  y += 6;

  // Declaration Box + Embedded QR Verification Seal
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.55);
  doc.roundedRect(margin, y, contentWidth, declH, 4, 4, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(51, 65, 85);
  doc.text(declLines, margin + declPadX, y + 11.5);

  if (agreementMetaLine) {
    const metaDividerY = y + declBodyBottomY + 6.5;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.4);
    doc.line(margin + declPadX, metaDividerY, margin + declPadX + declTextW, metaDividerY);

    doc.setFont('courier', 'bold');
    doc.setFontSize(6.4);
    doc.setTextColor(5, 150, 105);
    doc.text(metaLines, margin + declPadX, metaDividerY + 9.5);
  }

  if (qrDataUrl) {
    const qrDividerX = margin + contentWidth - qrColW - 4;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.45);
    doc.line(qrDividerX, y + 6, qrDividerX, y + declH - 6);

    const qrBoxSize = 48;
    const qrBlockH = qrBoxSize + 8.5;
    const qrX = qrDividerX + (qrColW + 4 - qrBoxSize) / 2;
    const qrY = y + (declH - qrBlockH) / 2;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.roundedRect(qrX, qrY, qrBoxSize, qrBoxSize, 2.5, 2.5, 'FD');
    doc.addImage(qrDataUrl, 'PNG', qrX + 1.5, qrY + 1.5, qrBoxSize - 3, qrBoxSize - 3, undefined, 'FAST');
    if (/^https?:\/\//i.test(qrPayload)) {
      doc.link(qrX, qrY, qrBoxSize, qrBoxSize, { url: qrPayload });
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(51, 65, 85);
    doc.text('SCAN TO VERIFY', qrDividerX + (qrColW + 4) / 2, qrY + qrBoxSize + 7.5, {
      align: 'center',
    });
  }
  y += declH + 6;

  // Dual Signature Blocks (Applicant 300x80 Signature + Admin Office Use Only)
  const sigBoxGap = 12;
  const sigBoxW = (contentWidth - sigBoxGap) / 2;

  // Left: Applicant Signature
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.65);
  doc.roundedRect(margin, y, sigBoxW, sigBoxH, 4, 4, 'FD');

  const sigFrameW = 120;
  const sigFrameH = 32; // exact 300x80 (15:4) proportion
  const sigFrameX = margin + (sigBoxW - sigFrameW) / 2;
  const sigFrameY = y + 5.5;

  if (signatureImg) {
    drawFittedImage(doc, signatureImg, sigFrameX, sigFrameY, sigFrameW, sigFrameH, 2);
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('Applicant Signature (300 × 80 px)', margin + sigBoxW / 2, sigFrameY + 18, {
      align: 'center',
    });
  }

  doc.setDrawColor(148, 163, 184);
  doc.line(margin + 22, y + 43, margin + sigBoxW - 22, y + 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(30, 41, 59);
  doc.text('Applicant Signature', margin + sigBoxW / 2, y + 53, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(`${applicantName} · ${submittedLabel}`, margin + sigBoxW / 2, y + 61.5, {
    align: 'center',
    maxWidth: sigBoxW - 14,
  });

  // Right: Office Use Only (Admin Verification)
  const rightSigX = margin + sigBoxW + sigBoxGap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.65);
  doc.roundedRect(rightSigX, y, sigBoxW, sigBoxH, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text('FOR OFFICE USE ONLY', rightSigX + sigBoxW / 2, y + 11.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('Official Member ID:', rightSigX + 18, y + 23);
  doc.text('Approval Date:', rightSigX + 18, y + 33.5);

  doc.setDrawColor(180, 192, 206);
  doc.setLineWidth(0.5);
  doc.line(rightSigX + 86, y + 23.5, rightSigX + sigBoxW - 18, y + 23.5);
  doc.line(rightSigX + 86, y + 34, rightSigX + sigBoxW - 18, y + 34);

  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.65);
  doc.line(rightSigX + 22, y + 43, rightSigX + sigBoxW - 22, y + 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(30, 41, 59);
  doc.text('Authorized Administrator Signature & Seal', rightSigX + sigBoxW / 2, y + 53, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(`${fundName} Administration`, rightSigX + sigBoxW / 2, y + 61.5, {
    align: 'center',
    maxWidth: sigBoxW - 14,
  });

  // =========================================================================
  // APPENDIX PAGE(S): OFFICIAL IDENTITY DOCUMENT ATTACHMENTS
  // Automatically appended whenever Applicant NID or Nominee Identity scans exist
  // =========================================================================
  const hasAnyIdentityAttachments = Boolean(
    reg.nidFrontUrl ||
      reg.nidBackUrl ||
      nominees.some((n) => Boolean(n.identityFrontUrl || n.identityBackUrl))
  );

  if (hasAnyIdentityAttachments) {
    doc.addPage();
    y = margin;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('APPENDIX — OFFICIAL IDENTITY DOCUMENT ATTACHMENTS', margin, y + 8);
    y += 20;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(71, 85, 105);
    const appendixMeta = [
      `Applicant: ${applicantName}`,
      memberCode ? `Member ID: ${memberCode}` : null,
      agreement ? `Agreement ID: ${agreement.agreementId}` : null,
    ]
      .filter(Boolean)
      .join('  ·  ');
    doc.text(appendixMeta, margin, y, { maxWidth: contentWidth });
    y += 8;

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.7);
    doc.line(margin, y, pageWidth - margin, y);
    y += 10;

    const drawAttachmentSlot = (
      slotX: number,
      slotY: number,
      slotW: number,
      slotH: number,
      title: string,
      img: LoadedPdfImage | null,
      sourceUrl?: string,
      emptyNote = 'Not uploaded'
    ) => {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.55);
      doc.roundedRect(slotX, slotY, slotW, slotH, 3.5, 3.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);
      doc.text(title, slotX + 7, slotY + 11.5);

      const frameX = slotX + 6;
      const frameY = slotY + 16;
      const frameW = slotW - 12;
      const frameH = slotH - 22;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(frameX, frameY, frameW, frameH, 2.5, 2.5, 'FD');

      if (img) {
        drawFittedImage(doc, img, frameX, frameY, frameW, frameH, 3);
        if (sourceUrl && /^https?:\/\//i.test(sourceUrl)) {
          doc.link(frameX, frameY, frameW, frameH, { url: sourceUrl });
        }
      } else if (sourceUrl) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(5, 150, 105);
        doc.text('Uploaded on file (click to open original scan)', frameX + frameW / 2, frameY + frameH / 2 - 4, {
          align: 'center',
          maxWidth: frameW - 14,
        });
        doc.setFont('courier', 'normal');
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text(sourceUrl.slice(0, 56), frameX + frameW / 2, frameY + frameH / 2 + 8, {
          align: 'center',
          maxWidth: frameW - 14,
        });
        if (/^https?:\/\//i.test(sourceUrl)) {
          doc.link(frameX, frameY, frameW, frameH, { url: sourceUrl });
        }
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(148, 163, 184);
        doc.text(emptyNote, frameX + frameW / 2, frameY + frameH / 2 + 2, {
          align: 'center',
          maxWidth: frameW - 16,
        });
      }
    };

    // Applicant NID Card (Front & Back)
    if (reg.nidFrontUrl || reg.nidBackUrl) {
      const cardHeaderH = 18;
      const slotH = 152;
      const cardH = cardHeaderH + slotH + 14;
      ensureSpace(cardH + 8);

      const cardY = y;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.65);
      doc.roundedRect(margin, cardY, contentWidth, cardH, 4, 4, 'FD');

      doc.setFillColor(236, 253, 245);
      doc.roundedRect(margin, cardY, contentWidth, cardHeaderH, 4, 4, 'F');
      doc.rect(margin, cardY + 12, contentWidth, 6, 'F');
      doc.setDrawColor(167, 243, 208);
      doc.line(margin, cardY + cardHeaderH, margin + contentWidth, cardY + cardHeaderH);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.1);
      doc.setTextColor(6, 95, 70);
      doc.text('A. APPLICANT NATIONAL ID (NID) — FRONT & BACK', margin + 8, cardY + 12);

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.3);
      doc.setTextColor(15, 23, 42);
      doc.text(`NID: ${reg.nid || '—'}`, margin + contentWidth - 8, cardY + 12, { align: 'right' });

      const slotGap = 10;
      const slotW = (contentWidth - 16 - slotGap) / 2;
      const slotY = cardY + cardHeaderH + 7;
      drawAttachmentSlot(
        margin + 8,
        slotY,
        slotW,
        slotH,
        'Applicant NID — Front Side',
        nidFrontImg,
        reg.nidFrontUrl,
        'NID front side not uploaded'
      );
      drawAttachmentSlot(
        margin + 8 + slotW + slotGap,
        slotY,
        slotW,
        slotH,
        'Applicant NID — Back Side',
        nidBackImg,
        reg.nidBackUrl,
        'NID back side not uploaded'
      );

      y = cardY + cardH + 10;
    }

    // Nominee Identity Documents (NID Front & Back / Birth Registration)
    nominees.forEach((nominee, idx) => {
      const [nFrontImg, nBackImg] = nomineeIdentityImgs[idx] || [null, null];
      const hasNomineeDocs = Boolean(nominee.identityFrontUrl || nominee.identityBackUrl);
      if (!hasNomineeDocs) return;

      const isBirthReg = nominee.identityDocType === 'birth_reg';
      const docTypeLabel = isBirthReg ? 'Birth Registration Certificate' : 'National ID (NID)';
      const hasFemaleBlurNote = nominee.gender === 'female' && !isBirthReg;

      const cardHeaderH = 20;
      const slotH = 148;
      const noteH = hasFemaleBlurNote ? 12 : 0;
      const cardH = cardHeaderH + slotH + 14 + noteH;
      ensureSpace(cardH + 8);

      const cardY = y;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.65);
      doc.roundedRect(margin, cardY, contentWidth, cardH, 4, 4, 'FD');

      doc.setFillColor(241, 245, 249);
      doc.roundedRect(margin, cardY, contentWidth, cardHeaderH, 4, 4, 'F');
      doc.rect(margin, cardY + 14, contentWidth, 6, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, cardY + cardHeaderH, margin + contentWidth, cardY + cardHeaderH);

      const nomTitle =
        nominees.length > 1 ? `B.${idx + 1}. Nominee #${idx + 1}` : 'B. Nominee';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${nomTitle}: ${nominee.name} (${normalizeRelationToEnglish(nominee.relation)}) · ${docTypeLabel}`,
        margin + 8,
        cardY + 13,
        { maxWidth: contentWidth - 135 }
      );

      doc.setFont('courier', 'bold');
      doc.setFontSize(7.1);
      doc.setTextColor(51, 65, 85);
      doc.text(`ID: ${nominee.nidOrBirthReg || '—'}`, margin + contentWidth - 8, cardY + 13, {
        align: 'right',
      });

      const slotGap = 10;
      const slotW = (contentWidth - 16 - slotGap) / 2;
      const slotY = cardY + cardHeaderH + 7;
      drawAttachmentSlot(
        margin + 8,
        slotY,
        slotW,
        slotH,
        isBirthReg ? 'Birth Registration — Front / Certificate' : 'Nominee NID — Front Side',
        nFrontImg,
        nominee.identityFrontUrl,
        'Front side not uploaded'
      );
      drawAttachmentSlot(
        margin + 8 + slotW + slotGap,
        slotY,
        slotW,
        slotH,
        isBirthReg ? 'Birth Registration — Back Side (Optional)' : 'Nominee NID — Back Side',
        nBackImg,
        nominee.identityBackUrl,
        isBirthReg ? 'Optional for Birth Registration (Not Uploaded)' : 'Back side not uploaded'
      );

      if (hasFemaleBlurNote) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(6.8);
        doc.setTextColor(5, 150, 105);
        doc.text(
          'Privacy Note: Photo on female nominee NID may be blurred by the applicant prior to submission.',
          margin + 8,
          slotY + slotH + 11
        );
      }

      y = cardY + cardH + 10;
    });
  }

  // =========================================================================
  // FOOTER ON EVERY PAGE
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.55);
    doc.line(margin, pageHeight - 22, pageWidth - margin, pageHeight - 22);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${fundName} · Official Digital Membership Agreement · A4`,
      margin,
      pageHeight - 11.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 11.5, {
      align: 'right',
    });
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSegment(memberCode || applicantName) || 'applicant';
  doc.save(`amanah-digital-agreement-${slug}-${dateStamp}.pdf`);
}
