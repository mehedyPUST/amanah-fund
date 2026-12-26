import type { Router } from 'express';

import {
  QRCode,
  appendAuditLog,
  authRateLimiter,
  bcrypt,
  broadcastRealtimeEvent,
  buildDigitalAgreementRecord,
  buildOtpAuthUri,
  clearAuthCookie,
  containsBanglaScript,
  decryptSensitiveObject,
  encryptSensitiveObject,
  formatBdAddress,
  generateNextAmanahMemberId,
  generateTotpSecret,
  getMemberCommitteeAccess,
  isCanonicalMobileAlreadyRegistered,
  isSafeUploadedUrl,
  isSessionRole,
  isStrictGmailAddress,
  isValidBanglaName,
  isValidFourDigitPin,
  issueMemberActivationInState,
  loadDatabaseState,
  maskReference,
  normalizeBdMobile,
  normalizeEmail,
  normalizeSafeHttpUrl,
  queueEmailNotification,
  registerDeviceOnUser,
  requireAuth,
  resolveAvailableSessionRoles,
  revokeDeviceOnUser,
  revokeRequestSessions,
  roleSwitchRateLimiter,
  sanitizeUser,
  sanitizeUserWithSessionRoles,
  sendMemberActivationCodesEmail,
  sendRegistrationPendingAdminEmail,
  setAuthCookie,
  signActivationChallengeToken,
  signAuthToken,
  updateDatabaseState,
  userHasRole,
  validateAndNormalizeNominees,
  validateOptionalSecondaryEmail,
  validateStrongPassword,
  verifyRegisteredDevicePinLogin,
  verifyTotpCode,
  type AuthenticatedRequest,
  type MaritalStatus,
  type MemberGender,
  type MemberPrimaryBankInfo,
  type MemberSocialMedia,
  type RegisteredDeviceSummary,
  type StoredUser,
  type StructuredBdAddress,
  type UserRegistrationDetails,
} from '../shared.ts';


