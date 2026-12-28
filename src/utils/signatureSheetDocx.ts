import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';

export interface SignatureSheetRowInput {
  memberCode: string;
  name: string;
  nid: string;
  mobile: string;
  signatureUrl?: string;
}

export interface SignatureSheetDocxOptions {
  title: string;
  subtitle: string;
  rows: SignatureSheetRowInput[];
  includeSignatures: boolean;
  fileName?: string;
  onProgress?: (completed: number, total: number) => void;
}

export interface SignatureSheetDocxResult {
  totalRows: number;
  mappedSignatures: number;
  failedSignatures: number;
}

interface LoadedSignatureImage {
  data: Uint8Array;
  width: number;
  height: number;
}

const BENGALI_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => BENGALI_DIGITS[Number(digit)] ?? digit);
}

const FONT_CONFIG = {
  ascii: 'Times New Roman',
  hAnsi: 'Times New Roman',
  cs: 'Nirmala UI',
  eastAsia: 'Nirmala UI',
};

// A4 Portrait: 11906 x 16838 twips, 0.5in (720 twips) margins -> 10466 twips content width
const PAGE_MARGIN_DXA = 720;
const COLUMN_WIDTHS_DXA = [620, 1080, 2560, 1860, 1746, 2600] as const;
const TABLE_TOTAL_WIDTH_DXA = COLUMN_WIDTHS_DXA.reduce((sum, w) => sum + w, 0);

const CELL_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: '000000',
};

const TABLE_BORDERS = {
  top: CELL_BORDER,
  bottom: CELL_BORDER,
  left: CELL_BORDER,
  right: CELL_BORDER,
  insideHorizontal: CELL_BORDER,
  insideVertical: CELL_BORDER,
};

async function canvasToPngUint8(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        void blob
          .arrayBuffer()
          .then((buf) => resolve(new Uint8Array(buf)))
          .catch(() => resolve(null));
      },
      'image/png'
    );
  });
}

async function drawImageToPng(
  source: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number
): Promise<LoadedSignatureImage | null> {
  const maxDim = 600;
  const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight, 1));
  const cw = Math.max(1, Math.round(naturalWidth * scale));
  const ch = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(source, 0, 0, cw, ch);

  const data = await canvasToPngUint8(canvas);
  if (!data) return null;
  return { data, width: cw, height: ch };
}

async function loadSignatureViaImageElement(url: string): Promise<LoadedSignatureImage | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: LoadedSignatureImage | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), 6500);
    const img = new window.Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      void drawImageToPng(img, img.naturalWidth || 300, img.naturalHeight || 100)
        .then(finish)
        .catch(() => finish(null));
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

async function loadSignatureViaFetch(url: string): Promise<LoadedSignatureImage | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6500);
    const res = await fetch(url, { signal: controller.signal, credentials: 'same-origin' });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const blob = await res.blob();
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob);
      const result = await drawImageToPng(bitmap, bitmap.width || 300, bitmap.height || 100);
      bitmap.close();
      return result;
    }
    return null;
  } catch {
    return null;
  }
}

async function loadSignatureImageAsPng(url?: string): Promise<LoadedSignatureImage | null> {
  const trimmed = (url || '').trim();
  if (!trimmed || typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  const viaImg = await loadSignatureViaImageElement(trimmed);
  if (viaImg) return viaImg;
  return loadSignatureViaFetch(trimmed);
}

function fitDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return { width: maxWidth, height: maxHeight };
  }
  const ratio = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);
  return {
    width: Math.max(12, Math.round(naturalWidth * ratio)),
    height: Math.max(10, Math.round(naturalHeight * ratio)),
  };
}

function createHeaderCell(text: string, widthDxa: number): TableCell {
  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'EAEAEA' },
    margins: { top: 90, bottom: 90, left: 100, right: 100 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            bold: true,
            size: 21, // 10.5pt
            color: '000000',
            font: FONT_CONFIG,
          }),
        ],
      }),
    ],
  });
}

function createTextCell(
  text: string,
  widthDxa: number,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT
): TableCell {
  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 90, bottom: 90, left: 110, right: 110 },
    children: [
      new Paragraph({
        alignment,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            size: 21, // 10.5pt
            color: '000000',
            font: FONT_CONFIG,
          }),
        ],
      }),
    ],
  });
}

