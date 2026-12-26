import type { Router } from 'express';
import {
  adminDeleteOtpRequestLimiter,
  adminDeleteVerifyLimiter,
  adminPasswordResetLimiter,
  appendAuditLog,
  assertStepUpTotp,
  bcrypt,
  broadcastRealtimeEvent,
  buildMemberSummaries,
  crypto,
  decryptSensitiveObject,
  encryptSensitiveObject,
  generateNextAdminCreatedMemberId,
  generateNextAdminOnlyMemberId,
  getMemberCommitteeAccess,
  isAdminOnlyMemberCode,
  isAdminOnlyUser,
  isSmtpConfigured,
  isUserRole,
  isValidEmailSyntax,
  loadDatabaseState,
  maskReference,
  normalizeEmail,
  normalizeMemberIdInput,
  normalizeUserRoles,
  queueEmailNotification,
  requireAuth,
  requireGovernanceAccess,
  requireRole,
  resolveAvailableSessionRoles,
  sanitizeRoleArray,
  sendAdminDeleteMemberOtpEmail,
  sendMemberCodeUpdatedEmail,
  sendRegistrationApprovedEmail,
  sendTempPasswordEmail,
  setAuthCookie,
  signAuthToken,
  updateDatabaseState,
  validateOptionalSecondaryEmail,
  type AuthenticatedRequest,
  type EmailTemplateCollection,
  type StoredUser,
  type UserRegistrationDetails,
  type UserRole,
  type UserStatus,
} from '../shared.ts';
import {
  collectRegistrationMediaUrls,
  collectProfileChangeMediaUrls,
  cleanupOrphanedMediaAssets,
} from '../mediaHelpers.ts';


