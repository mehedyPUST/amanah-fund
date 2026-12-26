'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Globe,
  ImagePlus,
  Info,
  KeyRound,
  Landmark,
  Languages,
  Loader2,
  Mail,
  MapPin,
  Pencil,
  PenTool,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import Skeleton from 'react-loading-skeleton';
import type { AppLocale } from '../../i18n/config.ts';
import { queryKeys } from '../../lib/queryKeys.ts';
import type {
  IdentityDocType,
  MaritalStatus,
  MemberGender,
  NomineeGender,
  NomineeInfo,
  StructuredBdAddress,
  UserRegistrationDetails,
} from '../../types/cooperative.ts';
import { api } from '../../utils/api.ts';
import {
  downloadMembershipApplicationPdf,
  type ApplicationFormPdfInput,
} from '../../utils/applicationFormPdf.ts';
import {
  areBdAddressesEqual,
  createEmptyBdAddress,
  formatBdAddress,
} from '../../utils/bangladeshLocations.ts';
import {
  containsBanglaScript,
  containsLatinLetters,
} from '../../utils/inputLanguage.ts';
import { toSafeHref } from '../../utils/safeUrl.ts';
import { isoToDdMmYyyy } from '../../utils/dateInput.ts';
import {
  PRIMARY_GMAIL_SUFFIX,
  isStrictGmailAddress,
  parsePrimaryGmailInput,
  validateOptionalSecondaryEmail,
} from '../../utils/emailValidation.ts';
import { MAX_IDENTITY_DOC_BYTES } from '../../utils/imageOptimize.ts';
import {
  navigateWithHardFallback,
  setMobileBrowseMode,
} from '../../utils/mobileSession.ts';
import { isTopModal, registerTopModal, useBodyScrollLock } from '../../utils/modalLock.ts';
import { evaluatePasswordStrength } from '../../utils/passwordStrength.ts';
import { normalizeBdMobile } from '../../utils/phoneWhitelist.ts';
import {
  isValidBankAccountNumber,
  isValidNidNumber,
  isValidNomineeIdNumber,
  isValidOptionalPhoneNumber,
  isValidOptionalSocialUrl,
  validateSignUpStep1,
  validateSignUpStep2,
  validateSignUpStep3,
  validateSignUpStep4,
  validateSignUpStep5,
  type SignUpStepValidationResult,
  type SignUpValidationIssue,
} from '../../utils/signUpValidation.ts';
import { ActionModal } from '../forms/ActionModal.tsx';
import { AmanahLogo } from '../layout/AmanahLogo.tsx';
import { useCoopSession } from '../layout/AppProviders.tsx';
import { BangladeshBankBranchFields } from '../forms/BangladeshBankBranchFields.tsx';
import { DateInput } from '../forms/DateInput.tsx';
import { IdentityDocOptimizerModal } from './IdentityDocOptimizerModal.tsx';
import { MemberAgreementPaperPreview } from '../members/MemberAgreementPaperPreview.tsx';
import { MembershipChecklistSection } from '../public/MembershipChecklistSection.tsx';
import { BangladeshAddressFields } from '../forms/BangladeshAddressFields.tsx';

