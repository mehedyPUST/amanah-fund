import type { Router } from 'express';

import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  appendAuditLog,
  bcrypt,
  broadcastRealtimeEvent,
  containsBanglaScript,
  decryptSensitiveObject,
  encryptSensitiveObject,
  extractPreviousProfileValues,
  formatBdAddress,
  getEffectiveMemberCommitteeAccess,
  hasGovernanceCommitteeAccess,
  hydrateProfileChangeRequestsForViewer,
  isSafeUploadedUrl,
  isValidBanglaName,
  isValidEmailSyntax,
  loadDatabaseState,
  maskReference,
  normalizeEmail,
  normalizeSafeHttpUrl,
  queueEmailNotification,
  requireAuth,
  requireRole,
  sanitizeMobileMemberOverviewIcons,
  sanitizeUser,
  sanitizeUserWithSessionRoles,
  setAuthCookie,
  signAuthToken,
  updateDatabaseState,
  userHasRole,
  validateAndNormalizeNominees,
  validateOptionalSecondaryEmail,
  type AuthenticatedRequest,
  type MaritalStatus,
  type MemberGender,
  type MemberPrimaryBankInfo,
  type MemberSocialMedia,
  type MobileMemberOverviewIconsConfig,
  type NotificationPreferences,
  type ProfileChangePayload,
  type ProfileChangeRequest,
  type StructuredBdAddress,
  type UserRegistrationDetails,
} from '../shared.ts';
import {
  collectRegistrationMediaUrls,
  collectProfileChangeMediaUrls,
  cleanupOrphanedMediaAssets,
} from '../mediaHelpers.ts';

export function registerProfileRoutes(apiRouter: Router): void {
apiRouter.patch('/profile/preferences', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const body = (req.body || {}) as Partial<NotificationPreferences> & {
      mobileOverviewIcons?: MobileMemberOverviewIconsConfig | null;
      themePreference?: 'light' | 'dark' | 'classic';
    };

    const hasThemeField = Object.prototype.hasOwnProperty.call(body, 'themePreference');
    let parsedThemePreference: 'light' | 'dark' | 'classic' | undefined;
    if (hasThemeField) {
      if (
        body.themePreference !== 'light' &&
        body.themePreference !== 'dark' &&
        body.themePreference !== 'classic'
      ) {
        res.status(400).json({ error: 'Invalid theme preference.' });
        return;
      }
      parsedThemePreference = body.themePreference;
    }

    const hasMobileIconsField = Object.prototype.hasOwnProperty.call(
      body,
      'mobileOverviewIcons'
    );
    let parsedMobileIcons: MobileMemberOverviewIconsConfig | null | undefined;
    if (hasMobileIconsField) {
      if (body.mobileOverviewIcons === null) {
        parsedMobileIcons = null;
      } else {
        const currentState = await loadDatabaseState();
        const effectiveAccess = getEffectiveMemberCommitteeAccess(currentState, viewer);
        const canUseGovernanceTiles =
          hasGovernanceCommitteeAccess(currentState, viewer) ||
          effectiveAccess.isBankHolderMember ||
          effectiveAccess.isSmsReceiver;
        const cleanIcons = sanitizeMobileMemberOverviewIcons(body.mobileOverviewIcons, {
          allowManagerTiles: canUseGovernanceTiles,
          allowAdminTiles: viewer.role === 'admin',
          hasMemberRole: userHasRole(viewer, 'member'),
        });
        if (!cleanIcons) {
          res.status(400).json({ error: 'Invalid mobile dashboard icon selection.' });
          return;
        }
        parsedMobileIcons = cleanIcons;
      }
    }

    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

    await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.id === viewer.id);
      if (!target) return draft;
      target.notificationPreferences = {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        ...(target.notificationPreferences || {}),
        ...(typeof body.inAppAlerts === 'boolean' ? { inAppAlerts: body.inAppAlerts } : {}),
        ...(typeof body.emailBallots === 'boolean' ? { emailBallots: body.emailBallots } : {}),
        ...(typeof body.emailRepayments === 'boolean'
          ? { emailRepayments: body.emailRepayments }
          : {}),
        ...(typeof body.soundEnabled === 'boolean' ? { soundEnabled: body.soundEnabled } : {}),
        ...(typeof body.pushAlerts === 'boolean' ? { pushAlerts: body.pushAlerts } : {}),
      };
      if (hasMobileIconsField) {
        if (parsedMobileIcons === null) {
          delete target.mobileOverviewIcons;
        } else if (parsedMobileIcons) {
          target.mobileOverviewIcons = parsedMobileIcons;
        }
      }
      if (parsedThemePreference) {
        target.themePreference = parsedThemePreference;
      }
      updatedUser = sanitizeUserWithSessionRoles(draft, target, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      return draft;
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }
    res.json({ user: updatedUser });
  } catch (err) {
    console.error('Update preferences error:', err);
    res.status(500).json({ error: 'Failed to save user preferences.' });
  }
});

apiRouter.get('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const storedUser = state.users.find((u) => u.id === req.authUser!.id);
    if (!storedUser) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }

    let registrationDetails: UserRegistrationDetails | undefined;
    if (storedUser.encryptedRegistrationDetails) {
      try {
        registrationDetails = decryptSensitiveObject<UserRegistrationDetails>(
          storedUser.encryptedRegistrationDetails
        );
      } catch {
        registrationDetails = undefined;
      }
    }

    res.json({
      user: {
        ...sanitizeUserWithSessionRoles(state, storedUser, {
          activeBaseRole: req.authUser!.role,
          activeSessionRole: req.authUser!.activeSessionRole,
          sessionRoleLocked: req.authUser!.sessionRoleLocked,
        }),
        registrationDetails,
      },
    });
  } catch (err) {
    console.error('Profile load error:', err);
    res.status(500).json({ error: 'Failed to load member profile.' });
  }
});