export function registerMemberLifecycleRoutes(apiRouter: Router): void {
  apiRouter.get(
    '/admin/members',
    requireAuth,
    requireGovernanceAccess,
    async (req: AuthenticatedRequest, res) => {
      try {
        const state = await loadDatabaseState();
        const includeDetails = req.authUser?.role === 'admin';
        res.json({ members: buildMemberSummaries(state, includeDetails) });
      } catch (err) {
        console.error('Members error:', err);
        res.status(500).json({ error: 'Failed to load members.' });
      }
    }
  );

  apiRouter.post(
    '/admin/members',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const name = String(req.body?.name || '').trim();
        const email = normalizeEmail(req.body?.email);
        const hasSecondaryEmail = req.body?.secondaryEmail !== undefined;
        const rawSecondaryEmail = req.body?.secondaryEmail;
        const password = String(req.body?.password || '');
        const hasRolesArray = req.body?.roles !== undefined;
        const requestedRoles = sanitizeRoleArray(req.body?.roles);
        if (hasRolesArray && requestedRoles.length === 0) {
          res.status(400).json({ error: 'Select at least one cooperative role for this user.' });
          return;
        }
        const fallbackRole = (isUserRole(req.body?.role) ? req.body.role : 'member') as UserRole;
        const assignedRoles =
          requestedRoles.length > 0 ? requestedRoles : normalizeUserRoles(fallbackRole);
        const role = assignedRoles.includes(fallbackRole) ? fallbackRole : assignedRoles[0];
        const status = (
          ['active', 'pending_approval', 'pending_activation', 'suspended'].includes(
            String(req.body?.status)
          )
            ? req.body.status
            : 'active'
        ) as UserStatus;

        const mobile = String(req.body?.mobile || '').trim();
        const occupation = String(req.body?.occupation || '').trim();
        const companyOrganization = String(req.body?.companyOrganization || '').trim();
        const presentAddress = String(req.body?.presentAddress || '').trim();
        const permanentAddress = String(req.body?.permanentAddress || '').trim();
        const nid = String(req.body?.nid || '').trim();
        const dateOfBirth = String(req.body?.dateOfBirth || '').trim();

        if (!name || name.length < 2) {
          res.status(400).json({ error: 'Full name is required (at least 2 characters).' });
          return;
        }
        if (!isValidEmailSyntax(email)) {
          res.status(400).json({ error: 'A valid email address is required.' });
          return;
        }
        const secondaryCheck = validateOptionalSecondaryEmail(rawSecondaryEmail, email);
        if (hasSecondaryEmail && !secondaryCheck.valid) {
          res.status(400).json({
            error:
              secondaryCheck.reason === 'same_as_primary'
                ? 'Secondary Email must be different from Primary Email.'
                : 'Please provide a valid Secondary Email address.',
          });
          return;
        }
        const secondaryEmail = secondaryCheck.normalized;
        if (password.length < 6) {
          res.status(400).json({ error: 'Password must be at least 6 characters.' });
          return;
        }

        const hasDetails = Boolean(
          secondaryEmail || mobile || occupation || companyOrganization || presentAddress || permanentAddress || nid || dateOfBirth
        );
        const regDetails: UserRegistrationDetails | undefined = hasDetails
          ? {
            dateOfBirth: dateOfBirth || '',
            referenceMemberName: viewer.name,
            ...(secondaryEmail ? { secondaryEmail } : {}),
            mobile: mobile || '',
            occupation: occupation || '',
            companyOrganization: companyOrganization || '',
            nid: nid || '',
            presentAddress: presentAddress || '',
            permanentAddress: permanentAddress || '',
            photoUrl: '',
          }
          : undefined;

        const passwordHash = bcrypt.hashSync(password, 10);
        let newUser!: StoredUser;

        const nextState = await updateDatabaseState((draft) => {
          if (draft.users.some((u) => u.email.toLowerCase() === email)) {
            throw new Error('EMAIL_IN_USE');
          }

          const createsAdminOnly = isAdminOnlyUser({ role, roles: assignedRoles });
          const generatedCode = createsAdminOnly
            ? generateNextAdminOnlyMemberId(draft.users)
            : generateNextAdminCreatedMemberId(draft.users);

          newUser = {
            id: `usr-${role === 'admin' ? 'adm' : 'mem'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name,
            email,
            passwordHash,
            role,
            roles: assignedRoles,
            memberCode: generatedCode,
            status,
            joinedAt: new Date().toISOString(),
            phoneMasked: mobile ? maskReference(mobile) : undefined,
            createdByAdmin: true,
            encryptedRegistrationDetails: regDetails ? encryptSensitiveObject(regDetails) : undefined,
          };

          draft.users.push(newUser);
          if (status === 'active') {
            queueEmailNotification(draft, {
              type: 'signup_approved',
              recipientEmail: newUser.email,
              recipientName: newUser.name,
              recipientUserId: newUser.id,
              subject: `Welcome to ${draft.fundConfig.fundName} — Account Provisioned`,
              body: `As-Salamu Alaikum ${newUser.name}, ${viewer.name} created your cooperative account (${newUser.memberCode}) with role(s): ${assignedRoles.join(', ')}. You can sign in now.`,
              relatedId: newUser.id,
            });
          }
          appendAuditLog(draft, {
            actor: viewer,
            action: 'MEMBER_CREATED_BY_ADMIN',
            resourceType: 'auth',
            resourceId: newUser.id,
            summary: `${viewer.name} created user ${newUser.name} (${newUser.memberCode}, roles: ${assignedRoles.join(', ')}, status: ${status})`,
            payload: {
              targetUserId: newUser.id,
              memberCode: newUser.memberCode,
              email: newUser.email,
              role,
              roles: assignedRoles,
              status,
            },
          });
          return draft;
        });

        broadcastRealtimeEvent('members:updated', { userId: newUser.id });
        broadcastRealtimeEvent('audit:updated', {
          action: 'MEMBER_CREATED_BY_ADMIN',
          resourceType: 'auth',
          resourceId: newUser.id,
        });
        res.status(201).json({
          members: buildMemberSummaries(nextState, true),
          createdMemberCode: newUser.memberCode,
          createdUser: {
            id: newUser.id,
            memberCode: newUser.memberCode,
          },
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
          res.status(409).json({ error: 'A user with this email already exists.' });
          return;
        }
        if (err instanceof Error && err.message === 'ADMIN_MEMBER_CODE_EXHAUSTED') {
          res.status(409).json({
            error: 'All admin-created Member IDs (AC050–AC100) are already allocated.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'ADMIN_ONLY_CODE_EXHAUSTED') {
          res.status(409).json({
            error: 'All Admin-only Account IDs (AD001–AD999) are already allocated.',
          });
          return;
        }
        console.error('Admin create member error:', err);
        res.status(500).json({ error: 'Failed to create user account.' });
      }
    }
  );

  apiRouter.patch(
    '/admin/members/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const { id } = req.params;
        const role = req.body?.role as UserRole | undefined;
        const hasRolesArray = req.body?.roles !== undefined;
        const parsedRoles = hasRolesArray ? sanitizeRoleArray(req.body.roles) : undefined;
        const status = req.body?.status as UserStatus | undefined;
        const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;
        const hasMemberCode = req.body?.memberCode !== undefined;
        const normalizedMemberCode = hasMemberCode
          ? normalizeMemberIdInput(String(req.body.memberCode || ''))
          : undefined;
        const email =
          req.body?.email !== undefined ? normalizeEmail(req.body.email) : undefined;
        const hasSecondaryEmail = req.body?.secondaryEmail !== undefined;
        const rawSecondaryEmail = hasSecondaryEmail ? req.body.secondaryEmail : undefined;
        const newPassword =
          req.body?.password !== undefined ? String(req.body.password) : undefined;
        const mobile = req.body?.mobile !== undefined ? String(req.body.mobile).trim() : undefined;
        const occupation =
          req.body?.occupation !== undefined ? String(req.body.occupation).trim() : undefined;
        const companyOrganization =
          req.body?.companyOrganization !== undefined
            ? String(req.body.companyOrganization).trim()
            : undefined;
        const presentAddress =
          req.body?.presentAddress !== undefined
            ? String(req.body.presentAddress).trim()
            : undefined;
        const permanentAddress =
          req.body?.permanentAddress !== undefined
            ? String(req.body.permanentAddress).trim()
            : undefined;
        const viewer = req.authUser!;

        if (hasRolesArray && (!parsedRoles || parsedRoles.length === 0)) {
          res.status(400).json({ error: 'Select at least one cooperative role for this user.' });
          return;
        }

        if (id === viewer.id && status && status !== 'active') {
          res.status(400).json({ error: 'Administrators cannot suspend or lock their own account.' });
          return;
        }
        if (
          id === viewer.id &&
          ((parsedRoles && !parsedRoles.includes('admin')) ||
            (!parsedRoles && role && isUserRole(role) && role !== 'admin' && isAdminOnlyUser(viewer)))
        ) {
          res.status(400).json({
            error: 'Administrators cannot remove their own Administrator role.',
          });
          return;
        }

        if (name !== undefined && name.length < 2) {
          res.status(400).json({ error: 'Full name must be at least 2 characters.' });
          return;
        }
        if (
          normalizedMemberCode !== undefined &&
          (!/^[A-Z0-9-]{3,32}$/.test(normalizedMemberCode) || normalizedMemberCode === 'PENDING')
        ) {
          res.status(400).json({
            error:
              'Invalid Member Account ID. Use 3–32 letters, numbers, or hyphens (e.g. AC002), and not PENDING.',
          });
          return;
        }
        if (email !== undefined && !isValidEmailSyntax(email)) {
          res.status(400).json({ error: 'Please provide a valid email address.' });
          return;
        }
        if (hasSecondaryEmail) {
          const preCheck = validateOptionalSecondaryEmail(rawSecondaryEmail, email || '');
          if (!preCheck.valid && preCheck.reason !== 'same_as_primary') {
            res.status(400).json({ error: 'Please provide a valid Secondary Email address.' });
            return;
          }
        }
        if (newPassword !== undefined && newPassword.length > 0 && newPassword.length < 6) {
          res.status(400).json({ error: 'New password must be at least 6 characters.' });
          return;
        }

        let found = false;
        let approvedNow = false;
        let approvedTarget: { email: string; name: string; memberCode: string } | null = null;
        let memberCodeChangedMeta: {
          email: string;
          name: string;
          previousCode: string;
          newCode: string;
        } | null = null;
        let preApprovedPhoneSynced = false;
        let rotatedSelfSessionToken: string | undefined;
        const nextState = await updateDatabaseState((draft) => {
          const user = draft.users.find((u) => u.id === id);
          if (!user) return draft;
          found = true;

          const prevName = user.name;
          const prevEmail = user.email;
          const prevMemberCode = user.memberCode;
          const prevStatus = user.status;
          const prevRole = user.role;
          const prevRoles = normalizeUserRoles(user.role, user.roles);
          const changes: Record<string, { from: unknown; to: unknown }> = {};

          const targetPrimaryEmail = email || user.email.toLowerCase();
          const secondaryCheck = hasSecondaryEmail
            ? validateOptionalSecondaryEmail(rawSecondaryEmail, targetPrimaryEmail)
            : null;
          if (secondaryCheck && !secondaryCheck.valid) {
            throw new Error('INVALID_SECONDARY_EMAIL');
          }

          const wasAdminOnly = isAdminOnlyUser({ role: prevRole, roles: prevRoles });
          const previewNextRoles =
            parsedRoles && parsedRoles.length > 0
              ? parsedRoles
              : role && isUserRole(role)
                ? prevRoles.length > 1
                  ? normalizeUserRoles(role, [...prevRoles, role])
                  : [role]
                : prevRoles;
          const previewNextPrimaryRole =
            parsedRoles && parsedRoles.length > 0
              ? role && parsedRoles.includes(role)
                ? role
                : parsedRoles.includes(prevRole)
                  ? prevRole
                  : parsedRoles[0]
              : role && isUserRole(role)
                ? role
                : prevRole;
          const willBeAdminOnly = isAdminOnlyUser({
            role: previewNextPrimaryRole,
            roles: previewNextRoles,
          });

          if (!wasAdminOnly && willBeAdminOnly) {
            throw new Error('CANNOT_CONVERT_TO_ADMIN_ONLY');
          }

          let shouldInvalidateSessions = false;
          if (
            normalizedMemberCode !== undefined &&
            normalizedMemberCode !== normalizeMemberIdInput(prevMemberCode || '')
          ) {
            if (isAdminOnlyMemberCode(normalizedMemberCode) && !willBeAdminOnly) {
              throw new Error('AD_CODE_RESERVED_FOR_ADMIN_ONLY');
            }
            const codeInUse = draft.users.some((u) => {
              if (u.id === id) return false;
              const candidates = [u.memberCode, u.activationMeta?.memberCode].filter(
                Boolean
              ) as string[];
              return candidates.some((c) => normalizeMemberIdInput(c) === normalizedMemberCode);
            });
            if (codeInUse) {
              throw new Error('MEMBER_CODE_IN_USE');
            }
            changes.memberCode = { from: prevMemberCode, to: normalizedMemberCode };
            user.memberCode = normalizedMemberCode;
            if (user.activationMeta) {
              user.activationMeta.memberCode = normalizedMemberCode;
            }
            for (const rec of draft.usedActivationOtps || []) {
              if (rec.userId === id) {
                rec.memberCode = normalizedMemberCode;
              }
            }
            for (const contrib of draft.contributions || []) {
              if (contrib.userId === id) {
                contrib.memberCode = normalizedMemberCode;
              }
              if (contrib.p2pRecipientUserId === id) {
                contrib.p2pRecipientCode = normalizedMemberCode;
              }
            }
            for (const loan of draft.loans || []) {
              if (loan.borrowerId === id) {
                loan.borrowerCode = normalizedMemberCode;
              }
              if (loan.applicantSignature?.signedById === id) {
                loan.applicantSignature.signedByCode = normalizedMemberCode;
              }
              for (const assigned of loan.shuraAssignedMembers || []) {
                if (assigned.memberId === id) {
                  assigned.memberCode = normalizedMemberCode;
                }
              }
              for (const review of loan.shuraReviews || []) {
                if (review.memberId === id) {
                  review.memberCode = normalizedMemberCode;
                }
              }
              for (const hist of loan.shuraReviewHistory || []) {
                if (hist.memberId === id) {
                  hist.memberCode = normalizedMemberCode;
                }
              }
              if (loan.shuraDeclineSummary?.declinedById === id) {
                loan.shuraDeclineSummary.declinedByCode = normalizedMemberCode;
              }
              if (loan.accountsDecision?.decidedById === id) {
                loan.accountsDecision.decidedByCode = normalizedMemberCode;
              }
              if (loan.accountsDisbursement?.disbursedById === id) {
                loan.accountsDisbursement.disbursedByCode = normalizedMemberCode;
              }
              for (const inst of loan.installments || []) {
                if (inst.p2pRecipientUserId === id) {
                  inst.p2pRecipientCode = normalizedMemberCode;
                }
                for (const sub of inst.partialSubmissions || []) {
                  if (sub.p2pRecipientUserId === id) {
                    sub.p2pRecipientCode = normalizedMemberCode;
                  }
                }
              }
            }
            for (const proj of draft.halalProjects || []) {
              for (const dist of proj.distributions || []) {
                for (const alloc of dist.allocations || []) {
                  if (alloc.userId === id) {
                    alloc.memberCode = normalizedMemberCode;
                  }
                }
              }
            }
            for (const meeting of draft.meetings || []) {
              for (const rsvp of meeting.rsvps || []) {
                if (rsvp.memberId === id) {
                  rsvp.memberCode = normalizedMemberCode;
                }
              }
            }
            for (const notice of draft.notices || []) {
              if (notice.authorId === id) {
                notice.authorCode = normalizedMemberCode;
              }
            }
            for (const reqItem of draft.profileChangeRequests || []) {
              if (reqItem.userId === id) {
                reqItem.memberCode = normalizedMemberCode;
              }
            }
            for (const resetReq of draft.passwordResetRequests || []) {
              if (resetReq.userId === id) {
                resetReq.memberCode = normalizedMemberCode;
              }
            }
            for (const term of draft.committeeTerms || []) {
              for (const seat of term.shuraMembers || []) {
                if (seat.memberId === id) seat.memberCode = normalizedMemberCode;
              }
              for (const seat of term.accountsMembers || []) {
                if (seat.memberId === id) seat.memberCode = normalizedMemberCode;
              }
              for (const seat of term.bankHolderMembers || []) {
                if (seat.memberId === id) seat.memberCode = normalizedMemberCode;
              }
            }
            for (const assignment of draft.p2pAssignments || []) {
              if (assignment.payerUserId === id) {
                assignment.payerCode = normalizedMemberCode;
              }
              if (assignment.recipientUserId === id) {
                assignment.recipientCode = normalizedMemberCode;
              }
              if (assignment.assignedById === id) {
                assignment.assignedByCode = normalizedMemberCode;
              }
            }
            for (const phoneEntry of draft.preApprovedPhones || []) {
              if (phoneEntry.joinedUserId === id) {
                phoneEntry.joinedMemberCode = normalizedMemberCode;
                preApprovedPhoneSynced = true;
              }
            }
            memberCodeChangedMeta = {
              email: email || user.email,
              name: name || user.name,
              previousCode: prevMemberCode,
              newCode: normalizedMemberCode,
            };
          }
          if (email && email !== user.email.toLowerCase()) {
            if (draft.users.some((u) => u.id !== id && u.email.toLowerCase() === email)) {
              throw new Error('EMAIL_IN_USE');
            }
            changes.email = { from: prevEmail, to: email };
            user.email = email;
            shouldInvalidateSessions = true;
          }
          if (name && name !== prevName) {
            changes.name = { from: prevName, to: name };
            user.name = name;
            for (const phoneEntry of draft.preApprovedPhones || []) {
              if (phoneEntry.joinedUserId === id) {
                phoneEntry.joinedMemberName = name;
                preApprovedPhoneSynced = true;
              }
            }
          }
          if (newPassword && newPassword.length >= 6) {
            user.passwordHash = bcrypt.hashSync(newPassword, 10);
            user.authProvider =
              user.authProvider === 'google' || user.authProvider === 'both' ? 'both' : 'password';
            delete user.passwordResetOtp;
            changes.password = { from: '[redacted]', to: '[updated]' };
            shouldInvalidateSessions = true;
          }

          if (parsedRoles && parsedRoles.length > 0) {
            const nextPrimaryRole =
              role && parsedRoles.includes(role)
                ? role
                : parsedRoles.includes(user.role)
                  ? user.role
                  : parsedRoles[0];
            if (JSON.stringify(parsedRoles) !== JSON.stringify(prevRoles)) {
              changes.roles = { from: prevRoles, to: parsedRoles };
              if (prevRoles.some((r) => !parsedRoles.includes(r))) {
                shouldInvalidateSessions = true;
              }
            }
            if (nextPrimaryRole !== prevRole) {
              changes.role = { from: prevRole, to: nextPrimaryRole };
            }
            user.roles = parsedRoles;
            user.role = nextPrimaryRole;
          } else if (role && isUserRole(role)) {
            const nextRoles =
              prevRoles.length > 1
                ? normalizeUserRoles(role, [...prevRoles, role])
                : [role];
            if (JSON.stringify(nextRoles) !== JSON.stringify(prevRoles)) {
              changes.roles = { from: prevRoles, to: nextRoles };
              if (prevRoles.some((r) => !nextRoles.includes(r))) {
                shouldInvalidateSessions = true;
              }
            }
            if (role !== prevRole) {
              changes.role = { from: prevRole, to: role };
            }
            user.role = role;
            user.roles = nextRoles;
          }
          if (
            status &&
            ['pending_approval', 'pending_activation', 'active', 'suspended'].includes(status) &&
            status !== prevStatus
          ) {
            changes.status = { from: prevStatus, to: status };
            user.status = status;
            if (status !== 'active') {
              shouldInvalidateSessions = true;
            }
          }
          if (shouldInvalidateSessions) {
            user.tokenVersion = (user.tokenVersion ?? 0) + 1;
            if (user.id === viewer.id && user.status === 'active') {
              const updatedGrantedRoles = normalizeUserRoles(user.role, user.roles);
              const nextSelfBaseRole = updatedGrantedRoles.includes(viewer.role)
                ? viewer.role
                : user.role;
              const selfAccess = getMemberCommitteeAccess(draft, user.id);
              const selfAvailableRoles = resolveAvailableSessionRoles(user, selfAccess);
              const nextSelfSessionRole =
                viewer.activeSessionRole && selfAvailableRoles.includes(viewer.activeSessionRole)
                  ? viewer.activeSessionRole
                  : undefined;
              rotatedSelfSessionToken = signAuthToken(user, nextSelfBaseRole, nextSelfSessionRole);
            }
          }

          if (
            hasSecondaryEmail ||
            mobile !== undefined ||
            occupation !== undefined ||
            companyOrganization !== undefined ||
            presentAddress !== undefined ||
            permanentAddress !== undefined
          ) {
            let details: UserRegistrationDetails = {
              dateOfBirth: '',
              referenceMemberName: viewer.name,
              mobile: '',
              occupation: '',
              companyOrganization: '',
              nid: '',
              presentAddress: '',
              permanentAddress: '',
              photoUrl: user.photoUrl || '',
            };
            if (user.encryptedRegistrationDetails) {
              try {
                details = decryptSensitiveObject<UserRegistrationDetails>(
                  user.encryptedRegistrationDetails
                );
              } catch {
                // ignore corrupted envelope
              }
            }
            if (hasSecondaryEmail) {
              const nextSecondary = secondaryCheck?.normalized;
              if ((nextSecondary || '') !== (details.secondaryEmail || '')) {
                changes.secondaryEmail = {
                  from: details.secondaryEmail || '',
                  to: nextSecondary || '',
                };
                details.secondaryEmail = nextSecondary;
              }
            }
            if (mobile !== undefined && mobile !== details.mobile) {
              changes.mobile = {
                from: maskReference(details.mobile || ''),
                to: maskReference(mobile),
              };
              details.mobile = mobile;
              user.phoneMasked = mobile ? maskReference(mobile) : undefined;
            }
            if (occupation !== undefined && occupation !== details.occupation) {
              changes.occupation = { from: details.occupation, to: occupation };
              details.occupation = occupation;
            }
            if (
              companyOrganization !== undefined &&
              companyOrganization !== details.companyOrganization
            ) {
              changes.companyOrganization = {
                from: details.companyOrganization,
                to: companyOrganization,
              };
              details.companyOrganization = companyOrganization;
            }
            if (presentAddress !== undefined && presentAddress !== details.presentAddress) {
              changes.presentAddress = { from: '[updated]', to: presentAddress };
              details.presentAddress = presentAddress;
            }
            if (permanentAddress !== undefined && permanentAddress !== details.permanentAddress) {
              changes.permanentAddress = { from: '[updated]', to: permanentAddress };
              details.permanentAddress = permanentAddress;
            }
            user.encryptedRegistrationDetails = encryptSensitiveObject(details);
          }

          if (memberCodeChangedMeta) {
            memberCodeChangedMeta = {
              ...memberCodeChangedMeta,
              email: user.email,
              name: user.name,
            };
            queueEmailNotification(draft, {
              type: 'member_code_updated',
              recipientEmail: user.email,
              recipientName: user.name,
              recipientUserId: user.id,
              subject: `Member Account ID Updated: ${memberCodeChangedMeta.previousCode} → ${memberCodeChangedMeta.newCode}`,
              body: `As-Salamu Alaikum ${user.name}, ${viewer.name} updated your Member ID from ${memberCodeChangedMeta.previousCode} to ${memberCodeChangedMeta.newCode}. Please use ${memberCodeChangedMeta.newCode} going forward.`,
              relatedId: user.id,
            });
          }

          if (prevStatus === 'pending_approval' && user.status === 'active') {
            approvedNow = true;
            approvedTarget = { email: user.email, name: user.name, memberCode: user.memberCode };
            queueEmailNotification(draft, {
              type: 'signup_approved',
              recipientEmail: user.email,
              recipientName: user.name,
              recipientUserId: user.id,
              subject: `Welcome to ${draft.fundConfig.fundName} — Account Approved`,
              body: `As-Salamu Alaikum ${user.name}, your membership (${user.memberCode}) was approved by ${viewer.name}. You can now sign in to access your dashboard.`,
              relatedId: user.id,
            });
          }

          const memberAuditAction = approvedNow
            ? 'MEMBER_SIGNUP_APPROVED'
            : prevStatus !== 'suspended' && user.status === 'suspended'
              ? 'MEMBER_SUSPENDED'
              : prevStatus === 'suspended' && user.status === 'active'
                ? 'MEMBER_REACTIVATED'
                : 'MEMBER_RBAC_UPDATED';

          appendAuditLog(draft, {
            actor: viewer,
            action: memberAuditAction,
            resourceType: 'auth',
            resourceId: user.id,
            summary: `${viewer.name} updated ${user.name} (${user.memberCode}) -> roles: ${normalizeUserRoles(user.role, user.roles).join(', ')}, status: ${user.status}`,
            payload: {
              targetUserId: user.id,
              targetMemberCode: user.memberCode,
              targetName: user.name,
              previousRole: prevRole,
              role: user.role,
              roles: normalizeUserRoles(user.role, user.roles),
              previousStatus: prevStatus,
              status: user.status,
              ...(Object.keys(changes).length > 0 ? { changes } : {}),
            },
          });

          return draft;
        });

        if (!found) {
          res.status(404).json({ error: 'Member not found.' });
          return;
        }

        let emailSent = false;
        let emailReason: string | undefined;
        if (approvedNow && approvedTarget) {
          try {
            const targetInfo = approvedTarget as {
              email: string;
              name: string;
              memberCode: string;
            };
            const emailRes = await Promise.race([
              sendRegistrationApprovedEmail({
                to: targetInfo.email,
                memberName: targetInfo.name,
                memberCode: targetInfo.memberCode,
                adminName: viewer.name,
                fundName: nextState.fundConfig.fundName,
                templateOverrides: nextState.fundConfig.emailTemplates,
              }),
              new Promise<{ sent: false; reason: string }>((resolve) =>
                setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
              ),
            ]);
            emailSent = emailRes.sent;
            emailReason = emailRes.reason;
          } catch (emailErr) {
            emailSent = false;
            emailReason =
              emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
            console.warn('[EmailService] Registration approval email failed safely:', emailReason);
          }
        }

        let memberCodeEmailSent = false;
        let memberCodeEmailReason: string | undefined;
        const changedIdMeta = memberCodeChangedMeta as {
          email: string;
          name: string;
          previousCode: string;
          newCode: string;
        } | null;
        if (changedIdMeta) {
          try {
            const idEmailRes = await Promise.race([
              sendMemberCodeUpdatedEmail({
                to: changedIdMeta.email,
                memberName: changedIdMeta.name,
                previousMemberCode: changedIdMeta.previousCode,
                newMemberCode: changedIdMeta.newCode,
                adminName: viewer.name,
                fundName: nextState.fundConfig.fundName,
              }),
              new Promise<{ sent: false; reason: string }>((resolve) =>
                setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
              ),
            ]);
            memberCodeEmailSent = idEmailRes.sent;
            memberCodeEmailReason = idEmailRes.reason;
          } catch (idEmailErr) {
            memberCodeEmailSent = false;
            memberCodeEmailReason =
              idEmailErr instanceof Error ? idEmailErr.message : 'SMTP delivery failed';
            console.warn('[EmailService] Member code updated email failed safely:', memberCodeEmailReason);
          }
        }

        broadcastRealtimeEvent('members:updated', { userId: id });
        if (preApprovedPhoneSynced) {
          broadcastRealtimeEvent('preapproved-phones:updated', { userId: id });
        }
        if (approvedNow) {
          broadcastRealtimeEvent('notification:created', { type: 'signup_approved' });
        }
        if (changedIdMeta) {
          broadcastRealtimeEvent('notification:created', {
            type: 'member_code_updated',
            userId: id,
          });
        }
        broadcastRealtimeEvent('audit:updated', {
          action: approvedNow ? 'MEMBER_SIGNUP_APPROVED' : 'MEMBER_RBAC_UPDATED',
          resourceType: 'auth',
          resourceId: id,
        });
        if (rotatedSelfSessionToken) {
          setAuthCookie(req, res, rotatedSelfSessionToken);
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        }
        res.json({
          members: buildMemberSummaries(nextState, true),
          approvedNow,
          emailSent,
          emailReason,
          ...(rotatedSelfSessionToken ? { sessionToken: rotatedSelfSessionToken } : {}),
          ...(changedIdMeta
            ? {
              memberCodeChanged: true,
              memberCodeEmailSent,
              memberCodeEmailReason,
            }
            : {}),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'INVALID_SECONDARY_EMAIL') {
          res.status(400).json({ error: 'Secondary Email must be valid and different from Primary Email.' });
          return;
        }
        if (err instanceof Error && err.message === 'EMAIL_IN_USE') {
          res.status(409).json({ error: 'Another user account already uses that email address.' });
          return;
        }
        if (err instanceof Error && err.message === 'MEMBER_CODE_IN_USE') {
          res.status(409).json({
            error: 'That Member Account ID is already assigned to another member. Choose a unique ID.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'CANNOT_CONVERT_TO_ADMIN_ONLY') {
          res.status(400).json({
            error:
              'Self-registered and participating members cannot be converted to Admin-only accounts. Create a dedicated Admin-only account (ADXXX) from User Management instead.',
          });
          return;
        }
        if (err instanceof Error && err.message === 'AD_CODE_RESERVED_FOR_ADMIN_ONLY') {
          res.status(400).json({
            error: 'AD-prefixed account IDs (e.g. AD001) are reserved strictly for Admin-only accounts.',
          });
          return;
        }
        console.error('Update member error:', err);
        res.status(500).json({ error: 'Failed to update member.' });
      }
    }
  );

  const DELETE_MEMBER_OTP_EXPIRES_MINUTES = 10;
  const DELETE_MEMBER_OTP_COOLDOWN_SECONDS = 45;
  const DELETE_MEMBER_OTP_MAX_ATTEMPTS = 5;

  function hashDeleteMemberOtp(otp: string, salt: string): string {
    return crypto.scryptSync(otp, salt, 32).toString('hex');
  }

  function verifyDeleteMemberOtpHash(otp: string, salt: string, expectedHashHex: string): boolean {
    if (!salt || !expectedHashHex) return false;
    const actualBuf = Buffer.from(hashDeleteMemberOtp(otp, salt), 'hex');
    const expectedBuf = Buffer.from(expectedHashHex, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }

  function maskAdminEmail(email: string): string {
    const [local, domain] = String(email || '').trim().split('@');
    if (!local || !domain) return '***';
    if (local.length <= 2) return `${local[0] || '*'}*@${domain}`;
    return `${local.slice(0, 2)}${'*'.repeat(Math.min(Math.max(local.length - 3, 2), 6))}${local.slice(-1)}@${domain}`;
  }

  apiRouter.post(
    '/admin/members/:id/delete-otp',
    requireAuth,
    requireRole(['admin']),
    adminDeleteOtpRequestLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id || '');
        const viewer = req.authUser!;
        if (id === viewer.id) {
          res.status(400).json({ error: 'Administrators cannot delete their own active account.' });
          return;
        }

        if (!isSmtpConfigured()) {
          res.status(503).json({
            error:
              'Email delivery (SMTP) is not configured on the server. Configure SMTP before removing user accounts.',
            code: 'SMTP_NOT_CONFIGURED',
          });
          return;
        }

        let failure: { status: number; error: string; code: string } | null = null;
        let dispatch: {
          adminEmail: string;
          adminName: string;
          targetName: string;
          targetMemberCode: string;
          targetEmail: string;
          otp: string;
          fundName: string;
        } | null = null;

        await updateDatabaseState((draft) => {
          const target = draft.users.find((u) => u.id === id);
          if (!target) {
            failure = {
              status: 404,
              error: 'User account not found.',
              code: 'NOT_FOUND',
            };
            return draft;
          }

          const hasActiveLoan = draft.loans.some(
            (l) =>
              l.borrowerId === target.id &&
              (l.status === 'active' || l.status === 'approved_pending_disbursement')
          );
          if (hasActiveLoan) {
            failure = {
              status: 400,
              error:
                'Cannot delete a user who has an active or disbursement-approved Qard Hasan loan. Suspend the account instead.',
              code: 'USER_HAS_ACTIVE_LOAN',
            };
            return draft;
          }

          const adminRecord = draft.users.find((u) => u.id === viewer.id);
          if (!adminRecord || !adminRecord.email || !isValidEmailSyntax(adminRecord.email)) {
            failure = {
              status: 400,
              error: 'Your administrator account does not have a valid registered email address.',
              code: 'ADMIN_EMAIL_MISSING',
            };
            return draft;
          }

          const nowMs = Date.now();
          const existing = adminRecord.deleteMemberOtp;
          if (existing?.issuedAt) {
            const issuedMs = Date.parse(existing.issuedAt);
            const elapsedSec = Math.floor((nowMs - issuedMs) / 1000);
            if (
              Number.isFinite(issuedMs) &&
              existing.targetUserId === id &&
              elapsedSec >= 0 &&
              elapsedSec < DELETE_MEMBER_OTP_COOLDOWN_SECONDS
            ) {
              const waitSec = DELETE_MEMBER_OTP_COOLDOWN_SECONDS - elapsedSec;
              failure = {
                status: 429,
                error: `Please wait ${waitSec} seconds before requesting another verification code.`,
                code: 'OTP_COOLDOWN',
              };
              return draft;
            }
          }

          const otp = String(crypto.randomInt(100000, 1000000));
          const salt = crypto.randomBytes(16).toString('hex');
          adminRecord.deleteMemberOtp = {
            targetUserId: target.id,
            otpHash: hashDeleteMemberOtp(otp, salt),
            salt,
            issuedAt: new Date(nowMs).toISOString(),
            expiresAt: new Date(nowMs + DELETE_MEMBER_OTP_EXPIRES_MINUTES * 60 * 1000).toISOString(),
            failedAttempts: 0,
          };

          dispatch = {
            adminEmail: adminRecord.email,
            adminName: adminRecord.name,
            targetName: target.name,
            targetMemberCode: target.memberCode,
            targetEmail: target.email,
            otp,
            fundName: draft.fundConfig.fundName,
          };
          return draft;
        });

        if (failure || !dispatch) {
          const errInfo = (failure ?? {
            status: 404,
            error: 'User account not found.',
            code: 'NOT_FOUND',
          }) as { status: number; error: string; code: string };
          res.status(errInfo.status).json({ error: errInfo.error, code: errInfo.code });
          return;
        }

        const sendPayload = dispatch as {
          adminEmail: string;
          adminName: string;
          targetName: string;
          targetMemberCode: string;
          targetEmail: string;
          otp: string;
          fundName: string;
        };
        const emailResult = await sendAdminDeleteMemberOtpEmail({
          to: sendPayload.adminEmail,
          adminName: sendPayload.adminName,
          targetName: sendPayload.targetName,
          targetMemberCode: sendPayload.targetMemberCode,
          targetEmail: sendPayload.targetEmail,
          otp: sendPayload.otp,
          expiresMinutes: DELETE_MEMBER_OTP_EXPIRES_MINUTES,
          fundName: sendPayload.fundName,
        });

        if (!emailResult.sent) {
          await updateDatabaseState((draft) => {
            const adminRecord = draft.users.find((u) => u.id === viewer.id);
            if (adminRecord?.deleteMemberOtp?.targetUserId === id) {
              delete adminRecord.deleteMemberOtp;
            }
            return draft;
          });
          console.warn('[AdminDeleteMemberOTP] Email dispatch failed:', emailResult.reason);
          res.status(502).json({
            error:
              'Could not deliver the verification code to your email. Please check SMTP settings and try again.',
            code: 'OTP_EMAIL_FAILED',
          });
          return;
        }

        await updateDatabaseState((draft) => {
          appendAuditLog(draft, {
            actor: viewer,
            action: 'MEMBER_DELETE_OTP_SENT',
            resourceType: 'auth',
            resourceId: id,
            summary: `${viewer.name} requested an email OTP to remove user ${sendPayload.targetName} (${sendPayload.targetMemberCode})`,
            payload: {
              targetUserId: id,
              targetEmail: sendPayload.targetEmail,
              adminEmail: maskAdminEmail(sendPayload.adminEmail),
              expiresMinutes: DELETE_MEMBER_OTP_EXPIRES_MINUTES,
            },
          });
          return draft;
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'MEMBER_DELETE_OTP_SENT',
          resourceType: 'auth',
          resourceId: id,
        });

        res.json({
          ok: true,
          maskedEmail: maskAdminEmail(sendPayload.adminEmail),
          expiresMinutes: DELETE_MEMBER_OTP_EXPIRES_MINUTES,
          cooldownSeconds: DELETE_MEMBER_OTP_COOLDOWN_SECONDS,
        });
      } catch (err) {
        console.error('Send delete member OTP error:', err);
        res.status(500).json({ error: 'Failed to send verification code.' });
      }
    }
  );

  apiRouter.delete(
    '/admin/members/:id',
    requireAuth,
    requireRole(['admin']),
    adminDeleteVerifyLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const id = String(req.params.id || '');
        const viewer = req.authUser!;
        if (id === viewer.id) {
          res.status(400).json({ error: 'Administrators cannot delete their own active account.' });
          return;
        }

        const headerOtp = req.headers['x-delete-member-otp'];
        const emailOtp = String(
          (Array.isArray(headerOtp) ? headerOtp[0] : headerOtp) || req.body?.emailOtp || ''
        ).trim();

        if (!/^\d{6}$/.test(emailOtp)) {
          res.status(403).json({
            error:
              'Please verify your identity with the 6-digit code sent to your administrator email before removing a user.',
            code: 'EMAIL_OTP_REQUIRED',
          });
          return;
        }

        let removedName = '';
        let wasPending = false;
        let clearedPreApproved = false;
        let otpFailure: { status: number; error: string; code: string } | null = null;
        let auditOtpFailure = false;
        const removedMediaUrls: string[] = [];

        const nextState = await updateDatabaseState((draft) => {
          const idx = draft.users.findIndex((u) => u.id === id);
          if (idx === -1) return draft;
          const target = draft.users[idx];

          const hasActiveLoan = draft.loans.some(
            (l) =>
              l.borrowerId === target.id &&
              (l.status === 'active' || l.status === 'approved_pending_disbursement')
          );
          if (hasActiveLoan) {
            throw new Error('USER_HAS_ACTIVE_LOAN');
          }

          const adminRecord = draft.users.find((u) => u.id === viewer.id);
          const challenge = adminRecord?.deleteMemberOtp;
          if (!adminRecord || !challenge || challenge.targetUserId !== target.id) {
            otpFailure = {
              status: 403,
              error:
                'No active verification code found for removing this user. Please request a new code sent to your email.',
              code: 'EMAIL_OTP_REQUIRED',
            };
            return draft;
          }

          const expiresMs = Date.parse(challenge.expiresAt);
          if (!Number.isFinite(expiresMs) || Date.now() > expiresMs) {
            delete adminRecord.deleteMemberOtp;
            otpFailure = {
              status: 403,
              error: 'This verification code has expired. Please request a new code.',
              code: 'EMAIL_OTP_EXPIRED',
            };
            auditOtpFailure = true;
            return draft;
          }

          if (challenge.failedAttempts >= DELETE_MEMBER_OTP_MAX_ATTEMPTS) {
            delete adminRecord.deleteMemberOtp;
            otpFailure = {
              status: 403,
              error: 'Too many invalid attempts. Please request a new verification code.',
              code: 'EMAIL_OTP_LOCKED',
            };
            auditOtpFailure = true;
            return draft;
          }

          const matches = verifyDeleteMemberOtpHash(emailOtp, challenge.salt, challenge.otpHash);
          if (!matches) {
            challenge.failedAttempts += 1;
            challenge.lastFailedAt = new Date().toISOString();
            const remaining = Math.max(0, DELETE_MEMBER_OTP_MAX_ATTEMPTS - challenge.failedAttempts);
            if (remaining === 0) {
              delete adminRecord.deleteMemberOtp;
              otpFailure = {
                status: 403,
                error: 'Too many invalid attempts. Please request a new verification code.',
                code: 'EMAIL_OTP_LOCKED',
              };
            } else {
              otpFailure = {
                status: 403,
                error: `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
                code: 'EMAIL_OTP_INVALID',
              };
            }
            auditOtpFailure = true;
            appendAuditLog(draft, {
              actor: viewer,
              action: 'MEMBER_DELETE_OTP_FAILED',
              resourceType: 'auth',
              resourceId: id,
              summary: `${viewer.name} entered an invalid email OTP while attempting to remove ${target.name} (${target.memberCode})`,
              payload: { targetUserId: id, remainingAttempts: remaining },
            });
            return draft;
          }

          // Single-use consumption inside the same atomic state update as user deletion
          delete adminRecord.deleteMemberOtp;

          if (target.encryptedRegistrationDetails) {
            try {
              const reg = decryptSensitiveObject<UserRegistrationDetails>(
                target.encryptedRegistrationDetails
              );
              removedMediaUrls.push(...collectRegistrationMediaUrls(reg, target.photoUrl));
            } catch {
              if (target.photoUrl) removedMediaUrls.push(target.photoUrl);
            }
          } else if (target.photoUrl) {
            removedMediaUrls.push(target.photoUrl);
          }

          if (Array.isArray(draft.profileChangeRequests)) {
            for (const reqItem of draft.profileChangeRequests) {
              if (reqItem.userId === target.id) {
                removedMediaUrls.push(...collectProfileChangeMediaUrls(reqItem.requestedChanges));
              }
            }
            draft.profileChangeRequests = draft.profileChangeRequests.filter(
              (r) => r.userId !== target.id
            );
          }

          for (const phoneEntry of draft.preApprovedPhones || []) {
            if (phoneEntry.joinedUserId === target.id) {
              delete phoneEntry.joinedUserId;
              delete phoneEntry.joinedMemberName;
              delete phoneEntry.joinedMemberCode;
              delete phoneEntry.joinedAt;
              clearedPreApproved = true;
            }
          }

          wasPending = target.status === 'pending_approval' || target.status === 'pending_activation';
          removedName = `${target.name} (${target.memberCode})`;
          draft.users.splice(idx, 1);
          appendAuditLog(draft, {
            actor: viewer,
            action: wasPending ? 'MEMBER_SIGNUP_REJECTED' : 'MEMBER_REMOVED_BY_ADMIN',
            resourceType: 'auth',
            resourceId: id,
            summary: wasPending
              ? `${viewer.name} declined pending registration for ${removedName} (verified via email OTP)`
              : `${viewer.name} removed user account ${removedName} (verified via email OTP)`,
            payload: { targetUserId: id, email: target.email, emailOtpVerified: true },
          });
          return draft;
        });

        if (otpFailure) {
          const failure = otpFailure as { status: number; error: string; code: string };
          if (auditOtpFailure) {
            broadcastRealtimeEvent('audit:updated', {
              action: 'MEMBER_DELETE_OTP_FAILED',
              resourceType: 'auth',
              resourceId: id,
            });
          }
          res.status(failure.status).json({ error: failure.error, code: failure.code });
          return;
        }

        if (!removedName) {
          res.status(404).json({ error: 'User account not found.' });
          return;
        }

        if (removedMediaUrls.length > 0) {
          void cleanupOrphanedMediaAssets(
            removedMediaUrls.map((url) => ({ url })),
            nextState
          );
        }

        broadcastRealtimeEvent('members:updated', { userId: id });
        if (clearedPreApproved) {
          broadcastRealtimeEvent('preapproved-phones:updated', { clearedUserId: id });
        }
        broadcastRealtimeEvent('audit:updated', {
          action: wasPending ? 'MEMBER_SIGNUP_REJECTED' : 'MEMBER_REMOVED_BY_ADMIN',
          resourceType: 'auth',
          resourceId: id,
        });
        res.json({ members: buildMemberSummaries(nextState, true) });
      } catch (err) {
        if (err instanceof Error && err.message === 'USER_HAS_ACTIVE_LOAN') {
          res.status(400).json({
            error:
              'Cannot delete a user who has an active or disbursement-approved Qard Hasan loan. Suspend the account instead.',
          });
          return;
        }
        console.error('Delete member error:', err);
        res.status(500).json({ error: 'Failed to remove user account.' });
      }
    }
  );

  apiRouter.get(
    '/admin/password-reset-requests',
    requireAuth,
    requireRole(['admin']),
    async (_req, res) => {
      try {
        const state = await loadDatabaseState();
        const requests = (state.passwordResetRequests || []).slice().sort((a, b) =>
          b.requestedAt.localeCompare(a.requestedAt)
        );
        res.json({ requests, smtpConfigured: isSmtpConfigured() });
      } catch (err) {
        console.error('Load password reset requests error:', err);
        res.status(500).json({ error: 'Failed to load password reset requests.' });
      }
    }
  );

  apiRouter.patch(
    '/admin/password-reset-requests/:id/decline',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const { id } = req.params;
        const resolutionNote = String(req.body?.note || '').trim().slice(0, 300);
        let found = false;

        const nextState = await updateDatabaseState((draft) => {
          draft.passwordResetRequests = Array.isArray(draft.passwordResetRequests)
            ? draft.passwordResetRequests
            : [];
          const target = draft.passwordResetRequests.find((r) => r.id === id);
          if (!target) return draft;
          found = true;
          target.status = 'declined';
          target.resolvedAt = new Date().toISOString();
          target.resolvedById = viewer.id;
          target.resolvedByName = viewer.name;
          if (resolutionNote) target.resolutionNote = resolutionNote;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'PASSWORD_RESET_DECLINED',
            resourceType: 'auth',
            resourceId: target.userId,
            summary: `${viewer.name} declined password reset request for ${target.memberName} (${target.memberCode})`,
            payload: { requestId: target.id, note: resolutionNote || undefined },
          });
          return draft;
        });

        if (!found) {
          res.status(404).json({ error: 'Password reset request not found.' });
          return;
        }

        broadcastRealtimeEvent('members:updated', {});
        broadcastRealtimeEvent('audit:updated', { action: 'PASSWORD_RESET_DECLINED' });
        res.json({ requests: nextState.passwordResetRequests || [] });
      } catch (err) {
        console.error('Decline password reset error:', err);
        res.status(500).json({ error: 'Failed to decline password reset request.' });
      }
    }
  );

  const ADMIN_TEMP_PW_EMAIL_TIMEOUT_MS = 6_000;

  function generateStrongTempPassword(): string {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnpqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%*?';
    const all = upper + lower + digits + symbols;
    const pick = (charset: string) => charset[crypto.randomInt(0, charset.length)];
    const chars = [
      pick(upper),
      pick(lower),
      pick(digits),
      pick(symbols),
      pick(all),
      pick(all),
      pick(all),
      pick(all),
    ];
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(0, i + 1);
      const tmp = chars[i];
      chars[i] = chars[j];
      chars[j] = tmp;
    }
    return `Amn-${chars.join('')}`;
  }

  apiRouter.post(
    '/admin/members/:id/reset-password',
    requireAuth,
    requireRole(['admin']),
    adminPasswordResetLimiter,
    async (req: AuthenticatedRequest, res) => {
      try {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        res.setHeader('Pragma', 'no-cache');
        if (!(await assertStepUpTotp(req, res))) return;
        const viewer = req.authUser!;
        const targetId = String(req.params.id || '');
        const customTemp = String(req.body?.tempPassword || '').trim();
        if (customTemp && customTemp.length < 6) {
          res.status(400).json({ error: 'Temporary password must be at least 6 characters.' });
          return;
        }
        if (customTemp && Buffer.byteLength(customTemp, 'utf8') > 72) {
          res.status(400).json({ error: 'Temporary password must be 72 characters or fewer.' });
          return;
        }

        const generatedTemp = customTemp || generateStrongTempPassword();
        const hashed = await bcrypt.hash(generatedTemp, 10);

        let targetUser: StoredUser | null = null;
        let fundName = 'Amanah Cooperative Treasury';
        let emailTemplates: EmailTemplateCollection | undefined;
        let resolvedRequestIds: string[] = [];
        let createdNotificationId = '';

        const committedState = await updateDatabaseState((draft) => {
          draft.passwordResetRequests = Array.isArray(draft.passwordResetRequests)
            ? draft.passwordResetRequests
            : [];
          fundName = draft.fundConfig.fundName;
          emailTemplates = draft.fundConfig.emailTemplates;
          const user = draft.users.find((u) => u.id === targetId);
          if (!user) return draft;
          targetUser = user;
          user.passwordHash = hashed;
          user.authProvider =
            user.authProvider === 'google' || user.authProvider === 'both' ? 'both' : 'password';
          user.tokenVersion = (user.tokenVersion ?? 0) + 1;
          user.mustChangePassword = true;
          delete user.passwordResetOtp;

          const now = new Date().toISOString();
          resolvedRequestIds = [];
          draft.passwordResetRequests.forEach((r) => {
            if (r.userId === user.id && r.status === 'pending') {
              r.status = 'completed';
              r.resolvedAt = now;
              r.resolvedById = viewer.id;
              r.resolvedByName = viewer.name;
              r.emailSent = false;
              resolvedRequestIds.push(r.id);
            }
          });

          const notif = queueEmailNotification(draft, {
            type: 'cooperative_notice',
            recipientEmail: user.email,
            recipientName: user.name,
            recipientUserId: user.id,
            subject: `Temporary Password Issued (${user.memberCode})`,
            body: `Administrator ${viewer.name} reset your password and issued a temporary password. Please check your email or contact administration if you have not received it.`,
            relatedId: user.id,
          });
          createdNotificationId = notif.id;

          appendAuditLog(draft, {
            actor: viewer,
            action: 'ADMIN_TEMP_PASSWORD_RESET',
            resourceType: 'auth',
            resourceId: user.id,
            summary: `${viewer.name} reset password for ${user.name} (${user.memberCode}) — temporary credential issued`,
            payload: {
              targetUserId: user.id,
              email: user.email,
              resolvedRequestCount: resolvedRequestIds.length,
            },
          });
          return draft;
        });

        if (!targetUser) {
          res.status(404).json({ error: 'Member account not found.' });
          return;
        }

        const resolvedUser = targetUser as StoredUser;
        let emailTimeoutId: ReturnType<typeof setTimeout> | undefined;
        let emailResult: { sent: boolean; messageId?: string; reason?: string };
        try {
          emailResult = await Promise.race([
            sendTempPasswordEmail({
              to: resolvedUser.email,
              memberName: resolvedUser.name,
              memberCode: resolvedUser.memberCode,
              tempPassword: generatedTemp,
              adminName: viewer.name,
              fundName,
              templateOverrides: emailTemplates,
            }),
            new Promise<{ sent: boolean; reason: string }>((resolve) => {
              emailTimeoutId = setTimeout(
                () => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }),
                ADMIN_TEMP_PW_EMAIL_TIMEOUT_MS
              );
            }),
          ]);
        } catch (err) {
          emailResult = {
            sent: false,
            reason: err instanceof Error ? err.message : 'SMTP_SEND_FAILED',
          };
        } finally {
          if (emailTimeoutId) clearTimeout(emailTimeoutId);
        }

        const responseRequests = (committedState.passwordResetRequests || []).map((r) =>
          resolvedRequestIds.includes(r.id) ? { ...r, emailSent: emailResult.sent } : r
        );

        if (emailResult.sent && (resolvedRequestIds.length > 0 || createdNotificationId)) {
          const idsToMarkSent = new Set(resolvedRequestIds);
          void updateDatabaseState((draft) => {
            if (Array.isArray(draft.passwordResetRequests) && idsToMarkSent.size > 0) {
              draft.passwordResetRequests.forEach((r) => {
                if (idsToMarkSent.has(r.id)) {
                  r.emailSent = true;
                }
              });
            }
            if (createdNotificationId) {
              const existingNotif = (draft.emailNotifications || []).find(
                (n) => n.id === createdNotificationId
              );
              if (existingNotif) {
                existingNotif.body = `Administrator ${viewer.name} issued a temporary password for your account and dispatched it via email to ${resolvedUser.email}.`;
              }
            }
            return draft;
          }).catch((err) => {
            console.warn('Background password reset delivery status update failed:', err);
          });
        }

        broadcastRealtimeEvent('members:updated', { userId: resolvedUser.id });
        broadcastRealtimeEvent('notification:created', { type: 'cooperative_notice' });
        broadcastRealtimeEvent('audit:updated', {
          action: 'ADMIN_TEMP_PASSWORD_RESET',
          resourceType: 'auth',
          resourceId: resolvedUser.id,
        });

        res.json({
          ok: true,
          emailSent: emailResult.sent,
          emailProvider: 'smtp',
          emailReason: emailResult.reason,
          emailError: emailResult.reason,
          recipientEmail: resolvedUser.email,
          memberName: resolvedUser.name,
          memberCode: resolvedUser.memberCode,
          tempPassword: emailResult.sent ? undefined : generatedTemp,
          requests: responseRequests,
        });
      } catch (err) {
        console.error('Admin temp password reset error:', err);
        res.status(500).json({ error: 'Failed to reset member password.' });
      }
    }
  );


}
