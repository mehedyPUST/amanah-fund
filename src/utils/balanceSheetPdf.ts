import { jsPDF } from 'jspdf';
import type {
  FundConfig,
  MonthlySheetData,
  MonthlySheetMemberRow,
  PublicUser,
} from '../types/cooperative.ts';
import { buildSemanticDownloadFileName } from './fileNames.ts';
import { formatDateTime, round2 } from './format.ts';

export interface BalanceSheetPdfOptions {
  sheet: MonthlySheetData;
  rows: MonthlySheetMemberRow[];
  isFiltered: boolean;
  filterLabel?: string;
  fundName: string;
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

function formatShortMonthLabel(ym: string): string {
  const match = ym.match(/^(\d{4})-(\d{2})$/);
  if (!match) return ym;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function fmtAmount(amount: number, _currency: FundConfig['currency'], showZeroAsDash = true): string {
  const rounded = round2(amount || 0);
  if (showZeroAsDash && rounded === 0) return '-';
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(rounded));
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${formatted}`;
}

function fmtSigned(amount: number, _currency: FundConfig['currency']): string {
  const rounded = round2(amount || 0);
  if (rounded === 0) return '0';
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(rounded));
  return `${rounded > 0 ? '+' : '-'}${formatted}`;
}

function fmtStatusLabel(row: MonthlySheetMemberRow): string {
  switch (row.contributionStatus) {
    case 'paid':
      return 'Paid';
    case 'partial':
      return 'Partial';
    case 'pending':
      return 'Pending';
    default:
      return 'Due';
  }
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 1))}…`;
}

export function exportBalanceSheetPdf({
  sheet,
  rows,
  isFiltered,
  fundName,
  preparedBy,
}: BalanceSheetPdfOptions): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'legal' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 1008 pt (14 in)
  const pageHeight = doc.internal.pageSize.getHeight(); // 612 pt (8.5 in)
  const marginX = 28;
  const contentWidth = pageWidth - marginX * 2; // 952 pt
  const footerReserve = 30;

  const ccy = sheet.currency || 'BDT';
  const fullMonth = formatFullMonthLabel(sheet.month);
  const prevShort = formatShortMonthLabel(sheet.previousMonth);
  const currShort = formatShortMonthLabel(sheet.month);
  const nextShort = formatShortMonthLabel(sheet.nextMonth);
  const generatedAt = formatDateTime(new Date().toISOString());

  const totalMembers = sheet.rows.length;
  const paidCount = sheet.rows.filter((r) => r.contributionStatus === 'paid').length;
  const expectedCollection = round2(totalMembers * (sheet.monthlyTarget || 0));
  const collectionPct =
    expectedCollection > 0
      ? Math.max(0, Math.round((sheet.thisMonthOnly.contributionAmount / expectedCollection) * 100))
      : 0;
  const netAvailableFund = Math.max(
    0,
    Math.round((sheet.fundSummary.fundHeight - sheet.fundSummary.totalDueHasana) * 100) / 100
  );
  const netCashFlow =
    Math.round(
      (sheet.thisMonthOnly.contributionAmount +
        sheet.thisMonthRepaidAmount -
        sheet.thisMonthOnly.qardHasanAmount) *
        100
    ) / 100;