apiRouter.post('/profile/password', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    const viewer = req.authUser!;
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }
    if (Buffer.byteLength(newPassword, 'utf8') > 72) {
      res.status(400).json({ error: 'New password must be 72 characters or fewer.' });
      return;
    }

    const hashedNew = await bcrypt.hash(newPassword, 10);
    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;
    let rotatedSessionToken: string | undefined;
    await updateDatabaseState(async (draft) => {
      const target = draft.users.find((u) => u.id === viewer.id);
      if (!target) return draft;

      const wasForcedChange = Boolean(target.mustChangePassword);
      if (wasForcedChange && newPassword.length < 8) {
        throw new Error('FORCED_PASSWORD_TOO_SHORT');
      }

      if (target.passwordHash) {
        const matchesCurrent = currentPassword
          ? await bcrypt.compare(currentPassword, target.passwordHash)
          : false;
        if (!matchesCurrent) {
          throw new Error('INVALID_CURRENT_PASSWORD');
        }
        if (wasForcedChange && (await bcrypt.compare(newPassword, target.passwordHash))) {
          throw new Error('SAME_AS_TEMP_PASSWORD');
        }
      }

      target.passwordHash = hashedNew;
      target.tokenVersion = (target.tokenVersion ?? 0) + 1;
      delete target.mustChangePassword;
      if (target.authProvider === 'google') {
        target.authProvider = 'both';
      }
      rotatedSessionToken = signAuthToken(
        target,
        viewer.role,
        viewer.sessionRoleLocked ? viewer.activeSessionRole : undefined
      );
      updatedUser = sanitizeUserWithSessionRoles(draft, target, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });

      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'MEMBER_PASSWORD_CHANGED',
        resourceType: 'auth',
        resourceId: target.id,
        summary: wasForcedChange
          ? `${target.name} (${target.memberCode}) replaced their temporary password on first sign-in`
          : `${target.name} (${target.memberCode}) changed their account password directly`,
        payload: {
          userId: target.id,
          forcedFirstLoginChange: wasForcedChange,
        },
      });

      return draft;
    });

    if (!updatedUser) {
      res.status(404).json({ error: 'Member account not found.' });
      return;
    }

    if (rotatedSessionToken) {
      setAuthCookie(req, res, rotatedSessionToken);
    }

    broadcastRealtimeEvent('audit:updated', {
      action: 'MEMBER_PASSWORD_CHANGED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({
      ok: true,
      user: updatedUser,
      ...(rotatedSessionToken ? { sessionToken: rotatedSessionToken } : {}),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CURRENT_PASSWORD') {
      res.status(403).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (err instanceof Error && err.message === 'FORCED_PASSWORD_TOO_SHORT') {
      res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      return;
    }
    if (err instanceof Error && err.message === 'SAME_AS_TEMP_PASSWORD') {
      res.status(400).json({
        error: 'Please choose a new password that is different from your temporary password.',
      });
      return;
    }
    console.error('Password change error:', err);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

apiRouter.get('/profile/change-requests', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const state = await loadDatabaseState();
    const viewer = req.authUser!;
    const list = hydrateProfileChangeRequestsForViewer(state, viewer);
    res.json({ requests: list });
  } catch (err) {
    console.error('Profile change requests load error:', err);
    res.status(500).json({ error: 'Failed to load profile update requests.' });
  }
});

