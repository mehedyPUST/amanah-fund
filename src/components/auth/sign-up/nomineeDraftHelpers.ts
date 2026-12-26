import type {
  IdentityDocType,
  MemberGender,
  NomineeGender,
  StructuredBdAddress,
} from '../../../types/cooperative.ts';
import {
  createEmptyBdAddress,
} from '../../../utils/bangladeshLocations.ts';

export const OTHER_RELATION_VALUE = '__other__';

export const FEMALE_NOMINEE_RELATIONS = [
  'Wife',
  'Mother',
  'Daughter',
  'Sister',
  'Grandmother',
  'Granddaughter',
  'Aunt',
  'Niece',
  'Mother-in-Law',
  'Sister-in-Law',
  'Daughter-in-Law',
] as const;

export const MALE_NOMINEE_RELATIONS = [
  'Husband',
  'Father',
  'Son',
  'Brother',
  'Grandfather',
  'Grandson',
  'Uncle',
  'Nephew',
  'Father-in-Law',
  'Brother-in-Law',
  'Son-in-Law',
] as const;

export const OTHER_NOMINEE_RELATIONS = [
  'Spouse',
  'Parent',
  'Child',
  'Sibling',
  'Relative',
  'Guardian',
] as const;

export function getLogicalRelationOptions(
  nomineeGender: '' | NomineeGender,
  applicantGender: '' | MemberGender
): string[] {
  if (nomineeGender === 'female') {
    return FEMALE_NOMINEE_RELATIONS.filter((r) => !(applicantGender === 'female' && r === 'Wife'));
  }
  if (nomineeGender === 'male') {
    return MALE_NOMINEE_RELATIONS.filter((r) => !(applicantGender === 'male' && r === 'Husband'));
  }
  if (nomineeGender === 'other') {
    return [...OTHER_NOMINEE_RELATIONS];
  }
  return [];
}

export const ALLOWED_IDENTITY_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

export function isValidIdentityImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  if (ALLOWED_IDENTITY_MIME_TYPES.has(mime)) return true;
  return /\.(png|jpe?g|webp)$/i.test(file.name);
}

export interface NomineeDraft {
  id: string;
  name: string;
  nameBn: string;
  dateOfBirth: string;
  gender: '' | NomineeGender;
  occupation: string;
  relation: string;
  customRelation: string;
  sharePercentage: string;
  nidOrBirthReg: string;
  identityDocType: IdentityDocType;
  identityFrontUrl: string;
  identityBackUrl: string;
  identityFrontUploading: boolean;
  identityBackUploading: boolean;
  mobile: string;
  address: string;
  addressDetails: StructuredBdAddress;
  sameAsApplicantPresent: boolean;
  photoUrl: string;
  photoUploading: boolean;
}

export function createEmptyNominee(sharePercentage = '100', fixedId?: string): NomineeDraft {
  return {
    id: fixedId || `nom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    nameBn: '',
    dateOfBirth: '',
    gender: '',
    occupation: '',
    relation: '',
    customRelation: '',
    sharePercentage,
    nidOrBirthReg: '',
    identityDocType: 'nid',
    identityFrontUrl: '',
    identityBackUrl: '',
    identityFrontUploading: false,
    identityBackUploading: false,
    mobile: '',
    address: '',
    addressDetails: createEmptyBdAddress(),
    sameAsApplicantPresent: false,
    photoUrl: '',
    photoUploading: false,
  };
}