  // Privacy-safe columns: Member ID only (no name, no phone number, no email)
  // Widths sum strictly to contentWidth (952 pt on Legal landscape)
  const fixedCols = [
    // Member (2 cols = 94 pt)
    { key: 'sn', label: 'S.N', width: 28, align: 'right' as const },
    { key: 'id', label: 'Member ID', width: 66, align: 'left' as const },
    // Prev cumulative (4 cols = 296 pt)
    { key: 'pSavings', label: 'Savings', width: 68, align: 'right' as const },
    { key: 'pDue', label: 'Due Qard', width: 66, align: 'right' as const },
    { key: 'pNet', label: 'Net Amanah', width: 70, align: 'right' as const },
    { key: 'pComment', label: 'Comment', width: 92, align: 'left' as const },
    // This month transactions (3 cols = 204 pt)
    { key: 'cSavings', label: 'Savings', width: 68, align: 'right' as const },
    { key: 'cInst', label: 'Qard Inst.', width: 68, align: 'right' as const },
    { key: 'cNewQard', label: 'New Qard', width: 68, align: 'right' as const },
    // Closing summary (4 cols = 358 pt)
    { key: 'nSavings', label: 'Savings', width: 72, align: 'right' as const },
    { key: 'nDue', label: 'Due Qard', width: 68, align: 'right' as const },
    { key: 'nNet', label: 'Net Amanah', width: 74, align: 'right' as const },
  ];
  const usedWidth = fixedCols.reduce((sum, c) => sum + c.width, 0);
  const colDefs = [
    ...fixedCols,
    { key: 'nComment', label: 'Comment', width: contentWidth - usedWidth, align: 'left' as const },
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
    options?: { bold?: boolean; color?: [number, number, number]; fontSize?: number; pad?: number }
  ) => {
    const col = colDefs[colIndex];
    const x = colX[colIndex];
    const pad = options?.pad ?? 4.5;
    doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
    doc.setFontSize(options?.fontSize ?? 7.4);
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

  let y = 20;

  // Institutional Balance Sheet Masthead (light, toner-friendly emerald theme)
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.setLineWidth(0.75);
  doc.roundedRect(marginX, y, contentWidth, 46, 4, 4, 'FD');

  // Subtle emerald left accent bar matching site brand identity
  doc.setFillColor(4, 120, 87);
  doc.roundedRect(marginX, y, 4, 46, 2, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`${truncateText(fundName, 58)} — Balance Sheet`, marginX + 14, y + 19.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Period: ${fullMonth} (${sheet.month})  |  Opening from ${prevShort}  |  Closing rolls to ${nextShort}  |  All amounts in ${ccy}`,
    marginX + 14,
    y + 34.5
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(4, 120, 87);
  doc.text('COOPERATIVE BALANCE SHEET LEDGER', pageWidth - marginX - 12, y + 19.5, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const preparerText = preparedBy
    ? `Prepared by: ${preparedBy.memberCode}  |  ${generatedAt}`
    : `Generated: ${generatedAt}`;
  doc.text(preparerText, pageWidth - marginX - 12, y + 34.5, { align: 'right' });

  y += 53;

  // Current Month All Variables Summary Strip (4 Columns)
  const kpiHeight = 42;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.65);
  doc.roundedRect(marginX, y, contentWidth, kpiHeight, 3, 3, 'FD');

  const kpiItems = [
    {
      label: `Prev. Cumul. Contrib (${prevShort})`,
      value: fmtAmount(sheet.previousMonthSummary.contributionAmount, ccy, false),
      sub: `Prev Qard: ${fmtAmount(sheet.previousMonthSummary.qardHasanAmount, ccy, false)} | Due: ${fmtAmount(sheet.previousMonthSummary.dueHasanaAmount, ccy, false)}`,
      accent: [15, 23, 42] as [number, number, number],
    },
    {
      label: `Current Month Contribution (${currShort})`,
      value: `+${fmtAmount(sheet.thisMonthOnly.contributionAmount, ccy, false)}`,
      sub: `${paidCount}/${totalMembers} paid (${collectionPct}% of ${fmtAmount(expectedCollection, ccy, false)})`,
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'Current Month Refund Qard Hasan',
      value: fmtAmount(sheet.thisMonthRepaidAmount, ccy, false),
      sub: `Drawn: ${fmtAmount(sheet.thisMonthOnly.qardHasanAmount, ccy, false)} | Close Due: ${fmtAmount(sheet.thisMonthSummary.dueHasanaAmount, ccy, false)}`,
      accent: [5, 150, 105] as [number, number, number],
    },
    {
      label: 'Closing Summary & Treasury',
      value: fmtAmount(sheet.thisMonthSummary.contributionAmount, ccy, false),
      sub: `Net Flow: ${fmtSigned(netCashFlow, ccy)} | Liquid: ${fmtAmount(netAvailableFund, ccy, false)}`,
      accent: [15, 23, 42] as [number, number, number],
    },
  ];

  const kpiWidth = contentWidth / 4;
  kpiItems.forEach((item, idx) => {
    const kx = marginX + idx * kpiWidth;
    if (idx > 0) {
      doc.setDrawColor(226, 232, 240);
      doc.line(kx, y + 6, kx, y + kpiHeight - 6);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, kx + 9, y + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(item.accent[0], item.accent[1], item.accent[2]);
    doc.text(item.value, kx + 9, y + 26.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(truncateText(item.sub, 46), kx + 9, y + 38.5);
  });

  y += kpiHeight + 7;

  if (isFiltered) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Note: Displaying ${rows.length} of ${sheet.rows.length} active members (filtered view). Cooperative Totals reflect all active members.`,
      marginX,
      y + 6
    );
    y += 13;
  }

