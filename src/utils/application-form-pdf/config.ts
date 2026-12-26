import type {
  AppLocale,
} from '../../i18n/config.ts';
import type {
  UserRegistrationDetails,
  UserStatus,
} from '../../types/cooperative.ts';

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

export interface LoadedPdfImage {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  width: number;
  height: number;
}

export type PdfDensityName = 'comfortable' | 'compact' | 'ultra';

export interface ApplicationFormPdfRenderOverrides {
  banglaNameImages?: {
    nameBn?: LoadedPdfImage | null;
    fatherNameBn?: LoadedPdfImage | null;
    motherNameBn?: LoadedPdfImage | null;
    spouseNameBn?: LoadedPdfImage | null;
    nominees?: Array<LoadedPdfImage | null>;
  };
}

export interface PdfDensityProfile {
  name: PdfDensityName;
  margin: number;
  bottomGap: number;
  sectionBarH: number;
  sectionBarStep: number;
  sectionGap: number;
  headerLogoSize: number;
  headerTitleSize: number;
  headerTitleLineH: number;
  headerSubtitleSize: number;
  headerCharterSize: number;
  headerCharterLineH: number;
  refBoxW: number;
  refBoxMinH: number;
  refStep: number;
  headerDividerBeforeGap: number;
  headerDividerAfterGap: number;
  kvFontSize: number;
  kvLabelSize: number;
  kvLineH: number;
  kvMinRowH: number;
  kvTopOffset: number;
  kvValueStartOffset: number;
  kvBottomPad: number;
  kvBnImgH: number;
  kvBnReserveH: number;
  kvBnGap: number;
  photoBoxW: number;
  photoMinH: number;
  addrTitleH: number;
  addrFontSize: number;
  addrLabelSize: number;
  addrLineH: number;
  addrRowMinH: number;
  addrRowPad: number;
  addrLabelColW: number;
  nomPhotoW: number;
  nomLblW: number;
  nomFontSize: number;
  nomLabelSize: number;
  nomLineH: number;
  nomTopPad: number;
  nomRowPad: number;
  nomBnReserveH: number;
  nomBnImgH: number;
  nomMinCardH: number;
  declFontSize: number;
  declLineH: number;
  declMetaSize: number;
  declMetaLineH: number;
  declExtraPad: number;
  innerGapExtra: number;
  qrColW: number;
  qrBoxSize: number;
  sigBoxH: number;
  sigFrameW: number;
  sigFrameH: number;
}

