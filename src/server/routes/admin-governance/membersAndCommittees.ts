import type { Router } from 'express';
import {
  archiveAndRenewCommitteeTermInState,
  broadcastRealtimeEvent,
  buildCommitteesOverview,
  buildMemberPublicProfile,
  buildMemberSummaries,
  createCommitteeTermInState,
  decryptSensitiveObject,
  extractBdDistrict,
  isAdminOnlyUser,
  loadDatabaseState,
  removeCommitteeMemberInState,
  requireAuth,
  requireRole,
  resolveMonthlyContributionTarget,
  updateCommitteeTermInState,
  updateDatabaseState,
  type AuthenticatedRequest,
  type CommitteeKey,
  type UserRegistrationDetails,
} from '../shared.ts';


export function registerMembersAndCommitteesRoutes(apiRouter: Router): void {
  apiRouter.get('/members/active', requireAuth, async (_req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const summaries = buildMemberSummaries(state, true);
      const activeMembers = summaries
        .filter((m) => m.status === 'active' && !isAdminOnlyUser(m))
        .map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          role: m.role,
          roles: m.roles,
          memberCode: m.memberCode,
          status: m.status,
          joinedAt: m.joinedAt,
          photoUrl: m.registrationDetails?.photoUrl || m.photoUrl,
          mobile: m.registrationDetails?.mobile || m.phoneMasked || 'Not provided',
          occupation: m.registrationDetails?.occupation || undefined,
          companyOrganization: m.registrationDetails?.companyOrganization || undefined,
          presentDistrict: extractBdDistrict(
            m.registrationDetails?.presentAddressDetails,
            m.registrationDetails?.presentAddress
          ),
          totalContributed: m.totalContributed,
          approvedContributionsCount: m.approvedContributionsCount,
          monthlyTarget: resolveMonthlyContributionTarget(state.fundConfig),
        }))
        .sort((a, b) => a.memberCode.localeCompare(b.memberCode));

      res.json({ members: activeMembers });
    } catch (err) {
      console.error('Active members directory error:', err);
      res.status(500).json({ error: 'Failed to load active members directory.' });
    }
  });

  apiRouter.get('/members/:id/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const memberId = String(req.params.id || '').trim();
      if (!memberId) {
        res.status(400).json({ error: 'Member ID is required.' });
        return;
      }

      const state = await loadDatabaseState();
      const profile = buildMemberPublicProfile(state, memberId, req.authUser!);
      if (!profile) {
        res.status(404).json({ error: 'Verified member profile not found.' });
        return;
      }

      res.json({ profile });
    } catch (err) {
      console.error('Member public profile error:', err);
      res.status(500).json({ error: 'Failed to load member profile.' });
    }
  });

  apiRouter.get('/members/:id/kyc', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const memberId = String(req.params.id || '').trim();
      if (!memberId) {
        res.status(400).json({ error: 'Member ID is required.' });
        return;
      }

      const state = await loadDatabaseState();
      const target = state.users.find((u) => u.id === memberId);
      if (
        !target ||
        ((target.status !== 'active' || isAdminOnlyUser(target)) && req.authUser?.role !== 'admin')
      ) {
        res.status(404).json({ error: 'Verified member KYC record not found.' });
        return;
      }

      let registrationDetails: UserRegistrationDetails | null = null;
      if (target.encryptedRegistrationDetails) {
        try {
          registrationDetails = decryptSensitiveObject<UserRegistrationDetails>(
            target.encryptedRegistrationDetails
          );
        } catch {
          registrationDetails = null;
        }
      }

      res.json({
        kyc: {
          memberId: target.id,
          applicantName: target.name,
          email: target.email,
          memberCode: target.memberCode,
          status: target.status,
          submittedAt: target.joinedAt,
          fundName: 'Amanah Cooperative',
          registrationDetails,
        },
      });
    } catch (err) {
      console.error('Member KYC preview error:', err);
      res.status(500).json({ error: 'Failed to load member KYC dossier.' });
    }
  });

  apiRouter.get('/committees', requireAuth, async (_req: AuthenticatedRequest, res) => {
    try {
      const state = await loadDatabaseState();
      const committees = buildCommitteesOverview(state);
      res.json({ committees });
    } catch (err) {
      console.error('Committees overview error:', err);
      res.status(500).json({ error: 'Failed to load organizational committees.' });
    }
  });

  apiRouter.post(
    '/admin/committees',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const body = (req.body || {}) as {
          title?: string;
          startDate?: string;
          endDate?: string;
          endDateMode?: 'auto' | 'custom';
          notes?: string;
          shuraMemberIds?: string[];
          accountsMemberIds?: string[];
          bankHolderMemberIds?: string[];
          smsReceiverMemberId?: string | null;
          smsReceiverMemberIds?: unknown;
          archivePrevious?: boolean;
        };
        const viewer = req.authUser!;
        let createdId = '';

        const nextState = await updateDatabaseState((draft) => {
          const created = createCommitteeTermInState(draft, viewer, body);
          createdId = created.id;
          return draft;
        });

        broadcastRealtimeEvent('committee:updated', { termId: createdId, action: 'created' });
        broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_TERM_CREATED' });
        res.status(201).json({ committees: buildCommitteesOverview(nextState) });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to create committee term.';
        const status =
          /already exists/i.test(message)
            ? 409
            : /limit|duplicate|general member|format|earlier|invalid|active account|sms receiver|bank account holder|1 person|only 1|end date mode|custom end date|filled|effective period/i.test(
              message
            )
              ? 400
              : 500;
        res.status(status).json({ error: message });
      }
    }
  );

  apiRouter.patch(
    '/admin/committees/:id',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id || '');
        const body = (req.body || {}) as {
          title?: string;
          startDate?: string;
          endDate?: string;
          endDateMode?: 'auto' | 'custom';
          notes?: string;
          shuraMemberIds?: string[];
          accountsMemberIds?: string[];
          bankHolderMemberIds?: string[];
          smsReceiverMemberId?: string | null;
          smsReceiverMemberIds?: unknown;
        };
        const viewer = req.authUser!;

        const nextState = await updateDatabaseState((draft) => {
          updateCommitteeTermInState(draft, viewer, id, body);
          return draft;
        });

        broadcastRealtimeEvent('committee:updated', { termId: id, action: 'updated' });
        broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_TERM_UPDATED' });
        res.json({ committees: buildCommitteesOverview(nextState) });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update committee term.';
        const status = /not found/i.test(message)
          ? 404
          : /archived|limit|duplicate|general member|format|earlier|invalid|active account|sms receiver|bank account holder|1 person|only 1|end date mode|custom end date|filled|effective period/i.test(
            message
          )
            ? 400
            : 500;
        res.status(status).json({ error: message });
      }
    }
  );

  apiRouter.delete(
    '/admin/committees/:id/:committeeKey/members/:memberId',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id || '');
        const rawKey = String(req.params.committeeKey || '').trim();
        const memberId = String(req.params.memberId || '').trim();
        const validKeys: CommitteeKey[] = ['shura', 'accounts', 'bank_holders'];
        if (!validKeys.includes(rawKey as CommitteeKey)) {
          res.status(400).json({ error: 'Invalid committee key.' });
          return;
        }
        const committeeKey = rawKey as CommitteeKey;
        const viewer = req.authUser!;

        const nextState = await updateDatabaseState((draft) => {
          removeCommitteeMemberInState(draft, viewer, id, committeeKey, memberId);
          return draft;
        });

        broadcastRealtimeEvent('committee:updated', {
          termId: id,
          committeeKey,
          removedMemberId: memberId,
          action: 'member_removed',
        });
        broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_MEMBER_REMOVED' });
        res.json({ committees: buildCommitteesOverview(nextState) });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to remove member from committee.';
        const status = /not found|not currently assigned/i.test(message)
          ? 404
          : /archived|invalid/i.test(message)
            ? 400
            : 500;
        res.status(status).json({ error: message });
      }
    }
  );

  apiRouter.post(
    '/admin/committees/:id/renew',
    requireAuth,
    requireRole(['admin']),
    async (req: AuthenticatedRequest, res) => {
      try {
        const id = String(req.params.id || '');
        const body = (req.body || {}) as {
          title?: string;
          startDate?: string;
          endDate?: string;
          endDateMode?: 'auto' | 'custom';
          notes?: string;
          shuraMemberIds?: string[];
          accountsMemberIds?: string[];
          bankHolderMemberIds?: string[];
          smsReceiverMemberId?: string | null;
          smsReceiverMemberIds?: unknown;
        };
        const viewer = req.authUser!;
        let newTermId = '';

        const nextState = await updateDatabaseState((draft) => {
          const result = archiveAndRenewCommitteeTermInState(draft, viewer, id, body);
          newTermId = result.newTerm.id;
          return draft;
        });

        broadcastRealtimeEvent('committee:updated', {
          archivedTermId: id,
          newTermId,
          action: 'renewed',
        });
        broadcastRealtimeEvent('audit:updated', { action: 'COMMITTEE_TERM_RENEWED' });
        res.status(201).json({ committees: buildCommitteesOverview(nextState) });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to renew 1-year committee.';
        const status = /not found/i.test(message)
          ? 404
          : /active|limit|duplicate|general member|format|earlier|invalid|active account|sms receiver|bank account holder|1 person|only 1|end date mode|custom end date|filled|effective period/i.test(
            message
          )
            ? 400
            : 500;
        res.status(status).json({ error: message });
      }
    }
  );

}