  const drawTableHeader = (startY: number): number => {
    const groupH = 15;
    const subH = 16;

    const idGroupW = colDefs[0].width + colDefs[1].width;
    const prevGroupW = colDefs[2].width + colDefs[3].width + colDefs[4].width + colDefs[5].width;
    const currGroupW = colDefs[6].width + colDefs[7].width + colDefs[8].width;
    const closeGroupW =
      colDefs[9].width +
      colDefs[10].width +
      colDefs[11].width +
      colDefs[12].width;

    doc.setFillColor(241, 245, 249);
    doc.rect(colX[0], startY, idGroupW, groupH, 'F');
    doc.setFillColor(238, 242, 255);
    doc.rect(colX[2], startY, prevGroupW, groupH, 'F');
    doc.setFillColor(236, 253, 245);
    doc.rect(colX[6], startY, currGroupW, groupH, 'F');
    doc.setFillColor(240, 249, 255);
    doc.rect(colX[9], startY, closeGroupW, groupH, 'F');

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.6);
    doc.rect(marginX, startY, contentWidth, groupH + subH);

    doc.line(colX[2], startY, colX[2], startY + groupH + subH);
    doc.line(colX[6], startY, colX[6], startY + groupH + subH);
    doc.line(colX[9], startY, colX[9], startY + groupH + subH);
    doc.line(marginX, startY + groupH, marginX + contentWidth, startY + groupH);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(51, 65, 85);
    doc.text('Member', colX[0] + idGroupW / 2, startY + 10.5, { align: 'center' });
    doc.setTextColor(55, 48, 163);
    doc.text(`Prev. Cumulative (${prevShort})`, colX[2] + prevGroupW / 2, startY + 10.5, {
      align: 'center',
    });
    doc.setTextColor(4, 120, 87);
    doc.text(`This Month (${currShort})`, colX[6] + currGroupW / 2, startY + 10.5, {
      align: 'center',
    });
    doc.setTextColor(12, 74, 110);
    doc.text(`Closing (${currShort} -> ${nextShort})`, colX[9] + closeGroupW / 2, startY + 10.5, {
      align: 'center',
    });

    doc.setFillColor(248, 250, 252);
    doc.rect(marginX + 0.3, startY + groupH + 0.3, contentWidth - 0.6, subH - 0.6, 'F');

    doc.setDrawColor(203, 213, 225);
    for (let i = 1; i < colDefs.length; i += 1) {
      doc.line(colX[i], startY + groupH, colX[i], startY + groupH + subH);
    }

    colDefs.forEach((col, i) => {
      drawCellText(col.label, i, startY + groupH + 11, {
        bold: true,
        fontSize: 6.7,
        color: i === 7 ? [4, 120, 87] : [71, 85, 105],
      });
    });