export const PDF_DENSITY_PROFILES: PdfDensityProfile[] = [
  {
    name: 'comfortable',
    margin: 22,
    bottomGap: 26,
    sectionBarH: 15.5,
    sectionBarStep: 18.5,
    sectionGap: 6.5,
    headerLogoSize: 34,
    headerTitleSize: 12.2,
    headerTitleLineH: 13,
    headerSubtitleSize: 7.9,
    headerCharterSize: 7.0,
    headerCharterLineH: 8.6,
    refBoxW: 202,
    refBoxMinH: 43,
    refStep: 11.5,
    headerDividerBeforeGap: 6,
    headerDividerAfterGap: 7,
    kvFontSize: 7.7,
    kvLabelSize: 6.0,
    kvLineH: 8.5,
    kvMinRowH: 20.5,
    kvTopOffset: 7.2,
    kvValueStartOffset: 15.6,
    kvBottomPad: 3.0,
    kvBnImgH: 8.8,
    kvBnReserveH: 10.2,
    kvBnGap: 1.4,
    photoBoxW: 88,
    photoMinH: 114,
    addrTitleH: 14.5,
    addrFontSize: 7.4,
    addrLabelSize: 6.7,
    addrLineH: 8.4,
    addrRowMinH: 13.0,
    addrRowPad: 4.2,
    addrLabelColW: 82,
    nomPhotoW: 58,
    nomLblW: 58,
    nomFontSize: 7.4,
    nomLabelSize: 6.6,
    nomLineH: 8.4,
    nomTopPad: 12,
    nomRowPad: 2.6,
    nomBnReserveH: 9.5,
    nomBnImgH: 8.4,
    nomMinCardH: 70,
    declFontSize: 7.2,
    declLineH: 8.9,
    declMetaSize: 6.2,
    declMetaLineH: 7.6,
    declExtraPad: 0,
    innerGapExtra: 0,
    qrColW: 70,
    qrBoxSize: 45,
    sigBoxH: 62,
    sigFrameW: 112.5,
    sigFrameH: 30,
  },
  {
    name: 'compact',
    margin: 20,
    bottomGap: 24,
    sectionBarH: 14,
    sectionBarStep: 16.2,
    sectionGap: 4.5,
    headerLogoSize: 31,
    headerTitleSize: 11.6,
    headerTitleLineH: 12.2,
    headerSubtitleSize: 7.6,
    headerCharterSize: 6.8,
    headerCharterLineH: 8.0,
    refBoxW: 196,
    refBoxMinH: 40,
    refStep: 10.8,
    headerDividerBeforeGap: 5,
    headerDividerAfterGap: 5.5,
    kvFontSize: 7.3,
    kvLabelSize: 5.8,
    kvLineH: 7.9,
    kvMinRowH: 18.2,
    kvTopOffset: 6.5,
    kvValueStartOffset: 14.2,
    kvBottomPad: 2.4,
    kvBnImgH: 8.0,
    kvBnReserveH: 9.0,
    kvBnGap: 1.2,
    photoBoxW: 84,
    photoMinH: 104,
    addrTitleH: 13,
    addrFontSize: 7.1,
    addrLabelSize: 6.4,
    addrLineH: 7.8,
    addrRowMinH: 11.6,
    addrRowPad: 3.5,
    addrLabelColW: 78,
    nomPhotoW: 54,
    nomLblW: 55,
    nomFontSize: 7.1,
    nomLabelSize: 6.4,
    nomLineH: 7.8,
    nomTopPad: 10.5,
    nomRowPad: 2.2,
    nomBnReserveH: 8.6,
    nomBnImgH: 7.8,
    nomMinCardH: 64,
    declFontSize: 6.9,
    declLineH: 8.2,
    declMetaSize: 6.0,
    declMetaLineH: 7.2,
    declExtraPad: 0,
    innerGapExtra: 0,
    qrColW: 64,
    qrBoxSize: 41,
    sigBoxH: 55,
    sigFrameW: 101.25,
    sigFrameH: 27,
  },
  {
    name: 'ultra',
    margin: 18,
    bottomGap: 23,
    sectionBarH: 12.5,
    sectionBarStep: 14.5,
    sectionGap: 3.5,
    headerLogoSize: 28,
    headerTitleSize: 11.0,
    headerTitleLineH: 11.5,
    headerSubtitleSize: 7.2,
    headerCharterSize: 6.5,
    headerCharterLineH: 7.5,
    refBoxW: 188,
    refBoxMinH: 36,
    refStep: 9.8,
    headerDividerBeforeGap: 4,
    headerDividerAfterGap: 4.5,
    kvFontSize: 6.9,
    kvLabelSize: 5.6,
    kvLineH: 7.4,
    kvMinRowH: 16.4,
    kvTopOffset: 5.8,
    kvValueStartOffset: 12.8,
    kvBottomPad: 2.0,
    kvBnImgH: 7.3,
    kvBnReserveH: 8.1,
    kvBnGap: 1.0,
    photoBoxW: 78,
    photoMinH: 96,
    addrTitleH: 12,
    addrFontSize: 6.8,
    addrLabelSize: 6.2,
    addrLineH: 7.2,
    addrRowMinH: 10.6,
    addrRowPad: 2.8,
    addrLabelColW: 74,
    nomPhotoW: 50,
    nomLblW: 52,
    nomFontSize: 6.8,
    nomLabelSize: 6.2,
    nomLineH: 7.2,
    nomTopPad: 9.5,
    nomRowPad: 1.8,
    nomBnReserveH: 7.8,
    nomBnImgH: 7.2,
    nomMinCardH: 58,
    declFontSize: 6.6,
    declLineH: 7.6,
    declMetaSize: 5.8,
    declMetaLineH: 6.8,
    declExtraPad: 0,
    innerGapExtra: 0,
    qrColW: 58,
    qrBoxSize: 37,
    sigBoxH: 50,
    sigFrameW: 90,
    sigFrameH: 24,
  },
];

export function formatStatusEnglish(status?: UserStatus): string {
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

export function sanitizeCapitalizedFileSegment(value: string): string {
  const cleaned = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned
    .split(/\s+/)
    .map((word) => {
      if (/\d/.test(word) || (word.length > 1 && word === word.toUpperCase())) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join('-')
    .slice(0, 32)
    .replace(/-+$/g, '');
}