export function registerSignUpAndSessionRoutes(apiRouter: Router): void {
apiRouter.post('/auth/register', authRateLimiter, async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const nameBn = String(req.body?.nameBn || '').trim() || undefined;
    const email = normalizeEmail(req.body?.email);
    const rawSecondaryEmail = req.body?.secondaryEmail;
    const password = String(req.body?.password || '');
    const fatherName = String(req.body?.fatherName || '').trim();
    const fatherNameBn = String(req.body?.fatherNameBn || '').trim() || undefined;
    const motherName = String(req.body?.motherName || '').trim();
    const motherNameBn = String(req.body?.motherNameBn || '').trim() || undefined;
    const rawGender = String(req.body?.gender || '').trim().toLowerCase();
    const gender: MemberGender | '' =
      rawGender === 'male' || rawGender === 'female' || rawGender === 'other'
        ? rawGender
        : '';
    const rawMaritalStatus = String(req.body?.maritalStatus || '').trim().toLowerCase();
    const maritalStatus: MaritalStatus | '' =
      rawMaritalStatus === 'single' ||
      rawMaritalStatus === 'married' ||
      rawMaritalStatus === 'widowed' ||
      rawMaritalStatus === 'divorced'
        ? rawMaritalStatus
        : '';
    const rawSpouseName = String(req.body?.spouseName || '').trim();
    const spouseName = maritalStatus === 'single' ? undefined : rawSpouseName || undefined;
    const rawSpouseNameBn = String(req.body?.spouseNameBn || '').trim();
    const spouseNameBn = maritalStatus === 'single' ? undefined : rawSpouseNameBn || undefined;
    const dateOfBirth = String(req.body?.dateOfBirth || '').trim();
    const rawReferenceMemberName = String(req.body?.referenceMemberName || '').trim();
    const currentVaultSnapshot = await loadDatabaseState();
    const isFirstAccountBootstrap = currentVaultSnapshot.users.length === 0;
    let referenceMemberName =
      rawReferenceMemberName || (isFirstAccountBootstrap ? 'Founding Administrator (Self)' : '');
    const mobile = String(req.body?.mobile || '').trim();
    const occupation = String(req.body?.occupation || '').trim();
    const companyOrganization = String(req.body?.companyOrganization || '').trim();
    const nid = String(req.body?.nid || '').trim();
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
      const hasAny = Object.values(cleaned).some(Boolean);
      return hasAny ? cleaned : undefined;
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

    const presentAddressDetails = normalizeStructuredAddress(req.body?.presentAddressDetails);
    const permanentAddressDetails = normalizeStructuredAddress(req.body?.permanentAddressDetails);
    const presentAddress =
      String(req.body?.presentAddress || '').trim() ||
      (presentAddressDetails ? formatBdAddress(presentAddressDetails) : '');
    const permanentAddress =
      String(req.body?.permanentAddress || '').trim() ||
      (permanentAddressDetails ? formatBdAddress(permanentAddressDetails) : '');
    const socialMedia = normalizeSocialMedia(req.body?.socialMedia);
    const primaryBankInfo = normalizePrimaryBankInfo(req.body?.primaryBankInfo);
    const photoUrl = gender === 'female' ? '' : String(req.body?.photoUrl || '').trim();
    const nidFrontUrl = String(req.body?.nidFrontUrl || '').trim();
    const nidBackUrl = String(req.body?.nidBackUrl || '').trim();
    const signatureUrl = String(req.body?.signatureUrl || '').trim();
    const agreementPhotoUrl = String(req.body?.agreementPhotoUrl || '').trim();

    const passwordError = validateStrongPassword(password);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }

    if (
      !name ||
      !email ||
      !fatherName ||
      !motherName ||
      !gender ||
      !maritalStatus ||
      !dateOfBirth ||
      (!isFirstAccountBootstrap && !referenceMemberName) ||
      !mobile ||
      !occupation ||
      !companyOrganization ||
      !nid ||
      !presentAddress ||
      !permanentAddress ||
      (gender !== 'female' && !photoUrl)
    ) {
      res.status(400).json({
        error:
          'All required registration fields (including photo unless female, father/mother name, gender, marital status, NID, DOB, reference member, mobile, occupation, organization, and addresses) must be completed.',
      });
      return;
    }

    if (
      !primaryBankInfo ||
      !primaryBankInfo.bankName ||
      !primaryBankInfo.branchName ||
      !primaryBankInfo.accountName ||
      !primaryBankInfo.accountNo
    ) {
      res.status(400).json({
        error:
          'Primary Transaction Bank Info (Bank Name, Branch Name, Account Name, and Account No) is required.',
      });
      return;
    }

    if (!isStrictGmailAddress(email)) {
      res.status(400).json({
        error:
          'Primary Email must be a valid @gmail.com address. Use Secondary Email (Optional) for other email providers.',
      });
      return;
    }

    const secondaryEmailCheck = validateOptionalSecondaryEmail(rawSecondaryEmail, email);
    if (!secondaryEmailCheck.valid) {
      res.status(400).json({
        error:
          secondaryEmailCheck.reason === 'bangla'
            ? 'Secondary Email must be entered in English only.'
            : secondaryEmailCheck.reason === 'same_as_primary'
              ? 'Secondary Email must be different from your Primary Gmail address.'
              : 'Please provide a valid Secondary Email address.',
      });
      return;
    }
    const secondaryEmail = secondaryEmailCheck.normalized;

    if (!nidFrontUrl || !nidBackUrl) {
      res.status(400).json({
        error: 'Both front and back scans of your National ID (NID) (max 2 MB each) are required.',
      });
      return;
    }
    if (!isSafeUploadedUrl(nidFrontUrl) || !isSafeUploadedUrl(nidBackUrl)) {
      res.status(400).json({
        error: 'Invalid National ID (NID) document attachment URL.',
      });
      return;
    }
    if (
      (photoUrl && !isSafeUploadedUrl(photoUrl)) ||
      (signatureUrl && !isSafeUploadedUrl(signatureUrl)) ||
      (agreementPhotoUrl && !isSafeUploadedUrl(agreementPhotoUrl))
    ) {
      res.status(400).json({
        error: 'Invalid uploaded KYC document or portrait URL.',
      });
      return;
    }

    if (maritalStatus === 'married' && !spouseName) {
      res.status(400).json({
        error: 'Spouse name is required when marital status is Married.',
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
      { label: 'Bank Name', value: primaryBankInfo.bankName },
      { label: 'Branch Name', value: primaryBankInfo.branchName },
      { label: 'Account Name', value: primaryBankInfo.accountName },
      { label: 'Account No', value: primaryBankInfo.accountNo },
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

    const nomineeValidation = validateAndNormalizeNominees(req.body?.nominees, {
      requireIdentityDocs: true,
      maxCount: 1,
    });
    if ('error' in nomineeValidation) {
      res.status(400).json({ error: nomineeValidation.error });
      return;
    }

    const normalizedSubmittedMobile = normalizeBdMobile(mobile);
    if (!normalizedSubmittedMobile) {
      res.status(400).json({
        error: 'Mobile number must be a valid 11-digit number starting with 01 (e.g. 01751479474).',
      });
      return;
    }
    const canonicalMobile = normalizedSubmittedMobile;

    const registrationDetails: UserRegistrationDetails = {
      nameBn,
      fatherName,
      fatherNameBn,
      motherName,
      motherNameBn,
      gender,
      maritalStatus,
      spouseName,
      spouseNameBn,
      dateOfBirth,
      referenceMemberName,
      ...(secondaryEmail ? { secondaryEmail } : {}),
      mobile: canonicalMobile,
      occupation,
      companyOrganization,
      nid,
      presentAddress,
      permanentAddress,
      presentAddressDetails,
      permanentAddressDetails,
      socialMedia,
      primaryBankInfo,
      photoUrl,
      nidFrontUrl,
      nidBackUrl,
      signatureUrl: signatureUrl || undefined,
      agreementPhotoUrl: agreementPhotoUrl || undefined,
      nominees: nomineeValidation.nominees,
    };

    const passwordHash = bcrypt.hashSync(password, 10);
    const authProvider: StoredUser['authProvider'] = 'password';
    let createdUser!: StoredUser;
    let sanitized!: ReturnType<typeof sanitizeUser>;

    let adminEmailsForAlert: string[] = [];
    let fundNameForAlert = 'Amanah Cooperative Treasury';
    let savedDigitalAgreement: UserRegistrationDetails['digitalAgreement'];
    let autoIssuedInfo: {
      otp: string;
      memberCode: string;
      issuedAt: string;
      email: string;
      name: string;
    } | null = null;

    let matchedPreApprovedPhoneId: string | null = null;
    let nextRegisterState = await updateDatabaseState((draft) => {
      if (draft.users.some((u) => u.email.toLowerCase() === email)) {
        throw new Error('EMAIL_IN_USE');
      }
      if (isCanonicalMobileAlreadyRegistered(draft.users, draft.preApprovedPhones, canonicalMobile)) {
        throw new Error('MOBILE_ALREADY_REGISTERED');
      }

      // First account on an empty cooperative becomes the bootstrap administrator.
      const isBootstrapAdmin = draft.users.length === 0;
      if (!isBootstrapAdmin && !rawReferenceMemberName) {
        throw new Error('REFERENCE_REQUIRED');
      }
      referenceMemberName =
        rawReferenceMemberName || (isBootstrapAdmin ? 'Founding Administrator (Self)' : '');
      registrationDetails.referenceMemberName = referenceMemberName;
      const matchedPreApproved = !isBootstrapAdmin
        ? (draft.preApprovedPhones || []).find(
            (entry) => normalizeBdMobile(entry.phone) === canonicalMobile
          )
        : undefined;
      const isPreApprovedPhone = Boolean(matchedPreApproved);
      fundNameForAlert = draft.fundConfig.fundName;
      const joinedAtIso = new Date().toISOString();

      savedDigitalAgreement = buildDigitalAgreementRecord({
        applicantName: name,
        email,
        fundName: fundNameForAlert,
        registrationDetails,
        signedAt: joinedAtIso,
        activatedAt: isBootstrapAdmin ? joinedAtIso : undefined,
      });
      registrationDetails.digitalAgreement = savedDigitalAgreement;

      createdUser = {
        id: `usr-${isBootstrapAdmin ? 'adm' : 'mem'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        email,
        passwordHash,
        authProvider,
        role: isBootstrapAdmin ? 'admin' : 'member',
        roles: [isBootstrapAdmin ? 'admin' : 'member'],
        memberCode: generateNextAmanahMemberId(draft.users),
        status: isBootstrapAdmin ? 'active' : 'pending_approval',
        joinedAt: joinedAtIso,
        phoneMasked: maskReference(canonicalMobile),
        ...(isBootstrapAdmin ? {} : { createdByAdmin: false }),
        ...(photoUrl ? { photoUrl } : {}),
        encryptedRegistrationDetails: encryptSensitiveObject(registrationDetails),
      };

      sanitized = sanitizeUser(createdUser);
      draft.users.push(createdUser);

      if (isPreApprovedPhone && matchedPreApproved) {
        const autoActor = {
          id: 'system-preapproved-registry',
          name: 'Pre-Approved Number Registry',
          email: 'system@amanah.coop',
          role: 'admin' as const,
          memberCode: 'SYSTEM',
          status: 'active' as const,
          joinedAt: joinedAtIso,
        };
        const issued = issueMemberActivationInState(draft, {
          targetUserId: createdUser.id,
          admin: autoActor,
          nowIso: joinedAtIso,
          preApprovedAuto: true,
        });
        matchedPreApproved.joinedUserId = createdUser.id;
        matchedPreApproved.joinedMemberName = createdUser.name;
        matchedPreApproved.joinedMemberCode = issued.memberCode;
        matchedPreApproved.joinedAt = joinedAtIso;
        matchedPreApprovedPhoneId = matchedPreApproved.id;
        autoIssuedInfo = {
          otp: issued.otp,
          memberCode: issued.memberCode,
          issuedAt: issued.issuedAt,
          email: createdUser.email,
          name: createdUser.name,
        };
        sanitized = sanitizeUser(createdUser);
      } else if (!isBootstrapAdmin) {
        const activeAdmins = draft.users.filter(
          (u) => userHasRole(u, 'admin') && u.status === 'active'
        );
        adminEmailsForAlert = activeAdmins.map((a) => a.email).filter(Boolean);
        activeAdmins.forEach((admin) => {
          queueEmailNotification(draft, {
            type: 'signup_pending_admin',
            recipientEmail: admin.email,
            recipientName: admin.name,
            recipientUserId: admin.id,
            subject: `New Member Signup Pending Approval: ${name} (${createdUser.memberCode})`,
            body: `${name} (${email}${secondaryEmail ? `, Secondary Email: ${secondaryEmail}` : ''}, Mobile: ${canonicalMobile}, Ref: ${referenceMemberName}) submitted a cooperative membership application (${createdUser.memberCode}). Inspect their registration details and approve in Admin & Reports before they can sign in.`,
            relatedId: createdUser.id,
          });
        });

        appendAuditLog(draft, {
          actor: sanitized,
          action: 'MEMBER_SIGNUP_REQUESTED',
          resourceType: 'auth',
          resourceId: createdUser.id,
          summary: `New registration from ${name} (${createdUser.memberCode}) queued for administrator approval`,
          payload: {
            email: createdUser.email,
            memberCode: createdUser.memberCode,
            referenceMemberName,
            authProvider,
            status: createdUser.status,
            role: createdUser.role,
            bootstrap: false,
          },
        });
      }

      if (isBootstrapAdmin) {
        appendAuditLog(draft, {
          actor: sanitized,
          action: 'BOOTSTRAP_ADMIN_CREATED',
          resourceType: 'auth',
          resourceId: createdUser.id,
          summary: `Bootstrap administrator ${name} (${createdUser.memberCode}) created — empty cooperative initialized`,
          payload: {
            email: createdUser.email,
            memberCode: createdUser.memberCode,
            referenceMemberName,
            authProvider,
            status: createdUser.status,
            role: createdUser.role,
            bootstrap: true,
          },
        });
      }
      return draft;
    });

    let autoEmailSent = false;
    let autoEmailReason: string | undefined;
    if (autoIssuedInfo) {
      const issuedMeta: {
        otp: string;
        memberCode: string;
        issuedAt: string;
        email: string;
        name: string;
      } = autoIssuedInfo;
      try {
        const emailRes = await Promise.race([
          sendMemberActivationCodesEmail({
            to: issuedMeta.email,
            memberName: issuedMeta.name,
            memberCode: issuedMeta.memberCode,
            otp: issuedMeta.otp,
            adminName: 'Pre-Approved Number Registry',
            fundName: nextRegisterState.fundConfig?.fundName || fundNameForAlert,
            templateOverrides: nextRegisterState.fundConfig?.emailTemplates,
          }),
          new Promise<{ sent: false; reason: string }>((resolve) =>
            setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
          ),
        ]);
        autoEmailSent = emailRes.sent;
        autoEmailReason = emailRes.reason;
      } catch (emailErr) {
        autoEmailSent = false;
        autoEmailReason = emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
        console.warn('[EmailService] Pre-approved auto activation email failed safely:', autoEmailReason);
      }

      nextRegisterState = await updateDatabaseState((draft) => {
        const target = draft.users.find((u) => u.id === createdUser.id);
        if (target?.activationMeta) {
          target.activationMeta.emailSent = autoEmailSent;
          target.activationMeta.emailSentAt = autoEmailSent ? new Date().toISOString() : undefined;
          target.activationMeta.emailError = autoEmailSent ? undefined : autoEmailReason;
        }
        return draft;
      });
    } else if (createdUser.status === 'pending_approval' && adminEmailsForAlert.length > 0) {
      void sendRegistrationPendingAdminEmail({
        adminEmails: adminEmailsForAlert,
        applicantName: createdUser.name,
        applicantCode: createdUser.memberCode,
        applicantEmail: createdUser.email,
        mobile: canonicalMobile,
        referenceMemberName,
        fundName: nextRegisterState.fundConfig?.fundName || fundNameForAlert,
        templateOverrides: nextRegisterState.fundConfig?.emailTemplates,
      }).catch((err) => {
        console.warn('[EmailService] Admin registration alert dispatch failed:', err);
      });
    }

    broadcastRealtimeEvent('members:updated', { userId: createdUser.id });
    if (matchedPreApprovedPhoneId) {
      broadcastRealtimeEvent('preapproved-phones:updated', {
        id: matchedPreApprovedPhoneId,
        joinedUserId: createdUser.id,
      });
    }
    if (createdUser.status === 'pending_approval') {
      broadcastRealtimeEvent('notification:created', { type: 'signup_pending_admin' });
    } else if (autoIssuedInfo) {
      broadcastRealtimeEvent('notification:created', { type: 'signup_activation_issued' });
    }
    broadcastRealtimeEvent('audit:updated', {
      action:
        createdUser.role === 'admin'
          ? 'BOOTSTRAP_ADMIN_CREATED'
          : autoIssuedInfo
            ? 'MEMBER_ACTIVATION_AUTO_ISSUED_PREAPPROVED_PHONE'
            : 'MEMBER_SIGNUP_REQUESTED',
      resourceType: 'auth',
      resourceId: createdUser.id,
    });

    const isBootstrapAdmin = createdUser.role === 'admin' && createdUser.status === 'active';
    let sessionToken: string | undefined;
    if (isBootstrapAdmin) {
      sessionToken = signAuthToken(createdUser);
      setAuthCookie(req, res, sessionToken);
    }

    const issuedForResponse = autoIssuedInfo as
      | { otp: string; memberCode: string; issuedAt: string; email: string; name: string }
      | null;
    const activationToken = issuedForResponse
      ? signActivationChallengeToken(createdUser)
      : undefined;
    const resolvedFundName = nextRegisterState.fundConfig?.fundName || fundNameForAlert;

    res.status(201).json({
      pendingApproval: createdUser.status === 'pending_approval',
      pendingActivation: createdUser.status === 'pending_activation',
      preApprovedPhone: Boolean(issuedForResponse),
      ...(issuedForResponse
        ? {
            emailSent: autoEmailSent,
            emailReason: autoEmailReason,
            activationToken,
            fundName: resolvedFundName,
          }
        : {}),
      bootstrapAdmin: isBootstrapAdmin,
      user: sanitized,
      digitalAgreement: savedDigitalAgreement,
      ...(sessionToken ? { sessionToken } : {}),
      message: isBootstrapAdmin
        ? 'You are the first member of this cooperative. Your account is the bootstrap administrator and is active immediately.'
        : issuedForResponse
          ? autoEmailSent
            ? `Your mobile number is listed in our pre-approved database! No manual admin approval was needed — your official Member ID (${issuedForResponse.memberCode}) and 6-digit Activation OTP have been sent to ${issuedForResponse.email}. Enter them now to activate immediately, or sign in later to activate.`
            : `Your mobile number is listed in our pre-approved database! No manual admin approval was needed — your official Member ID (${issuedForResponse.memberCode}) and 6-digit Activation OTP have been generated (awaiting activation), though email delivery could not complete right now${autoEmailReason ? ` (${autoEmailReason})` : ''}.`
          : 'Membership application & Digital Agreement saved. After administrator review, your official Member ID and unique 6-digit Activation OTP will be sent to your email so you can sign in and complete activation.',
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    if (err instanceof Error && err.message === 'MOBILE_ALREADY_REGISTERED') {
      res.status(409).json({
        error:
          'This mobile number is already registered with an existing member. Duplicate joining with the same mobile number is not permitted.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'REFERENCE_REQUIRED') {
      res.status(400).json({ error: 'A reference cooperative member name is required.' });
      return;
    }
    if (err instanceof Error && err.message === 'SELF_REG_MEMBER_CODE_EXHAUSTED') {
      res.status(409).json({
        error:
          'All self-registration Member IDs (AC001–AC025) are currently allocated. Contact a cooperative administrator.',
      });
      return;
    }
    console.error('Register error:', err);
    res.status(500).json({ error: 'Registration failed.' });
  }
});

apiRouter.post('/auth/logout', async (req, res) => {
  try {
    const bodyToken =
      typeof req.body?.sessionToken === 'string' ? req.body.sessionToken.trim() : '';
    await revokeRequestSessions(req, bodyToken ? [bodyToken] : []);
  } catch (err) {
    console.warn('[Auth] Failed to persist revoked session token during logout:', err);
  }
  clearAuthCookie(req, res);
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  try {
    const state = await loadDatabaseState();
    const dbUser = state.users.find((u) => u.id === req.authUser!.id && u.status === 'active');
    if (dbUser) {
      const enriched = sanitizeUserWithSessionRoles(state, dbUser, {
        activeBaseRole: req.authUser!.role,
        activeSessionRole: req.authUser!.activeSessionRole,
        sessionRoleLocked: req.authUser!.sessionRoleLocked,
      });
      res.json({ user: enriched });
      return;
    }
  } catch {
    // Fallback to verified session user if vault lookup fails
  }
  res.json({ user: req.authUser });
});

apiRouter.post(
  '/auth/switch-role',
  requireAuth,
  roleSwitchRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const requestedRole = req.body?.role;
      if (!isSessionRole(requestedRole)) {
        res.status(400).json({
          error:
            'Select a valid cooperative role (admin, shura_member, accounts_committee, bank_holder, or member).',
        });
        return;
      }

      const state = await loadDatabaseState();
      const dbUser = state.users.find((u) => u.id === viewer.id && u.status === 'active');
      if (!dbUser) {
        res.status(401).json({ error: 'Account is inactive or not found.' });
        return;
      }

      const rawAccess = getMemberCommitteeAccess(state, dbUser.id);
      const availableSessionRoles = resolveAvailableSessionRoles(dbUser, rawAccess);
      if (!availableSessionRoles.includes(requestedRole)) {
        res.status(403).json({
          error: `Your account does not hold the "${requestedRole}" role.`,
        });
        return;
      }

      const sanitized = sanitizeUserWithSessionRoles(state, dbUser, {
        activeSessionRole: requestedRole,
        sessionRoleLocked: false,
      });
      const activeToken = signAuthToken(dbUser, sanitized.role);
      setAuthCookie(req, res, activeToken);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.json({ user: sanitized, sessionToken: activeToken });
      return;
    } catch (err) {
      console.error('Switch session role error:', err);
      res.status(500).json({ error: 'Failed to switch session role.' });
    }
  }
);

apiRouter.post('/auth/2fa/setup', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const secret = generateTotpSecret(20);
    const otpAuthUri = buildOtpAuthUri({
      secret,
      accountEmail: viewer.email,
      issuer: 'Amanah',
    });
    const qrDataUrl = await QRCode.toDataURL(otpAuthUri, { width: 220, margin: 1 });

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user) {
        throw new Error('USER_NOT_FOUND');
      }
      if (user.totpEnabled && user.encryptedTotpSecret) {
        throw new Error('TWO_FACTOR_ALREADY_ENABLED');
      }
      user.encryptedTotpSecret = encryptSensitiveObject({ secret });
      user.totpEnabled = false;
      return draft;
    });

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({ secret, otpAuthUri, qrDataUrl });
  } catch (err) {
    if (err instanceof Error && err.message === 'TWO_FACTOR_ALREADY_ENABLED') {
      res.status(409).json({
        error:
          'Two-factor authentication is already active. Disable your current 2FA using your authenticator code before setting up a new secret.',
      });
      return;
    }
    console.error('2FA setup error:', err);
    res.status(500).json({ error: 'Failed to initialize two-factor authentication.' });
  }
});

apiRouter.post('/auth/2fa/enable', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const code = String(req.body?.code || '').trim();
    if (!code) {
      res.status(400).json({ error: 'Enter the 6-digit authenticator verification code.' });
      return;
    }

    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;
    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user || !user.encryptedTotpSecret) {
        throw new Error('NO_SETUP');
      }
      const { secret } = decryptSensitiveObject<{ secret: string }>(user.encryptedTotpSecret);
      if (!verifyTotpCode(secret, code)) {
        throw new Error('INVALID_CODE');
      }
      user.totpEnabled = true;
      updatedUser = sanitizeUserWithSessionRoles(draft, user, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'TOTP_2FA_ENABLED',
        resourceType: 'auth',
        resourceId: viewer.id,
        summary: `${viewer.name} enabled TOTP two-factor step-up protection`,
        payload: { userId: viewer.id },
      });
      return draft;
    });

    broadcastRealtimeEvent('audit:updated', {
      action: 'TOTP_2FA_ENABLED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({ user: updatedUser });
  } catch (err) {
    if (err instanceof Error && err.message === 'NO_SETUP') {
      res.status(400).json({ error: 'Run 2FA setup first before verifying a code.' });
      return;
    }
    if (err instanceof Error && err.message === 'INVALID_CODE') {
      res.status(400).json({ error: 'Invalid 6-digit verification code. Check device clock and try again.' });
      return;
    }
    console.error('2FA enable error:', err);
    res.status(500).json({ error: 'Failed to enable two-factor authentication.' });
  }
});

apiRouter.post('/auth/2fa/disable', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const code = String(req.body?.code || '').trim();
    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user) return draft;
      if (user.totpEnabled && user.encryptedTotpSecret) {
        const { secret } = decryptSensitiveObject<{ secret: string }>(user.encryptedTotpSecret);
        if (!verifyTotpCode(secret, code)) {
          throw new Error('INVALID_CODE');
        }
      }
      user.totpEnabled = false;
      user.encryptedTotpSecret = undefined;
      updatedUser = sanitizeUserWithSessionRoles(draft, user, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'TOTP_2FA_DISABLED',
        resourceType: 'auth',
        resourceId: viewer.id,
        summary: `${viewer.name} disabled TOTP two-factor protection`,
        payload: { userId: viewer.id },
      });
      return draft;
    });

    broadcastRealtimeEvent('audit:updated', {
      action: 'TOTP_2FA_DISABLED',
      resourceType: 'auth',
      resourceId: viewer.id,
    });
    res.json({ user: updatedUser });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_CODE') {
      res.status(403).json({ error: 'Valid current 6-digit 2FA code required to disable 2FA.' });
      return;
    }
    console.error('2FA disable error:', err);
    res.status(500).json({ error: 'Failed to disable two-factor authentication.' });
  }
});

apiRouter.post(
  '/auth/devices/register',
  requireAuth,
  authRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    try {
      const viewer = req.authUser!;
      const pin = String(req.body?.pin || '').trim();
      const deviceName = String(req.body?.deviceName || '').trim();
      const existingDeviceId = req.body?.existingDeviceId
        ? String(req.body.existingDeviceId).trim()
        : undefined;

      if (!isValidFourDigitPin(pin)) {
        res.status(400).json({ error: 'PIN must be exactly 4 numeric digits (e.g. 1234).' });
        return;
      }

      let registeredDevice: RegisteredDeviceSummary | null = null;
      let issuedSecret = '';
      let isUpdate = false;
      let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

      await updateDatabaseState((draft) => {
        const user = draft.users.find((u) => u.id === viewer.id);
        if (!user || user.status !== 'active') {
          throw new Error('USER_NOT_ACTIVE');
        }
        const result = registerDeviceOnUser(user, { pin, deviceName, existingDeviceId });
        registeredDevice = result.device;
        issuedSecret = result.deviceSecret;
        isUpdate = result.isUpdate;
        updatedUser = sanitizeUserWithSessionRoles(draft, user, {
          activeBaseRole: viewer.role,
          activeSessionRole: viewer.activeSessionRole,
          sessionRoleLocked: viewer.sessionRoleLocked,
        });

        appendAuditLog(draft, {
          actor: updatedUser,
          action: isUpdate ? 'MOBILE_DEVICE_PIN_UPDATED' : 'MOBILE_DEVICE_REGISTERED',
          resourceType: 'auth',
          resourceId: result.device.deviceId,
          summary: `${viewer.name} (${viewer.memberCode}) ${
            isUpdate ? 'updated 4-digit PIN for' : 'registered'
          } mobile device "${result.device.deviceName}"`,
          payload: {
            deviceId: result.device.deviceId,
            deviceName: result.device.deviceName,
            isUpdate,
          },
        });
        return draft;
      });

      broadcastRealtimeEvent('audit:updated', {
        action: isUpdate ? 'MOBILE_DEVICE_PIN_UPDATED' : 'MOBILE_DEVICE_REGISTERED',
        resourceType: 'auth',
        resourceId: registeredDevice!.deviceId,
      });

      res.json({
        device: registeredDevice,
        deviceSecret: issuedSecret,
        user: updatedUser,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'INVALID_PIN_FORMAT') {
        res.status(400).json({ error: 'PIN must be exactly 4 numeric digits.' });
        return;
      }
      if (err instanceof Error && err.message === 'USER_NOT_ACTIVE') {
        res.status(403).json({ error: 'Only active members can register mobile devices.' });
        return;
      }
      console.error('Register mobile device error:', err);
      res.status(500).json({ error: 'Failed to register mobile device.' });
    }
  }
);

apiRouter.delete('/auth/devices/:deviceId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const viewer = req.authUser!;
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      res.status(400).json({ error: 'Device ID is required.' });
      return;
    }

    let removedName = '';
    let updatedUser: ReturnType<typeof sanitizeUser> | null = null;

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === viewer.id);
      if (!user) return draft;
      const removed = revokeDeviceOnUser(user, deviceId);
      if (!removed) {
        throw new Error('DEVICE_NOT_FOUND');
      }
      removedName = removed.deviceName;
      updatedUser = sanitizeUserWithSessionRoles(draft, user, {
        activeBaseRole: viewer.role,
        activeSessionRole: viewer.activeSessionRole,
        sessionRoleLocked: viewer.sessionRoleLocked,
      });
      appendAuditLog(draft, {
        actor: updatedUser,
        action: 'MOBILE_DEVICE_REVOKED',
        resourceType: 'auth',
        resourceId: deviceId,
        summary: `${viewer.name} (${viewer.memberCode}) removed registered mobile device "${removedName}"`,
        payload: { deviceId, deviceName: removedName },
      });
      return draft;
    });

    broadcastRealtimeEvent('audit:updated', {
      action: 'MOBILE_DEVICE_REVOKED',
      resourceType: 'auth',
      resourceId: deviceId,
    });
    res.json({ ok: true, user: updatedUser });
  } catch (err) {
    if (err instanceof Error && err.message === 'DEVICE_NOT_FOUND') {
      res.status(404).json({ error: 'Registered mobile device not found.' });
      return;
    }
    console.error('Revoke mobile device error:', err);
    res.status(500).json({ error: 'Failed to remove registered mobile device.' });
  }
});

apiRouter.post('/auth/pin-login', authRateLimiter, async (req, res) => {
  try {
    const userId = String(req.body?.userId || '').trim();
    const deviceId = String(req.body?.deviceId || '').trim();
    const deviceSecret = String(req.body?.deviceSecret || '').trim();
    const pin = String(req.body?.pin || '').trim();

    if (!userId || !deviceId || !deviceSecret) {
      res.status(400).json({
        code: 'DEVICE_NOT_REGISTERED',
        error: 'Registered mobile device credentials are required.',
      });
      return;
    }
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({
        code: 'INVALID_PIN_FORMAT',
        error: 'Enter a valid 4-digit numeric PIN.',
      });
      return;
    }

    let failureResult: {
      status: number;
      code: string;
      message: string;
      remainingAttempts?: number;
      lockedMinutes?: number;
    } | null = null;
    let sanitized: ReturnType<typeof sanitizeUser> | null = null;
    let signedToken = '';
    let matchedDeviceName = '';

    await updateDatabaseState((draft) => {
      const user = draft.users.find((u) => u.id === userId);
      const verification = verifyRegisteredDevicePinLogin(user, { deviceId, deviceSecret, pin });
      if ('code' in verification) {
        const status =
          verification.code === 'ACCOUNT_PENDING' || verification.code === 'ACCOUNT_SUSPENDED'
            ? 403
            : verification.code === 'PIN_LOCKED'
              ? 429
              : 401;
        failureResult = {
          status,
          code: verification.code,
          message: verification.message,
          remainingAttempts: verification.remainingAttempts,
          lockedMinutes: verification.lockedMinutes,
        };
        return draft;
      }

      const verifiedUser = user!;
      if (verifiedUser.mustChangePassword) {
        failureResult = {
          status: 403,
          code: 'PASSWORD_CHANGE_REQUIRED',
          message:
            'Your password was reset by an administrator. Please sign in with your email and temporary password to set a new personal password.',
        };
        return draft;
      }
      matchedDeviceName = verification.device.deviceName;
      sanitized = sanitizeUserWithSessionRoles(draft, verifiedUser);
      signedToken = signAuthToken(verifiedUser, sanitized.role);

      appendAuditLog(draft, {
        actor: sanitized,
        action: 'AUTH_PIN_LOGIN',
        resourceType: 'auth',
        resourceId: sanitized.id,
        summary: `${sanitized.name} (${sanitized.role}) signed in via 4-digit PIN on "${matchedDeviceName}"`,
        payload: {
          email: sanitized.email,
          role: sanitized.role,
          deviceId,
          deviceName: matchedDeviceName,
        },
      });
      return draft;
    });

    if (failureResult) {
      const fail = failureResult as {
        status: number;
        code: string;
        message: string;
        remainingAttempts?: number;
        lockedMinutes?: number;
      };
      res.status(fail.status).json({
        error: fail.message,
        code: fail.code,
        remainingAttempts: fail.remainingAttempts,
        lockedMinutes: fail.lockedMinutes,
      });
      return;
    }

    setAuthCookie(req, res, signedToken);
    broadcastRealtimeEvent('audit:updated', {
      action: 'AUTH_PIN_LOGIN',
      resourceType: 'auth',
      resourceId: sanitized!.id,
    });
    res.json({ user: sanitized, sessionToken: signedToken });
  } catch (err) {
    console.error('PIN login error:', err);
    res.status(500).json({ error: 'PIN authentication failed.' });
  }
});

}
