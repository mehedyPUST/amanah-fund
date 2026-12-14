import { describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { sanitizeUser, signAuthToken } from '../src/server/auth.ts';
import { buildManagerCycleSchedule, evaluateLoanEligibility } from '../src/server/coopService.ts';
import type { StoredUser, VaultState } from '../src/server/db.ts';
import {
  isAdminOnlyUser,
  normalizeUserRoles,
  resolveEffectiveSessionRole,
  sanitizeRoleArray,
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
      maxLoansPerYear: 2,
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
  it('normalizes legacy single-role and deduplicates/sorts multi-role arrays', () => {
    expect(normalizeUserRoles('manager')).toEqual(['manager']);
    expect(normalizeUserRoles('member', ['member', 'admin', 'invalid' as never, 'member'])).toEqual([
      'admin',
      'member',
    ]);
    expect(sanitizeRoleArray(['member', 'manager', 'admin', 'superuser'])).toEqual([
      'admin',
      'manager',
      'member',
    ]);
    expect(normalizeUserRoles(undefined, [])).toEqual(['member']);
  });

  it('never escalates to a role absent from granted roles', () => {
    const granted = ['manager', 'member'] as const;
    expect(resolveEffectiveSessionRole(granted, 'member', 'manager')).toBe('member');
    expect(resolveEffectiveSessionRole(granted, 'admin', 'manager')).toBe('manager');
    expect(resolveEffectiveSessionRole(['member'], 'admin', 'member')).toBe('member');
    expect(resolveEffectiveSessionRole(['admin', 'member'], 'manager', 'admin')).toBe('admin');
  });

  it('distinguishes pure admin governance accounts from dual-role members', () => {
    const pureAdmin = makeUser({ id: 'pure-admin', role: 'admin', roles: ['admin'] });
    const dualAdminMember = makeUser({ id: 'dual-1', role: 'admin', roles: ['admin', 'member'] });
    const dualManager = makeUser({ id: 'dual-2', role: 'manager', roles: ['admin', 'manager'] });

    expect(isAdminOnlyUser(pureAdmin)).toBe(true);
    expect(isAdminOnlyUser(dualAdminMember)).toBe(false);
    expect(isAdminOnlyUser(dualManager)).toBe(false);

    expect(userHasRole(dualAdminMember, 'admin')).toBe(true);
    expect(userHasRole(dualAdminMember, 'member')).toBe(true);
    expect(userHasRole(dualAdminMember, 'manager')).toBe(false);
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

  it('embeds the selected activeRole claim in signed session JWTs', () => {
    const user = makeUser({ role: 'admin', roles: ['admin', 'manager', 'member'] });
    const token = signAuthToken(user, 'manager');
    const decoded = jwt.decode(token) as { sub?: string; role?: string; activeRole?: string } | null;
    expect(decoded?.sub).toBe(user.id);
    expect(decoded?.role).toBe('manager');
    expect(decoded?.activeRole).toBe('manager');
  });

  it('enforces active session role in loan eligibility and includes dual-role users in manager cycles', () => {
    const pureAdmin = makeUser({ id: 'pure-admin', role: 'admin', roles: ['admin'], memberCode: 'AC001' });
    const dualUser = makeUser({
      id: 'dual-user',
      role: 'admin',
      roles: ['admin', 'manager', 'member'],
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

    // Dual-role user in admin session mode must switch to member/manager mode to apply
    const dualAsAdmin = evaluateLoanEligibility(state, dualUser.id, refDate, 'admin');
    expect(dualAsAdmin.eligible).toBe(false);
    expect(dualAsAdmin.reasons[0]).toContain('Member or Manager session role');

    // Same user after switching session role to member passes role gate
    const dualAsMember = evaluateLoanEligibility(state, dualUser.id, refDate, 'member');
    expect(dualAsMember.eligible).toBe(true);

    // Manager cycle excludes pure admin, includes dual-role member & designates them as manager
    const schedule = buildManagerCycleSchedule(state, refDate);
    expect(schedule.eligibleMembersCount).toBe(2);
    expect(schedule.activeDesignatedManagers.map((m) => m.id)).toEqual(['dual-user']);
  });
});
