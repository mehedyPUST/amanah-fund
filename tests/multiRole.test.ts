import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { attachCooperativeRoles, sanitizeUser, signAuthToken } from '../src/server/auth.ts';
import { evaluateLoanEligibility } from '../src/server/coopService.ts';
import type { StoredUser, VaultState } from '../src/server/db.ts';
import { getEffectiveCommitteeAccess } from '../src/server/loanWorkflowService.ts';
import {
  isAdminOnlyUser,
  normalizeUserRoles,
  resolveAvailableCooperativeRoles,
  resolveEffectiveActingRole,
  resolveEffectiveSessionRole,
  sanitizeRoleArray,
  toBaseUserRole,
  userHasRole,
} from '../src/utils/roles.ts';

function makeUser(overrides: Partial<StoredUser> = {}): StoredUser {
  return {
    id: 'user-multi-1',
    name: 'Nadia Rahman',
    email: 'nadia@example.com',
    passwordHash: 'hashed-secret',
    role: 'admin',
    roles: ['admin', 'member'],
    memberCode: 'AC010',
    status: 'active',
    joinedAt: '2026-01-15T00:00:00.000Z',
    ...overrides,
  };
}

function makeMinimalVault(users: StoredUser[]): VaultState {
  return {
    users,
    fundConfig: {
      id: 'default',
      fundName: 'Amanah Shariah Cooperative (VISION-36)',
      currency: 'BDT',
      monthlyContributionAmount: 5000,
      maxLoanAmount: 50000,
      maxInstallmentMonths: 10,
      voteThresholdNumerator: 2,
      voteThresholdDenominator: 3,
      maturityDate: '2036-12-31',
      projectStartDate: '2026-01-01',
      halalInvestmentThesis: 'Real economy halal ventures',
      updatedAt: '2026-01-01T00:00:00.000Z',
      updatedBy: 'user-admin-only',
    },
    contributions: [],
    loans: [],
    halalProjects: [],
    emailNotifications: [],
    auditLogs: [],
    communityPosts: [],
  };
}

describe('Multi-role utilities & session role resolution', () => {
  it('coerces legacy manager role to member and deduplicates/sorts multi-role arrays', () => {
    expect(normalizeUserRoles('manager')).toEqual(['member']);
    expect(normalizeUserRoles('member', ['member', 'admin', 'invalid' as never, 'member'])).toEqual([
      'admin',
      'member',
    ]);
    expect(sanitizeRoleArray(['member', 'manager', 'admin', 'superuser'])).toEqual([
      'admin',
      'member',
    ]);
    expect(normalizeUserRoles(undefined, [])).toEqual(['member']);
  });

  it('never escalates to a role absent from granted roles', () => {
    const granted = ['admin', 'member'] as const;
    expect(resolveEffectiveSessionRole(granted, 'member', 'admin')).toBe('member');
    expect(resolveEffectiveSessionRole(granted, 'manager', 'admin')).toBe('member');
    expect(resolveEffectiveSessionRole(['member'], 'admin', 'member')).toBe('member');
    expect(resolveEffectiveSessionRole(['admin', 'member'], 'admin', 'member')).toBe('admin');
  });

  it('distinguishes pure admin governance accounts from dual-role members', () => {
    const pureAdmin = makeUser({ id: 'pure-admin', role: 'admin', roles: ['admin'] });
    const dualAdminMember = makeUser({ id: 'dual-1', role: 'admin', roles: ['admin', 'member'] });
    const legacyManager = makeUser({ id: 'dual-2', role: 'manager' as never, roles: ['admin', 'manager' as never] });

    expect(isAdminOnlyUser(pureAdmin)).toBe(true);
    expect(isAdminOnlyUser(dualAdminMember)).toBe(false);
    expect(isAdminOnlyUser(legacyManager)).toBe(false);

    expect(userHasRole(dualAdminMember, 'admin')).toBe(true);
    expect(userHasRole(dualAdminMember, 'member')).toBe(true);
    expect(userHasRole(legacyManager, 'member')).toBe(true);
  });
});