function createSignatureCell(image: LoadedSignatureImage | null, widthDxa: number): TableCell {
  if (!image) {
    return new TableCell({
      width: { size: widthDxa, type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 60, bottom: 60, left: 80, right: 80 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [],
        }),
      ],
    });
  }

  const fitted = fitDimensions(image.width, image.height, 140, 38);
  return new TableCell({
    width: { size: widthDxa, type: WidthType.DXA },
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: 45, bottom: 45, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            type: 'png',
            data: image.data,
            transformation: fitted,
          }),
        ],
      }),
    ],
  });
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function generateAndDownloadSignatureSheetDocx(
  options: SignatureSheetDocxOptions
): Promise<SignatureSheetDocxResult> {
  const { title, subtitle, rows, includeSignatures, onProgress } = options;

  let mappedSignatures = 0;
  let failedSignatures = 0;
  const loadedImages: Array<LoadedSignatureImage | null> = new Array(rows.length).fill(null);

  if (includeSignatures) {
    for (let i = 0; i < rows.length; i += 1) {
      const sigUrl = rows[i].signatureUrl?.trim();
      if (sigUrl) {
        const loaded = await loadSignatureImageAsPng(sigUrl);
        if (loaded) {
          loadedImages[i] = loaded;
          mappedSignatures += 1;
        } else {
          failedSignatures += 1;
        }
      }
      onProgress?.(i + 1, rows.length);
    }
  } else {
    onProgress?.(rows.length, rows.length);
  }

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    height: { value: 460, rule: HeightRule.ATLEAST },
    children: [
      createHeaderCell('ক্রম', COLUMN_WIDTHS_DXA[0]),
      createHeaderCell('আইডি', COLUMN_WIDTHS_DXA[1]),
      createHeaderCell('নাম', COLUMN_WIDTHS_DXA[2]),
      createHeaderCell('NID নম্বর', COLUMN_WIDTHS_DXA[3]),
      createHeaderCell('মোবাইল', COLUMN_WIDTHS_DXA[4]),
      createHeaderCell('স্বাক্ষর', COLUMN_WIDTHS_DXA[5]),
    ],
  });

  const dataRows = rows.map((row, index) => {
    return new TableRow({
      cantSplit: true,
      height: { value: 720, rule: HeightRule.ATLEAST },
      children: [
        createTextCell(toBengaliDigits(index + 1), COLUMN_WIDTHS_DXA[0], AlignmentType.CENTER),
        createTextCell(row.memberCode || '—', COLUMN_WIDTHS_DXA[1], AlignmentType.LEFT),
        createTextCell(row.name || '—', COLUMN_WIDTHS_DXA[2], AlignmentType.LEFT),
        createTextCell(row.nid || '—', COLUMN_WIDTHS_DXA[3], AlignmentType.LEFT),
        createTextCell(row.mobile || '—', COLUMN_WIDTHS_DXA[4], AlignmentType.LEFT),
        createSignatureCell(loadedImages[index], COLUMN_WIDTHS_DXA[5]),
      ],
    });
  });

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 100 },
      children: [
        new TextRun({
          text: title.trim() || 'সদস্য তালিকা ও স্বাক্ষর',
          bold: true,
          size: 28, // 14pt
          color: '000000',
          font: FONT_CONFIG,
        }),
      ],
    }),
  ];

  if (subtitle.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: 180 },
        children: [
          new TextRun({
            text: subtitle.trim(),
            size: 21, // 10.5pt
            color: '000000',
            font: FONT_CONFIG,
          }),
        ],
      })
    );
  }

  children.push(
    new Table({
      width: { size: TABLE_TOTAL_WIDTH_DXA, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [...COLUMN_WIDTHS_DXA],
      borders: TABLE_BORDERS,
      rows: [headerRow, ...dataRows],
    })
  );

  const doc = new Document({
    creator: 'Amanah Cooperative',
    title: title.trim() || 'সদস্য তালিকা ও স্বাক্ষর',
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width
              height: 16838, // A4 height
            },
            margin: {
              top: PAGE_MARGIN_DXA,
              bottom: PAGE_MARGIN_DXA,
              left: PAGE_MARGIN_DXA,
              right: PAGE_MARGIN_DXA,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = options.fileName || `amanah-member-signatures-${dateTag}.docx`;
  triggerBlobDownload(blob, fileName);

  return {
    totalRows: rows.length,
    mappedSignatures,
    failedSignatures,
  };
}
