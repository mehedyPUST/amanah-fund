import { jsPDF } from 'jspdf';
import type { LoanRequest, SignedLoanApplicationDocument } from '../types/coop.ts';
import { buildSemanticDownloadFileName } from './fileNames.ts';
import { formatDateOnly, formatDateTime, formatMoney } from './format.ts';

function containsNonAscii(str: string): boolean {
  return /[^\u0000-\u007F]/.test(str);
}

function renderTextToPngDataUrl(
  text: string,
  fontSizePx = 22,
  color = '#0f172a',
  bold = false
): { dataUrl: string; widthPx: number; heightPx: number } | null {
  if (typeof document === 'undefined' || !text.trim()) return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const fontFamily = '"Noto Sans Bengali", "Hind Siliguri", system-ui, sans-serif';
  const font = `${bold ? '700' : '400'} ${fontSizePx}px ${fontFamily}`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const w = Math.max(20, Math.ceil(metrics.width + 12));
  const h = Math.ceil(fontSizePx * 1.45);
  canvas.width = w;
  canvas.height = h;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 4, h / 2);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthPx: w,
    heightPx: h,
  };
}

function drawSafeLine(
  doc: jsPDF,
  x: number,
  y: number,
  text: string,
  options?: { fontSize?: number; bold?: boolean; color?: [number, number, number]; maxWidthMm?: number }
) {
  const fontSize = options?.fontSize ?? 9.5;
  const bold = Boolean(options?.bold);
  const color = options?.color ?? [15, 23, 42];
  const maxWidthMm = options?.maxWidthMm ?? 170;

  if (!containsNonAscii(text)) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, maxWidthMm) as string[];
    doc.text(lines, x, y);
    return lines.length * (fontSize * 0.44);
  }

  const hex = `#${color.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const img = renderTextToPngDataUrl(text, Math.round(fontSize * 2.2), hex, bold);
  if (!img) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.text(text.replace(/[^\u0000-\u007F]/g, '?'), x, y);
    return fontSize * 0.5;
  }
  const mmPerPx = 0.14;
  const targetW = Math.min(maxWidthMm, img.widthPx * mmPerPx);
  const targetH = (img.heightPx / img.widthPx) * targetW;
  doc.addImage(img.dataUrl, 'PNG', x, y - targetH * 0.72, targetW, targetH);
  return Math.max(4.8, targetH + 0.8);
}

export function buildLoanSignedDossierJsonBlob(
  docData: SignedLoanApplicationDocument
): Blob {
  return new Blob([JSON.stringify(docData, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
}

export function downloadLoanSignedJson(
  loan: LoanRequest,
  docData: SignedLoanApplicationDocument
): void {
  if (typeof window === 'undefined') return;
  const blob = buildLoanSignedDossierJsonBlob(docData);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = buildSemanticDownloadFileName({
    category: 'qard-hasan-dossier',
    scope: docData.applicationId || loan.id,
    ext: 'json',
  });
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadLoanSignedDossierPdf(params: {
  loan: LoanRequest;
  docData: SignedLoanApplicationDocument;
  fundName?: string;
}): Promise<void> {
  const { loan, docData, fundName = 'Amanah Cooperative Society' } = params;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const ccy = docData.request.currency || 'BDT';
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 276) {
      pdf.addPage();
      y = 18;
    }
  };

  // Top Banner
  pdf.setFillColor(2, 25, 35);
  pdf.rect(0, 0, 210, 32, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(fundName, 14, 13);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.setTextColor(110, 231, 183);
  pdf.text('QARD HASAN SIGNED APPLICATION & COMMITTEE DOSSIER (0% INTEREST)', 14, 19.5);
  pdf.setFontSize(8.5);
  pdf.setTextColor(203, 213, 225);
  pdf.text(`Application ID: ${docData.applicationId}   |   Record ID: ${docData.loanId}`, 14, 26);

  y = 40;

  // Section 1: Application Summary & Eligibility
  pdf.setFillColor(241, 245, 249);
  pdf.roundedRect(14, y, 182, 34, 2, 2, 'F');
  y += 6;
  drawSafeLine(pdf, 18, y, `Applicant: ${docData.applicant.name} (${docData.applicant.memberCode})`, {
    bold: true,
    fontSize: 10.5,
  });
  y += 5.5;
  drawSafeLine(
    pdf,
    18,
    y,
    `Requested: ${formatMoney(docData.request.amount, ccy)} across ${docData.request.installmentMonths} months (${formatMoney(docData.request.monthlyInstallment, ccy)}/mo) · Status: ${docData.status.replace(/_/g, ' ').toUpperCase()}`,
    { fontSize: 9 }
  );
  y += 5.5;
  drawSafeLine(
    pdf,
    18,
    y,
    `Eligibility Limit: ${formatMoney(docData.eligibilitySnapshot.effectiveMaxLoanAmount, ccy)} (${docData.eligibilitySnapshot.capRule}) · Own Savings: ${formatMoney(docData.eligibilitySnapshot.memberTotalSavings, ccy)}`,
    { fontSize: 8.5, color: [51, 65, 85] }
  );
  y += 5.5;
  drawSafeLine(
    pdf,
    18,
    y,
    `Purpose: ${docData.request.purpose}   |   Channel: ${(docData.request.channel || 'bank').toUpperCase()} · ${docData.request.provider || '-'} (${docData.request.disbursementAccountMasked || 'Encrypted'})`,
    { fontSize: 8.5, color: [51, 65, 85], maxWidthMm: 174 }
  );
  y += 14;

  // Section 2: Applicant Digital Signature
  ensureSpace(28);
  drawSafeLine(pdf, 14, y, '1. APPLICANT VERIFIED SIGNATURE', {
    bold: true,
    fontSize: 10,
    color: [6, 95, 70],
  });
  y += 5.5;
  const sig = docData.applicantSignature;
  const stepA = drawSafeLine(pdf, 14, y, sig.statement, {
    fontSize: 8.5,
    color: [30, 41, 59],
    maxWidthMm: 180,
  });
  y += stepA + 2;
  drawSafeLine(
    pdf,
    14,
    y,
    `Verified via: ${sig.authMethod.toUpperCase()}   |   Signed At: ${formatDateTime(sig.signedAt)}   |   Hash: ${sig.signatureHash.slice(0, 24)}...`,
    { fontSize: 8, color: [71, 85, 105] }
  );
  y += 9;

  // Section 3: Shura Committee Signatures
  ensureSpace(35);
  drawSafeLine(
    pdf,
    14,
    y,
    `2. SHURA COMMITTEE VERIFICATION (${docData.shuraReviews.filter((r) => r.decision === 'approve').length} / ${docData.shuraRequiredSignatures} SIGNATURES)`,
    { bold: true, fontSize: 10, color: [6, 95, 70] }
  );
  y += 6;

  if (docData.shuraReviews.length === 0) {
    drawSafeLine(pdf, 14, y, 'Pending Shura Committee signatures.', {
      fontSize: 8.5,
      color: [100, 116, 139],
    });
    y += 7;
  } else {
    for (const review of docData.shuraReviews) {
      ensureSpace(12);
      const badge = review.decision === 'approve' ? 'SIGNED / APPROVED' : 'DECLINED (RETURNED)';
      const line = `• ${review.memberName} (${review.memberCode}) — ${badge} — ${formatDateTime(review.reviewedAt)} — Sig: ${review.signatureHash.slice(0, 14)}...`;
      const h1 = drawSafeLine(pdf, 16, y, line, {
        fontSize: 8.5,
        color: review.decision === 'approve' ? [15, 23, 42] : [185, 28, 28],
        maxWidthMm: 178,
      });
      y += h1 + 1.2;
      if (review.reason) {
        const h2 = drawSafeLine(pdf, 20, y, `Note / Reason: ${review.reason}`, {
          fontSize: 8,
          color: [100, 116, 139],
          maxWidthMm: 172,
        });
        y += h2 + 1.5;
      }
    }
    y += 3;
  }

  // Section 4: Accounts Committee Disbursement
  ensureSpace(28);
  drawSafeLine(pdf, 14, y, '3. ACCOUNTS COMMITTEE DISBURSEMENT RECORD', {
    bold: true,
    fontSize: 10,
    color: [6, 95, 70],
  });
  y += 6;
  if (!docData.accountsDisbursement) {
    drawSafeLine(pdf, 14, y, 'Awaiting Accounts Committee Bank/MFS disbursement confirmation.', {
      fontSize: 8.5,
      color: [100, 116, 139],
    });
    y += 8;
  } else {
    const d = docData.accountsDisbursement;
    const h = drawSafeLine(
      pdf,
      14,
      y,
      `Disbursed By: ${d.disbursedByName}${d.disbursedByCode ? ` (${d.disbursedByCode})` : ''}   |   Channel: ${d.channel.toUpperCase()} (${d.provider})   |   TrxID: ${d.transactionNumber}`,
      { fontSize: 8.5, color: [15, 23, 42], maxWidthMm: 180 }
    );
    y += h + 1.5;
    drawSafeLine(
      pdf,
      14,
      y,
      `Disbursed At: ${formatDateTime(d.disbursedAt)}   |   First Installment Due: ${formatDateOnly(docData.request.firstInstallmentDueDate || '')}   |   Sig: ${d.signatureHash.slice(0, 20)}...`,
      { fontSize: 8, color: [71, 85, 105] }
    );
    y += 8;
  }

  // Section 5: Installment Schedule
  if (loan.installments?.length > 0) {
    ensureSpace(24);
    const dueMatch = /^\d{4}-\d{2}-(\d{2})/.exec(loan.installments[0]?.dueDate || '');
    const dueDay = dueMatch ? Math.min(31, Math.max(1, Number(dueMatch[1]))) : 10;
    const mod100 = dueDay % 100;
    const suffix =
      mod100 >= 11 && mod100 <= 13
        ? 'TH'
        : dueDay % 10 === 1
          ? 'ST'
          : dueDay % 10 === 2
            ? 'ND'
            : dueDay % 10 === 3
              ? 'RD'
              : 'TH';
    drawSafeLine(
      pdf,
      14,
      y,
      `4. REPAYMENT INSTALLMENT SCHEDULE (0% QARD HASAN — DUE ${dueDay}${suffix} MONTHLY)`,
      {
        bold: true,
        fontSize: 10,
        color: [6, 95, 70],
      }
    );
    y += 6;
    for (const inst of loan.installments) {
      ensureSpace(7);
      drawSafeLine(
        pdf,
        16,
        y,
        `#${String(inst.installmentNumber).padStart(2, '0')}   Due: ${formatDateOnly(inst.dueDate)}   Amount: ${formatMoney(inst.amount, ccy)}   Status: ${inst.status.replace(/_/g, ' ').toUpperCase()}`,
        { fontSize: 8.5, color: [30, 41, 59] }
      );
      y += 5;
    }
    y += 4;
  }

  ensureSpace(14);
  pdf.setDrawColor(203, 213, 225);
  pdf.line(14, y, 196, y);
  y += 5;
  drawSafeLine(
    pdf,
    14,
    y,
    `Document Integrity SHA-256: ${docData.documentSha256}`,
    { fontSize: 7.5, color: [100, 116, 139] }
  );

  pdf.save(
    buildSemanticDownloadFileName({
      category: 'qard-hasan-dossier',
      scope: docData.applicationId || loan.id,
      ext: 'pdf',
    })
  );
}