describe('Session tokens, sanitization, and cooperative business logic', () => {
  it('sanitizes PublicUser with the active session role while exposing all granted roles', () => {
    const user = makeUser({
      role: 'admin',
      roles: ['admin', 'member'],
      mobileOverviewIcons: {
        services: ['site-settings', 'manager-desk', 'community'],
        more: ['site-activity', 'pay-monthly-contribution'],
      },
    });

    const asAdmin = sanitizeUser(user, 'admin');
    expect(asAdmin.role).toBe('admin');
    expect(asAdmin.roles).toEqual(['admin', 'member']);
    expect(asAdmin.mobileOverviewIcons?.services).toContain('site-settings');
    expect(asAdmin.mobileOverviewIcons?.services).toContain('manager-desk');

    const asMember = sanitizeUser(user, 'member');
    expect(asMember.role).toBe('member');
    expect(asMember.roles).toEqual(['admin', 'member']);
    expect(asMember.mobileOverviewIcons?.services).not.toContain('site-settings');
    expect(asMember.mobileOverviewIcons?.services).not.toContain('manager-desk');
    expect(asMember.mobileOverviewIcons?.services).toContain('community');
    expect(asMember.mobileOverviewIcons?.more).not.toContain('site-activity');
    expect(asMember.mobileOverviewIcons?.more).toContain('pay-monthly-contribution');

    // Attempted privilege escalation falls back to granted primary role
    const tampered = sanitizeUser(makeUser({ role: 'member', roles: ['member'] }), 'admin');
    expect(tampered.role).toBe('member');
    expect(tampered.roles).toEqual(['member']);
  });

  it('embeds the selected activeRole claim in signed session JWTs and coerces legacy manager', () => {
    const user = makeUser({ role: 'admin', roles: ['admin', 'member'] });
    const adminToken = signAuthToken(user, 'admin');
    const decodedAdmin = jwt.decode(adminToken) as { sub?: string; role?: string; activeRole?: string } | null;
    expect(decodedAdmin?.sub).toBe(user.id);
    expect(decodedAdmin?.role).toBe('admin');
    expect(decodedAdmin?.activeRole).toBe('admin');

    const legacyToken = signAuthToken(user, 'manager' as never);
    const decodedLegacy = jwt.decode(legacyToken) as { role?: string; activeRole?: string } | null;
    expect(decodedLegacy?.role).toBe('member');
    expect(decodedLegacy?.activeRole).toBe('member');
  });

  it('enforces active session role in loan eligibility for dual-role users', () => {
    const pureAdmin = makeUser({ id: 'pure-admin', role: 'admin', roles: ['admin'], memberCode: 'AC001' });
    const dualUser = makeUser({
      id: 'dual-user',
      role: 'admin',
      roles: ['admin', 'member'],
      memberCode: 'AC002',
    });
    const regularMember = makeUser({
      id: 'mem-1',
      role: 'member',
      roles: ['member'],
      memberCode: 'AC003',
    });

    const state = makeMinimalVault([pureAdmin, dualUser, regularMember]);
    state.contributions.push({
      id: 'c-dual-1',
      userId: dualUser.id,
      memberName: dualUser.name,
      memberCode: dualUser.memberCode,
      billingMonth: '2026-02',
      amount: 50000,
      channel: 'mfs',
      providerName: 'bKash',
      maskedReference: '••••1234',
      encryptedDetails: { iv: 'iv', tag: 'tag', ciphertext: 'ct', keyVersion: 'v1' },
      status: 'approved',
      submittedAt: '2026-02-05T00:00:00.000Z',
      entryHash: 'hash-dual-1',
    });
    const refDate = new Date('2026-06-15T00:00:00.000Z');

    // Pure admin can never borrow
    const pureAdminEligibility = evaluateLoanEligibility(state, pureAdmin.id, refDate, 'admin');
    expect(pureAdminEligibility.eligible).toBe(false);

    // Dual-role user in admin session mode must switch to member mode to apply
    const dualAsAdmin = evaluateLoanEligibility(state, dualUser.id, refDate, 'admin');
    expect(dualAsAdmin.eligible).toBe(false);
    expect(dualAsAdmin.reasons[0]).toContain('Switch to your Member session role');

    // Same user after switching session role to member passes role gate
    const dualAsMember = evaluateLoanEligibility(state, dualUser.id, refDate, 'member');
    expect(dualAsMember.eligible).toBe(true);
  });

  it('resolves all cooperative roles (admin, shura, accounts, bank_holder, member) and scopes committee access to actingRole', () => {
    const multiSeatUser = makeUser({
      id: 'user-all-roles',
      role: 'admin',
      roles: ['admin', 'member'],
      memberCode: 'AC020',
    });

    const available = resolveAvailableCooperativeRoles({
      grantedRoles: ['admin', 'member'],
      isShuraMember: true,
      isAccountsMember: true,
      isBankHolderMember: true,
      isSmsReceiver: true,
    });
    expect(available).toEqual(['admin', 'shura', 'accounts', 'bank_holder', 'member']);
    expect(toBaseUserRole('admin')).toBe('admin');
    expect(toBaseUserRole('shura')).toBe('member');
    expect(toBaseUserRole('accounts')).toBe('member');
    expect(toBaseUserRole('bank_holder')).toBe('member');
    expect(toBaseUserRole('member')).toBe('member');

    expect(
      resolveEffectiveActingRole({
        availableRoles: available,
        requestedActingRole: 'accounts',
        effectiveBaseRole: 'member',
      })
    ).toBe('accounts');

    const state = makeMinimalVault([multiSeatUser]);
    state.committeeTerms = [
      {
        id: 'term-active',
        termNumber: 1,
        title: 'Term 1',
        startDate: '2026-01-01',
        endDate: '2027-12-31',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        createdBy: 'Admin',
        shuraMembers: [
          {
            memberId: multiSeatUser.id,
            memberName: multiSeatUser.name,
            memberCode: multiSeatUser.memberCode,
            role: 'member',
            assignedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        accountsMembers: [
          {
            memberId: multiSeatUser.id,
            memberName: multiSeatUser.name,
            memberCode: multiSeatUser.memberCode,
            role: 'member',
            assignedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        bankHolderMembers: [
          {
            memberId: multiSeatUser.id,
            memberName: multiSeatUser.name,
            memberCode: multiSeatUser.memberCode,
            role: 'member',
            assignedAt: '2026-01-01T00:00:00.000Z',
            isSmsReceiver: true,
          },
        ],
      },
    ];

    // attachCooperativeRoles includes all held seats regardless of active role
    const asShuraPublic = attachCooperativeRoles(
      sanitizeUser(multiSeatUser, 'member', 'shura'),
      state
    );
    expect(asShuraPublic.role).toBe('member');
    expect(asShuraPublic.actingRole).toBe('shura');
    expect(asShuraPublic.availableRoles).toEqual([
      'admin',
      'shura',
      'accounts',
      'bank_holder',
      'member',
    ]);

    // Effective permissions are strictly isolated to actingRole
    const shuraAccess = getEffectiveCommitteeAccess(state, asShuraPublic);
    expect(shuraAccess.isShuraMember).toBe(true);
    expect(shuraAccess.isAccountsMember).toBe(false);
    expect(shuraAccess.isBankHolderMember).toBe(false);
    expect(shuraAccess.isSmsReceiver).toBe(false);

    const accountsAccess = getEffectiveCommitteeAccess(state, {
      id: multiSeatUser.id,
      role: 'member',
      actingRole: 'accounts',
    });
    expect(accountsAccess.isShuraMember).toBe(false);
    expect(accountsAccess.isAccountsMember).toBe(true);
    expect(accountsAccess.isBankHolderMember).toBe(false);

    const bankAccess = getEffectiveCommitteeAccess(state, {
      id: multiSeatUser.id,
      role: 'member',
      actingRole: 'bank_holder',
    });
    expect(bankAccess.isShuraMember).toBe(false);
    expect(bankAccess.isAccountsMember).toBe(false);
    expect(bankAccess.isBankHolderMember).toBe(true);
    expect(bankAccess.isSmsReceiver).toBe(true);

    const memberAccess = getEffectiveCommitteeAccess(state, {
      id: multiSeatUser.id,
      role: 'member',
      actingRole: 'member',
    });
    expect(memberAccess.isShuraMember).toBe(false);
    expect(memberAccess.isAccountsMember).toBe(false);
    expect(memberAccess.isBankHolderMember).toBe(false);
    expect(memberAccess.isSmsReceiver).toBe(false);

    // JWT embeds actingRole cleanly alongside member base role
    const accountsJwt = signAuthToken(multiSeatUser, 'member', 'accounts');
    const decoded = jwt.decode(accountsJwt) as { role?: string; actingRole?: string } | null;
    expect(decoded?.role).toBe('member');
    expect(decoded?.actingRole).toBe('accounts');
  });
});