apiRouter.patch('/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;

    const normalizeStructuredAddress = (raw: unknown): StructuredBdAddress | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const cleaned: StructuredBdAddress = {
        careOf: String(obj.careOf || '').trim(),
        villageRoadHouse: String(obj.villageRoadHouse || '').trim(),
        division: String(obj.division || '').trim(),
        district: String(obj.district || '').trim(),
        upazila: String(obj.upazila || '').trim(),
        postOffice: String(obj.postOffice || '').trim(),
        postCode: String(obj.postCode || '').trim(),
      };
      return Object.values(cleaned).some(Boolean) ? cleaned : undefined;
    };

    const normalizeSocialMedia = (raw: unknown): MemberSocialMedia | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const whatsapp = String(obj.whatsapp || '').trim() || undefined;
      const facebook = normalizeSafeHttpUrl(obj.facebook);
      const linkedin = normalizeSafeHttpUrl(obj.linkedin);
      if (!whatsapp && !facebook && !linkedin) return undefined;
      return { whatsapp, facebook, linkedin };
    };

    const normalizePrimaryBankInfo = (raw: unknown): MemberPrimaryBankInfo | undefined => {
      if (!raw || typeof raw !== 'object') return undefined;
      const obj = raw as Record<string, unknown>;
      const bankName = String(obj.bankName || '').trim();
      const branchName = String(obj.branchName || '').trim();
      const accountName = String(obj.accountName || '').trim();
      const accountNo = String(obj.accountNo || '').trim();
      if (!bankName && !branchName && !accountName && !accountNo) return undefined;
      return { bankName, branchName, accountName, accountNo };
    };

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
    const hasNameBn = req.body?.nameBn !== undefined;
    const nameBn = hasNameBn ? String(req.body.nameBn || '').trim() : undefined;
    const email =
      req.body?.email !== undefined ? normalizeEmail(req.body.email) : undefined;
    const hasSecondaryEmail = req.body?.secondaryEmail !== undefined;
    const rawSecondaryEmail = hasSecondaryEmail ? req.body.secondaryEmail : undefined;
    const hasFatherName = req.body?.fatherName !== undefined;
    const fatherName = hasFatherName ? String(req.body.fatherName || '').trim() : undefined;
    const hasFatherNameBn = req.body?.fatherNameBn !== undefined;
    const fatherNameBn = hasFatherNameBn ? String(req.body.fatherNameBn || '').trim() : undefined;
    const hasMotherName = req.body?.motherName !== undefined;
    const motherName = hasMotherName ? String(req.body.motherName || '').trim() : undefined;
    const hasMotherNameBn = req.body?.motherNameBn !== undefined;
    const motherNameBn = hasMotherNameBn ? String(req.body.motherNameBn || '').trim() : undefined;

    const rawGender =
      req.body?.gender !== undefined ? String(req.body.gender || '').trim().toLowerCase() : undefined;
    const gender: MemberGender | undefined =
      rawGender === 'male' || rawGender === 'female' || rawGender === 'other'
        ? rawGender
        : undefined;
    if (rawGender !== undefined && rawGender !== '' && !gender) {
      res.status(400).json({ error: 'Gender must be Male, Female, or Other.' });
      return;
    }

    const rawMaritalStatus =
      req.body?.maritalStatus !== undefined
        ? String(req.body.maritalStatus || '').trim().toLowerCase()
        : undefined;
    const maritalStatus: MaritalStatus | undefined =
      rawMaritalStatus === 'single' ||
      rawMaritalStatus === 'married' ||
      rawMaritalStatus === 'widowed' ||
      rawMaritalStatus === 'divorced'
        ? rawMaritalStatus
        : undefined;
    if (rawMaritalStatus !== undefined && rawMaritalStatus !== '' && !maritalStatus) {
      res.status(400).json({ error: 'Invalid marital status selected.' });
      return;
    }

    const hasSpouseName = req.body?.spouseName !== undefined;
    const rawSpouseName = hasSpouseName ? String(req.body.spouseName || '').trim() : undefined;
    const spouseName =
      maritalStatus === 'single' ? '' : rawSpouseName;
    const hasSpouseNameBn = req.body?.spouseNameBn !== undefined;
    const rawSpouseNameBn = hasSpouseNameBn ? String(req.body.spouseNameBn || '').trim() : undefined;
    const spouseNameBn =
      maritalStatus === 'single' ? '' : rawSpouseNameBn;

    const hasDateOfBirth = req.body?.dateOfBirth !== undefined;
    const dateOfBirth = hasDateOfBirth ? String(req.body.dateOfBirth || '').trim() : undefined;
    const hasReference = req.body?.referenceMemberName !== undefined;
    const referenceMemberName = hasReference
      ? String(req.body.referenceMemberName || '').trim()
      : undefined;
    const mobile = String(req.body?.mobile || '').trim();
    const occupation =
      req.body?.occupation !== undefined ? String(req.body.occupation).trim() : undefined;
    const companyOrganization =
      req.body?.companyOrganization !== undefined
        ? String(req.body.companyOrganization).trim()
        : undefined;
    const hasNid = req.body?.nid !== undefined;
    const nid = hasNid ? String(req.body.nid || '').trim() : undefined;

    const presentAddressDetails = normalizeStructuredAddress(req.body?.presentAddressDetails);
    const permanentAddressDetails = normalizeStructuredAddress(req.body?.permanentAddressDetails);
    const presentAddress =
      String(req.body?.presentAddress || '').trim() ||
      (presentAddressDetails ? formatBdAddress(presentAddressDetails) : '');
    const permanentAddress =
      String(req.body?.permanentAddress || '').trim() ||
      (permanentAddressDetails ? formatBdAddress(permanentAddressDetails) : '');

    const hasSocialMedia = req.body?.socialMedia !== undefined;
    const socialMedia = hasSocialMedia ? normalizeSocialMedia(req.body?.socialMedia) : undefined;
    const hasPrimaryBankInfo = req.body?.primaryBankInfo !== undefined;
    const primaryBankInfo = hasPrimaryBankInfo
      ? normalizePrimaryBankInfo(req.body?.primaryBankInfo)
      : undefined;
    const hasPhotoUrl = req.body?.photoUrl !== undefined;
    const photoUrl = hasPhotoUrl ? String(req.body.photoUrl || '').trim() : undefined;
    const hasNidFrontUrl = req.body?.nidFrontUrl !== undefined;
    const nidFrontUrl = hasNidFrontUrl ? String(req.body.nidFrontUrl || '').trim() : undefined;
    const hasNidBackUrl = req.body?.nidBackUrl !== undefined;
    const nidBackUrl = hasNidBackUrl ? String(req.body.nidBackUrl || '').trim() : undefined;
    const hasSignatureUrl = req.body?.signatureUrl !== undefined;
    const signatureUrl = hasSignatureUrl ? String(req.body.signatureUrl || '').trim() : undefined;

    if ((nidFrontUrl && !isSafeUploadedUrl(nidFrontUrl)) || (nidBackUrl && !isSafeUploadedUrl(nidBackUrl))) {
      res.status(400).json({ error: 'Invalid National ID (NID) document attachment URL.' });
      return;
    }
    if ((photoUrl && !isSafeUploadedUrl(photoUrl)) || (signatureUrl && !isSafeUploadedUrl(signatureUrl))) {
      res.status(400).json({ error: 'Invalid uploaded profile photo or signature URL.' });
      return;
    }

    if (!mobile || !presentAddress || !permanentAddress) {
      res.status(400).json({
        error: 'Mobile number, present address, and permanent address are required.',
      });
      return;
    }

    if (name !== undefined && name.length < 2) {
      res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      return;
    }

    if (email !== undefined && !isValidEmailSyntax(email)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }

    let secondaryEmail: string | undefined;
    if (hasSecondaryEmail) {
      const secondaryCheck = validateOptionalSecondaryEmail(
        rawSecondaryEmail,
        email !== undefined ? email : viewer.email
      );
      if (!secondaryCheck.valid) {
        res.status(400).json({
          error:
            secondaryCheck.reason === 'bangla'
              ? 'Secondary Email must be entered in English only.'
              : secondaryCheck.reason === 'same_as_primary'
                ? 'Secondary Email must be different from your Primary Email address.'
                : 'Please provide a valid Secondary Email address.',
        });
        return;
      }
      secondaryEmail = secondaryCheck.normalized;
    }

    if (maritalStatus === 'married' && !spouseName) {
      res.status(400).json({ error: 'Spouse name is required when marital status is Married.' });
      return;
    }

    if (
      primaryBankInfo &&
      (!primaryBankInfo.bankName ||
        !primaryBankInfo.branchName ||
        !primaryBankInfo.accountName ||
        !primaryBankInfo.accountNo)
    ) {
      res.status(400).json({
        error:
          'All Primary Transaction Bank Info fields (Bank Name, Branch Name, Account Name, and Account No) must be completed together.',
      });
      return;
    }

    const englishOnlyChecks: Array<{ label: string; value?: string }> = [
      { label: 'Full Name (English)', value: name },
      { label: 'Email', value: email },
      { label: 'Secondary Email', value: secondaryEmail },
      { label: "Father's Name (English)", value: fatherName },
      { label: "Mother's Name (English)", value: motherName },
      { label: 'Spouse Name (English)', value: spouseName },
      { label: 'Reference Member', value: referenceMemberName },
      { label: 'Mobile Number', value: mobile },
      { label: 'Occupation', value: occupation },
      { label: 'Company / Organization', value: companyOrganization },
      { label: 'National ID (NID)', value: nid },
      { label: 'Present Address', value: presentAddress },
      { label: 'Permanent Address', value: permanentAddress },
      { label: 'WhatsApp Number', value: socialMedia?.whatsapp },
      { label: 'Facebook Profile', value: socialMedia?.facebook },
      { label: 'LinkedIn Profile', value: socialMedia?.linkedin },
      { label: 'Bank Name', value: primaryBankInfo?.bankName },
      { label: 'Branch Name', value: primaryBankInfo?.branchName },
      { label: 'Account Name', value: primaryBankInfo?.accountName },
      { label: 'Account No', value: primaryBankInfo?.accountNo },
    ];
    for (const check of englishOnlyChecks) {
      if (check.value && containsBanglaScript(check.value)) {
        res.status(400).json({
          error: `${check.label} must be entered in English only.`,
        });
        return;
      }
    }

    const banglaNameChecks: Array<{ label: string; value?: string }> = [
      { label: 'Full Name (Bangla)', value: nameBn },
      { label: "Father's Name (Bangla)", value: fatherNameBn },
      { label: "Mother's Name (Bangla)", value: motherNameBn },
      { label: 'Spouse Name (Bangla)', value: spouseNameBn },
    ];
    for (const check of banglaNameChecks) {
      if (check.value && !isValidBanglaName(check.value)) {
        res.status(400).json({
          error: `${check.label} must be entered in Bangla script.`,
        });
        return;
      }
    }

    const hasNominees = req.body?.nominees !== undefined;
    let validatedNominees: UserRegistrationDetails['nominees'] | undefined;
    if (hasNominees) {
      const hasAnyNomineeIdentityFields =
        Array.isArray(req.body.nominees) &&
        req.body.nominees.some(
          (n: Record<string, unknown>) =>
            Boolean(n?.identityDocType || n?.identityFrontUrl || n?.identityBackUrl)
        );
      const nomineeValidation = validateAndNormalizeNominees(req.body.nominees, {
        requireIdentityDocs: hasAnyNomineeIdentityFields,
        maxCount: 1,
      });
      if ('error' in nomineeValidation) {
        res.status(400).json({ error: nomineeValidation.error });
        return;
      }
      validatedNominees = nomineeValidation.nominees;
    }

    // All non-admin member & manager credential updates (everything except password) require Admin approval
    if (viewer.role !== 'admin') {
      let createdReq!: ProfileChangeRequest;
      let currentProfileUser: (ReturnType<typeof sanitizeUser> & {
        registrationDetails?: UserRegistrationDetails;
      }) | null = null;
      const supersededPendingUrls: string[] = [];

      const nextPendingState = await updateDatabaseState((draft) => {
        const target = draft.users.find((u) => u.id === viewer.id);
        if (!target) return draft;

        if (email && email !== target.email.toLowerCase()) {
          const duplicate = draft.users.some(
            (u) => u.id !== target.id && u.email.toLowerCase() === email
          );
          if (duplicate) {
            throw new Error('EMAIL_IN_USE');
          }
        }

        let regDetails: UserRegistrationDetails | undefined;
        if (target.encryptedRegistrationDetails) {
          try {
            regDetails = decryptSensitiveObject<UserRegistrationDetails>(
              target.encryptedRegistrationDetails
            );
          } catch {
            regDetails = undefined;
          }
        }

        const normStr = (v: unknown) => String(v || '').trim();
        const requestedChanges: ProfileChangePayload = {};

        if (name !== undefined && name !== target.name) {
          requestedChanges.name = name;
        }
        if (hasNameBn && normStr(nameBn) !== normStr(regDetails?.nameBn)) {
          requestedChanges.nameBn = nameBn;
        }
        if (email && email !== target.email.toLowerCase()) {
          requestedChanges.email = email;
        }
        if (hasSecondaryEmail && normStr(secondaryEmail) !== normStr(regDetails?.secondaryEmail)) {
          requestedChanges.secondaryEmail = secondaryEmail || '';
        }
        if (mobile !== normStr(regDetails?.mobile)) {
          requestedChanges.mobile = mobile;
        }
        if (hasFatherName && normStr(fatherName) !== normStr(regDetails?.fatherName)) {
          requestedChanges.fatherName = fatherName;
        }
        if (hasFatherNameBn && normStr(fatherNameBn) !== normStr(regDetails?.fatherNameBn)) {
          requestedChanges.fatherNameBn = fatherNameBn;
        }
        if (hasMotherName && normStr(motherName) !== normStr(regDetails?.motherName)) {
          requestedChanges.motherName = motherName;
        }
        if (hasMotherNameBn && normStr(motherNameBn) !== normStr(regDetails?.motherNameBn)) {
          requestedChanges.motherNameBn = motherNameBn;
        }
        if (gender && gender !== regDetails?.gender) {
          requestedChanges.gender = gender;
        }
        if (maritalStatus && maritalStatus !== regDetails?.maritalStatus) {
          requestedChanges.maritalStatus = maritalStatus;
        }
        if (
          (hasSpouseName || maritalStatus === 'single') &&
          normStr(spouseName) !== normStr(regDetails?.spouseName)
        ) {
          requestedChanges.spouseName = spouseName ?? '';
        }
        if (
          (hasSpouseNameBn || maritalStatus === 'single') &&
          normStr(spouseNameBn) !== normStr(regDetails?.spouseNameBn)
        ) {
          requestedChanges.spouseNameBn = spouseNameBn ?? '';
        }
        if (hasDateOfBirth && normStr(dateOfBirth) !== normStr(regDetails?.dateOfBirth)) {
          requestedChanges.dateOfBirth = dateOfBirth;
        }
        if (hasNid && normStr(nid) !== normStr(regDetails?.nid)) {
          requestedChanges.nid = nid;
        }
        if (
          hasReference &&
          normStr(referenceMemberName) !== normStr(regDetails?.referenceMemberName)
        ) {
          requestedChanges.referenceMemberName = referenceMemberName;
        }
        if (occupation !== undefined && normStr(occupation) !== normStr(regDetails?.occupation)) {
          requestedChanges.occupation = occupation;
        }
        if (
          companyOrganization !== undefined &&
          normStr(companyOrganization) !== normStr(regDetails?.companyOrganization)
        ) {
          requestedChanges.companyOrganization = companyOrganization;
        }

        const prevPresentAddrJson = JSON.stringify(regDetails?.presentAddressDetails || null);
        const nextPresentAddrJson = JSON.stringify(presentAddressDetails || null);
        if (
          presentAddress !== normStr(regDetails?.presentAddress) ||
          (presentAddressDetails && prevPresentAddrJson !== nextPresentAddrJson)
        ) {
          requestedChanges.presentAddress = presentAddress;
          if (presentAddressDetails) {
            requestedChanges.presentAddressDetails = presentAddressDetails;
          }
        }

        const prevPermAddrJson = JSON.stringify(regDetails?.permanentAddressDetails || null);
        const nextPermAddrJson = JSON.stringify(permanentAddressDetails || null);
        if (
          permanentAddress !== normStr(regDetails?.permanentAddress) ||
          (permanentAddressDetails && prevPermAddrJson !== nextPermAddrJson)
        ) {
          requestedChanges.permanentAddress = permanentAddress;
          if (permanentAddressDetails) {
            requestedChanges.permanentAddressDetails = permanentAddressDetails;
          }
        }

        if (hasSocialMedia) {
          const prevSocial = {
            whatsapp: normStr(regDetails?.socialMedia?.whatsapp),
            facebook: normStr(regDetails?.socialMedia?.facebook),
            linkedin: normStr(regDetails?.socialMedia?.linkedin),
          };
          const nextSocial = {
            whatsapp: normStr(socialMedia?.whatsapp),
            facebook: normStr(socialMedia?.facebook),
            linkedin: normStr(socialMedia?.linkedin),
          };
          if (JSON.stringify(prevSocial) !== JSON.stringify(nextSocial)) {
            requestedChanges.socialMedia = socialMedia || {};
          }
        }

        if (hasPrimaryBankInfo) {
          const prevBank = {
            bankName: normStr(regDetails?.primaryBankInfo?.bankName),
            branchName: normStr(regDetails?.primaryBankInfo?.branchName),
            accountName: normStr(regDetails?.primaryBankInfo?.accountName),
            accountNo: normStr(regDetails?.primaryBankInfo?.accountNo),
          };
          const nextBank = {
            bankName: normStr(primaryBankInfo?.bankName),
            branchName: normStr(primaryBankInfo?.branchName),
            accountName: normStr(primaryBankInfo?.accountName),
            accountNo: normStr(primaryBankInfo?.accountNo),
          };
          if (JSON.stringify(prevBank) !== JSON.stringify(nextBank)) {
            requestedChanges.primaryBankInfo = primaryBankInfo || {
              bankName: '',
              branchName: '',
              accountName: '',
              accountNo: '',
            };
          }
        }

        if (
          hasPhotoUrl &&
          normStr(photoUrl) !== normStr(regDetails?.photoUrl || target.photoUrl) &&
          (normStr(photoUrl) !== '' || (gender ?? regDetails?.gender) === 'female')
        ) {
          requestedChanges.photoUrl = photoUrl || '';
        }

        if (hasNidFrontUrl && normStr(nidFrontUrl) !== normStr(regDetails?.nidFrontUrl)) {
          requestedChanges.nidFrontUrl = nidFrontUrl || '';
        }

        if (hasNidBackUrl && normStr(nidBackUrl) !== normStr(regDetails?.nidBackUrl)) {
          requestedChanges.nidBackUrl = nidBackUrl || '';
        }

        if (
          hasSignatureUrl &&
          normStr(signatureUrl) !== normStr(regDetails?.signatureUrl)
        ) {
          requestedChanges.signatureUrl = signatureUrl;
        }

        if (hasNominees && validatedNominees) {
          const prevNomJson = JSON.stringify(regDetails?.nominees || []);
          const nextNomJson = JSON.stringify(validatedNominees);
          if (prevNomJson !== nextNomJson) {
            requestedChanges.nominees = validatedNominees;
          }
        }

        if (Object.keys(requestedChanges).length === 0) {
          throw new Error('NO_CHANGES');
        }

        draft.profileChangeRequests = Array.isArray(draft.profileChangeRequests)
          ? draft.profileChangeRequests
          : [];

        // Replace any older pending request from the same user so queue stays tidy
        for (const oldReq of draft.profileChangeRequests) {
          if (oldReq.userId === target.id && oldReq.status === 'pending') {
            supersededPendingUrls.push(...collectProfileChangeMediaUrls(oldReq.requestedChanges));
          }
        }
        draft.profileChangeRequests = draft.profileChangeRequests.filter(
          (r) => !(r.userId === target.id && r.status === 'pending')
        );

        createdReq = {
          id: `profreq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          userId: target.id,
          memberName: target.name,
          memberCode: target.memberCode,
          memberRole: target.role,
          requestedChanges,
          previousValues: extractPreviousProfileValues(requestedChanges, target, regDetails),
          status: 'pending',
          requestedAt: new Date().toISOString(),
        };
        draft.profileChangeRequests.unshift(createdReq);

        const approvers = draft.users.filter(
          (u) => u.status === 'active' && u.id !== target.id && userHasRole(u, 'admin')
        );
        approvers.forEach((adminUser) => {
          queueEmailNotification(draft, {
            type: 'profile_update_requested',
            recipientEmail: adminUser.email,
            recipientName: adminUser.name,
            recipientUserId: adminUser.id,
            subject: `Member Credential Update Approval Needed: ${target.name} (${target.memberCode})`,
            body: `${target.name} (${target.memberCode}) requested updates to their member credentials (${Object.keys(requestedChanges).join(', ')}). Please approve or decline in Member Registry / Admin Desk.`,
            relatedId: createdReq.id,
          });
        });

        const sanitized = sanitizeUserWithSessionRoles(draft, target, {
          activeBaseRole: viewer.role,
          activeSessionRole: viewer.activeSessionRole,
          sessionRoleLocked: viewer.sessionRoleLocked,
        });
        currentProfileUser = { ...sanitized, registrationDetails: regDetails };

        appendAuditLog(draft, {
          actor: sanitized,
          action: 'MEMBER_PROFILE_CHANGE_REQUESTED',
          resourceType: 'auth',
          resourceId: createdReq.id,
          summary: `${target.name} (${target.memberCode}) submitted member credential update request for Administrator approval`,
          payload: { requestId: createdReq.id, fields: Object.keys(requestedChanges) },
        });
        return draft;
      });

      if (!currentProfileUser) {
        res.status(404).json({ error: 'Member profile not found.' });
        return;
      }

      if (supersededPendingUrls.length > 0) {
        void cleanupOrphanedMediaAssets(
          supersededPendingUrls.map((url) => ({ url })),
          nextPendingState
        );
      }

      broadcastRealtimeEvent('profile:updated', { requestId: createdReq.id });
      broadcastRealtimeEvent('notification:created', { type: 'profile_update_requested' });
      res.status(202).json({
        pendingApproval: true,
        user: currentProfileUser,
        request: createdReq,
        message: 'Credential update request submitted for Administrator approval.',
      });
      return;
    }

    let updatedPublicUser: (ReturnType<typeof sanitizeUser> & {
      registrationDetails?: UserRegistrationDetails;
    }) | null = null;
    let rotatedSessionToken: string | undefined;
    const replacedAdminUrls: string[] = [];

    const nextDirectState = await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.id === viewer.id);
      if (!target) return draft;

      const prevTopPhoto = target.photoUrl;
      let emailChanged = false;

      if (email && email !== target.email.toLowerCase()) {
        const duplicate = draft.users.some(
          (u) => u.id !== target.id && u.email.toLowerCase() === email
        );
        if (duplicate) {
          throw new Error('EMAIL_IN_USE');
        }
        target.email = email;
        target.tokenVersion = (target.tokenVersion ?? 0) + 1;
        emailChanged = true;
      }

      if (name) {
        target.name = name;
      }

      target.phoneMasked = maskReference(mobile);
      if (photoUrl) {
        target.photoUrl = photoUrl;
      }

      let existingDetails: UserRegistrationDetails = {
        dateOfBirth: '',
        referenceMemberName: 'Amanah Administrator',
        mobile,
        occupation: occupation || '',
        companyOrganization: companyOrganization || '',
        nid: '',
        presentAddress,
        permanentAddress,
        photoUrl: target.photoUrl || '',
      };

      if (target.encryptedRegistrationDetails) {
        try {
          existingDetails = decryptSensitiveObject<UserRegistrationDetails>(
            target.encryptedRegistrationDetails
          );
        } catch {
          // fallback to baseline object if decryption fails
        }
      }
      replacedAdminUrls.push(...collectRegistrationMediaUrls(existingDetails, prevTopPhoto));

      if (hasPhotoUrl && !photoUrl && (gender ?? existingDetails.gender) === 'female') {
        target.photoUrl = undefined;
      }

      const nextMaritalStatus = maritalStatus ?? existingDetails.maritalStatus;
      const nextDetails: UserRegistrationDetails = {
        ...existingDetails,
        nameBn: hasNameBn ? nameBn || undefined : existingDetails.nameBn,
        fatherName: hasFatherName ? fatherName || existingDetails.fatherName : existingDetails.fatherName,
        fatherNameBn: hasFatherNameBn ? fatherNameBn || undefined : existingDetails.fatherNameBn,
        motherName: hasMotherName ? motherName || existingDetails.motherName : existingDetails.motherName,
        motherNameBn: hasMotherNameBn ? motherNameBn || undefined : existingDetails.motherNameBn,
        gender: gender ?? existingDetails.gender,
        maritalStatus: nextMaritalStatus,
        spouseName:
          nextMaritalStatus === 'single'
            ? undefined
            : hasSpouseName
              ? spouseName || undefined
              : existingDetails.spouseName,
        spouseNameBn:
          nextMaritalStatus === 'single'
            ? undefined
            : hasSpouseNameBn
              ? spouseNameBn || undefined
              : existingDetails.spouseNameBn,
        dateOfBirth: hasDateOfBirth ? dateOfBirth || existingDetails.dateOfBirth : existingDetails.dateOfBirth,
        referenceMemberName: hasReference
          ? referenceMemberName || existingDetails.referenceMemberName
          : existingDetails.referenceMemberName,
        secondaryEmail: hasSecondaryEmail
          ? secondaryEmail || undefined
          : existingDetails.secondaryEmail,
        mobile,
        occupation: occupation !== undefined ? occupation : existingDetails.occupation,
        companyOrganization:
          companyOrganization !== undefined
            ? companyOrganization
            : existingDetails.companyOrganization,
        nid: hasNid ? nid || existingDetails.nid : existingDetails.nid,
        presentAddress,
        permanentAddress,
        presentAddressDetails: presentAddressDetails ?? existingDetails.presentAddressDetails,
        permanentAddressDetails: permanentAddressDetails ?? existingDetails.permanentAddressDetails,
        socialMedia: hasSocialMedia ? socialMedia : existingDetails.socialMedia,
        primaryBankInfo: hasPrimaryBankInfo ? primaryBankInfo : existingDetails.primaryBankInfo,
        photoUrl:
          (gender ?? existingDetails.gender) === 'female' && hasPhotoUrl && !photoUrl
            ? ''
            : photoUrl || existingDetails.photoUrl,
        nidFrontUrl: hasNidFrontUrl ? nidFrontUrl || undefined : existingDetails.nidFrontUrl,
        nidBackUrl: hasNidBackUrl ? nidBackUrl || undefined : existingDetails.nidBackUrl,
        signatureUrl: hasSignatureUrl ? signatureUrl || undefined : existingDetails.signatureUrl,
        nominees: hasNominees && validatedNominees ? validatedNominees : existingDetails.nominees,
      };

      target.encryptedRegistrationDetails = encryptSensitiveObject(nextDetails);

      const sanitized = sanitizeUserWithSessionRoles(draft, target, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      if (emailChanged) {
        rotatedSessionToken = signAuthToken(
          target,
          viewer.role,
          viewer.sessionRoleLocked ? viewer.activeSessionRole : undefined
        );
      }
      updatedPublicUser = {
        ...sanitized,
        registrationDetails: nextDetails,
      };

      appendAuditLog(draft, {
        actor: sanitized,
        action: 'MEMBER_PROFILE_UPDATED',
        resourceType: 'auth',
        resourceId: target.id,
        summary: `${target.name} (${target.memberCode}) updated encrypted member credentials`,
        payload: {
          userId: target.id,
          email: target.email,
          phoneMasked: target.phoneMasked,
        },
      });

      return draft;
    });

    if (!updatedPublicUser) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }

    if (replacedAdminUrls.length > 0) {
      void cleanupOrphanedMediaAssets(
        replacedAdminUrls.map((url) => ({ url })),
        nextDirectState
      );
    }

    if (rotatedSessionToken) {
      setAuthCookie(req, res, rotatedSessionToken);
    }

    broadcastRealtimeEvent('members:updated', { userId: viewer.id });
    broadcastRealtimeEvent('audit:updated', {
      action: 'MEMBER_PROFILE_UPDATED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({
      pendingApproval: false,
      user: updatedPublicUser,
      ...(rotatedSessionToken ? { sessionToken: rotatedSessionToken } : {}),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
      res.status(409).json({ error: 'Another member account already uses that email address.' });
      return;
    }
    if (err instanceof Error && err.message === 'NO_CHANGES') {
      res.status(400).json({ error: 'No changes detected compared to your saved credentials.' });
      return;
    }
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update member profile.' });
  }
});

apiRouter.patch(
  '/profile/change-requests/:id/review',
  requireAuth,
  requireRole(['admin']),
  async (req: AuthenticatedRequest, res) => {
    try {
      const { id } = req.params;
      const viewer = req.authUser!;
      const decision =
        req.body?.decision === 'approved'
          ? 'approved'
          : req.body?.decision === 'rejected'
            ? 'rejected'
            : null;
      const reviewNote = String(req.body?.reviewNote || '').trim();

      if (!decision) {
        res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
        return;
      }
      if (decision === 'rejected' && !reviewNote) {
        res.status(400).json({ error: 'Provide a note explaining why the profile update was declined.' });
        return;
      }

      let reviewedReq: ProfileChangeRequest | null = null;
      const orphanCandidateUrls: string[] = [];
      const nextReviewState = await updateDatabaseState((draft) => {
        draft.profileChangeRequests = Array.isArray(draft.profileChangeRequests)
          ? draft.profileChangeRequests
          : [];
        const targetReq = draft.profileChangeRequests.find((r) => r.id === id);
        if (!targetReq) return draft;
        if (targetReq.status !== 'pending') {
          throw new Error('ALREADY_REVIEWED');
        }

        const member = draft.users.find((u) => u.id === targetReq.userId);
        if (!member) {
          throw new Error('USER_NOT_FOUND');
        }

        const reviewedAt = new Date().toISOString();
        targetReq.status = decision;
        targetReq.reviewedBy = viewer.id;
        targetReq.reviewerName = viewer.name;
        targetReq.reviewedAt = reviewedAt;
        targetReq.reviewNote = reviewNote || undefined;

        if (decision === 'rejected') {
          orphanCandidateUrls.push(...collectProfileChangeMediaUrls(targetReq.requestedChanges));
        }

        if (decision === 'approved') {
          const prevMemberPhoto = member.photoUrl;
          const ch = targetReq.requestedChanges;
          if (ch.email && ch.email !== member.email.toLowerCase()) {
            const duplicate = draft.users.some(
              (u) => u.id !== member.id && u.email.toLowerCase() === ch.email
            );
            if (duplicate) {
              throw new Error('EMAIL_IN_USE');
            }
            member.email = ch.email;
            member.tokenVersion = (member.tokenVersion ?? 0) + 1;
          }
          if (ch.name) {
            member.name = ch.name;
          }
          if (ch.mobile) {
            member.phoneMasked = maskReference(ch.mobile);
          }
          if (ch.photoUrl) {
            member.photoUrl = ch.photoUrl;
          }

          let existingDetails: UserRegistrationDetails = {
            dateOfBirth: '',
            referenceMemberName: 'Amanah Administrator',
            mobile: ch.mobile || '',
            occupation: ch.occupation || '',
            companyOrganization: ch.companyOrganization || '',
            nid: '',
            presentAddress: ch.presentAddress || '',
            permanentAddress: ch.permanentAddress || '',
            photoUrl: member.photoUrl || '',
          };
          if (member.encryptedRegistrationDetails) {
            try {
              existingDetails = decryptSensitiveObject<UserRegistrationDetails>(
                member.encryptedRegistrationDetails
              );
            } catch {
              // ignore
            }
          }
          orphanCandidateUrls.push(
            ...collectRegistrationMediaUrls(existingDetails, prevMemberPhoto)
          );

          if (ch.photoUrl === '' && (ch.gender ?? existingDetails.gender) === 'female') {
            member.photoUrl = undefined;
          }

          if (!targetReq.previousValues) {
            targetReq.previousValues = extractPreviousProfileValues(
              targetReq.requestedChanges,
              member,
              existingDetails
            );
          }

          const nextMaritalStatus = ch.maritalStatus ?? existingDetails.maritalStatus;
          const nextSocial =
            ch.socialMedia !== undefined
              ? ch.socialMedia.whatsapp || ch.socialMedia.facebook || ch.socialMedia.linkedin
                ? ch.socialMedia
                : undefined
              : existingDetails.socialMedia;
          const nextBank =
            ch.primaryBankInfo !== undefined
              ? ch.primaryBankInfo.bankName ||
                ch.primaryBankInfo.branchName ||
                ch.primaryBankInfo.accountName ||
                ch.primaryBankInfo.accountNo
                ? ch.primaryBankInfo
                : undefined
              : existingDetails.primaryBankInfo;

          const nextDetails: UserRegistrationDetails = {
            ...existingDetails,
            nameBn: ch.nameBn !== undefined ? ch.nameBn || undefined : existingDetails.nameBn,
            fatherName:
              ch.fatherName !== undefined
                ? ch.fatherName || existingDetails.fatherName
                : existingDetails.fatherName,
            fatherNameBn:
              ch.fatherNameBn !== undefined
                ? ch.fatherNameBn || undefined
                : existingDetails.fatherNameBn,
            motherName:
              ch.motherName !== undefined
                ? ch.motherName || existingDetails.motherName
                : existingDetails.motherName,
            motherNameBn:
              ch.motherNameBn !== undefined
                ? ch.motherNameBn || undefined
                : existingDetails.motherNameBn,
            gender: ch.gender ?? existingDetails.gender,
            maritalStatus: nextMaritalStatus,
            spouseName:
              nextMaritalStatus === 'single'
                ? undefined
                : ch.spouseName !== undefined
                  ? ch.spouseName || undefined
                  : existingDetails.spouseName,
            spouseNameBn:
              nextMaritalStatus === 'single'
                ? undefined
                : ch.spouseNameBn !== undefined
                  ? ch.spouseNameBn || undefined
                  : existingDetails.spouseNameBn,
            dateOfBirth:
              ch.dateOfBirth !== undefined
                ? ch.dateOfBirth || existingDetails.dateOfBirth
                : existingDetails.dateOfBirth,
            referenceMemberName:
              ch.referenceMemberName !== undefined
                ? ch.referenceMemberName || existingDetails.referenceMemberName
                : existingDetails.referenceMemberName,
            secondaryEmail:
              ch.secondaryEmail !== undefined
                ? ch.secondaryEmail || undefined
                : existingDetails.secondaryEmail,
            mobile: ch.mobile ?? existingDetails.mobile,
            occupation: ch.occupation !== undefined ? ch.occupation : existingDetails.occupation,
            companyOrganization:
              ch.companyOrganization !== undefined
                ? ch.companyOrganization
                : existingDetails.companyOrganization,
            nid: ch.nid !== undefined ? ch.nid || existingDetails.nid : existingDetails.nid,
            presentAddress: ch.presentAddress ?? existingDetails.presentAddress,
            permanentAddress: ch.permanentAddress ?? existingDetails.permanentAddress,
            presentAddressDetails:
              ch.presentAddressDetails ?? existingDetails.presentAddressDetails,
            permanentAddressDetails:
              ch.permanentAddressDetails ?? existingDetails.permanentAddressDetails,
            socialMedia: nextSocial,
            primaryBankInfo: nextBank,
            photoUrl:
              ch.photoUrl !== undefined ? ch.photoUrl : existingDetails.photoUrl,
            nidFrontUrl:
              ch.nidFrontUrl !== undefined
                ? ch.nidFrontUrl || undefined
                : existingDetails.nidFrontUrl,
            nidBackUrl:
              ch.nidBackUrl !== undefined
                ? ch.nidBackUrl || undefined
                : existingDetails.nidBackUrl,
            signatureUrl:
              ch.signatureUrl !== undefined
                ? ch.signatureUrl || undefined
                : existingDetails.signatureUrl,
            nominees: ch.nominees !== undefined ? ch.nominees : existingDetails.nominees,
          };
          member.encryptedRegistrationDetails = encryptSensitiveObject(nextDetails);
        }

        reviewedReq = targetReq;

        queueEmailNotification(draft, {
          type: 'profile_update_reviewed',
          recipientEmail: member.email,
          recipientName: member.name,
          recipientUserId: member.id,
          subject:
            decision === 'approved'
              ? 'Member Credentials Update Approved'
              : 'Member Credentials Update Declined — Please Review Note',
          body:
            decision === 'approved'
              ? `As-Salamu Alaikum ${member.name}, your credential update request was approved by ${viewer.name}.`
              : `As-Salamu Alaikum ${member.name}, your credential update request was declined by ${viewer.name}. Note: ${reviewNote}`,
          relatedId: targetReq.id,
        });

        appendAuditLog(draft, {
          actor: viewer,
          action: decision === 'approved' ? 'PROFILE_CHANGE_APPROVED' : 'PROFILE_CHANGE_REJECTED',
          resourceType: 'auth',
          resourceId: targetReq.id,
          summary: `${viewer.name} ${decision} member credential update request for ${member.name} (${member.memberCode})`,
          payload: {
            requestId: targetReq.id,
            targetUserId: member.id,
            decision,
            reviewNote: reviewNote || undefined,
          },
        });
        return draft;
      });

      if (!reviewedReq) {
        res.status(404).json({ error: 'Profile update request not found.' });
        return;
      }

      if (orphanCandidateUrls.length > 0) {
        void cleanupOrphanedMediaAssets(
          orphanCandidateUrls.map((url) => ({ url })),
          nextReviewState
        );
      }

      broadcastRealtimeEvent('profile:updated', { requestId: id, decision });
      broadcastRealtimeEvent('members:updated', { userId: (reviewedReq as ProfileChangeRequest).userId });
      broadcastRealtimeEvent('notification:created', { type: 'profile_update_reviewed' });
      res.json({ request: reviewedReq });
    } catch (err) {
      if (err instanceof Error && err.message === 'ALREADY_REVIEWED') {
        res.status(409).json({ error: 'This profile update request has already been reviewed.' });
        return;
      }
      if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
        res.status(409).json({ error: 'Requested email address is already used by another user.' });
        return;
      }
      console.error('Review profile change request error:', err);
      res.status(500).json({ error: 'Failed to review profile change request.' });
    }
  }
);


}