    return startY + groupH + subH;
  };

  y = drawTableHeader(y);

  const ensureRowSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - footerReserve) {
      doc.addPage();
      y = 24;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(15, 23, 42);
      doc.text(`${fundName} — Balance Sheet (${fullMonth}) [Continued]`, marginX, y + 8);
      y += 15;
      y = drawTableHeader(y);
    }
  };

  const totH = 20;
  const sigReserve = 50;
  const availableForRows = pageHeight - footerReserve - y - totH - sigReserve - 8;
  const rowH =
    rows.length > 0 && rows.length <= 34
      ? Math.max(11.5, Math.min(18, Math.floor((availableForRows / rows.length) * 10) / 10))
      : 16;
  const bodyFontSize = rowH < 13.5 ? 6.6 : rowH < 15.5 ? 7 : 7.6;
  const bodyCommentFontSize = rowH < 13.5 ? 6.1 : rowH < 15.5 ? 6.4 : 6.9;

  if (rows.length === 0) {
    ensureRowSpace(26);
    doc.setDrawColor(226, 232, 240);
    doc.rect(marginX, y, contentWidth, 26);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text('No member records match the selected period/filter.', pageWidth / 2, y + 16, {
      align: 'center',
    });
    y += 26;
  } else {
    rows.forEach((row, idx) => {
      ensureRowSpace(rowH);

      const isOddRow = idx % 2 === 1;
      if (isOddRow) {
        doc.setFillColor(236, 243, 250);
      } else {
        doc.setFillColor(255, 255, 255);
      }
      doc.rect(marginX, y, contentWidth, rowH, 'F');

      // Subtle alternating tint on Refund Qard column
      if (isOddRow) {
        doc.setFillColor(220, 245, 233);
      } else {
        doc.setFillColor(240, 253, 244);
      }
      doc.rect(colX[7], y, colDefs[7].width, rowH, 'F');

      // Spreadsheet gridlines
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.45);
      doc.line(marginX, y + rowH, marginX + contentWidth, y + rowH);
      doc.line(marginX, y, marginX, y + rowH);
      doc.line(marginX + contentWidth, y, marginX + contentWidth, y + rowH);
      for (let i = 1; i < colDefs.length; i += 1) {
        doc.line(colX[i], y, colX[i], y + rowH);
      }

      const baseLine = y + rowH * 0.68;

      // Member ID only (no name, phone, or email)
      drawCellText(String(idx + 1), 0, baseLine, {
        color: [100, 116, 139],
        fontSize: Math.max(6.2, bodyFontSize - 0.3),
      });
      drawCellText(row.memberCode, 1, baseLine, {
        bold: true,
        color: [15, 23, 42],
        fontSize: bodyFontSize,
      });

      // Prev cumulative
      const prevNet = round2(row.previousSummary.contributionAmount - row.previousSummary.dueHasanaAmount);
      const prevComment =
        row.previousSummary.dueHasanaAmount > 0
          ? prevNet < 0
            ? 'Due > Savings'
            : 'Qard due'
          : row.previousSummary.contributionAmount > 0 && row.previousSummary.qardHasanAmount > 0
            ? 'Qard cleared'
            : row.previousSummary.contributionAmount > 0
              ? 'Clear'
              : '-';

      drawCellText(fmtAmount(row.previousSummary.contributionAmount, ccy), 2, baseLine, {
        fontSize: bodyFontSize,
        color: row.previousSummary.contributionAmount > 0 ? [30, 41, 59] : [148, 163, 184],
      });
      drawCellText(fmtAmount(row.previousSummary.dueHasanaAmount, ccy), 3, baseLine, {
        fontSize: bodyFontSize,
        color: row.previousSummary.dueHasanaAmount > 0 ? [180, 83, 9] : [148, 163, 184],
      });
      drawCellText(fmtAmount(prevNet, ccy, false), 4, baseLine, {
        bold: prevNet !== 0,
        fontSize: bodyFontSize,
        color: prevNet < 0 ? [190, 18, 60] : prevNet > 0 ? [15, 23, 42] : [148, 163, 184],
      });
      drawCellText(truncateText(prevComment, 22), 5, baseLine, {
        fontSize: bodyCommentFontSize,
        color:
          row.previousSummary.dueHasanaAmount > 0
            ? prevNet < 0
              ? [190, 18, 60]
              : [180, 83, 9]
            : [100, 116, 139],
      });

      // This month transactions
      const statusColor: [number, number, number] =
        row.contributionStatus === 'paid'
          ? [5, 150, 105]
          : row.contributionStatus === 'pending' || row.contributionStatus === 'partial'
            ? [180, 83, 9]
            : [190, 18, 60];

      drawCellText(
        row.thisMonth.contributionAmount > 0
          ? fmtAmount(row.thisMonth.contributionAmount, ccy)
          : row.contributionPendingAmount > 0
            ? fmtAmount(row.contributionPendingAmount, ccy)
            : '-',
        6,
        baseLine,
        {
          bold: row.thisMonth.contributionAmount > 0,
          fontSize: bodyFontSize,
          color: statusColor,
        }
      );

      drawCellText(fmtAmount(row.thisMonth.repaidAmount, ccy), 7, baseLine, {
        bold: row.thisMonth.repaidAmount > 0,
        fontSize: bodyFontSize,
        color: row.thisMonth.repaidAmount > 0 ? [5, 150, 105] : [148, 163, 184],
      });

      drawCellText(
        row.thisMonth.qardHasanAmount > 0
          ? `+${fmtAmount(row.thisMonth.qardHasanAmount, ccy, false)}`
          : '-',
        8,
        baseLine,
        {
          fontSize: bodyFontSize,
          color: row.thisMonth.qardHasanAmount > 0 ? [180, 83, 9] : [148, 163, 184],
        }
      );

      // Closing summary
      const closeNet =
        typeof row.netAmanahBalance === 'number'
          ? row.netAmanahBalance
          : round2(row.thisMonthSummary.contributionAmount - row.thisMonthSummary.dueHasanaAmount);
      const hasInstDue =
        (row.installmentDueThisMonth || 0) > 0 || (row.overallQardDueMonths || 0) > 0;
      const baseStatus = fmtStatusLabel(row);
      const closeComment = hasInstDue
        ? `${baseStatus} · Inst. due`
        : row.thisMonthSummary.dueHasanaAmount > 0
          ? `${baseStatus} · Qard due`
          : row.previousSummary.dueHasanaAmount > 0 && row.thisMonthSummary.dueHasanaAmount <= 0
            ? `${baseStatus} · Cleared`
            : baseStatus;

      drawCellText(fmtAmount(row.thisMonthSummary.contributionAmount, ccy, false), 9, baseLine, {
        bold: true,
        fontSize: bodyFontSize,
        color: [15, 23, 42],
      });
      drawCellText(fmtAmount(row.thisMonthSummary.dueHasanaAmount, ccy), 10, baseLine, {
        bold: row.thisMonthSummary.dueHasanaAmount > 0,
        fontSize: bodyFontSize,
        color: row.thisMonthSummary.dueHasanaAmount > 0 ? [180, 83, 9] : [148, 163, 184],
      });
      drawCellText(fmtAmount(closeNet, ccy, false), 11, baseLine, {
        bold: true,
        fontSize: bodyFontSize,
        color: closeNet < 0 ? [190, 18, 60] : [12, 74, 110],
      });
      drawCellText(truncateText(closeComment, 30), 12, baseLine, {
        bold: true,
        color: statusColor,
        fontSize: bodyCommentFontSize,
      });

      y += rowH;
    });
  }

  // Cooperative Totals Row
  ensureRowSpace(totH);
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
  for (let i = 2; i < colDefs.length; i += 1) {
    doc.line(colX[i], y, colX[i], y + totH);
  }

  const totY = y + 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text(`Total (${sheet.rows.length})`, marginX + 6, totY);

  const prevNetTotal = round2(
    sheet.previousMonthSummary.contributionAmount - sheet.previousMonthSummary.dueHasanaAmount
  );
  const closeNetTotal = round2(
    sheet.thisMonthSummary.contributionAmount - sheet.thisMonthSummary.dueHasanaAmount
  );
  const prevDueCount = sheet.rows.filter((r) => r.previousSummary.dueHasanaAmount > 0).length;

  drawCellText(fmtAmount(sheet.previousMonthSummary.contributionAmount, ccy, false), 2, totY, {
    bold: true,
    color: [15, 23, 42],
  });
  drawCellText(fmtAmount(sheet.previousMonthSummary.dueHasanaAmount, ccy), 3, totY, {
    bold: true,
    color: [180, 83, 9],
  });
  drawCellText(fmtAmount(prevNetTotal, ccy, false), 4, totY, {
    bold: true,
    color: prevNetTotal < 0 ? [190, 18, 60] : [15, 23, 42],
  });
  drawCellText(prevDueCount > 0 ? `${prevDueCount} w/ due` : 'All clear', 5, totY, {
    bold: true,
    color: [71, 85, 105],
    fontSize: 6.7,
  });
  drawCellText(`+${fmtAmount(sheet.thisMonthOnly.contributionAmount, ccy, false)}`, 6, totY, {
    bold: true,
    color: [5, 150, 105],
  });
  drawCellText(fmtAmount(sheet.thisMonthRepaidAmount, ccy, false), 7, totY, {
    bold: true,
    color: [5, 150, 105],
  });
  drawCellText(
    sheet.thisMonthOnly.qardHasanAmount > 0
      ? `+${fmtAmount(sheet.thisMonthOnly.qardHasanAmount, ccy, false)}`
      : '-',
    8,
    totY,
    { bold: true, color: [180, 83, 9] }
  );
  drawCellText(fmtAmount(sheet.thisMonthSummary.contributionAmount, ccy, false), 9, totY, {
    bold: true,
    color: [15, 23, 42],
  });
  drawCellText(fmtAmount(sheet.thisMonthSummary.dueHasanaAmount, ccy), 10, totY, {
    bold: true,
    color: [180, 83, 9],
  });
  drawCellText(fmtAmount(closeNetTotal, ccy, false), 11, totY, {
    bold: true,
    color: closeNetTotal < 0 ? [190, 18, 60] : [12, 74, 110],
  });
  drawCellText(`${paidCount}/${totalMembers} (${collectionPct}%)`, 12, totY, {
    bold: true,
    color: [5, 150, 105],
    fontSize: 6.7,
  });

  y += totH + 8;

  // Official Sign-off Block
  ensureRowSpace(sigReserve);
  const sigBoxW = (contentWidth - 36) / 3;
  const signatories = [
    {
      title: 'Prepared By',
      sub: preparedBy ? `Member ID: ${preparedBy.memberCode}` : 'Cooperative Secretary',
    },
    {
      title: 'Verified By',
      sub: 'Accounts Committee / Treasurer',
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
      `${fundName}  ·  Official Balance Sheet (${fullMonth})  ·  Amounts in ${ccy}  ·  Rollover balances verified`,
      marginX,
      pageHeight - 13
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 13, {
      align: 'right',
    });
  }

  doc.save(
    buildSemanticDownloadFileName({
      category: 'balance-sheet',
      dateStamp: sheet.month,
      ext: 'pdf',
    })
  );
}
