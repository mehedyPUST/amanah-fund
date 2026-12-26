import type { Router } from 'express';
import {
  appendAuditLog,
  assertStepUpTotp,
  broadcastRealtimeEvent,
  buildMemberSummaries,
  crypto,
  decryptActivationOtpForEmailDelivery,
  decryptAdminActivationView,
  extractUserCanonicalMobile,
  generateNextAmanahMemberId,
  issueMemberActivationInState,
  loadDatabaseState,
  normalizeBdMobile,
  parseMultipleBdMobiles,
  requireAuth,
  requireRole,
  resolvePreApprovedPhonesWithJoinStatus,
  sendMemberActivationCodesEmail,
  updateDatabaseState,
  type AuthenticatedRequest,
  type PreApprovedPhoneRecord,
  type StoredUser,
} from '../shared.ts';



export function registerOnboardingAndPhonesRoutes(apiRouter: Router): void {
  apiRouter.get(
    '/admin/registrations/pending',
    requireAuth,
    requireRole(['admin']),
    async (_req: AuthenticatedRequest, res) => {
      try {
        const state = await loadDatabaseState();
        const registrations = buildMemberSummaries(state, true)
          .filter((m) => m.status === 'pending_approval' || m.status === 'pending_activation')
          .sort((a, b) => {
            if (a.status !== b.status) {
              return a.status === 'pending_approval' ? -1 : 1;
            }
            return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
          });
        let suggestedNextMemberCode: string | undefined;
        try {
          suggestedNextMemberCode = generateNextAmanahMemberId(state.users);
        } catch {
          suggestedNextMemberCode = undefined;
        }
        res.json({ registrations, suggestedNextMemberCode });
      } catch (err) {
        console.error('Pending registrations load error:', err);
        res.status(500).json({ error: 'Failed to load pending user registrations.' });
      }
    }
  );

  apiRouter.post(
    '/admin/members/:id/issue-activation',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!(await assertStepUpTotp(req, res))) return;
        const id = String(req.params.id || '');
        const customMemberCode =
          typeof req.body?.memberCode === 'string' && req.body.memberCode.trim()
            ? req.body.memberCode.trim()
            : undefined;
        const viewer = req.authUser!;

        let issuedInfo: {
          email: string;
          name: string;
          memberCode: string;
          otp: string;
          issuedAt: string;
        } | null = null;

        let nextState = await updateDatabaseState((draft) => {
          const issued = issueMemberActivationInState(draft, {
            targetUserId: id,
            admin: viewer,
            customMemberCode,
          });
          for (const entry of draft.preApprovedPhones || []) {
            if (entry.joinedUserId === issued.user.id) {
              entry.joinedMemberCode = issued.memberCode;
              entry.joinedMemberName = issued.user.name;
            }
          }
          issuedInfo = {
            email: issued.user.email,
            name: issued.user.name,
            memberCode: issued.memberCode,
            otp: issued.otp,
            issuedAt: issued.issuedAt,
          };
          return draft;
        });

        if (!issuedInfo) {
          res.status(404).json({ error: 'Applicant account not found.' });
          return;
        }

        const info = issuedInfo as {
          email: string;
          name: string;
          memberCode: string;
          otp: string;
          issuedAt: string;
        };

        let emailSent = false;
        let emailReason: string | undefined;
        try {
          const emailRes = await Promise.race([
            sendMemberActivationCodesEmail({
              to: info.email,
              memberName: info.name,
              memberCode: info.memberCode,
              otp: info.otp,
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
          emailReason = emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
          console.warn('[EmailService] Activation codes email failed safely:', emailReason);
        }

        nextState = await updateDatabaseState((draft) => {
          const target = draft.users.find((u) => u.id === id);
          if (target?.activationMeta) {
            target.activationMeta.emailSent = emailSent;
            target.activationMeta.emailSentAt = emailSent ? new Date().toISOString() : undefined;
            target.activationMeta.emailError = emailSent ? undefined : emailReason;
          }
          return draft;
        });

        const allMembers = buildMemberSummaries(nextState, true);
        const registrations = allMembers
          .filter((m) => m.status === 'pending_approval' || m.status === 'pending_activation')
          .sort((a, b) => {
            if (a.status !== b.status) {
              return a.status === 'pending_approval' ? -1 : 1;
            }
            return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
          });

        broadcastRealtimeEvent('members:updated', { userId: id });
        broadcastRealtimeEvent('notification:created', { type: 'signup_activation_issued' });
        broadcastRealtimeEvent('audit:updated', {
          action: 'MEMBER_ACTIVATION_CODES_ISSUED',
          resourceType: 'auth',
          resourceId: id,
        });

        let suggestedNextMemberCode: string | undefined;
        try {
          suggestedNextMemberCode = generateNextAmanahMemberId(nextState.users);
        } catch {
          suggestedNextMemberCode = undefined;
        }

        res.json({
          members: allMembers,
          registrations,
          suggestedNextMemberCode,
          memberCode: info.memberCode,
          issuedAt: info.issuedAt,
          emailSent,
          emailReason,
        });
      } catch (err) {
        if (err instanceof Error) {
          if (err.message === 'USER_NOT_FOUND') {
            res.status(404).json({ error: 'Applicant account not found.' });
            return;
          }
          if (err.message === 'USER_ALREADY_ACTIVE') {
            res.status(400).json({ error: 'This member account is already active.' });
            return;
          }
          if (err.message === 'USER_SUSPENDED') {
            res.status(400).json({ error: 'Cannot issue activation codes for a suspended account.' });
            return;
          }
          if (err.message === 'INVALID_MEMBER_CODE') {
            res.status(400).json({
              error: 'Invalid Member ID format. Use letters, numbers, and hyphens (e.g. AC001, AC002).',
            });
            return;
          }
          if (err.message === 'MEMBER_CODE_IN_USE') {
            res.status(409).json({
              error: 'That Member ID is already assigned to another member. Choose a unique Member ID.',
            });
            return;
          }
          if (err.message === 'SELF_REG_MEMBER_CODE_EXHAUSTED') {
            res.status(409).json({
              error:
                'All self-registration Member IDs (AC001–AC025) are already allocated. Specify a custom Member ID to issue activation.',
            });
            return;
          }
        }
        console.error('Issue member activation error:', err);
        res.status(500).json({ error: 'Failed to generate activation codes.' });
      }
    }
  );

  apiRouter.post(
    '/admin/members/:id/resend-activation-email',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id || '');
        const viewer = req.authUser!;
        const state = await loadDatabaseState();
        const target = state.users.find((u) => u.id === id);

        if (!target) {
          res.status(404).json({ error: 'Member account not found.' });
          return;
        }
        if (target.status !== 'pending_activation') {
          res.status(400).json({
            error: 'Activation emails can only be resent for accounts awaiting activation.',
          });
          return;
        }

        const creds = decryptAdminActivationView(target);
        const serverOtp = decryptActivationOtpForEmailDelivery(target);
        if (!creds || !serverOtp) {
          res.status(400).json({
            error: 'No active 6-digit OTP is stored for this member. Re-issue activation codes instead.',
          });
          return;
        }

        let emailSent = false;
        let emailReason: string | undefined;
        try {
          const emailRes = await Promise.race([
            sendMemberActivationCodesEmail({
              to: target.email,
              memberName: target.name,
              memberCode: creds.memberCode,
              otp: serverOtp,
              adminName: viewer.name,
              fundName: state.fundConfig.fundName,
              templateOverrides: state.fundConfig.emailTemplates,
            }),
            new Promise<{ sent: false; reason: string }>((resolve) =>
              setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
            ),
          ]);
          emailSent = emailRes.sent;
          emailReason = emailRes.reason;
        } catch (emailErr) {
          emailSent = false;
          emailReason = emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
        }

        const nextState = await updateDatabaseState((draft) => {
          const userInDraft = draft.users.find((u) => u.id === id);
          if (userInDraft?.activationMeta) {
            userInDraft.activationMeta.emailSent = emailSent;
            userInDraft.activationMeta.emailSentAt = emailSent
              ? new Date().toISOString()
              : userInDraft.activationMeta.emailSentAt;
            userInDraft.activationMeta.emailError = emailSent ? undefined : emailReason;
          }
          appendAuditLog(draft, {
            actor: viewer,
            action: 'MEMBER_ACTIVATION_EMAIL_RESENT',
            resourceType: 'auth',
            resourceId: id,
            summary: `${viewer.name} resent Member ID (${creds.memberCode}) & activation OTP email to ${target.name} (${emailSent ? 'sent' : emailReason || 'failed'})`,
            payload: {
              targetUserId: id,
              memberCode: creds.memberCode,
              emailSent,
              emailReason,
            },
          });
          return draft;
        });

        const allMembers = buildMemberSummaries(nextState, true);
        const registrations = allMembers
          .filter((m) => m.status === 'pending_approval' || m.status === 'pending_activation')
          .sort((a, b) => {
            if (a.status !== b.status) {
              return a.status === 'pending_approval' ? -1 : 1;
            }
            return new Date(b.joinedAt).getTime() - new Date(a.joinedAt).getTime();
          });

        broadcastRealtimeEvent('members:updated', { userId: id });
        broadcastRealtimeEvent('audit:updated', {
          action: 'MEMBER_ACTIVATION_EMAIL_RESENT',
          resourceType: 'auth',
          resourceId: id,
        });

        res.json({
          emailSent,
          emailReason,
          memberCode: creds.memberCode,
          members: allMembers,
          registrations,
        });
      } catch (err) {
        console.error('Resend activation email error:', err);
        res.status(500).json({ error: 'Failed to resend activation email.' });
      }
    }
  );

  apiRouter.get(
    ['/admin/pre-approved-phones', '/admin/preapproved-phones'],
    requireAuth,
    requireRole(['admin']),
    async (_req: AuthenticatedRequest, res) => {
      try {
        const state = await loadDatabaseState();
        const phones = resolvePreApprovedPhonesWithJoinStatus(
          state.preApprovedPhones,
          state.users
        );
        res.json({ phones });
      } catch (err) {
        console.error('List pre-approved phones error:', err);
        res.status(500).json({ error: 'Failed to load pre-approved phone numbers.' });
      }
    }
  );

  apiRouter.post(
    ['/admin/pre-approved-phones', '/admin/preapproved-phones'],
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const rawInput =
          typeof req.body?.phones === 'string'
            ? req.body.phones
            : typeof req.body?.phone === 'string'
              ? req.body.phone
              : '';
        const label =
          typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 80) : '';

        const { valid, invalid } = parseMultipleBdMobiles(rawInput);
        if (valid.length === 0) {
          res.status(400).json({
            error:
              invalid.length > 0
                ? `Invalid Bangladeshi mobile number format: ${invalid.slice(0, 3).join(', ')}. Expected 11 digits (01XXXXXXXXX).`
                : 'Enter a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX).',
          });
          return;
        }

        const added: string[] = [];
        const duplicates: string[] = [];

        const nextState = await updateDatabaseState((draft) => {
          draft.preApprovedPhones = Array.isArray(draft.preApprovedPhones)
            ? draft.preApprovedPhones
            : [];
          const existingSet = new Set(
            draft.preApprovedPhones.map((item) => normalizeBdMobile(item.phone) || item.phone)
          );
          const existingUserByMobile = new Map<string, StoredUser>();
          for (const u of draft.users || []) {
            const m = extractUserCanonicalMobile(u);
            if (m && !existingUserByMobile.has(m)) {
              existingUserByMobile.set(m, u);
            }
          }
          const nowIso = new Date().toISOString();
          const newRecords: PreApprovedPhoneRecord[] = [];

          for (const phone of valid) {
            if (existingSet.has(phone)) {
              duplicates.push(phone);
              continue;
            }
            existingSet.add(phone);
            added.push(phone);
            const alreadyJoinedUser = existingUserByMobile.get(phone);
            newRecords.push({
              id: `prephone-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
              phone,
              ...(label ? { label } : {}),
              addedById: viewer.id,
              addedByName: viewer.name,
              addedAt: nowIso,
              ...(alreadyJoinedUser
                ? {
                  joinedUserId: alreadyJoinedUser.id,
                  joinedMemberName: alreadyJoinedUser.name,
                  joinedMemberCode: alreadyJoinedUser.memberCode,
                  joinedAt: alreadyJoinedUser.joinedAt,
                }
                : {}),
            });
          }

          if (newRecords.length > 0) {
            draft.preApprovedPhones = [...newRecords, ...draft.preApprovedPhones];
            appendAuditLog(draft, {
              actor: viewer,
              action: 'PREAPPROVED_PHONES_ADDED',
              resourceType: 'auth',
              resourceId: newRecords.map((r) => r.id).join(','),
              summary: `${viewer.name} added ${newRecords.length} pre-approved mobile number(s) for automatic OTP issuance`,
              payload: {
                added,
                duplicates,
                invalid,
                ...(label ? { label } : {}),
              },
            });
          }
          return draft;
        });

        if (added.length > 0) {
          broadcastRealtimeEvent('preapproved-phones:updated', { added });
          broadcastRealtimeEvent('audit:updated', {
            action: 'PREAPPROVED_PHONES_ADDED',
            resourceType: 'auth',
          });
        }

        res.status(added.length > 0 ? 201 : 200).json({
          phones: resolvePreApprovedPhonesWithJoinStatus(
            nextState.preApprovedPhones,
            nextState.users
          ),
          added,
          duplicates,
          invalid,
        });
      } catch (err) {
        console.error('Add pre-approved phone error:', err);
        res.status(500).json({ error: 'Failed to add pre-approved phone number(s).' });
      }
    }
  );

  apiRouter.delete(
    ['/admin/pre-approved-phones/:id', '/admin/preapproved-phones/:id'],
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const viewer = req.authUser!;
        const id = String(req.params.id || '').trim();
        if (!id) {
          res.status(400).json({ error: 'Phone record ID is required.' });
          return;
        }

        let removedRecord: PreApprovedPhoneRecord | null = null;
        const nextState = await updateDatabaseState((draft) => {
          draft.preApprovedPhones = Array.isArray(draft.preApprovedPhones)
            ? draft.preApprovedPhones
            : [];
          const index = draft.preApprovedPhones.findIndex((item) => item.id === id);
          if (index === -1) {
            throw new Error('PREAPPROVED_PHONE_NOT_FOUND');
          }
          removedRecord = draft.preApprovedPhones[index];
          draft.preApprovedPhones.splice(index, 1);

          appendAuditLog(draft, {
            actor: viewer,
            action: 'PREAPPROVED_PHONE_REMOVED',
            resourceType: 'auth',
            resourceId: removedRecord.id,
            summary: `${viewer.name} removed pre-approved mobile number ${removedRecord.phone}`,
            payload: {
              id: removedRecord.id,
              phone: removedRecord.phone,
              label: removedRecord.label,
            },
          });
          return draft;
        });

        broadcastRealtimeEvent('preapproved-phones:updated', { removedId: id });
        broadcastRealtimeEvent('audit:updated', {
          action: 'PREAPPROVED_PHONE_REMOVED',
          resourceType: 'auth',
          resourceId: id,
        });

        res.json({
          ok: true,
          id,
          phones: resolvePreApprovedPhonesWithJoinStatus(
            nextState.preApprovedPhones,
            nextState.users
          ),
        });
      } catch (err) {
        if (err instanceof Error && err.message === 'PREAPPROVED_PHONE_NOT_FOUND') {
          res.status(404).json({ error: 'Pre-approved phone entry not found.' });
          return;
        }
        console.error('Remove pre-approved phone error:', err);
        res.status(500).json({ error: 'Failed to remove pre-approved phone number.' });
      }
    }
  );

}
