import { jsPDF } from 'jspdf';
import type {
  FundConfig,
  MonthlyPaymentOrderRow,
  MonthlyPaymentOrderStatus,
  MonthlyPaymentOrdersReport,
  PublicUser,
} from '../types/coop.ts';
import { buildSemanticDownloadFileName } from './fileNames.ts';
import { formatDateTime, round2 } from './format.ts';

export interface MonthlyPaymentOrdersPdfOptions {
  report: MonthlyPaymentOrdersReport;
  rows: MonthlyPaymentOrderRow[];
  isFiltered: boolean;
  filterLabel?: string;
  preparedBy: PublicUser | null;
}

function formatFullMonthLabel(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function fmtAmount(amount: number, currency: FundConfig['currency'], showZeroAsDash = true): string {
  const rounded = round2(amount || 0);
  if (showZeroAsDash && rounded === 0) return '-';
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(rounded));
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${currency} ${formatted}`;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 3))}...`;
}

function formatScope(row: MonthlyPaymentOrderRow): string {
  const parts: string[] = [];
  if (row.savingsDueMonthsCount > 0) {
    parts.push(`${row.savingsDueMonthsCount}m sav`);
  }
  if (row.kistiDueCount > 0) {
    parts.push(`${row.kistiDueCount} kisti`);
  }
  if (parts.length === 0) return row.totalInFlightSubmitted > 0 ? 'In review' : 'Clear';
  return parts.join(' + ');
}

function formatDestination(row: MonthlyPaymentOrderRow): string {
  const p2pCodes = Array.from(new Set(row.p2pDestinations.map((d) => d.recipientCode)));
  if (row.route === 'none') {
    return row.totalInFlightSubmitted > 0 ? 'P2P verifying' : 'No payment due';
  }
  if (row.route === 'central') {
    return 'Central Bank Account';
  }
  if (row.route === 'p2p') {
    return p2pCodes.length > 0 ? `P2P: ${p2pCodes.join(', ')}` : 'P2P Direct';
  }
  return p2pCodes.length > 0
    ? `P2P: ${p2pCodes.join(', ')} + Central`
    : 'Split: P2P + Central';
}

function statusMeta(status: MonthlyPaymentOrderStatus): {
  label: string;
  color: [number, number, number];
} {
  switch (status) {
    case 'settled':
      return { label: 'Settled', color: [5, 150, 105] };
    case 'in_review':
      return { label: 'In Review', color: [79, 70, 229] };
    case 'p2p_assigned':
      return { label: 'P2P Assigned', color: [3, 105, 161] };
    case 'split':
      return { label: 'Split Order', color: [180, 83, 9] };
    case 'central_due':
    default:
      return { label: 'Central Due', color: [190, 18, 60] };
  }
}

function formatChannelLabel(channel?: string, provider?: string): string {
  const base = provider?.trim();
  if (base) return base;
  switch (channel) {
    case 'bank':
      return 'Bank Account';
    case 'mfs':
      return 'Mobile Banking';
    default:
      return 'Central Account';
  }
}