import {
  ALLOWED_IDENTITY_MIME_TYPES,
  OTHER_RELATION_VALUE,
  createEmptyNominee,
  getLogicalRelationOptions,
  isValidIdentityImageFile,
  type NomineeDraft,
} from './sign-up/nomineeDraftHelpers.ts';
import { ResidentialAddressesSection } from './sign-up/ResidentialAddressesSection.tsx';
import { MembershipAgreementSection } from './sign-up/MembershipAgreementSection.tsx';
import { ApplicationReviewStep } from './sign-up/ApplicationReviewStep.tsx';
import { EmploymentAndBankSection } from './sign-up/EmploymentAndBankSection.tsx';
import { IdentityDocumentsSection } from './sign-up/IdentityDocumentsSection.tsx';
export function SignUpForm() {
  const router = useRouter();
  const locale = useLocale() as AppLocale;
  const { user, authChecking, setUser } = useCoopSession();
  const t = useTranslations('Auth.signUpPage');
  const tAuth = useTranslations('Auth');
  const tCommon = useTranslations('Common');

  const referencesQuery = useQuery({
    queryKey: queryKeys.auth.references(),
    queryFn: () => api.getReferenceMembers(),
  });
  const constitutionQuery = useQuery({
    queryKey: queryKeys.public.constitution(),
    queryFn: () => api.getConstitution(),
  });

  const referenceOptions = referencesQuery.data?.members ?? [];
  const isBootstrapSetup = referencesQuery.data?.hasMembers === false;
  const constitution = constitutionQuery.data ?? null;

  // Required & optional signup fields
  const [name, setName] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [gmailUsername, setGmailUsername] = useState('');
  const [primaryGmailNotice, setPrimaryGmailNotice] = useState<{
    type: 'rejected_domain' | 'at_hint' | 'bangla';
    rejectedDomain?: string;
  } | null>(null);
  const [secondaryEmail, setSecondaryEmail] = useState('');
  const email = useMemo(() => {
    const trimmed = gmailUsername.trim().toLowerCase();
    return trimmed ? `${trimmed}${PRIMARY_GMAIL_SUFFIX}` : '';
  }, [gmailUsername]);
  const secondaryEmailValidation = useMemo(
    () => validateOptionalSecondaryEmail(secondaryEmail, email),
    [secondaryEmail, email]
  );
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fatherName, setFatherName] = useState('');
  const [fatherNameBn, setFatherNameBn] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherNameBn, setMotherNameBn] = useState('');
  const [gender, setGender] = useState<'' | MemberGender>('');
  const [maritalStatus, setMaritalStatus] = useState<'' | MaritalStatus>('');
  const [spouseName, setSpouseName] = useState('');
  const [spouseNameBn, setSpouseNameBn] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [referenceMemberName, setReferenceMemberName] = useState('');
  const [mobile, setMobile] = useState('');
  const [occupation, setOccupation] = useState('');
  const [companyOrganization, setCompanyOrganization] = useState('');
  const [nid, setNid] = useState('');

  // Teletalk-style structured Bangladesh addresses
  const [presentAddressDetails, setPresentAddressDetails] = useState<StructuredBdAddress>(() =>
    createEmptyBdAddress()
  );
  const [permanentAddressDetails, setPermanentAddressDetails] = useState<StructuredBdAddress>(() =>
    createEmptyBdAddress()
  );
  const [sameAsPresent, setSameAsPresent] = useState(false);

  // Optional Social Media fields
  const [showSocialSection, setShowSocialSection] = useState(false);
  const [whatsapp, setWhatsapp] = useState('');
  const [facebook, setFacebook] = useState('');
  const [linkedin, setLinkedin] = useState('');

  // Primary Transaction Bank Info (Required)
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');
  const [accountName, setAccountName] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [bankResetTrigger, setBankResetTrigger] = useState(0);

  // Nominees (1 or more; share % sums to 100%)
  const [nominees, setNominees] = useState<NomineeDraft[]>(() => [
    createEmptyNominee('100', 'nom-initial-1'),
  ]);

  // ImageKit.io uploaded photo, NID front/back, & 300x80 signature URLs + Digital Membership Agreement consent
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [nidFrontUrl, setNidFrontUrl] = useState('');
  const [nidFrontUploading, setNidFrontUploading] = useState(false);
  const [nidBackUrl, setNidBackUrl] = useState('');
  const [nidBackUploading, setNidBackUploading] = useState(false);
  const [signatureUrl, setSignatureUrl] = useState('');
  const [signatureUploading, setSignatureUploading] = useState(false);
  const [pendingSignature, setPendingSignature] = useState<{
    file: File;
    previewUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [agreedDigitalAgreement, setAgreedDigitalAgreement] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewMode, setReviewMode] = useState(false);
  const [editingFromReview, setEditingFromReview] = useState(false);
  const [editReturnPart, setEditReturnPart] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [reviewTab, setReviewTab] = useState<'summary' | 'paper'>('summary');
  const [stepAttempted, setStepAttempted] = useState<Record<number, boolean>>({});
  const [finalWarningConfirmed, setFinalWarningConfirmed] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [previewDraft, setPreviewDraft] = useState<{
    applicantName: string;
    email: string;
    fundName: string;
    registrationDetails: UserRegistrationDetails;
    payload: Parameters<typeof api.register>[0];
  } | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [successModalOpen, setSuccessModalOpen] = useState(false);
  const [bootstrapActivated, setBootstrapActivated] = useState(false);
  const [preApprovedSubmitted, setPreApprovedSubmitted] = useState(false);
  const [portalMounted, setPortalMounted] = useState(false);
  const [activationChallenge, setActivationChallenge] = useState<{
    activationToken: string;
    applicantName: string;
    email: string;
    fundName: string;
    emailSent: boolean;
    emailReason?: string;
  } | null>(null);
  const [activationModalOpen, setActivationModalOpen] = useState(false);
  const [activationMemberId, setActivationMemberId] = useState('');
  const [activationOtp, setActivationOtp] = useState('');
  const [activationAgreed, setActivationAgreed] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const [activationConfirmed, setActivationConfirmed] = useState<{
    name: string;
    email: string;
    memberCode: string;
    fundName: string;
    confirmationEmailSent: boolean;
  } | null>(null);
  const activationModalTokenRef = useRef<symbol | null>(null);
  if (!activationModalTokenRef.current) {
    activationModalTokenRef.current = Symbol('SignUpActivationModal');
  }
  const [mobileCheckLoading, setMobileCheckLoading] = useState(false);
  const [mobileCheckState, setMobileCheckState] = useState<{
    status: 'listed' | 'not_listed' | 'already_registered' | 'must_start_01' | 'invalid' | 'error';
    normalizedMobile?: string | null;
    errorMessage?: string;
  } | null>(null);
  const mobileCheckSeqRef = useRef(0);
  const [submittedApplication, setSubmittedApplication] =
    useState<ApplicationFormPdfInput | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pendingIdentityDocOptimize, setPendingIdentityDocOptimize] = useState<{
    file: File;
    documentLabel: string;
    onApply: (optimizedFile: File) => Promise<void>;
  } | null>(null);
  const redirectingRef = useRef(false);
  const redirectCleanupRef = useRef<(() => void) | null>(null);
  const topCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPortalMounted(true);
    return () => {
      redirectCleanupRef.current?.();
      redirectCleanupRef.current = null;
    };
  }, []);

  useBodyScrollLock(activationModalOpen);

  const handleCloseActivationModal = useCallback(() => {
    if (activating) return;
    setActivationModalOpen(false);
    if (activationConfirmed) {
      redirectingRef.current = true;
      redirectCleanupRef.current?.();
      redirectCleanupRef.current = navigateWithHardFallback(router, '/dashboard');
    }
  }, [activating, activationConfirmed, router]);

  useEffect(() => {
    if (!activationModalOpen || typeof window === 'undefined' || !activationModalTokenRef.current) {
      return;
    }
    const token = activationModalTokenRef.current;
    const unregister = registerTopModal(token);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopModal(token)) {
        e.preventDefault();
        e.stopPropagation();
        handleCloseActivationModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      unregister();
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [activationModalOpen, handleCloseActivationModal]);

  const effectivePermanentAddressDetails = useMemo(
    () => (sameAsPresent ? presentAddressDetails : permanentAddressDetails),
    [sameAsPresent, presentAddressDetails, permanentAddressDetails]
  );

  const presentAddress = useMemo(
    () => formatBdAddress(presentAddressDetails),
    [presentAddressDetails]
  );
  const nomineePresentAddressDetails = useMemo<StructuredBdAddress>(
    () => ({
      ...presentAddressDetails,
      careOf: name.trim(),
    }),
    [presentAddressDetails, name]
  );
  const nomineePresentAddress = useMemo(
    () => formatBdAddress(nomineePresentAddressDetails),
    [nomineePresentAddressDetails]
  );
  const permanentAddress = useMemo(
    () => formatBdAddress(effectivePermanentAddressDetails),
    [effectivePermanentAddressDetails]
  );

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch = Boolean(confirmPassword) && password === confirmPassword;
  const passwordsMismatch = Boolean(confirmPassword) && password !== confirmPassword;

  const primaryNomineeDraft = nominees[0];
  const resolvedPrimaryNomineeRelation = primaryNomineeDraft
    ? primaryNomineeDraft.relation === OTHER_RELATION_VALUE
      ? primaryNomineeDraft.customRelation.trim()
      : primaryNomineeDraft.relation.trim()
    : '';
  const resolvedPrimaryNomineeAddressDetails = primaryNomineeDraft
    ? primaryNomineeDraft.sameAsApplicantPresent
      ? nomineePresentAddressDetails
      : primaryNomineeDraft.addressDetails
    : createEmptyBdAddress();

  const step1Validation = useMemo(
    () =>
      validateSignUpStep1({
        name,
        nameBn,
        email,
        primaryGmailNotice,
        secondaryEmail,
        mobile,
        password,
        confirmPassword,
        fatherName,
        fatherNameBn,
        motherName,
        motherNameBn,
        dateOfBirth,
        gender,
        maritalStatus,
        spouseName,
        spouseNameBn,
        nid,
      }),
    [
      name,
      nameBn,
      email,
      primaryGmailNotice,
      secondaryEmail,
      mobile,
      password,
      confirmPassword,
      fatherName,
      fatherNameBn,
      motherName,
      motherNameBn,
      dateOfBirth,
      gender,
      maritalStatus,
      spouseName,
      spouseNameBn,
      nid,
    ]
  );

  const step2Validation = useMemo(
    () =>
      validateSignUpStep2({
        isBootstrapSetup,
        referenceMemberName,
        occupation,
        companyOrganization,
        bankName,
        branchName,
        accountName,
        accountNo,
        whatsapp,
        facebook,
        linkedin,
      }),
    [
      isBootstrapSetup,
      referenceMemberName,
      occupation,
      companyOrganization,
      bankName,
      branchName,
      accountName,
      accountNo,
      whatsapp,
      facebook,
      linkedin,
    ]
  );

  const step3Validation = useMemo(
    () =>
      validateSignUpStep3({
        presentAddressDetails,
        permanentAddressDetails: effectivePermanentAddressDetails,
      }),
    [presentAddressDetails, effectivePermanentAddressDetails]
  );

  const step4Validation = useMemo(
    () =>
      validateSignUpStep4({
        gender,
        nidFrontUrl,
        nidBackUrl,
        photoUrl,
        signatureUrl,
        nidFrontUploading,
        nidBackUploading,
        photoUploading,
        signatureUploading,
        hasPendingSignature: Boolean(pendingSignature),
      }),
    [
      gender,
      nidFrontUrl,
      nidBackUrl,
      photoUrl,
      signatureUrl,
      nidFrontUploading,
      nidBackUploading,
      photoUploading,
      signatureUploading,
      pendingSignature,
    ]
  );

  const step5Validation = useMemo(
    () =>
      validateSignUpStep5({
        nominee: primaryNomineeDraft
          ? {
              name: primaryNomineeDraft.name,
              nameBn: primaryNomineeDraft.nameBn,
              dateOfBirth: primaryNomineeDraft.dateOfBirth,
              gender: primaryNomineeDraft.gender,
              occupation: primaryNomineeDraft.occupation,
              relation: resolvedPrimaryNomineeRelation,
              nidOrBirthReg: primaryNomineeDraft.nidOrBirthReg,
              identityDocType: primaryNomineeDraft.identityDocType,
              identityFrontUrl: primaryNomineeDraft.identityFrontUrl,
              identityBackUrl: primaryNomineeDraft.identityBackUrl,
              mobile: primaryNomineeDraft.mobile,
              addressDetails: resolvedPrimaryNomineeAddressDetails,
              photoUrl: primaryNomineeDraft.photoUrl,
            }
          : null,
        agreedDigitalAgreement,
        nomineePhotoUploading: nominees.some((n) => n.photoUploading),
        nomineeIdentityUploading: nominees.some(
          (n) => n.identityFrontUploading || n.identityBackUploading
        ),
      }),
    [
      primaryNomineeDraft,
      resolvedPrimaryNomineeRelation,
      resolvedPrimaryNomineeAddressDetails,
      agreedDigitalAgreement,
      nominees,
    ]
  );

  const referenceFieldIssue = step2Validation.fieldErrors.referenceMemberName ?? null;
  const section2CardIssues = step2Validation.issues.filter(
    (issue) => issue.field !== 'referenceMemberName'
  );
  const section2CardReady = section2CardIssues.length === 0;
  const section1Ready = step1Validation.valid;
  const section3Ready = step3Validation.valid;
  const section4Ready = step4Validation.valid;
  const section5Ready = step5Validation.valid;

  const completedStepsCount = [
    section1Ready,
    section2CardReady,
    section3Ready,
    section4Ready,
    section5Ready && !referenceFieldIssue,
  ].filter(Boolean).length;

  useEffect(() => {
    if (
      !authChecking &&
      user &&
      !successModalOpen &&
      !activationModalOpen &&
      !redirectingRef.current
    ) {
      redirectingRef.current = true;
      setMobileBrowseMode(false);
      return navigateWithHardFallback(router, '/');
    }
    return undefined;
  }, [authChecking, user, router, successModalOpen, activationModalOpen]);

  useEffect(() => {
    return () => {
      if (pendingSignature?.previewUrl) {
        URL.revokeObjectURL(pendingSignature.previewUrl);
      }
    };
  }, [pendingSignature?.previewUrl]);

  useEffect(() => {
    setNominees((prev) => {
      const hasSynced = prev.some(
        (n) =>
          n.sameAsApplicantPresent &&
          (n.address !== nomineePresentAddress ||
            !areBdAddressesEqual(n.addressDetails, nomineePresentAddressDetails))
      );
      if (!hasSynced) return prev;
      return prev.map((n) =>
        n.sameAsApplicantPresent
          ? {
              ...n,
              address: nomineePresentAddress,
              addressDetails: { ...nomineePresentAddressDetails },
            }
          : n
      );
    });
  }, [nomineePresentAddress, nomineePresentAddressDetails]);

  const anyNomineePhotoUploading = nominees.some((n) => n.photoUploading);
  const anyNomineeIdentityUploading = nominees.some(
    (n) => n.identityFrontUploading || n.identityBackUploading
  );

  function updateNomineeField<K extends keyof NomineeDraft>(
    index: number,
    field: K,
    value: NomineeDraft[K]
  ) {
    setNominees((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const next: NomineeDraft = { ...item, [field]: value };
        if (field === 'gender') {
          const nextGender = value as '' | NomineeGender;
          if (nextGender === 'female') {
            next.photoUrl = '';
          }
          const allowed = getLogicalRelationOptions(nextGender, gender);
          if (
            next.relation &&
            next.relation !== OTHER_RELATION_VALUE &&
            !allowed.includes(next.relation)
          ) {
            next.relation = '';
            next.customRelation = '';
          }
        }
        if (field === 'relation' && value !== OTHER_RELATION_VALUE) {
          next.customRelation = '';
        }
        return next;
      })
    );
  }

  function handleApplicantGenderChange(nextGender: '' | MemberGender) {
    setGender(nextGender);
    if (nextGender === 'female') {
      setPhotoUrl('');
    }
    setNominees((prev) =>
      prev.map((item) => {
        if (!item.gender || !item.relation || item.relation === OTHER_RELATION_VALUE) {
          return item;
        }
        const allowed = getLogicalRelationOptions(item.gender, nextGender);
        return allowed.includes(item.relation) ? item : { ...item, relation: '' };
      })
    );
  }

  async function handlePhotoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(t('errInvalidImage'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(t('errFileTooLarge'));
      return;
    }

    setError(null);
    setPhotoUploading(true);

    try {
      const res = await api.uploadFile(file, {
        name: file.name,
        category: 'member-kyc-photo',
        subject: name.trim() || email.trim() || 'applicant',
      });
      setPhotoUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errUploadFailed'));
    } finally {
      setPhotoUploading(false);
    }
  }

  async function uploadSignatureFile(file: File) {
    setSignatureUploading(true);
    setError(null);
    try {
      const res = await api.uploadFile(file, {
        name: file.name,
        category: 'member-signature',
        subject: name.trim() || email.trim() || 'applicant',
      });
      setSignatureUrl(res.url);
      setPendingSignature(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errSignatureUploadFailed'));
    } finally {
      setSignatureUploading(false);
    }
  }

  function handleSignatureSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError(t('errInvalidSignature'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(t('errSignatureSize'));
      return;
    }

    setError(null);
    const previewUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      if (width === 300 && height === 80) {
        URL.revokeObjectURL(previewUrl);
        void uploadSignatureFile(file);
      } else {
        setPendingSignature({ file, previewUrl, width, height });
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(previewUrl);
      setError(t('errInvalidSignature'));
    };
    img.src = previewUrl;
  }

  async function handleAutoResizeSignature() {
    if (!pendingSignature) return;
    setSignatureUploading(true);
    setError(null);

    try {
      const resizedFile = await new Promise<File>((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = 300;
          canvas.height = 80;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, 300, 80);

          // Fit image cleanly inside 300x80 with slight padding while preserving aspect ratio
          const padX = 6;
          const padY = 4;
          const availW = 300 - padX * 2;
          const availH = 80 - padY * 2;
          const scale = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
          const drawW = Math.round(img.naturalWidth * scale);
          const drawH = Math.round(img.naturalHeight * scale);
          const dx = Math.round((300 - drawW) / 2);
          const dy = Math.round((80 - drawH) / 2);

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, dx, dy, drawW, drawH);

          canvas.toBlob((blob) => {
            if (!blob) {
              reject(new Error('Failed to generate 300×80 signature image.'));
              return;
            }
            resolve(new File([blob], 'signature-300x80.png', { type: 'image/png' }));
          }, 'image/png');
        };
        img.onerror = () => reject(new Error('Failed to load signature preview.'));
        img.src = pendingSignature.previewUrl;
      });

      await uploadSignatureFile(resizedFile);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errSignatureUploadFailed'));
      setSignatureUploading(false);
    }
  }

  async function handleNomineePhotoUpload(index: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(t('errNomineeImage'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(t('errNomineeSize'));
      return;
    }

    setError(null);
    setNominees((prev) =>
      prev.map((item, i) => (i === index ? { ...item, photoUploading: true } : item))
    );

    try {
      const nomineeName = nominees[index]?.name.trim();
      const res = await api.uploadFile(file, {
        name: file.name,
        category: 'nominee-kyc-photo',
        subject: nomineeName || name.trim() || `nominee-${index + 1}`,
      });
      setNominees((prev) =>
        prev.map((item, i) =>
          i === index ? { ...item, photoUrl: res.url, photoUploading: false } : item
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errNomineeUploadFailed'));
      setNominees((prev) =>
        prev.map((item, i) => (i === index ? { ...item, photoUploading: false } : item))
      );
    }
  }

  async function uploadApplicantNidFile(
    side: 'front' | 'back',
    file: File,
    rethrowOnError = false
  ) {
    setError(null);
    if (side === 'front') {
      setNidFrontUploading(true);
    } else {
      setNidBackUploading(true);
    }

    try {
      const res = await api.uploadFile(file, {
        name: file.name,
        category: side === 'front' ? 'member-nid-front' : 'member-nid-back',
        subject: name.trim() || email.trim() || 'applicant',
      });
      if (side === 'front') {
        setNidFrontUrl(res.url);
      } else {
        setNidBackUrl(res.url);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('errUploadFailed');
      setError(msg);
      if (rethrowOnError) {
        throw new Error(msg);
      }
    } finally {
      if (side === 'front') {
        setNidFrontUploading(false);
      } else {
        setNidBackUploading(false);
      }
    }
  }

  async function handleApplicantNidUpload(
    side: 'front' | 'back',
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isValidIdentityImageFile(file)) {
      setError(t('errIdentityImageType'));
      return;
    }
    if (file.size > MAX_IDENTITY_DOC_BYTES) {
      setError(null);
      setPendingIdentityDocOptimize({
        file,
        documentLabel: side === 'front' ? t('nidFrontLabel') : t('nidBackLabel'),
        onApply: async (optimizedFile) => {
          await uploadApplicantNidFile(side, optimizedFile, true);
          setPendingIdentityDocOptimize(null);
        },
      });
      return;
    }

    await uploadApplicantNidFile(side, file);
  }

  async function uploadNomineeIdentityFile(
    index: number,
    side: 'front' | 'back',
    file: File,
    rethrowOnError = false
  ) {
    setError(null);
    const uploadingField =
      side === 'front' ? 'identityFrontUploading' : 'identityBackUploading';
    const urlField = side === 'front' ? 'identityFrontUrl' : 'identityBackUrl';

    setNominees((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [uploadingField]: true } : item))
    );

    try {
      const nomineeName = nominees[index]?.name.trim();
      const res = await api.uploadFile(file, {
        name: file.name,
        category: side === 'front' ? 'nominee-identity-front' : 'nominee-identity-back',
        subject: nomineeName || name.trim() || `nominee-${index + 1}`,
      });
      setNominees((prev) =>
        prev.map((item, i) =>
          i === index ? { ...item, [urlField]: res.url, [uploadingField]: false } : item
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('errUploadFailed');
      setError(msg);
      setNominees((prev) =>
        prev.map((item, i) => (i === index ? { ...item, [uploadingField]: false } : item))
      );
      if (rethrowOnError) {
        throw new Error(msg);
      }
    }
  }

  async function handleNomineeIdentityUpload(
    index: number,
    side: 'front' | 'back',
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!isValidIdentityImageFile(file)) {
      setError(t('errIdentityImageType'));
      return;
    }
    if (file.size > MAX_IDENTITY_DOC_BYTES) {
      setError(null);
      const isBirthReg = nominees[index]?.identityDocType === 'birth_reg';
      const docLabel = isBirthReg
        ? side === 'front'
          ? t('birthRegFrontLabel')
          : t('birthRegBackLabel')
        : side === 'front'
          ? t('nomineeIdentityFrontLabel')
          : t('nomineeIdentityBackLabel');
      setPendingIdentityDocOptimize({
        file,
        documentLabel: docLabel,
        onApply: async (optimizedFile) => {
          await uploadNomineeIdentityFile(index, side, optimizedFile, true);
          setPendingIdentityDocOptimize(null);
        },
      });
      return;
    }

    await uploadNomineeIdentityFile(index, side, file);
  }

  function handlePrimaryGmailChange(rawValue: string) {
    const parsed = parsePrimaryGmailInput(rawValue);
    if (parsed.hasBangla) {
      setPrimaryGmailNotice({ type: 'bangla' });
      setGmailUsername(parsed.localPart);
      return;
    }
    if (parsed.rejectedDomain) {
      setPrimaryGmailNotice({
        type: 'rejected_domain',
        rejectedDomain: parsed.rejectedDomain,
      });
      setGmailUsername(parsed.localPart);
      return;
    }
    if (parsed.typedAtSymbolOnly) {
      setPrimaryGmailNotice({ type: 'at_hint' });
      setGmailUsername(parsed.localPart);
      return;
    }
    setPrimaryGmailNotice(null);
    setGmailUsername(parsed.localPart);
  }

  function handleMobileInputChange(rawValue: string) {
    let digits = rawValue.replace(/\D/g, '');
    // Normalize pasted numbers containing country prefix (+880 / 880 / 00880)
    if (digits.startsWith('008801') && digits.length >= 15) {
      digits = digits.slice(4);
    } else if (digits.startsWith('8801') && digits.length >= 13) {
      digits = digits.slice(2);
    }
    setMobile(digits.slice(0, 11));
  }

  useEffect(() => {
    mobileCheckSeqRef.current += 1;
    const seq = mobileCheckSeqRef.current;

    if (!mobile) {
      setMobileCheckLoading(false);
      setMobileCheckState(null);
      return;
    }

    const startsWrong =
      (mobile.length === 1 && mobile !== '0') ||
      (mobile.length >= 2 && !mobile.startsWith('01'));

    if (startsWrong) {
      setMobileCheckLoading(false);
      setMobileCheckState({ status: 'must_start_01' });
      return;
    }

    if (mobile.length < 11) {
      setMobileCheckLoading(false);
      setMobileCheckState(null);
      return;
    }

    const normalized = normalizeBdMobile(mobile);
    if (!normalized) {
      setMobileCheckLoading(false);
      setMobileCheckState({ status: 'invalid' });
      return;
    }

    setMobileCheckLoading(true);
    setMobileCheckState(null);

    void api
      .checkPreApprovedMobile(normalized)
      .then((res) => {
        if (mobileCheckSeqRef.current !== seq) return;
        if (!res.validFormat) {
          setMobileCheckState({ status: 'invalid' });
          return;
        }
        if (res.alreadyRegistered) {
          setMobileCheckState({
            status: 'already_registered',
            normalizedMobile: res.normalizedMobile,
          });
          return;
        }
        setMobileCheckState({
          status: res.listed ? 'listed' : 'not_listed',
          normalizedMobile: res.normalizedMobile,
        });
      })
      .catch((err) => {
        if (mobileCheckSeqRef.current !== seq) return;
        setMobileCheckState({
          status: 'error',
          errorMessage: err instanceof Error ? err.message : undefined,
        });
      })
      .finally(() => {
        if (mobileCheckSeqRef.current === seq) {
          setMobileCheckLoading(false);
        }
      });
  }, [mobile]);

  function translateValidationIssue(issue: SignUpValidationIssue | null): string {
    if (!issue) return t('errSubmitFailed');
    const prefix = t('primaryNominee');
    const docTypeLabel =
      issue.params?.docType === 'birth_reg' ? t('docTypeBirthReg') : t('docTypeNid');
    switch (issue.code) {
      case 'english_only':
        return t('errEnglishOnlyField', {
          field: t((issue.params?.fieldKey as string) || 'fullName'),
        });
      case 'bangla_only':
        return t('errBanglaNameField', {
          field: t((issue.params?.fieldKey as string) || 'fullNameBn'),
        });
      case 'required_name':
        return t('errRequiredName');
      case 'invalid_name_en':
        return t('errInvalidNameEn');
      case 'gmail_rejected_domain':
        return t('errPrimaryGmailOnly', {
          domain: String(issue.params?.domain || ''),
        });
      case 'gmail_invalid':
        return t('errPrimaryGmailInvalid');
      case 'secondary_email_same':
        return t('errSecondaryEmailSameAsPrimary');
      case 'secondary_email_invalid':
        return t('errSecondaryEmailInvalid');
      case 'required_mobile':
        return t('errRequiredMobile');
      case 'mobile_must_01':
        return t('mobileMustStartWith01');
      case 'mobile_invalid':
        return t('mobileInvalidFormat');
      case 'password_weak':
        return t('errPasswordLength');
      case 'password_mismatch':
        return t('errPasswordMismatch');
      case 'required_father_name':
        return t('errRequiredFatherName');
      case 'invalid_father_name':
        return t('errInvalidFatherName');
      case 'required_mother_name':
        return t('errRequiredMotherName');
      case 'invalid_mother_name':
        return t('errInvalidMotherName');
      case 'dob_invalid':
        return t('errDobInvalid');
      case 'dob_future':
        return t('errDobFuture');
      case 'dob_age_range':
        return t('errDobAgeRange');
      case 'required_gender':
        return t('errRequiredGender');
      case 'required_marital_status':
        return t('errRequiredMaritalStatus');
      case 'spouse_required':
        return t('errSpouseRequired');
      case 'invalid_spouse_name':
        return t('errInvalidSpouseName');
      case 'required_nid':
        return t('errRequiredNid');
      case 'invalid_nid_format':
        return t('errInvalidNidFormat');
      case 'required_reference':
        return t('errRequiredReference');
      case 'required_occupation':
        return t('errRequiredOccupation');
      case 'invalid_occupation':
        return t('errInvalidOccupation');
      case 'required_company':
        return t('errRequiredCompany');
      case 'bank_info_required':
        return t('errBankInfoRequired');
      case 'invalid_account_name':
        return t('errInvalidAccountName');
      case 'invalid_account_no':
        return t('errInvalidAccountNo');
      case 'invalid_whatsapp':
        return t('errInvalidWhatsapp');
      case 'invalid_facebook_url':
        return t('errInvalidFacebookUrl');
      case 'invalid_linkedin_url':
        return t('errInvalidLinkedinUrl');
      case 'present_address_incomplete':
        return t('errPresentAddressIncomplete');
      case 'permanent_address_incomplete':
        return t('errPermanentAddressIncomplete');
      case 'uploads_in_progress':
        return t('errUploadsInProgress');
      case 'applicant_nid_front_required':
        return t('errApplicantNidFrontRequired');
      case 'applicant_nid_back_required':
        return t('errApplicantNidBackRequired');
      case 'applicant_photo_required':
        return t('errPhotoRequired');
      case 'signature_pending_confirm':
        return t('errSignaturePendingConfirm');
      case 'signature_required':
        return t('errSignatureRequired');
      case 'nominee_incomplete':
        return t('errNomineeIncomplete', { prefix });
      case 'nominee_english_only':
        return t('errEnglishOnlyField', {
          field: `${prefix} · ${t((issue.params?.fieldKey as string) || 'nomineeName')}`,
        });
      case 'nominee_bangla_only':
        return t('errBanglaNameField', {
          field: `${prefix} · ${t((issue.params?.fieldKey as string) || 'nomineeNameBn')}`,
        });
      case 'nominee_invalid_name':
        return t('errNomineeInvalidName', { prefix });
      case 'nominee_dob_invalid':
        return t('errNomineeDobInvalid', { prefix });
      case 'nominee_dob_future':
        return t('errNomineeDobFuture', { prefix });
      case 'nominee_invalid_nid':
        return t('errNomineeInvalidNid', { prefix });
      case 'nominee_invalid_birth_reg':
        return t('errNomineeInvalidBirthReg', { prefix });
      case 'nominee_invalid_mobile':
        return t('errNomineeInvalidMobile', { prefix });
      case 'nominee_address_incomplete':
        return t('errNomineeAddressIncomplete', { prefix });
      case 'nominee_photo_required':
        return t('errNomineePhotoRequired', { prefix });
      case 'nominee_identity_front_required':
        return t('errNomineeIdentityFrontRequired', { prefix, docType: docTypeLabel });
      case 'nominee_identity_back_required':
        return t('errNomineeIdentityBackRequired', { prefix });
      case 'digital_agreement_required':
        return t('errDigitalAgreementRequired');
      default:
        return t('errSubmitFailed');
    }
  }

  function getStepValidation(step: 1 | 2 | 3 | 4 | 5): SignUpStepValidationResult {
    switch (step) {
      case 1:
        return step1Validation;
      case 2:
        return step2Validation;
      case 3:
        return step3Validation;
      case 4:
        return step4Validation;
      case 5:
        return step5Validation;
    }
  }

  function getActiveStepFieldError(step: 1 | 2 | 3 | 4 | 5, field: string): string | null {
    if (!stepAttempted[step]) return null;
    const issue = getStepValidation(step).fieldErrors[field];
    return issue ? translateValidationIssue(issue) : null;
  }

  const totalRemainingIssues =
    step1Validation.issues.length +
    step2Validation.issues.length +
    step3Validation.issues.length +
    step4Validation.issues.length +
    step5Validation.issues.length;

  function validateAndPrepareSubmission(options?: {
    scrollToFirstError?: boolean;
  }) {
    setError(null);
    setReviewError(null);
    setSuccessMessage(null);

    const stepsToCheck: Array<1 | 2 | 3 | 4 | 5> = [1, 2, 3, 4, 5];
    const invalidTargets: Array<{
      target: 1 | 2 | 3 | 4 | 5 | 6 | 'reference';
      issue: SignUpValidationIssue;
    }> = [];

    for (const stepNum of stepsToCheck) {
      const validation = getStepValidation(stepNum);
      if (validation.valid) continue;
      if (stepNum === 2) {
        const nonRefIssue = validation.issues.find((i) => i.field !== 'referenceMemberName');
        if (nonRefIssue) {
          invalidTargets.push({ target: 2, issue: nonRefIssue });
        }
        continue;
      }
      if (stepNum === 5) {
        const nonAgreementIssue = validation.issues.find(
          (i) => i.field !== 'agreedDigitalAgreement'
        );
        if (nonAgreementIssue) {
          invalidTargets.push({ target: 5, issue: nonAgreementIssue });
        }
        continue;
      }
      if (validation.firstIssue) {
        invalidTargets.push({ target: stepNum, issue: validation.firstIssue });
      }
    }

    if (referenceFieldIssue) {
      invalidTargets.push({ target: 'reference', issue: referenceFieldIssue });
    }
    const agreementFieldIssue = step5Validation.fieldErrors.agreedDigitalAgreement ?? null;
    if (agreementFieldIssue) {
      invalidTargets.push({ target: 6, issue: agreementFieldIssue });
    }

    if (invalidTargets.length > 0) {
      setStepAttempted({ 1: true, 2: true, 3: true, 4: true, 5: true });
      setReviewMode(false);
      const firstInvalid = invalidTargets[0];
      setError(translateValidationIssue(firstInvalid.issue));
      if (options?.scrollToFirstError) {
        scrollToSection(firstInvalid.target);
      }
      return null;
    }

    if (mobileCheckState?.status === 'already_registered') {
      setStepAttempted((prev) => ({ ...prev, 1: true }));
      setReviewMode(false);
      setError(t('errMobileAlreadyRegistered'));
      if (options?.scrollToFirstError) {
        scrollToSection(1);
      }
      return null;
    }

    const preparedNominees: NomineeInfo[] = [];
    if (primaryNomineeDraft) {
      const n = primaryNomineeDraft;
      const resolvedAddressDetails = n.sameAsApplicantPresent
        ? nomineePresentAddressDetails
        : n.addressDetails;
      const resolvedAddress = formatBdAddress(resolvedAddressDetails);
      preparedNominees.push({
        name: n.name.trim(),
        nameBn: n.nameBn.trim() || undefined,
        dateOfBirth: n.dateOfBirth.trim(),
        gender: n.gender as NomineeGender,
        occupation: n.occupation.trim(),
        relation: resolvedPrimaryNomineeRelation,
        sharePercentage: 100,
        nidOrBirthReg: n.nidOrBirthReg.trim(),
        identityDocType: n.identityDocType,
        identityFrontUrl: n.identityFrontUrl,
        identityBackUrl: n.identityBackUrl || undefined,
        mobile: n.mobile.trim() || undefined,
        address: resolvedAddress,
        addressDetails: { ...resolvedAddressDetails },
        photoUrl: n.gender === 'female' ? undefined : n.photoUrl || undefined,
      });
    }

    const cleanedSocial = {
      whatsapp: whatsapp.trim() || undefined,
      facebook: facebook.trim() || undefined,
      linkedin: linkedin.trim() || undefined,
    };
    const hasSocialMedia = Boolean(
      cleanedSocial.whatsapp || cleanedSocial.facebook || cleanedSocial.linkedin
    );
    const cleanedPrimaryBankInfo = {
      bankName: bankName.trim(),
      branchName: branchName.trim(),
      accountName: accountName.trim(),
      accountNo: accountNo.trim(),
    };
    const cleanedNameBn = nameBn.trim() || undefined;
    const cleanedFatherNameBn = fatherNameBn.trim() || undefined;
    const cleanedMotherNameBn = motherNameBn.trim() || undefined;
    const cleanedSpouse =
      maritalStatus === 'single' ? undefined : spouseName.trim() || undefined;
    const cleanedSpouseBn =
      maritalStatus === 'single' ? undefined : spouseNameBn.trim() || undefined;
    const resolvedReference =
      referenceMemberName.trim() ||
      (isBootstrapSetup ? 'Founding Administrator (Self)' : '');
    const canonicalMobile = normalizeBdMobile(mobile) || mobile.trim();

    const registrationDetails: UserRegistrationDetails = {
      nameBn: cleanedNameBn,
      secondaryEmail: secondaryEmailValidation.normalized,
      fatherName: fatherName.trim(),
      fatherNameBn: cleanedFatherNameBn,
      motherName: motherName.trim(),
      motherNameBn: cleanedMotherNameBn,
      gender: gender as MemberGender,
      maritalStatus: maritalStatus as MaritalStatus,
      spouseName: cleanedSpouse,
      spouseNameBn: cleanedSpouseBn,
      dateOfBirth,
      referenceMemberName: resolvedReference,
      mobile: canonicalMobile,
      occupation: occupation.trim(),
      companyOrganization: companyOrganization.trim(),
      nid: nid.trim(),
      presentAddress,
      permanentAddress,
      presentAddressDetails: { ...presentAddressDetails },
      permanentAddressDetails: { ...effectivePermanentAddressDetails },
      socialMedia: hasSocialMedia ? cleanedSocial : undefined,
      primaryBankInfo: cleanedPrimaryBankInfo,
      photoUrl: gender === 'female' ? '' : photoUrl,
      nidFrontUrl,
      nidBackUrl,
      signatureUrl,
      nominees: preparedNominees,
    };

    const payload: Parameters<typeof api.register>[0] = {
      name: name.trim(),
      nameBn: cleanedNameBn,
      email,
      secondaryEmail: secondaryEmailValidation.normalized,
      password,
      fatherName: fatherName.trim(),
      fatherNameBn: cleanedFatherNameBn,
      motherName: motherName.trim(),
      motherNameBn: cleanedMotherNameBn,
      gender: gender as MemberGender,
      maritalStatus: maritalStatus as MaritalStatus,
      spouseName: cleanedSpouse,
      spouseNameBn: cleanedSpouseBn,
      dateOfBirth,
      referenceMemberName: resolvedReference,
      mobile: canonicalMobile,
      occupation: occupation.trim(),
      companyOrganization: companyOrganization.trim(),
      nid: nid.trim(),
      presentAddress,
      permanentAddress,
      presentAddressDetails,
      permanentAddressDetails: effectivePermanentAddressDetails,
      socialMedia: hasSocialMedia ? cleanedSocial : undefined,
      primaryBankInfo: cleanedPrimaryBankInfo,
      photoUrl: gender === 'female' ? '' : photoUrl,
      nidFrontUrl,
      nidBackUrl,
      signatureUrl,
      nominees: preparedNominees,
    };

    return {
      applicantName: name.trim(),
      email,
      fundName: 'Amanah Cooperative',
      registrationDetails,
      payload,
    };
  }

  function scrollToElement(el: HTMLElement | null) {
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleScrollReviewToTop() {
    const scrollContainer = topCardRef.current?.closest('[data-public-scroll-container="true"]');
    if (scrollContainer instanceof HTMLElement) {
      scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    scrollToElement(topCardRef.current);
  }

  function scrollToSection(sectionNum: 1 | 2 | 3 | 4 | 5 | 6 | 'reference') {
    setTimeout(() => {
      const targetId =
        sectionNum === 6
          ? 'signup-section-agreement'
          : sectionNum === 'reference'
            ? 'signup-section-reference'
            : `signup-section-${sectionNum}`;
      const targetEl = document.getElementById(targetId);
      scrollToElement(targetEl || topCardRef.current);
    }, 45);
  }

  function handleProceedToReview(e?: FormEvent) {
    e?.preventDefault();
    if (reviewMode) return;
    const prepared = validateAndPrepareSubmission({ scrollToFirstError: true });
    if (!prepared) {
      return;
    }
    setPreviewDraft(prepared);
    setFinalWarningConfirmed(false);
    setReviewError(null);
    setEditingFromReview(false);
    setReviewTab('summary');
    setReviewMode(true);
    setTimeout(() => handleScrollReviewToTop(), 30);
  }

  function handleBackToFormFromReview() {
    setError(null);
    setReviewError(null);
    setEditingFromReview(true);
    setReviewMode(false);
    setTimeout(() => handleScrollReviewToTop(), 30);
  }

  function handleJumpToSection(target: 1 | 2 | 3 | 4 | 5 | 6) {
    if (reviewMode) {
      if (target === 6) {
        handleScrollReviewToTop();
        return;
      }
      setReviewMode(false);
      if (previewDraft) {
        setEditingFromReview(true);
        setEditReturnPart(target);
      }
    }
    scrollToSection(target);
  }

  function handleEditFromReview(targetStep: 1 | 2 | 3 | 4 | 5) {
    setError(null);
    setReviewError(null);
    setEditingFromReview(true);
    setEditReturnPart(targetStep);
    setReviewMode(false);
    scrollToSection(targetStep);
  }

  function handleSaveAndReturnToReview() {
    if (reviewMode) return;
    const prepared = validateAndPrepareSubmission({ scrollToFirstError: true });
    if (!prepared) {
      return;
    }
    setPreviewDraft(prepared);
    setFinalWarningConfirmed(false);
    setReviewError(null);
    setEditingFromReview(false);
    setReviewMode(true);
    setTimeout(() => handleScrollReviewToTop(), 30);
  }

  async function handleFinalSubmit() {
    if (!finalWarningConfirmed) {
      setReviewError(t('errReviewConfirmRequired'));
      return;
    }
    const prepared = validateAndPrepareSubmission({ scrollToFirstError: true });
    if (!prepared) {
      return;
    }

    setSubmitting(true);
    setReviewError(null);
    try {
      const res = await api.register(prepared.payload);

      setSubmittedApplication({
        applicantName: res.user?.name || prepared.applicantName,
        email: res.user?.email || prepared.email,
        memberCode: res.user?.memberCode,
        status: res.user?.status || (res.bootstrapAdmin ? 'active' : 'pending_approval'),
        submittedAt: res.user?.joinedAt || new Date().toISOString(),
        registrationDetails: {
          ...prepared.registrationDetails,
          digitalAgreement: res.digitalAgreement,
        },
      });

      const msg = res.message || t('submittedFallback');
      setSuccessMessage(msg);
      setBootstrapActivated(Boolean(res.bootstrapAdmin));
      setPreApprovedSubmitted(Boolean(res.preApprovedPhone));
      setReviewMode(false);
      setEditingFromReview(false);
      setStepAttempted({});
      setPreviewDraft(null);
      setFinalWarningConfirmed(false);
      if (res.bootstrapAdmin && res.user) {
        setMobileBrowseMode(false);
        setUser(res.user);
        setActivationChallenge(null);
        setActivationConfirmed(null);
        setActivationModalOpen(false);
        setSuccessModalOpen(true);
      } else if (res.pendingActivation && res.activationToken) {
        setActivationChallenge({
          activationToken: res.activationToken,
          applicantName: res.user?.name || prepared.applicantName,
          email: res.user?.email || prepared.email,
          fundName: res.fundName || constitution?.fundName || 'Amanah Cooperative',
          emailSent: Boolean(res.emailSent),
          emailReason: res.emailReason,
        });
        setActivationMemberId('');
        setActivationOtp('');
        setActivationAgreed(false);
        setActivationError(null);
        setActivationConfirmed(null);
        setSuccessModalOpen(false);
        setActivationModalOpen(true);
      } else {
        setActivationChallenge(null);
        setActivationConfirmed(null);
        setActivationModalOpen(false);
        setSuccessModalOpen(true);
      }
      setName('');
      setNameBn('');
      setGmailUsername('');
      setPrimaryGmailNotice(null);
      setSecondaryEmail('');
      setPassword('');
      setConfirmPassword('');
      setFatherName('');
      setFatherNameBn('');
      setMotherName('');
      setMotherNameBn('');
      setGender('');
      setMaritalStatus('');
      setSpouseName('');
      setSpouseNameBn('');
      setDateOfBirth('');
      setReferenceMemberName('');
      setMobile('');
      setMobileCheckState(null);
      setOccupation('');
      setCompanyOrganization('');
      setNid('');
      setPresentAddressDetails(createEmptyBdAddress());
      setPermanentAddressDetails(createEmptyBdAddress());
      setSameAsPresent(false);
      setWhatsapp('');
      setFacebook('');
      setLinkedin('');
      setShowSocialSection(false);
      setBankName('');
      setBranchName('');
      setAccountName('');
      setAccountNo('');
      setBankResetTrigger((prev) => prev + 1);
      setPhotoUrl('');
      setNidFrontUrl('');
      setNidBackUrl('');
      setSignatureUrl('');
      setPendingSignature(null);
      setAgreedDigitalAgreement(false);
      setNominees([createEmptyNominee('100')]);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : t('errSubmitFailed'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDownloadSubmittedPdf() {
    if (!submittedApplication || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      await downloadMembershipApplicationPdf({
        ...submittedApplication,
        locale,
      });
    } finally {
      setDownloadingPdf(false);
    }
  }

  async function handleActivateFromSignup(e: FormEvent) {
    e.preventDefault();
    if (!activationChallenge || activating) return;
    setActivationError(null);

    const trimmedCode = activationMemberId.trim().toUpperCase();
    const cleanedOtp = activationOtp.replace(/\D/g, '').trim();

    if (!trimmedCode) {
      setActivationError(tAuth('activation.errorMemberIdRequired'));
      return;
    }
    if (!/^\d{6}$/.test(cleanedOtp)) {
      setActivationError(tAuth('activation.errorOtpInvalid'));
      return;
    }
    if (!activationAgreed) {
      setActivationError(tAuth('activation.errorAgreementRequired'));
      return;
    }

    setActivating(true);
    try {
      const res = await api.activateMembership({
        activationToken: activationChallenge.activationToken,
        memberCode: trimmedCode,
        otp: cleanedOtp,
        agreedToTerms: true,
      });

      setSubmittedApplication((prev) =>
        prev
          ? {
              ...prev,
              memberCode: res.user.memberCode,
              status: 'active',
              registrationDetails: prev.registrationDetails
                ? {
                    ...prev.registrationDetails,
                    digitalAgreement: prev.registrationDetails.digitalAgreement
                      ? {
                          ...prev.registrationDetails.digitalAgreement,
                          activatedAt: res.activatedAt,
                        }
                      : undefined,
                  }
                : prev.registrationDetails,
            }
          : prev
      );
      setMobileBrowseMode(false);
      setUser(res.user);
      setActivationConfirmed({
        name: res.user.name,
        email: res.user.email,
        memberCode: res.user.memberCode,
        fundName: activationChallenge.fundName,
        confirmationEmailSent: res.confirmationEmailSent,
      });
      setActivationChallenge(null);
    } catch (err) {
      const errObj = err as Error & { code?: string };
      if (errObj?.code === 'ACTIVATION_SESSION_EXPIRED') {
        setActivationChallenge(null);
      }
      setActivationError(errObj?.message || tAuth('signInPage.activationFailed'));
    } finally {
      setActivating(false);
    }
  }

  if (authChecking || (user && !successModalOpen && !activationModalOpen)) {
    return (
      <div className="w-full min-w-0">
        <div className="w-full bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl border border-slate-200/85 dark:border-slate-800/85 rounded-2xl p-4 sm:p-8 lg:p-10 shadow-xs space-y-6 sm:space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-6">
            <div className="space-y-2 flex-1">
              <Skeleton width={240} height={14} />
              <Skeleton width={320} height={32} />
              <Skeleton width="75%" height={16} />
            </div>
            <Skeleton width={160} height={24} />
          </div>
          <Skeleton height={72} borderRadius={12} />
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} height={60} borderRadius={12} />
            ))}
          </div>
          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Skeleton width={210} height={16} />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="space-y-1.5">
                  <Skeleton width={110} height={12} />
                  <Skeleton height={42} borderRadius={10} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 pb-[max(6rem,calc(env(safe-area-inset-bottom)+4.5rem))] sm:pb-28 text-slate-900 dark:text-slate-100">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="w-full min-w-0 space-y-6"
      >
        {/* Top Application Header Card */}
        <div
          ref={topCardRef}
          className="scroll-mt-24 rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-900/92 backdrop-blur-xl ring-1 ring-inset ring-white/75 dark:ring-white/5 shadow-xs p-4 sm:p-8 lg:p-10 space-y-5 sm:space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4">
              <AmanahLogo size="md" decorative className="shadow-xs mt-0.5 sm:mt-0 shrink-0" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{t('eyebrow')}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl lg:text-[2.1rem] font-bold tracking-tight text-slate-900 dark:text-white leading-tight text-balance">
                  {t('heading')}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 lg:justify-end shrink-0">
              {!successMessage && (
                <div className="flex items-center gap-3 pr-4 border-r border-slate-200 dark:border-slate-800">
                  <div className="w-24 h-1.5 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
                      style={{
                        width: reviewMode ? '100%' : `${(completedStepsCount / 5) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                    {reviewMode
                      ? t('sec6Nav')
                      : t('continuousProgressBadge', { ready: completedStepsCount })}
                  </span>
                </div>
              )}
              <Link
                href="/login"
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
              >
                {t('alreadyApproved')}
              </Link>
            </div>
          </div>

          <div className="px-3.5 sm:px-5 py-3.5 rounded-xl bg-slate-50/85 dark:bg-slate-950/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('charterBannerTitle')}
              </p>
              <p className="text-[13px] text-slate-600 dark:text-slate-400 tabular-nums">
                {t('charterBannerDesc')}
              </p>
            </div>
            {toSafeHref(constitution?.constitutionPdfUrl) ? (
              <a
                href={toSafeHref(constitution?.constitutionPdfUrl)}
                target="_blank"
                rel="noopener noreferrer"
                download={constitution?.constitutionPdfName || 'Cooperative-Constitution.pdf'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 transition-colors shrink-0 whitespace-nowrap"
              >
                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('constitutionPdf')}</span>
              </a>
            ) : (
              <Link
                href="/rules"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[13px] font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 transition-colors shrink-0 whitespace-nowrap"
              >
                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('rulesCharter')}</span>
              </Link>
            )}
          </div>

          {!successMessage && (
            <>
              {!reviewMode && <MembershipChecklistSection variant="compact" />}
              <nav aria-label={t('stepNavAria')} className="pt-1">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                    {t('sectionsOverviewLabel')}
                  </p>
                  <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                    {completedStepsCount} / 5 {t('stepCompleted')}
                  </span>
                </div>
                <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {[
                    {
                      stepNum: 1 as const,
                      code: '01',
                      label: t('sec1Nav'),
                      ready: section1Ready,
                      hasErrors: Boolean(stepAttempted[1] && !section1Ready),
                      accentCode: 'text-emerald-700 dark:text-emerald-400',
                    },
                    {
                      stepNum: 2 as const,
                      code: '02',
                      label: t('sec2Nav'),
                      ready: section2CardReady,
                      hasErrors: Boolean(stepAttempted[2] && !section2CardReady),
                      accentCode: 'text-sky-700 dark:text-sky-400',
                    },
                    {
                      stepNum: 3 as const,
                      code: '03',
                      label: t('sec3Nav'),
                      ready: section3Ready,
                      hasErrors: Boolean(stepAttempted[3] && !section3Ready),
                      accentCode: 'text-amber-700 dark:text-amber-400',
                    },
                    {
                      stepNum: 4 as const,
                      code: '04',
                      label: t('sec4Nav'),
                      ready: section4Ready,
                      hasErrors: Boolean(stepAttempted[4] && !section4Ready),
                      accentCode: 'text-indigo-700 dark:text-indigo-400',
                    },
                    {
                      stepNum: 5 as const,
                      code: '05',
                      label: t('sec5Nav'),
                      ready: section5Ready,
                      hasErrors: Boolean(stepAttempted[5] && !section5Ready),
                      accentCode: 'text-teal-700 dark:text-teal-400',
                    },
                    {
                      stepNum: 6 as const,
                      code: '06',
                      label: t('sec6Nav'),
                      ready: completedStepsCount === 5 && finalWarningConfirmed,
                      hasErrors: Boolean(stepAttempted[2] && referenceFieldIssue),
                      accentCode: 'text-emerald-700 dark:text-emerald-400',
                    },
                  ].map((item) => {
                    const isReviewActive = reviewMode && item.stepNum === 6;
                    return (
                      <li key={item.code}>
                        <button
                          type="button"
                          disabled={submitting}
                          aria-current={isReviewActive ? 'step' : undefined}
                          onClick={() => handleJumpToSection(item.stepNum)}
                          className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between gap-2 disabled:opacity-60 ${
                            isReviewActive
                              ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-600 text-white shadow-sm shadow-emerald-900/15'
                              : item.hasErrors
                                ? 'border-rose-300 dark:border-rose-800 bg-rose-50/75 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200 hover:border-rose-500'
                                : item.ready
                                  ? 'border-emerald-300/90 dark:border-emerald-800/80 bg-emerald-50/75 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 hover:border-emerald-500'
                                  : 'border-slate-200/90 dark:border-[#163948] bg-slate-50/70 dark:bg-[#00151F]/65 text-slate-700 dark:text-slate-300 hover:border-emerald-300 dark:hover:border-emerald-800 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-mono font-bold tabular-nums ${
                                isReviewActive
                                  ? 'text-emerald-100'
                                  : item.hasErrors
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : item.accentCode
                              }`}
                            >
                              {item.code}
                            </div>
                            <div className="text-[13px] font-semibold truncate">{item.label}</div>
                          </div>
                          {item.ready ? (
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                isReviewActive ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                              aria-hidden="true"
                            />
                          ) : item.hasErrors ? (
                            <AlertCircle
                              className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            </>
          )}
        </div>

        <AnimatePresence mode="wait">
          {successMessage ? (
            <motion.div
              key="signup-success"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="p-4 sm:p-8 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/90 dark:bg-emerald-950/45 shadow-sm space-y-4"
            >
              <div className="flex items-start gap-3 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
                <div className="space-y-1">
                  <h2 className="text-base font-semibold">
                    {preApprovedSubmitted ? t('preApprovedSubmittedTitle') : t('submittedTitle')}
                  </h2>
                  <p className="text-sm text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    {successMessage}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                {submittedApplication && (
                  <button
                    type="button"
                    disabled={downloadingPdf}
                    onClick={() => void handleDownloadSubmittedPdf()}
                    className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {downloadingPdf ? t('generatingPdf') : t('downloadApplicationPdf')}
                    </span>
                  </button>
                )}
                {activationChallenge && !activationConfirmed && (
                  <button
                    type="button"
                    onClick={() => {
                      setActivationError(null);
                      setActivationModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-emerald-900/15 cursor-pointer whitespace-nowrap transition-all"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t('activationModalReopenBtn')}</span>
                  </button>
                )}
                <Link
                  href="/login"
                  className={
                    activationChallenge && !activationConfirmed
                      ? 'px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/50 dark:hover:bg-emerald-950/50 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors'
                      : 'px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm shadow-emerald-900/15 whitespace-nowrap transition-all'
                  }
                >
                  <span>{t('goToSignIn')}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSuccessMessage(null);
                    setSubmittedApplication(null);
                    setPreApprovedSubmitted(false);
                    setActivationChallenge(null);
                    setActivationConfirmed(null);
                    setActivationModalOpen(false);
                  }}
                  className="px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/50 dark:hover:bg-emerald-950/50 cursor-pointer whitespace-nowrap transition-colors"
                >
                  {t('submitAnother')}
                </button>
              </div>
            </motion.div>
          ) : (
            <>
              {reviewMode && previewDraft ? (
                <motion.div
                  key="signup-review"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18 }}
                  className="space-y-5"
                >
                  <ApplicationReviewStep
                    previewDraft={previewDraft}
                    reviewTab={reviewTab}
                    onReviewTabChange={setReviewTab}
                    submitting={submitting}
                    onEditSection={handleEditFromReview}
                  />

                  {/* Bottom Final Submit Confirmation & Previous / Final Submit Action Bar */}
                  <div className="rounded-2xl border border-amber-300/90 dark:border-amber-800/80 bg-white/96 dark:bg-slate-900/95 backdrop-blur-xl p-4 sm:p-6 shadow-sm space-y-4">
                    <div className="flex items-start gap-2.5 text-[13px] text-amber-950 dark:text-amber-100">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {t('finalWarningTitle')}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                          {t('finalWarningDesc')}
                        </p>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 p-3 sm:p-3.5 rounded-xl bg-amber-50/75 dark:bg-amber-950/35 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={finalWarningConfirmed}
                        onChange={(e) => {
                          setFinalWarningConfirmed(e.target.checked);
                          if (e.target.checked) setReviewError(null);
                        }}
                        className="mt-0.5 h-4 w-4 rounded border-amber-500 text-emerald-600 focus:ring-emerald-600/30 shrink-0 cursor-pointer"
                      />
                      <span className="text-[13px] font-medium text-slate-900 dark:text-slate-100 leading-relaxed">
                        {t('finalConfirmCheck')} <span className="text-red-500">*</span>
                      </span>
                    </label>

                    <AnimatePresence>
                      {reviewError && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          role="alert"
                          className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/45 text-[13px] text-rose-700 dark:text-rose-300 leading-relaxed flex items-start gap-2.5"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{reviewError}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                      <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={handleBackToFormFromReview}
                          className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                        >
                          <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{t('backToFormBtn')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleScrollReviewToTop}
                          aria-label={tCommon('backToTop')}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300/90 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-950/80 hover:border-emerald-500/70 dark:hover:border-emerald-400/60 hover:text-emerald-700 dark:hover:text-emerald-300 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                        >
                          <ArrowUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>{tCommon('backToTop')}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleFinalSubmit()}
                        className="min-h-[44px] px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                      >
                        {submitting ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <UserPlus className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>{submitting ? t('submittingApp') : t('finalSubmitBtn')}</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <form
                  onSubmit={handleProceedToReview}
                  noValidate
                  className="space-y-6 sm:space-y-10"
                >
                {editingFromReview && (
                  <div className="p-3.5 sm:p-4 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/90 dark:bg-emerald-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-[13px] text-emerald-900 dark:text-emerald-200">
                      <Pencil className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="leading-relaxed">
                        {t('editingFromReviewNotice', { step: editReturnPart })}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleSaveAndReturnToReview}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('saveReturnToReviewBtn')}</span>
                    </button>
                  </div>
                )}

                {locale === 'bn' && (
                  <div className="p-3.5 sm:p-4 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 flex items-start gap-3">
                    <Languages
                      className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5 text-[13px]">
                      <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                        {t('englishInputNoticeTitle')}
                      </p>
                      <p className="text-emerald-800 dark:text-emerald-300 leading-relaxed">
                        {t('englishInputNoticeDesc')}
                      </p>
                    </div>
                  </div>
                )}

              {isBootstrapSetup && (
                <div className="p-3.5 sm:p-4 rounded-xl border border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/85 dark:bg-emerald-950/40 space-y-1">
                  <p className="text-[13px] font-semibold text-emerald-900 dark:text-emerald-200">
                    {t('bootstrapBannerTitle')}
                  </p>
                  <p className="text-[13px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    {t('bootstrapBannerDesc')}
                  </p>
                </div>
              )}

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    role="alert"
                    className="p-3.5 sm:p-4 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/45 text-[13px] text-rose-700 dark:text-rose-300 leading-relaxed flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-medium">{error}</p>
                      {totalRemainingIssues > 0 && (
                        <p className="text-xs opacity-90">
                          {t('stepIncompleteHint', {
                            count: totalRemainingIssues,
                          })}
                        </p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

            {/* Section 1: Personal & Account Information */}
            <section
              id="signup-section-1"
              className={`scroll-mt-24 rounded-2xl border border-t-4 border-t-emerald-600 dark:border-t-emerald-500 bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl shadow-sm overflow-hidden transition-colors ${
                stepAttempted[1] && !section1Ready
                  ? 'border-rose-300 dark:border-rose-800 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
                  : 'border-slate-200/90 dark:border-slate-800/90'
              }`}
            >
              <div className="px-4 sm:px-8 py-4 sm:py-5 border-b border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/65 dark:bg-emerald-950/35 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-emerald-600/15 dark:bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
                    <UserPlus className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                      {t('sec1')}
                    </h2>
                    <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {t('sec1Sub')}
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  {section1Ready ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100/90 dark:bg-emerald-900/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('stepCompleted')}</span>
                    </span>
                  ) : stepAttempted[1] ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('partIssuesBadge', { count: step1Validation.issues.length })}</span>
                    </span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-emerald-700/75 dark:text-emerald-400/80 tabular-nums">
                      01 / 05
                    </span>
                  )}
                </div>
              </div>
              <div className="p-4 sm:p-8 space-y-5 sm:space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('fullName')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('fullNamePh')}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsBanglaScript(name) || getActiveStepFieldError(1, 'name')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsBanglaScript(name) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errEnglishOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'name') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'name')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('fullNameBn')}
                  </label>
                  <input
                    type="text"
                    value={nameBn}
                    onChange={(e) => setNameBn(e.target.value)}
                    placeholder={t('fullNameBnPh')}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsLatinLetters(nameBn) || getActiveStepFieldError(1, 'nameBn')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsLatinLetters(nameBn) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errBanglaOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'nameBn') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'nameBn')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor="signup-primary-gmail"
                    className="block text-[13px] sm:text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                  >
                    {t('primaryGmailLabel')} <span className="text-red-500">*</span>
                  </label>
                  <div
                    dir="ltr"
                    className={`flex items-stretch rounded-xl border overflow-hidden bg-white dark:bg-slate-950 focus-within:ring-2 transition-colors ${
                      primaryGmailNotice?.type === 'rejected_domain' ||
                      primaryGmailNotice?.type === 'bangla' ||
                      (gmailUsername.trim().length > 0 && !isStrictGmailAddress(email))
                        ? 'border-rose-400 dark:border-rose-600 focus-within:ring-rose-500/30 focus-within:border-rose-500'
                        : isStrictGmailAddress(email)
                          ? 'border-emerald-400 dark:border-emerald-600 focus-within:ring-emerald-600/30 focus-within:border-emerald-600'
                          : 'border-slate-300 dark:border-slate-700 focus-within:ring-emerald-600/30 focus-within:border-emerald-600'
                    }`}
                  >
                    <input
                      id="signup-primary-gmail"
                      type="text"
                      inputMode="email"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      value={gmailUsername}
                      onChange={(e) => handlePrimaryGmailChange(e.target.value)}
                      placeholder={t('primaryGmailUsernamePh')}
                      aria-label={t('primaryGmailLabel')}
                      className="flex-1 min-w-0 pl-3.5 pr-2 py-2.5 text-sm font-mono bg-transparent text-slate-900 dark:text-white focus:outline-none"
                    />
                    <span
                      className="px-3 py-2.5 text-sm font-mono font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50/90 dark:bg-emerald-950/50 border-l border-slate-200 dark:border-slate-700 select-none flex items-center shrink-0"
                      aria-hidden="true"
                    >
                      {PRIMARY_GMAIL_SUFFIX}
                    </span>
                  </div>
                  {primaryGmailNotice?.type === 'rejected_domain' &&
                  primaryGmailNotice.rejectedDomain ? (
                    <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 leading-snug">
                      {t('errPrimaryGmailOnly', { domain: primaryGmailNotice.rejectedDomain })}
                    </p>
                  ) : primaryGmailNotice?.type === 'bangla' ? (
                    <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 leading-snug">
                      {t('errEnglishOnlyHint')}
                    </p>
                  ) : primaryGmailNotice?.type === 'at_hint' ? (
                    <p className="mt-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 leading-snug">
                      {t('errPrimaryGmailAtHint')}
                    </p>
                  ) : gmailUsername.trim().length > 0 && !isStrictGmailAddress(email) ? (
                    <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 leading-snug">
                      {t('errPrimaryGmailInvalid')}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
                      {t('primaryGmailHint')}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="signup-secondary-email"
                    className="block text-[13px] sm:text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5"
                  >
                    {t('secondaryEmailLabel')}
                  </label>
                  <input
                    id="signup-secondary-email"
                    type="email"
                    dir="ltr"
                    autoComplete="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={secondaryEmail}
                    onChange={(e) => setSecondaryEmail(e.target.value)}
                    placeholder={t('secondaryEmailPh')}
                    className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 ${
                      secondaryEmail.trim().length > 0 && !secondaryEmailValidation.valid
                        ? 'border-rose-400 dark:border-rose-600 focus:ring-rose-500/30 focus:border-rose-500'
                        : secondaryEmail.trim().length > 0 && secondaryEmailValidation.valid
                          ? 'border-emerald-400 dark:border-emerald-600 focus:ring-emerald-600/30 focus:border-emerald-600'
                          : 'border-slate-300 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {secondaryEmail.trim().length > 0 && !secondaryEmailValidation.valid ? (
                    <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 leading-snug">
                      {secondaryEmailValidation.reason === 'same_as_primary'
                        ? t('errSecondaryEmailSameAsPrimary')
                        : secondaryEmailValidation.reason === 'bangla'
                          ? t('errEnglishOnlyHint')
                          : t('errSecondaryEmailInvalid')}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-snug">
                      {t('secondaryEmailHint')}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="signup-mobile"
                    className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t('mobile')} <span className="text-red-500">*</span>
                  </label>
                    <div
                      dir="ltr"
                      className={`flex items-stretch rounded-xl border overflow-hidden bg-white dark:bg-slate-950 focus-within:ring-2 transition-colors ${
                        mobileCheckState?.status === 'must_start_01' ||
                        mobileCheckState?.status === 'invalid' ||
                        mobileCheckState?.status === 'already_registered' ||
                        getActiveStepFieldError(1, 'mobile')
                          ? 'border-rose-400 dark:border-rose-700 focus-within:ring-rose-500/30 focus-within:border-rose-500'
                          : mobileCheckState?.status === 'listed'
                            ? 'border-emerald-400 dark:border-emerald-700 focus-within:ring-emerald-600/30 focus-within:border-emerald-600'
                            : 'border-slate-300 dark:border-slate-700 focus-within:ring-emerald-600/30 focus-within:border-emerald-600'
                      }`}
                    >
                      <span
                        className="px-3.5 py-2.5 text-sm font-mono font-semibold text-slate-700 dark:text-slate-200 bg-slate-100/95 dark:bg-slate-800/85 border-r border-slate-300 dark:border-slate-700 select-none flex items-center shrink-0"
                        aria-hidden="true"
                      >
                        +88
                      </span>
                      <div className="relative flex-1 min-w-0 flex items-center">
                        <input
                          id="signup-mobile"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-national"
                          required
                          value={mobile}
                          onChange={(e) => handleMobileInputChange(e.target.value)}
                          placeholder={t('mobilePh')}
                          aria-label={`+88 ${t('mobile')}`}
                          className="w-full pl-3.5 pr-16 py-2.5 text-sm font-mono bg-transparent text-slate-900 dark:text-white focus:outline-none"
                        />
                        <div className="absolute right-3 flex items-center gap-1.5 pointer-events-none">
                          {mobileCheckLoading ? (
                            <Loader2
                              className="w-4 h-4 animate-spin text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                          ) : (
                            <span
                              className={`text-xs font-mono tabular-nums ${
                                mobile.length === 11 &&
                                mobile.startsWith('01') &&
                                mobileCheckState?.status !== 'invalid'
                                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {mobile.length}/11
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  {getActiveStepFieldError(1, 'mobile') && !mobileCheckState && !mobileCheckLoading && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'mobile')}
                    </p>
                  )}
                  {mobileCheckLoading && (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-50/90 dark:bg-slate-900/60 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin text-emerald-600 dark:text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t('checkingNumber')}</span>
                    </div>
                  )}
                  <AnimatePresence>
                    {!mobileCheckLoading && mobileCheckState && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        className={`mt-2 p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                          mobileCheckState.status === 'listed'
                            ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                            : mobileCheckState.status === 'not_listed'
                              ? 'border-amber-200 dark:border-amber-800/70 bg-amber-50/85 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200'
                              : 'border-rose-200 dark:border-rose-800/70 bg-rose-50/85 dark:bg-rose-950/35 text-rose-800 dark:text-rose-300'
                        }`}
                      >
                        {mobileCheckState.status === 'listed' ? (
                          <CheckCircle2
                            className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertCircle
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              mobileCheckState.status === 'not_listed'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        <div className="space-y-0.5 leading-relaxed">
                          {mobileCheckState.status === 'listed' && (
                            <>
                              <p className="font-semibold">
                                {t('mobileCheckListedTitle')}
                                {mobileCheckState.normalizedMobile
                                  ? ` (+88${mobileCheckState.normalizedMobile})`
                                  : ''}
                              </p>
                              <p className="text-xs opacity-90">{t('mobileCheckListedDesc')}</p>
                            </>
                          )}
                          {mobileCheckState.status === 'not_listed' && (
                            <>
                              <p className="font-semibold">
                                {t('mobileCheckNotListedTitle')}
                                {mobileCheckState.normalizedMobile
                                  ? ` (+88${mobileCheckState.normalizedMobile})`
                                  : ''}
                              </p>
                              <p className="text-xs opacity-90">{t('mobileCheckNotListedDesc')}</p>
                            </>
                          )}
                          {mobileCheckState.status === 'already_registered' && (
                            <>
                              <p className="font-semibold">
                                {t('mobileCheckAlreadyRegisteredTitle')}
                                {mobileCheckState.normalizedMobile
                                  ? ` (+88${mobileCheckState.normalizedMobile})`
                                  : ''}
                              </p>
                              <p className="text-xs opacity-90">
                                {t('mobileCheckAlreadyRegisteredDesc')}
                              </p>
                            </>
                          )}
                          {mobileCheckState.status === 'must_start_01' && (
                            <p className="font-medium">{t('mobileMustStartWith01')}</p>
                          )}
                          {mobileCheckState.status === 'invalid' && (
                            <p className="font-medium">{t('mobileInvalidFormat')}</p>
                          )}
                          {mobileCheckState.status === 'error' && (
                            <p className="font-medium">
                              {mobileCheckState.errorMessage || t('mobileCheckFailed')}
                            </p>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t('passwordMin')} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('passwordCreatePh')}
                      className={`w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                        getActiveStepFieldError(1, 'password')
                          ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {getActiveStepFieldError(1, 'password') && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'password')}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    {t('confirmPassword')} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="signup-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t('confirmPasswordPh')}
                      className={`w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                        passwordsMismatch || Boolean(getActiveStepFieldError(1, 'confirmPassword'))
                          ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                          : passwordsMatch
                            ? 'border-emerald-400 dark:border-emerald-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? t('hidePassword') : t('showPassword')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {passwordsMatch && (
                    <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{t('passwordsMatch')}</span>
                    </p>
                  )}
                  {passwordsMismatch ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>{t('passwordsMismatch')}</span>
                    </p>
                  ) : getActiveStepFieldError(1, 'confirmPassword') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'confirmPassword')}
                    </p>
                  ) : null}
                </div>

                {/* Live Password Strength Meter & Rules Checklist */}
                <div className="sm:col-span-2 lg:col-span-3 p-3.5 sm:p-4 rounded-xl bg-slate-50/85 dark:bg-slate-950/60 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {t('strengthLabel')}
                    </span>
                    {passwordStrength.level !== 'empty' && (
                      <span
                        className={`font-semibold ${
                          passwordStrength.level === 'weak'
                            ? 'text-rose-600 dark:text-rose-400'
                            : passwordStrength.level === 'fair'
                              ? 'text-amber-600 dark:text-amber-400'
                              : passwordStrength.level === 'good'
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {passwordStrength.level === 'weak'
                          ? t('strengthWeak')
                          : passwordStrength.level === 'fair'
                            ? t('strengthFair')
                            : passwordStrength.level === 'good'
                              ? t('strengthGood')
                              : t('strengthStrong')}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[1, 2, 3, 4].map((segment) => {
                      const active = passwordStrength.score >= segment;
                      const barColor = !active
                        ? 'bg-slate-200 dark:bg-slate-800'
                        : passwordStrength.level === 'weak'
                          ? 'bg-rose-500'
                          : passwordStrength.level === 'fair'
                            ? 'bg-amber-500'
                            : passwordStrength.level === 'good'
                              ? 'bg-teal-500'
                              : 'bg-emerald-600';
                      return (
                        <div
                          key={segment}
                          className={`h-1.5 rounded-full transition-colors duration-200 ${barColor}`}
                        />
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-0.5 text-xs">
                    {[
                      { ok: passwordStrength.checks.minLength, label: t('ruleMin8') },
                      { ok: passwordStrength.checks.hasUppercase, label: t('ruleUpper') },
                      { ok: passwordStrength.checks.hasLowercase, label: t('ruleLower') },
                      { ok: passwordStrength.checks.hasNumber, label: t('ruleNumber') },
                      { ok: passwordStrength.checks.hasSpecial, label: t('ruleSpecial') },
                    ].map((rule) => (
                      <span
                        key={rule.label}
                        className={`inline-flex items-center gap-1 transition-colors ${
                          rule.ok
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Check
                          className={`w-3 h-3 shrink-0 ${
                            rule.ok ? 'opacity-100' : 'opacity-35'
                          }`}
                          aria-hidden="true"
                        />
                        <span>{rule.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-5 border-t border-slate-200/75 dark:border-slate-800/75 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('fatherName')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    placeholder={t('fatherNamePh')}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsBanglaScript(fatherName) || getActiveStepFieldError(1, 'fatherName')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsBanglaScript(fatherName) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errEnglishOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'fatherName') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'fatherName')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('fatherNameBn')}
                  </label>
                  <input
                    type="text"
                    value={fatherNameBn}
                    onChange={(e) => setFatherNameBn(e.target.value)}
                    placeholder={t('fatherNameBnPh')}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsLatinLetters(fatherNameBn) || getActiveStepFieldError(1, 'fatherNameBn')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsLatinLetters(fatherNameBn) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errBanglaOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'fatherNameBn') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'fatherNameBn')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('motherName')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    placeholder={t('motherNamePh')}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsBanglaScript(motherName) || getActiveStepFieldError(1, 'motherName')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsBanglaScript(motherName) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errEnglishOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'motherName') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'motherName')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('motherNameBn')}
                  </label>
                  <input
                    type="text"
                    value={motherNameBn}
                    onChange={(e) => setMotherNameBn(e.target.value)}
                    placeholder={t('motherNameBnPh')}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsLatinLetters(motherNameBn) || getActiveStepFieldError(1, 'motherNameBn')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsLatinLetters(motherNameBn) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errBanglaOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'motherNameBn') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'motherNameBn')}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('dob')} <span className="text-red-500">*</span>
                  </label>
                  <DateInput
                    required
                    value={dateOfBirth}
                    onChange={setDateOfBirth}
                    className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      getActiveStepFieldError(1, 'dateOfBirth')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {getActiveStepFieldError(1, 'dateOfBirth') && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'dateOfBirth')}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('gender')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={gender}
                    onChange={(e) =>
                      handleApplicantGenderChange(e.target.value as '' | MemberGender)
                    }
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      getActiveStepFieldError(1, 'gender')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  >
                    <option value="">{t('selectGender')}</option>
                    <option value="male">{t('male')}</option>
                    <option value="female">{t('female')}</option>
                    <option value="other">{t('other')}</option>
                  </select>
                  {getActiveStepFieldError(1, 'gender') && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'gender')}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('maritalStatus')} <span className="text-red-500">*</span>
                  </label>
                  <select
                    required
                    value={maritalStatus}
                    onChange={(e) => {
                      const next = e.target.value as '' | MaritalStatus;
                      setMaritalStatus(next);
                      if (next === 'single' || next === '') {
                        setSpouseName('');
                        setSpouseNameBn('');
                      }
                    }}
                    className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      getActiveStepFieldError(1, 'maritalStatus')
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  >
                    <option value="">{t('selectMaritalStatus')}</option>
                    <option value="single">{t('maritalSingle')}</option>
                    <option value="married">{t('maritalMarried')}</option>
                    <option value="widowed">{t('maritalWidowed')}</option>
                    <option value="divorced">{t('maritalDivorced')}</option>
                  </select>
                  {getActiveStepFieldError(1, 'maritalStatus') && (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'maritalStatus')}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('nid')} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="numeric"
                    value={nid}
                    onChange={(e) => setNid(e.target.value)}
                    placeholder={t('nidPh')}
                    className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                      containsBanglaScript(nid) ||
                      getActiveStepFieldError(1, 'nid') ||
                      (nid.trim().length > 0 && !isValidNidNumber(nid))
                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                        : isValidNidNumber(nid)
                          ? 'border-emerald-400 dark:border-emerald-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                    }`}
                  />
                  {containsBanglaScript(nid) ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {t('errEnglishOnlyHint')}
                    </p>
                  ) : getActiveStepFieldError(1, 'nid') ? (
                    <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                      {getActiveStepFieldError(1, 'nid')}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {t('nidFormatHint')}
                    </p>
                  )}
                </div>

                {maritalStatus && maritalStatus !== 'single' && (
                  <div className="sm:col-span-2 lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                    <div>
                      <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t('spouseName')}{' '}
                        {maritalStatus === 'married' ? (
                          <span className="text-red-500">*</span>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            {t('optional')}
                          </span>
                        )}
                      </label>
                      <input
                        type="text"
                        required={maritalStatus === 'married'}
                        value={spouseName}
                        onChange={(e) => setSpouseName(e.target.value)}
                        placeholder={t('spouseNamePh')}
                        className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                          containsBanglaScript(spouseName) || getActiveStepFieldError(1, 'spouseName')
                            ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                        }`}
                      />
                      {containsBanglaScript(spouseName) ? (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {t('errEnglishOnlyHint')}
                        </p>
                      ) : getActiveStepFieldError(1, 'spouseName') ? (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {getActiveStepFieldError(1, 'spouseName')}
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        {t('spouseNameBn')}
                      </label>
                      <input
                        type="text"
                        value={spouseNameBn}
                        onChange={(e) => setSpouseNameBn(e.target.value)}
                        placeholder={t('spouseNameBnPh')}
                        className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                          containsLatinLetters(spouseNameBn) || getActiveStepFieldError(1, 'spouseNameBn')
                            ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                        }`}
                      />
                      {containsLatinLetters(spouseNameBn) ? (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {t('errBanglaOnlyHint')}
                        </p>
                      ) : getActiveStepFieldError(1, 'spouseNameBn') ? (
                        <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                          {getActiveStepFieldError(1, 'spouseNameBn')}
                        </p>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
              </div>
            </section>

            <EmploymentAndBankSection
              stepAttempted={Boolean(stepAttempted[2])}
              section2CardReady={section2CardReady}
              issueCount={section2CardIssues.length}
              name={name}
              mobile={mobile}
              occupation={occupation}
              onOccupationChange={setOccupation}
              companyOrganization={companyOrganization}
              onCompanyOrganizationChange={setCompanyOrganization}
              bankName={bankName}
              onBankNameChange={setBankName}
              branchName={branchName}
              onBranchNameChange={setBranchName}
              bankResetTrigger={bankResetTrigger}
              accountName={accountName}
              onAccountNameChange={setAccountName}
              accountNo={accountNo}
              onAccountNoChange={setAccountNo}
              showSocialSection={showSocialSection}
              onToggleSocialSection={() => setShowSocialSection((prev) => !prev)}
              whatsapp={whatsapp}
              onWhatsappChange={setWhatsapp}
              facebook={facebook}
              onFacebookChange={setFacebook}
              linkedin={linkedin}
              onLinkedinChange={setLinkedin}
              getFieldError={(field) => getActiveStepFieldError(2, field) ?? undefined}
            />

            {/* Section 3: Teletalk-Style Residential Addresses */}
            <ResidentialAddressesSection
              section3Ready={section3Ready}
              stepAttempted={Boolean(stepAttempted[3])}
              issueCount={step3Validation.issues.length}
              presentAddressDetails={presentAddressDetails}
              effectivePermanentAddressDetails={effectivePermanentAddressDetails}
              sameAsPresent={sameAsPresent}
              onPresentAddressChange={setPresentAddressDetails}
              onPermanentAddressChange={setPermanentAddressDetails}
              onSameAsPresentChange={(checked) => {
                setSameAsPresent(checked);
                if (checked) {
                  setPermanentAddressDetails({ ...presentAddressDetails });
                }
              }}
              presentAddressError={getActiveStepFieldError(3, 'presentAddress')}
              permanentAddressError={getActiveStepFieldError(3, 'permanentAddress')}
            />

            <IdentityDocumentsSection
              stepAttempted={Boolean(stepAttempted[4])}
              section4Ready={section4Ready}
              issueCount={step4Validation.issues.length}
              gender={gender}
              nidFrontUrl={nidFrontUrl}
              nidFrontUploading={nidFrontUploading}
              onNidFrontClear={() => setNidFrontUrl('')}
              nidBackUrl={nidBackUrl}
              nidBackUploading={nidBackUploading}
              onNidBackClear={() => setNidBackUrl('')}
              onApplicantNidUpload={handleApplicantNidUpload}
              photoUrl={photoUrl}
              photoUploading={photoUploading}
              onPhotoUpload={handlePhotoUpload}
              signatureUrl={signatureUrl}
              signatureUploading={signatureUploading}
              pendingSignature={pendingSignature}
              onPendingSignatureClear={() => setPendingSignature(null)}
              onSignatureClear={() => setSignatureUrl('')}
              onSignatureSelect={handleSignatureSelect}
              onAutoResizeSignature={handleAutoResizeSignature}
              getFieldError={(field) => getActiveStepFieldError(4, field) ?? undefined}
            />

            {/* Section 5: Nominee Information */}
            <section
              id="signup-section-5"
              className={`scroll-mt-24 rounded-2xl border border-t-4 border-t-teal-600 dark:border-t-teal-500 bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl shadow-sm overflow-hidden transition-colors ${
                stepAttempted[5] && !section5Ready
                  ? 'border-rose-300 dark:border-rose-800 ring-1 ring-rose-300/70 dark:ring-rose-800/60'
                  : 'border-slate-200/90 dark:border-slate-800/90'
              }`}
            >
              <div className="px-4 sm:px-8 py-4 sm:py-5 border-b border-teal-200/70 dark:border-teal-900/50 bg-teal-50/65 dark:bg-teal-950/35 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-teal-600/15 dark:bg-teal-500/20 border border-teal-500/30 flex items-center justify-center text-teal-700 dark:text-teal-300 shrink-0">
                    <Users className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                      {t('sec5')}
                    </h2>
                    <p className="text-[13px] text-slate-600 dark:text-slate-400 mt-0.5">
                      {t('sec5SingleSub')}
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  {section5Ready ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100/90 dark:bg-emerald-900/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('stepCompleted')}</span>
                    </span>
                  ) : stepAttempted[5] ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap">
                      <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t('partIssuesBadge', { count: step5Validation.issues.length })}</span>
                    </span>
                  ) : (
                    <span className="text-xs font-mono font-bold text-teal-700/75 dark:text-teal-400/80 tabular-nums">
                      05 / 05
                    </span>
                  )}
                </div>
              </div>
              <div className="p-4 sm:p-8">
              <div className="space-y-4">
                <AnimatePresence initial={false}>
                  {nominees.slice(0, 1).map((nominee, idx) => (
                    <motion.div
                      key={nominee.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="space-y-5"
                    >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('nomineeName')} <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={nominee.name}
                          onChange={(e) => updateNomineeField(idx, 'name', e.target.value)}
                          placeholder={t('fullNamePh')}
                          className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            containsBanglaScript(nominee.name) ||
                            getActiveStepFieldError(5, 'nomineeName')
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        />
                        {containsBanglaScript(nominee.name) ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {t('errEnglishOnlyHint')}
                          </p>
                        ) : getActiveStepFieldError(5, 'nomineeName') ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeName')}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('nomineeNameBn')}
                        </label>
                        <input
                          type="text"
                          value={nominee.nameBn}
                          onChange={(e) => updateNomineeField(idx, 'nameBn', e.target.value)}
                          placeholder={t('nomineeNameBnPh')}
                          className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            containsLatinLetters(nominee.nameBn) ||
                            getActiveStepFieldError(5, 'nomineeNameBn')
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        />
                        {containsLatinLetters(nominee.nameBn) ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {t('errBanglaOnlyHint')}
                          </p>
                        ) : getActiveStepFieldError(5, 'nomineeNameBn') ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeNameBn')}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('dob')} <span className="text-red-500">*</span>
                        </label>
                        <DateInput
                          required
                          value={nominee.dateOfBirth}
                          onChange={(val) => updateNomineeField(idx, 'dateOfBirth', val)}
                          className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            getActiveStepFieldError(5, 'nomineeDateOfBirth')
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        />
                        {getActiveStepFieldError(5, 'nomineeDateOfBirth') && (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeDateOfBirth')}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('gender')} <span className="text-red-500">*</span>
                        </label>
                        <select
                          required
                          value={nominee.gender}
                          onChange={(e) =>
                            updateNomineeField(idx, 'gender', e.target.value as '' | NomineeGender)
                          }
                          className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            getActiveStepFieldError(5, 'nomineeGender')
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        >
                          <option value="">{t('selectGender')}</option>
                          <option value="male">{t('male')}</option>
                          <option value="female">{t('female')}</option>
                          <option value="other">{t('other')}</option>
                        </select>
                        {getActiveStepFieldError(5, 'nomineeGender') && (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeGender')}
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('occupation')} <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={nominee.occupation}
                          onChange={(e) => updateNomineeField(idx, 'occupation', e.target.value)}
                          placeholder={t('nomineeOccupationPh')}
                          className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            containsBanglaScript(nominee.occupation) ||
                            getActiveStepFieldError(5, 'nomineeOccupation')
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        />
                        {containsBanglaScript(nominee.occupation) ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {t('errEnglishOnlyHint')}
                          </p>
                        ) : getActiveStepFieldError(5, 'nomineeOccupation') ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeOccupation')}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('relation')} <span className="text-red-500">*</span>
                        </label>
                        {(() => {
                          const relationOptions = getLogicalRelationOptions(nominee.gender, gender);
                          return (
                            <div className="space-y-2">
                              <select
                                required
                                disabled={!nominee.gender}
                                value={nominee.relation}
                                onChange={(e) =>
                                  updateNomineeField(idx, 'relation', e.target.value)
                                }
                                className={`w-full px-3.5 py-2.5 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                                  getActiveStepFieldError(5, 'nomineeRelation')
                                    ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                                    : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                                }`}
                              >
                                <option value="">
                                  {nominee.gender
                                    ? t('selectRelation')
                                    : t('selectGenderFirst')}
                                </option>
                                {relationOptions.map((relKey) => (
                                  <option key={relKey} value={relKey}>
                                    {t(`nomineeRelations.${relKey}`)}
                                  </option>
                                ))}
                                {nominee.gender && (
                                  <option value={OTHER_RELATION_VALUE}>
                                    {t('nomineeRelations.Other')}
                                  </option>
                                )}
                              </select>
                              {nominee.relation === OTHER_RELATION_VALUE && (
                                <>
                                  <input
                                    type="text"
                                    required
                                    value={nominee.customRelation}
                                    onChange={(e) =>
                                      updateNomineeField(idx, 'customRelation', e.target.value)
                                    }
                                    placeholder={t('customRelationPh')}
                                    className={`w-full px-3.5 py-2 text-sm rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                                      containsBanglaScript(nominee.customRelation)
                                        ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                                        : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                                    }`}
                                  />
                                  {containsBanglaScript(nominee.customRelation) && (
                                    <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                                      {t('errEnglishOnlyHint')}
                                    </p>
                                  )}
                                </>
                              )}
                              {getActiveStepFieldError(5, 'nomineeRelation') && (
                                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                                  {getActiveStepFieldError(5, 'nomineeRelation')}
                                </p>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('nidBirthReg')} <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={nominee.nidOrBirthReg}
                          onChange={(e) => updateNomineeField(idx, 'nidOrBirthReg', e.target.value)}
                          placeholder={t('nidBirthRegPh')}
                          className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            containsBanglaScript(nominee.nidOrBirthReg) ||
                            getActiveStepFieldError(5, 'nomineeNidOrBirthReg') ||
                            (nominee.nidOrBirthReg.trim().length > 0 &&
                              !isValidNomineeIdNumber(nominee.nidOrBirthReg, nominee.identityDocType))
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        />
                        {containsBanglaScript(nominee.nidOrBirthReg) ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {t('errEnglishOnlyHint')}
                          </p>
                        ) : getActiveStepFieldError(5, 'nomineeNidOrBirthReg') ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeNidOrBirthReg')}
                          </p>
                        ) : nominee.nidOrBirthReg.trim().length > 0 &&
                          !isValidNomineeIdNumber(nominee.nidOrBirthReg, nominee.identityDocType) ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {t('nidFormatHint')}
                          </p>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                          {t('nomineeMobile')}{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            {t('ifAvailable')}
                          </span>
                        </label>
                        <input
                          type="tel"
                          value={nominee.mobile}
                          onChange={(e) => updateNomineeField(idx, 'mobile', e.target.value)}
                          placeholder={t('nomineeMobilePh')}
                          className={`w-full px-3.5 py-2.5 text-sm font-mono rounded-xl border bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 ${
                            containsBanglaScript(nominee.mobile) ||
                            getActiveStepFieldError(5, 'nomineeMobile') ||
                            (nominee.mobile.trim().length > 0 &&
                              !isValidOptionalPhoneNumber(nominee.mobile))
                              ? 'border-rose-400 dark:border-rose-700 focus:ring-rose-500/30 focus:border-rose-500'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-600/30 focus:border-emerald-600'
                          }`}
                        />
                        {containsBanglaScript(nominee.mobile) ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {t('errEnglishOnlyHint')}
                          </p>
                        ) : getActiveStepFieldError(5, 'nomineeMobile') ? (
                          <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeMobile')}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-start">
                      <div className="lg:col-span-2 space-y-1.5">
                        <BangladeshAddressFields
                          title={t('nomineeAddress')}
                          idPrefix={`nominee-${idx}-addr`}
                          value={
                            nominee.sameAsApplicantPresent
                              ? nomineePresentAddressDetails
                              : nominee.addressDetails
                          }
                          disabled={nominee.sameAsApplicantPresent}
                          onChange={(nextAddr) => {
                            setNominees((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      addressDetails: nextAddr,
                                      address: formatBdAddress(nextAddr),
                                    }
                                  : item
                              )
                            );
                          }}
                          headerRight={
                            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={nominee.sameAsApplicantPresent}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setNominees((prev) =>
                                    prev.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            sameAsApplicantPresent: checked,
                                            addressDetails: checked
                                              ? { ...nomineePresentAddressDetails }
                                              : item.addressDetails,
                                            address: checked
                                              ? nomineePresentAddress
                                              : formatBdAddress(item.addressDetails),
                                          }
                                        : item
                                    )
                                  );
                                }}
                                className="rounded border-slate-300 dark:border-slate-600 dark:bg-slate-900 text-emerald-600 focus:ring-emerald-600"
                              />
                              <span>{t('sameAsApplicantPresent')}</span>
                            </label>
                          }
                        />
                        {getActiveStepFieldError(5, 'nomineeAddress') && (
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineeAddress')}
                          </p>
                        )}
                      </div>

                      {/* Nominee Photo (Not required when female) */}
                      <div
                        className={`lg:col-span-1 p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-2.5 ${
                          getActiveStepFieldError(5, 'nomineePhotoUrl')
                            ? 'ring-1 ring-rose-400 dark:ring-rose-700'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {t('nomineePhoto')}{' '}
                            {nominee.gender === 'female' ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-normal">
                                {t('notNeededFemale')}
                              </span>
                            ) : (
                              <span className="text-red-500">*</span>
                            )}
                          </span>
                          {nominee.photoUrl && nominee.gender !== 'female' && (
                            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                              <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{t('uploaded')}</span>
                            </span>
                          )}
                        </div>

                        {nominee.gender === 'female' ? (
                          <div className="py-3 px-3 rounded-xl border border-dashed border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 text-xs text-emerald-800 dark:text-emerald-300 text-center">
                            {t('femalePhotoExempt')}
                          </div>
                        ) : nominee.photoUrl ? (
                          <div className="flex items-center gap-3">
                            <img
                              src={nominee.photoUrl}
                              alt={`Nominee ${idx + 1} portrait`}
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                            />
                            <div className="flex flex-col gap-1">
                              <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                                <span>
                                  {nominee.photoUploading ? t('uploading') : t('replacePhoto')}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  disabled={nominee.photoUploading}
                                  onChange={(e) => void handleNomineePhotoUpload(idx, e)}
                                  className="sr-only"
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => updateNomineeField(idx, 'photoUrl', '')}
                                className="text-left text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                {tCommon('remove')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                            {nominee.photoUploading ? (
                              <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                            ) : (
                              <ImagePlus className="w-4 h-4 text-slate-400" aria-hidden="true" />
                            )}
                            <span className="text-xs text-slate-600 dark:text-slate-400">
                              {nominee.photoUploading
                                ? t('uploadingToCloud')
                                : t('chooseNomineePhoto')}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={nominee.photoUploading}
                              onChange={(e) => void handleNomineePhotoUpload(idx, e)}
                              className="sr-only"
                            />
                          </label>
                        )}
                        {getActiveStepFieldError(5, 'nomineePhotoUrl') && (
                          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                            {getActiveStepFieldError(5, 'nomineePhotoUrl')}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Nominee Identity Document (NID Front & Back / Birth Registration, max 2 MB) */}
                    <div className="pt-5 border-t border-slate-200/80 dark:border-slate-800/80 space-y-3.5 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="space-y-0.5 min-w-0">
                          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100 block">
                            {t('nomineeIdentityTitle')} <span className="text-red-500">*</span>
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400 block">
                            {t('maxTwoMbHint')}
                          </span>
                        </div>

                        <div
                          role="group"
                          aria-label={t('nomineeIdentityTypeLabel')}
                          className="inline-grid grid-cols-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-950/70 p-0.5 shrink-0 max-w-full"
                        >
                          <button
                            type="button"
                            onClick={() => updateNomineeField(idx, 'identityDocType', 'nid')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer truncate ${
                              nominee.identityDocType === 'nid'
                                ? 'bg-emerald-700 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {t('docTypeNid')}
                          </button>
                          <button
                            type="button"
                            onClick={() => updateNomineeField(idx, 'identityDocType', 'birth_reg')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer truncate ${
                              nominee.identityDocType === 'birth_reg'
                                ? 'bg-emerald-700 text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {t('docTypeBirthReg')}
                          </button>
                        </div>
                      </div>

                      {/* Female Nominee Photo Blur Guidance */}
                      <div
                        className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                          nominee.gender === 'female'
                            ? 'border-emerald-200/90 dark:border-emerald-800/70 bg-emerald-50/75 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                            : 'border-slate-200/90 dark:border-[#163948] bg-slate-50/85 dark:bg-[#00151F]/65 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <Info
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            nominee.gender === 'female'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-semibold">{t('femaleNidBlurTitle')}</p>
                          <p className="text-xs leading-relaxed opacity-90">
                            {t('femaleNidBlurInstruction')}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Nominee Identity Front Side (Required for both NID & Birth Reg) */}
                        <div
                          className={`p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-2 min-w-0 ${
                            getActiveStepFieldError(5, 'nomineeIdentityFrontUrl')
                              ? 'ring-1 ring-rose-400 dark:ring-rose-700'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                              {nominee.identityDocType === 'birth_reg'
                                ? t('birthRegFrontLabel')
                                : t('nomineeIdentityFrontLabel')}{' '}
                              <span className="text-red-500">*</span>
                            </span>
                            {nominee.identityFrontUrl && (
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('uploaded')}</span>
                              </span>
                            )}
                          </div>

                          {nominee.identityFrontUrl ? (
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={nominee.identityFrontUrl}
                                alt={`Nominee ${idx + 1} identity front`}
                                referrerPolicy="no-referrer"
                                className="w-20 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                              />
                              <div className="flex flex-col gap-1 min-w-0">
                                <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                                  <span>
                                    {nominee.identityFrontUploading ? t('uploading') : t('replaceDoc')}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    disabled={nominee.identityFrontUploading}
                                    onChange={(e) => void handleNomineeIdentityUpload(idx, 'front', e)}
                                    className="sr-only"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => updateNomineeField(idx, 'identityFrontUrl', '')}
                                  className="text-left text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                                >
                                  {tCommon('remove')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                              {nominee.identityFrontUploading ? (
                                <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                              ) : (
                                <ImagePlus className="w-4 h-4 text-slate-400" aria-hidden="true" />
                              )}
                              <span className="text-xs text-slate-600 dark:text-slate-400">
                                {nominee.identityFrontUploading
                                  ? t('uploadingToCloud')
                                  : t('chooseDocFront')}
                              </span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                disabled={nominee.identityFrontUploading}
                                onChange={(e) => void handleNomineeIdentityUpload(idx, 'front', e)}
                                className="sr-only"
                              />
                            </label>
                          )}
                          {getActiveStepFieldError(5, 'nomineeIdentityFrontUrl') && (
                            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                              {getActiveStepFieldError(5, 'nomineeIdentityFrontUrl')}
                            </p>
                          )}
                        </div>

                        {/* Nominee Identity Back Side (Required for NID, Optional for Birth Reg) */}
                        <div
                          className={`p-3 rounded-xl bg-slate-50/80 dark:bg-slate-950/55 space-y-2 min-w-0 ${
                            getActiveStepFieldError(5, 'nomineeIdentityBackUrl')
                              ? 'ring-1 ring-rose-400 dark:ring-rose-700'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                              {nominee.identityDocType === 'birth_reg'
                                ? t('birthRegBackLabel')
                                : t('nomineeIdentityBackLabel')}{' '}
                              {nominee.identityDocType === 'nid' ? (
                                <span className="text-red-500">*</span>
                              ) : (
                                <span className="text-slate-500 dark:text-slate-400 font-normal">
                                  {t('optionalForBirthReg')}
                                </span>
                              )}
                            </span>
                            {nominee.identityBackUrl && (
                              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{t('uploaded')}</span>
                              </span>
                            )}
                          </div>

                          {nominee.identityBackUrl ? (
                            <div className="flex items-center gap-3 min-w-0">
                              <img
                                src={nominee.identityBackUrl}
                                alt={`Nominee ${idx + 1} identity back`}
                                referrerPolicy="no-referrer"
                                className="w-20 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shrink-0"
                              />
                              <div className="flex flex-col gap-1 min-w-0">
                                <label className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                                  <span>
                                    {nominee.identityBackUploading ? t('uploading') : t('replaceDoc')}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    disabled={nominee.identityBackUploading}
                                    onChange={(e) => void handleNomineeIdentityUpload(idx, 'back', e)}
                                    className="sr-only"
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => updateNomineeField(idx, 'identityBackUrl', '')}
                                  className="text-left text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                                >
                                  {tCommon('remove')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="flex flex-col items-center justify-center gap-1.5 py-3.5 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 cursor-pointer text-center transition-colors">
                              {nominee.identityBackUploading ? (
                                <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                              ) : (
                                <ImagePlus className="w-4 h-4 text-slate-400" aria-hidden="true" />
                              )}
                              <span className="text-xs text-slate-600 dark:text-slate-400">
                                {nominee.identityBackUploading
                                  ? t('uploadingToCloud')
                                  : t('chooseDocBack')}
                              </span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                disabled={nominee.identityBackUploading}
                                onChange={(e) => void handleNomineeIdentityUpload(idx, 'back', e)}
                                className="sr-only"
                              />
                            </label>
                          )}
                          {getActiveStepFieldError(5, 'nomineeIdentityBackUrl') && (
                            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                              {getActiveStepFieldError(5, 'nomineeIdentityBackUrl')}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                    {getActiveStepFieldError(5, 'nomineeUploads') && (
                      <div className="p-3 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 text-xs font-medium text-amber-900 dark:text-amber-200 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        <span>{getActiveStepFieldError(5, 'nomineeUploads')}</span>
                      </div>
                    )}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              </div>
            </section>

            {/* Existing Member Reference & Official Digital Membership Agreement */}
            <MembershipAgreementSection
              isBootstrapSetup={isBootstrapSetup}
              step2Attempted={Boolean(stepAttempted[2])}
              hasReferenceIssue={Boolean(referenceFieldIssue)}
              referenceMemberName={referenceMemberName}
              onReferenceMemberNameChange={setReferenceMemberName}
              referenceMemberError={getActiveStepFieldError(2, 'referenceMemberName')}
              referenceOptions={referenceOptions}
              agreedDigitalAgreement={agreedDigitalAgreement}
              onAgreedDigitalAgreementChange={setAgreedDigitalAgreement}
              agreedDigitalAgreementError={getActiveStepFieldError(5, 'agreedDigitalAgreement')}
            />

            {/* Bottom Continuous Form Submission Bar */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/96 dark:bg-slate-900/94 backdrop-blur-xl p-4 sm:px-8 sm:py-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                <div className="inline-flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                    {t('continuousProgressBadge', { ready: completedStepsCount })}
                  </span>
                </div>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700 hidden sm:inline">·</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { num: 1 as const, ready: section1Ready },
                    { num: 2 as const, ready: section2CardReady },
                    { num: 3 as const, ready: section3Ready },
                    { num: 4 as const, ready: section4Ready },
                    { num: 5 as const, ready: section5Ready },
                  ].map((part) => (
                    <button
                      key={`bottom-part-${part.num}`}
                      type="button"
                      onClick={() => scrollToSection(part.num)}
                      className={`px-2 py-1 rounded-md font-mono font-semibold tabular-nums transition-colors cursor-pointer ${
                        part.ready
                          ? 'bg-emerald-100/90 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-200/80'
                          : stepAttempted[part.num]
                            ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 hover:bg-rose-200/80'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      0{part.num}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {editingFromReview && (
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      photoUploading ||
                      nidFrontUploading ||
                      nidBackUploading ||
                      signatureUploading ||
                      anyNomineePhotoUploading ||
                      anyNomineeIdentityUploading
                    }
                    onClick={handleSaveAndReturnToReview}
                    className="min-h-[44px] px-4 sm:px-5 py-2.5 rounded-xl border border-emerald-600/80 dark:border-emerald-500/80 bg-emerald-50/80 dark:bg-emerald-950/35 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/45 disabled:opacity-60 text-emerald-800 dark:text-emerald-200 text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t('saveReturnToReviewBtn')}</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    photoUploading ||
                    nidFrontUploading ||
                    nidBackUploading ||
                    signatureUploading ||
                    anyNomineePhotoUploading ||
                    anyNomineeIdentityUploading
                  }
                  className="min-h-[44px] px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs active:scale-[0.98] transition-all duration-150 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <span>{t('submitApp')}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
                </form>
              )}
            </>
          )}
        </AnimatePresence>
      </motion.div>

      <ActionModal
        open={successModalOpen}
        mode="notice"
        tone="emerald"
        title={
          bootstrapActivated
            ? t('bootstrapSuccessTitle')
            : preApprovedSubmitted
              ? t('preApprovedSubmittedTitle')
              : t('submittedTitle')
        }
        description={successMessage || t('submittedFallback')}
        confirmLabel={
          bootstrapActivated
            ? t('openDashboardNow')
            : preApprovedSubmitted
              ? t('goToSignIn')
              : tCommon('okGotIt')
        }
        secondaryAction={
          submittedApplication
            ? {
                label: downloadingPdf ? t('generatingPdf') : t('downloadApplicationPdf'),
                loading: downloadingPdf,
                onClick: () => void handleDownloadSubmittedPdf(),
              }
            : undefined
        }
        onClose={() => {
          if (bootstrapActivated) {
            redirectingRef.current = true;
            setSuccessModalOpen(false);
            redirectCleanupRef.current?.();
            redirectCleanupRef.current = navigateWithHardFallback(router, '/dashboard');
          } else if (preApprovedSubmitted) {
            redirectingRef.current = true;
            setSuccessModalOpen(false);
            router.push('/login');
          } else {
            setSuccessModalOpen(false);
          }
        }}
      />

      {portalMounted &&
        createPortal(
          <AnimatePresence>
            {activationModalOpen && (activationChallenge || activationConfirmed) && (
              <motion.div
                key="signup-activation-modal-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 z-[75] flex items-center justify-center pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] bg-slate-950/60 backdrop-blur-xs"
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="signup-activation-modal-title"
                  initial={{ opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 10 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-lg max-h-[92dvh] overflow-y-auto scrollbar-subtle rounded-2xl border border-slate-200/90 dark:border-[#163948] bg-white dark:bg-[#001E2B] shadow-2xl p-4 sm:p-6 space-y-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-[#00684A]/25 border border-emerald-200/80 dark:border-[#00ED64]/30 flex items-center justify-center text-emerald-700 dark:text-[#00ED64] shrink-0">
                        {activationConfirmed ? (
                          <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                        ) : (
                          <KeyRound className="w-5 h-5" aria-hidden="true" />
                        )}
                      </div>
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-semibold text-emerald-700 dark:text-[#00ED64]">
                          {activationConfirmed
                            ? tAuth('activation.badge')
                            : t('activationModalBadge')}
                        </div>
                        <h2
                          id="signup-activation-modal-title"
                          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white"
                        >
                          {activationConfirmed
                            ? tAuth('activation.confirmedTitle')
                            : t('activationModalTitle')}
                        </h2>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={activating}
                      onClick={handleCloseActivationModal}
                      aria-label={t('activationModalCloseAria')}
                      className="w-8 h-8 rounded-lg border border-slate-200/85 dark:border-[#163948] bg-white dark:bg-[#02232D] text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>

                  {activationConfirmed ? (
                    <div className="space-y-4">
                      <p className="text-[13px] sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        {tAuth('activation.confirmedDesc', {
                          name: activationConfirmed.name,
                          fundName: activationConfirmed.fundName,
                        })}
                      </p>

                      <dl className="-mx-4 sm:-mx-6 divide-y divide-slate-200/80 dark:divide-[#163948] border-y border-slate-200/80 dark:border-[#163948] bg-slate-50/75 dark:bg-[#00151F]/70 px-4 sm:px-6 text-[13px]">
                        <div className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-slate-600 dark:text-slate-400">
                            {tAuth('activation.memberName')}
                          </dt>
                          <dd className="font-semibold text-slate-900 dark:text-white text-right">
                            {activationConfirmed.name}
                          </dd>
                        </div>
                        <div className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-slate-600 dark:text-slate-400">
                            {tAuth('activation.officialMemberId')}
                          </dt>
                          <dd className="font-mono font-bold text-emerald-700 dark:text-[#00ED64] text-right">
                            {activationConfirmed.memberCode}
                          </dd>
                        </div>
                        <div className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-slate-600 dark:text-slate-400">
                            {tAuth('activation.accountStatus')}
                          </dt>
                          <dd className="font-semibold text-emerald-700 dark:text-emerald-400 text-right">
                            {tAuth('activation.activeVerified')}
                          </dd>
                        </div>
                        <div className="py-2.5 flex items-center justify-between gap-3">
                          <dt className="text-slate-600 dark:text-slate-400">
                            {tAuth('activation.confirmationEmail')}
                          </dt>
                          <dd className="text-slate-800 dark:text-slate-200 text-right">
                            {activationConfirmed.confirmationEmailSent
                              ? tAuth('activation.emailSentTo', { email: activationConfirmed.email })
                              : tAuth('activation.emailQueued')}
                          </dd>
                        </div>
                      </dl>

                      <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
                        {submittedApplication && (
                          <button
                            type="button"
                            disabled={downloadingPdf}
                            onClick={() => void handleDownloadSubmittedPdf()}
                            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors"
                          >
                            {downloadingPdf ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {downloadingPdf ? t('generatingPdf') : t('downloadApplicationPdf')}
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            redirectingRef.current = true;
                            setActivationModalOpen(false);
                            redirectCleanupRef.current?.();
                            redirectCleanupRef.current = navigateWithHardFallback(
                              router,
                              '/dashboard'
                            );
                          }}
                          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white text-xs sm:text-sm font-semibold shadow-sm shadow-emerald-600/20 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
                        >
                          <span>{t('openDashboardNow')}</span>
                          <ArrowRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : activationChallenge ? (
                    <div className="space-y-4">
                      <p className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
                        {activationChallenge.emailSent
                          ? t('activationModalSentDesc', { email: activationChallenge.email })
                          : t('activationModalEmailFallbackDesc', {
                              email: activationChallenge.email,
                            })}
                      </p>

                      {!activationChallenge.emailSent && activationChallenge.emailReason && (
                        <div className="p-3 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                          {activationChallenge.emailReason}
                        </div>
                      )}

                      <AnimatePresence>
                        {activationError && (
                          <motion.div
                            role="alert"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            className="p-3 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/40 text-[13px] text-rose-700 dark:text-rose-300 leading-relaxed"
                          >
                            {activationError}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      <form onSubmit={handleActivateFromSignup} className="space-y-3.5">
                        <div>
                          <label
                            htmlFor="signup-activation-member-id"
                            className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                          >
                            {t('activationModalMemberIdLabel')}{' '}
                            <span className="text-rose-600">*</span>
                          </label>
                          <input
                            id="signup-activation-member-id"
                            type="text"
                            required
                            autoFocus
                            autoCapitalize="characters"
                            autoComplete="off"
                            spellCheck={false}
                            value={activationMemberId}
                            onChange={(e) => setActivationMemberId(e.target.value.toUpperCase())}
                            placeholder={t('activationModalMemberIdPh')}
                            className="w-full px-3.5 py-2.5 text-sm font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 transition-colors"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="signup-activation-otp"
                            className="block text-[13px] font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                          >
                            {tAuth('activation.otpLabel')}{' '}
                            <span className="text-rose-600">*</span>
                          </label>
                          <input
                            id="signup-activation-otp"
                            type="text"
                            inputMode="numeric"
                            pattern="\d{6}"
                            maxLength={6}
                            required
                            autoComplete="one-time-code"
                            value={activationOtp}
                            onChange={(e) =>
                              setActivationOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            placeholder={tAuth('activation.otpPlaceholder')}
                            className="w-full px-3.5 py-2.5 text-base font-mono tabular-nums tracking-[0.28em] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 transition-colors"
                          />
                        </div>

                        <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activationAgreed}
                            onChange={(e) => setActivationAgreed(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-600"
                          />
                          <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            <strong className="font-semibold text-slate-900 dark:text-white">
                              {tAuth('signInPage.finalAgreementTitle')}
                            </strong>{' '}
                            {tAuth('signInPage.finalAgreementBody', {
                              fundName: activationChallenge.fundName,
                            })}
                          </span>
                        </label>

                        <div className="flex flex-col gap-2 pt-1">
                          <button
                            type="submit"
                            disabled={activating}
                            className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm shadow-emerald-600/20 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                          >
                            {activating ? (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                            )}
                            <span>
                              {activating
                                ? tAuth('activation.verifying')
                                : tAuth('activation.submitButton')}
                            </span>
                          </button>

                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            {submittedApplication && (
                              <button
                                type="button"
                                disabled={downloadingPdf || activating}
                                onClick={() => void handleDownloadSubmittedPdf()}
                                className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors"
                              >
                                {downloadingPdf ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {downloadingPdf
                                    ? t('generatingPdf')
                                    : t('downloadApplicationPdf')}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={activating}
                              onClick={handleCloseActivationModal}
                              className="flex-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors"
                            >
                              {t('activationModalLaterBtn')}
                            </button>
                          </div>
                        </div>
                      </form>

                      <div className="p-3 rounded-xl bg-slate-50/85 dark:bg-slate-950/50 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                        <Mail
                          className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <p className="leading-relaxed">{tAuth('activation.phoneHelp')}</p>
                      </div>
                    </div>
                  ) : null}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      <IdentityDocOptimizerModal
        open={pendingIdentityDocOptimize !== null}
        file={pendingIdentityDocOptimize?.file ?? null}
        documentLabel={pendingIdentityDocOptimize?.documentLabel}
        maxBytes={MAX_IDENTITY_DOC_BYTES}
        onCancel={() => setPendingIdentityDocOptimize(null)}
        onConfirm={async (optimizedFile) => {
          if (pendingIdentityDocOptimize) {
            await pendingIdentityDocOptimize.onApply(optimizedFile);
          }
        }}
      />
    </div>
  );
}