export function exportMonthlyPaymentOrdersPdf({
  report,
  rows,
  isFiltered,
  filterLabel,
  preparedBy,
}: MonthlyPaymentOrdersPdfOptions): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 841.89 pt
  const pageHeight = doc.internal.pageSize.getHeight(); // 595.28 pt
  const marginX = 28;
  const contentWidth = pageWidth - marginX * 2; // 785.89 pt
  const footerReserve = 34;

  const ccy = report.currency || 'BDT';
  const fullMonth = formatFullMonthLabel(report.month);
  const generatedAt = formatDateTime(new Date().toISOString());

  // Totals computed from the rows actually rendered in this PDF
  const totals = rows.reduce(
    (acc, r) => ({
      savingsDue: round2(acc.savingsDue + r.savingsDueBeforeP2p),
      kistiDue: round2(acc.kistiDue + r.kistiDueBeforeP2p),
      totalOrder: round2(acc.totalOrder + r.totalOrderBeforeP2p),
      p2pAssigned: round2(acc.p2pAssigned + r.totalP2pAssigned),
      centralDue: round2(acc.centralDue + r.totalCentralDue),
      settled: acc.settled + (r.status === 'settled' ? 1 : 0),
      inReview: acc.inReview + (r.status === 'in_review' ? 1 : 0),
      p2pCount: acc.p2pCount + (r.status === 'p2p_assigned' ? 1 : 0),
      splitCount: acc.splitCount + (r.status === 'split' ? 1 : 0),
      centralCount: acc.centralCount + (r.status === 'central_due' ? 1 : 0),
    }),
    {
      savingsDue: 0,
      kistiDue: 0,
      totalOrder: 0,
      p2pAssigned: 0,
      centralDue: 0,
      settled: 0,
      inReview: 0,
      p2pCount: 0,
      splitCount: 0,
      centralCount: 0,
    }
  );

  // Column definitions summing strictly to contentWidth (~785.89 pt)
  const fixedCols = [
    { key: 'sn', label: '#', width: 22, align: 'right' as const },
    { key: 'ref', label: 'Order Ref', width: 84, align: 'left' as const },
    { key: 'member', label: 'Member', width: report.privacyScoped ? 68 : 112, align: 'left' as const },
    { key: 'scope', label: 'Scope', width: 64, align: 'left' as const },
    { key: 'savings', label: 'Savings Due', width: 68, align: 'right' as const },
    { key: 'kisti', label: 'Qard Kisti', width: 64, align: 'right' as const },
    { key: 'total', label: 'Total Order', width: 70, align: 'right' as const },
    { key: 'p2p', label: 'P2P Routed', width: 66, align: 'right' as const },
    { key: 'central', label: 'Central Due', width: 68, align: 'right' as const },
    {
      key: 'dest',
      label: 'Destination / Route',
      width: report.privacyScoped ? 148 : 104,
      align: 'left' as const,
    },
  ];
  const usedWidth = fixedCols.reduce((sum, c) => sum + c.width, 0);
  const colDefs = [
    ...fixedCols,
    { key: 'status', label: 'Status', width: contentWidth - usedWidth, align: 'left' as const },
  ];

  const colX: number[] = [];
  let cursorX = marginX;
  for (const col of colDefs) {
    colX.push(cursorX);
    cursorX += col.width;
  }

  const drawCellText = (
    text: string,
    colIndex: number,
    yBaseline: number,
    options?: {
      bold?: boolean;
      color?: [number, number, number];
      fontSize?: number;
      pad?: number;
      font?: 'helvetica' | 'courier';
    }
  ) => {
    const col = colDefs[colIndex];
    const x = colX[colIndex];
    const pad = options?.pad ?? 4;
    doc.setFont(options?.font ?? 'helvetica', options?.bold ? 'bold' : 'normal');
    doc.setFontSize(options?.fontSize ?? 7.1);
    if (options?.color) {
      doc.setTextColor(options.color[0], options.color[1], options.color[2]);
    } else {
      doc.setTextColor(30, 41, 59);
    }
    if (col.align === 'right') {
      doc.text(text, x + col.width - pad, yBaseline, { align: 'right' });
    } else {
      doc.text(text, x + pad, yBaseline);
    }
  };

  let y = 24;

  // Institutional Dark Masthead
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginX, y, contentWidth, 50, 4, 4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(`${truncateText(report.fundName, 54)} — Monthly Payment Orders`, marginX + 12, y + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.1);
  doc.setTextColor(148, 163, 184);
  const scopeNote = isFiltered
    ? `  |  Filtered view: ${truncateText(filterLabel || `${rows.length} rows`, 44)}`
    : `  |  All ${report.summary.totalMembers} active members`;
  doc.text(`Period: ${fullMonth} (${report.month})${scopeNote}`, marginX + 12, y + 36);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.1);
  if (report.issued) {
    doc.setTextColor(110, 231, 183);
    doc.text(
      `OFFICIAL ISSUED SCHEDULE · REV ${report.issuedMeta?.version ?? 1}`,
      pageWidth - marginX - 12,
      y + 20,
      { align: 'right' }
    );
  } else {
    doc.setTextColor(251, 191, 36);
    doc.text('DRAFT PREVIEW (NOT YET ISSUED)', pageWidth - marginX - 12, y + 20, {
      align: 'right',
    });
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(203, 213, 225);
  const preparerText = report.issued && report.issuedMeta
    ? `Issued by: ${report.issuedMeta.issuedByCode}  |  ${formatDateTime(report.issuedMeta.updatedAt || report.issuedMeta.issuedAt)}`
    : preparedBy
      ? `Draft viewed by: ${preparedBy.memberCode}  |  ${generatedAt}`
      : `Generated: ${generatedAt}`;
  doc.text(preparerText, pageWidth - marginX - 12, y + 36, { align: 'right' });

  y += 56;

  // Compact Central Bank Account Reference Bar
  const central = report.centralAccount;
  const barH = 22;
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(153, 246, 228);
  doc.setLineWidth(0.6);
  doc.roundedRect(marginX, y, contentWidth, barH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 118, 110);
  doc.text('CENTRAL ACCOUNT:', marginX + 8, y + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  const centralParts = central
    ? [
        formatChannelLabel(central.channel, central.bankOrProvider),
        central.accountName ? `A/C Name: ${central.accountName}` : '',
        central.accountNumber ? `A/C No: ${central.accountNumber}` : '',
        central.branch ? `Branch: ${central.branch}` : '',
        central.routingNumber ? `Routing: ${central.routingNumber}` : '',
      ].filter(Boolean)
    : ['Not configured yet — contact Accounts Committee'];
  doc.text(truncateText(centralParts.join('  |  '), 132), marginX + 90, y + 14);

  if (report.privacyScoped) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text('Member ID privacy mode', pageWidth - marginX - 8, y + 14, { align: 'right' });
  }

  y += barH + 6;

  // 4-Column Summary KPI Strip
  const kpiHeight = 44;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.65);
  doc.roundedRect(marginX, y, contentWidth, kpiHeight, 3, 3, 'FD');

  const kpiItems = [
    {
      label: isFiltered ? 'Filtered Order Volume' : 'Total Order Volume',
      value: fmtAmount(totals.totalOrder, ccy, false),
      sub: `Savings: ${fmtAmount(totals.savingsDue, ccy, false)}  |  Kisti: ${fmtAmount(totals.kistiDue, ccy, false)}`,
      accent: [15, 23, 42] as [number, number, number],
    },
    {
      label: 'Central Bank Payable',
      value: fmtAmount(totals.centralDue, ccy, false),
      sub: `${totals.centralCount} central due  |  ${totals.splitCount} split`,
      accent: [190, 18, 60] as [number, number, number],
    },
    {
      label: 'P2P Routed Total',
      value: fmtAmount(totals.p2pAssigned, ccy, false),
      sub: `${totals.p2pCount} P2P assigned  |  ${totals.splitCount} partial split`,
      accent: [3, 105, 161] as [number, number, number],
    },
    {
      label: 'Order Status Breakdown',
      value: `${totals.settled} / ${rows.length} Settled`,
      sub: `In review: ${totals.inReview}  |  Open orders: ${rows.length - totals.settled - totals.inReview}`,
      accent: [5, 150, 105] as [number, number, number],
    },
  ];

  const kpiWidth = contentWidth / 4;
  kpiItems.forEach((item, idx) => {
    const kx = marginX + idx * kpiWidth;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.5);
      doc.line(kx, y + 7, kx, y + kpiHeight - 7);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label.toUpperCase(), kx + 9, y + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(item.accent[0], item.accent[1], item.accent[2]);
    doc.text(item.value, kx + 9, y + 27);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(71, 85, 105);
    doc.text(truncateText(item.sub, 46), kx + 9, y + 38);
  });

  y += kpiHeight + 9;

  // Repeating Table Header Drawer
  const drawTableHeader = (topY: number): number => {
    const headerH = 22;
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, topY, contentWidth, headerH, 'F');

    colDefs.forEach((col, i) => {
      if (i > 0) {
        doc.setDrawColor(51, 65, 85);
        doc.setLineWidth(0.45);
        doc.line(colX[i], topY, colX[i], topY + headerH);
      }
      drawCellText(col.label, i, topY + 14, {
        bold: true,
        color: [241, 245, 249],
        fontSize: 6.9,
      });
    });

    return topY + headerH;
  };

  const ensureRowSpace = (neededHeight: number) => {
    if (y + neededHeight <= pageHeight - footerReserve) return;
    doc.addPage();
    y = 24;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${truncateText(report.fundName, 50)} — Monthly Payment Orders (${fullMonth})`, marginX, y + 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text('Continued', pageWidth - marginX, y + 8, { align: 'right' });
    y += 14;
    y = drawTableHeader(y);
  };

  y = drawTableHeader(y);

  // Table Body
  if (rows.length === 0) {
    ensureRowSpace(28);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.rect(marginX, y, contentWidth, 26, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('No payment orders match the active filters for this month.', marginX + contentWidth / 2, y + 16, {
      align: 'center',
    });
    y += 26;
  } else {
    rows.forEach((row, index) => {
      const rowH = 19;
      ensureRowSpace(rowH);

      if (index % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentWidth, rowH, 'F');
      } else {
        doc.setFillColor(255, 255, 255);
        doc.rect(marginX, y, contentWidth, rowH, 'F');
      }

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.45);
      doc.line(marginX, y + rowH, marginX + contentWidth, y + rowH);
      doc.line(marginX, y, marginX, y + rowH);
      doc.line(marginX + contentWidth, y, marginX + contentWidth, y + rowH);
      for (let i = 1; i < colDefs.length; i += 1) {
        doc.line(colX[i], y, colX[i], y + rowH);
      }

      const baseLine = y + 12.5;
      const memberLabel =
        !report.privacyScoped && row.memberName
          ? truncateText(`${row.memberCode} ${row.memberName}`, 23)
          : row.memberName && row.isCurrentUser
            ? truncateText(`${row.memberCode} (You)`, 14)
            : row.memberCode;
      const meta = statusMeta(row.status);
      const destMax = report.privacyScoped ? 32 : 22;

      drawCellText(String(index + 1), 0, baseLine, {
        color: [100, 116, 139],
        fontSize: 6.9,
      });
      drawCellText(row.orderRef, 1, baseLine, {
        bold: true,
        color: [30, 41, 59],
        fontSize: 6.6,
        font: 'courier',
      });
      drawCellText(memberLabel, 2, baseLine, {
        bold: row.isCurrentUser,
        color: [15, 23, 42],
        fontSize: 7,
      });
      drawCellText(formatScope(row), 3, baseLine, {
        color: [71, 85, 105],
        fontSize: 6.8,
      });
      drawCellText(fmtAmount(row.savingsDueBeforeP2p, ccy), 4, baseLine, {
        color: row.savingsDueBeforeP2p > 0 ? [30, 41, 59] : [148, 163, 184],
        fontSize: 6.9,
      });
      drawCellText(fmtAmount(row.kistiDueBeforeP2p, ccy), 5, baseLine, {
        color: row.kistiDueBeforeP2p > 0 ? [30, 41, 59] : [148, 163, 184],
        fontSize: 6.9,
      });
      drawCellText(fmtAmount(row.totalOrderBeforeP2p, ccy), 6, baseLine, {
        bold: row.totalOrderBeforeP2p > 0,
        color: row.totalOrderBeforeP2p > 0 ? [15, 23, 42] : [148, 163, 184],
        fontSize: 6.9,
      });
      drawCellText(fmtAmount(row.totalP2pAssigned, ccy), 7, baseLine, {
        bold: row.totalP2pAssigned > 0,
        color: row.totalP2pAssigned > 0 ? [3, 105, 161] : [148, 163, 184],
        fontSize: 6.9,
      });
      drawCellText(fmtAmount(row.totalCentralDue, ccy), 8, baseLine, {
        bold: row.totalCentralDue > 0,
        color: row.totalCentralDue > 0 ? [190, 18, 60] : [148, 163, 184],
        fontSize: 6.9,
      });
      drawCellText(truncateText(formatDestination(row), destMax), 9, baseLine, {
        color: row.route === 'none' ? [148, 163, 184] : [51, 65, 85],
        fontSize: 6.8,
      });
      drawCellText(meta.label, 10, baseLine, {
        bold: true,
        color: meta.color,
        fontSize: 6.8,
      });

      y += rowH;
    });
  }

  // Totals Row
  ensureRowSpace(26);
  const totH = 22;
  doc.setFillColor(238, 243, 248);
  doc.rect(marginX, y, contentWidth, totH, 'F');
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1);
  doc.line(marginX, y, marginX + contentWidth, y);
  doc.setLineWidth(0.7);
  doc.line(marginX, y + totH, marginX + contentWidth, y + totH);
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, marginX, y + totH);
  doc.line(marginX + contentWidth, y, marginX + contentWidth, y + totH);
  for (let i = 4; i < colDefs.length; i += 1) {
    doc.line(colX[i], y, colX[i], y + totH);
  }

  const totY = y + 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total (${rows.length} member${rows.length === 1 ? '' : 's'})`, marginX + 6, totY);

  drawCellText(fmtAmount(totals.savingsDue, ccy, false), 4, totY, {
    bold: true,
    color: [15, 23, 42],
    fontSize: 6.9,
  });
  drawCellText(fmtAmount(totals.kistiDue, ccy, false), 5, totY, {
    bold: true,
    color: [15, 23, 42],
    fontSize: 6.9,
  });
  drawCellText(fmtAmount(totals.totalOrder, ccy, false), 6, totY, {
    bold: true,
    color: [15, 23, 42],
    fontSize: 6.9,
  });
  drawCellText(fmtAmount(totals.p2pAssigned, ccy, false), 7, totY, {
    bold: true,
    color: [3, 105, 161],
    fontSize: 6.9,
  });
  drawCellText(fmtAmount(totals.centralDue, ccy, false), 8, totY, {
    bold: true,
    color: [190, 18, 60],
    fontSize: 6.9,
  });
  drawCellText(
    `${totals.settled} settled / ${totals.centralCount + totals.splitCount + totals.p2pCount} open`,
    9,
    totY,
    { bold: true, color: [51, 65, 85], fontSize: 6.7 }
  );
  drawCellText(
    rows.length > 0 ? `${Math.round((totals.settled / rows.length) * 100)}%` : '0%',
    10,
    totY,
    { bold: true, color: [5, 150, 105], fontSize: 7 }
  );

  y += totH + 14;

  // Official 3-Column Sign-off Block
  ensureRowSpace(54);
  const sigBoxW = (contentWidth - 36) / 3;
  const signatories = [
    {
      title: 'Prepared By',
      sub: preparedBy ? `Member ID: ${preparedBy.memberCode}` : 'Accounts Committee Secretary',
    },
    {
      title: 'Verified By',
      sub: 'Accounts Committee / Bank Holder',
    },
    {
      title: 'Approved By',
      sub: 'Cooperative Administrator / President',
    },
  ];

  signatories.forEach((sig, idx) => {
    const sx = marginX + idx * (sigBoxW + 18);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.6);
    doc.line(sx, y + 24, sx + sigBoxW, y + 24);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(sig.title, sx, y + 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(sig.sub, sx, y + 46);
  });

  // Page Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 24, marginX + contentWidth, pageHeight - 24);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `${report.fundName}  ·  Monthly Payment Orders (${fullMonth})  ·  No advance savings orders included`,
      marginX,
      pageHeight - 13
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 13, {
      align: 'right',
    });
  }

  doc.save(
    buildSemanticDownloadFileName({
      category: 'monthly-payment-orders',
      dateStamp: report.month,
      ext: 'pdf',
    })
  );
}
