import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaultState } from '../src/server/db.ts';
import type { PreApprovedPhoneRecord, PublicUser } from '../src/types/coop.ts';
import { encryptSensitiveObject } from '../src/server/crypto.ts';

function buildMultiRoleVaultState(): VaultState {
  const passwordHash = bcrypt.hashSync('Password123!', 10);
  const joinedAt = '2026-01-01T00:00:00.000Z';

  return {
    fundConfig: {
      id: 'default-config',
      fundName: 'Amanah Cooperative Society',
      currency: 'BDT',
      projectStartDate: '2026-01-01',
      monthlyContributionAmount: 3000,
      monthlyDueDay: 10,
      maxLoanAmount: 50000,
      loanSavingsCapPct: 75,
      maxInstallmentMonths: 10,
      guarantorThresholdAmount: 40000,
      requiredGuarantorsCount: 1,
      voteThresholdNumerator: 2,
      voteThresholdDenominator: 3,
      maturityDate: '2035-12-31',
      halalInvestmentThesis: 'Vision-36 Halal Ventures',
      updatedAt: joinedAt,
      updatedBy: 'Admin',
    },
    users: [
      {
        id: 'u-multi',
        name: 'Multi Role Member',
        email: 'multi@amanah.test',
        role: 'admin',
        roles: ['admin', 'member'],
        memberCode: 'AC-101',
        status: 'active',
        joinedAt,
        phoneMasked: '••••1101',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
      {
        id: 'u-borrower',
        name: 'Applicant Member',
        email: 'applicant@amanah.test',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-102',
        status: 'active',
        joinedAt,
        phoneMasked: '••••1102',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
    ],
    preApprovedPhones: [] as PreApprovedPhoneRecord[],
    contributions: [],
    loans: [
      {
        id: 'loan-shura-test',
        applicationId: 'APP-SHURA-1',
        borrowerId: 'u-borrower',
        borrowerName: 'Applicant Member',
        borrowerCode: 'AC-102',
        amount: 15000,
        installmentMonths: 3,
        monthlyInstallment: 5000,
        purpose: 'Medical necessity',
        urgencyLevel: 'normal',
        priorityScore: 2000,
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'bank',
          provider: 'Islami Bank',
          disbursementAccount: '2050123456',
        }),
        status: 'pending_shura_review',
        requestedAt: '2026-04-01T00:00:00.000Z',
        votes: [],
        requiredApprovals: 5,
        totalEligibleVoters: 5,
        shuraReviews: [],
        installments: [],
        totalRepaid: 0,
        remainingBalance: 15000,
        eligibilitySnapshot: {
          noActiveLoan: true,
          noOverdueInstallments: true,
          overdueCount: 0,
          beforeMaturityDate: true,
          eligible: true,
          reasons: [],
        },
        entryHash: 'h-shura-1',
      },
    ],
    p2pAssignments: [],
    halalProjects: [],
    faqs: [],
    notices: [],
    passwordResetRequests: [],
    emailNotifications: [],
    auditLogs: [],
    communityPosts: [],
    decisionPolls: [],
    meetings: [],
    profileChangeRequests: [],
    committeeTerms: [
      {
        id: 'term-active',
        termNumber: 1,
        title: 'Year 1 Committees',
        startDate: '2026-01-01',
        endDate: '2027-12-31',
        status: 'active',
        createdAt: joinedAt,
        updatedAt: joinedAt,
        createdBy: 'Admin',
        shuraMembers: [
          {
            memberId: 'u-multi',
            memberName: 'Multi Role Member',
            memberCode: 'AC-101',
            role: 'member',
            assignedAt: joinedAt,
          },
        ],
        accountsMembers: [
          {
            memberId: 'u-multi',
            memberName: 'Multi Role Member',
            memberCode: 'AC-101',
            role: 'member',
            assignedAt: joinedAt,
          },
        ],
        bankHolderMembers: [
          {
            memberId: 'u-multi',
            memberName: 'Multi Role Member',
            memberCode: 'AC-101',
            role: 'member',
            assignedAt: joinedAt,
            isSmsReceiver: true,
          },
        ],
      },
    ],
    revokedTokens: [],
  };
}

let mockState: VaultState = buildMultiRoleVaultState();

vi.mock('../src/server/db.ts', () => ({
  initDatabase: async () => 'encrypted_local_vault' as const,
  getStorageEngine: () => 'encrypted_local_vault' as const,
  getStorageDiagnostic: () => ({
    storageEngine: 'encrypted_local_vault' as const,
    storageReason: 'missing_uri' as const,
    connectionErrorCode: null,
  }),
  loadVaultState: async () => structuredClone(mockState),
  findActiveUserByIds: async (ids: string[]) => {
    for (const id of ids) {
      const found = mockState.users.find((u) => u.id === id && u.status === 'active');
      if (found) return structuredClone(found);
    }
    return null;
  },
  loadFundConfigOnly: async () => structuredClone(mockState.fundConfig),
  loadFaqsOnly: async () => structuredClone(mockState.faqs || []),
  loadPreApprovedPhonesOnly: async () => structuredClone(mockState.preApprovedPhones || []),
  loadNoticesOnly: async () => structuredClone(mockState.notices || []),
  loadUserBootstrapSummary: async () => ({
    hasMembers: true,
    activeMembersCount: mockState.users.length,
    activeReferences: mockState.users.map((u) => ({ name: u.name, memberCode: u.memberCode })),
  }),
  updateVaultState: async (mutator: (state: VaultState) => VaultState | Promise<VaultState>) => {
    const next = await mutator(structuredClone(mockState));
    mockState = next;
    return structuredClone(mockState);
  },
  registerVaultNotificationsCommitHook: () => undefined,
  revokeSessionTokens: async () => undefined,
  findRevokedTokenIds: async () => new Set<string>(),
}));

const { apiRouter } = await import('../src/server/routes.ts');
const { signAuthToken } = await import('../src/server/auth.ts');

describe('Multi-role switching API across admin, shura, accounts, bank_holder, and member', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '4mb' }));
    app.use(cookieParser());
    app.use('/api', apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    mockState = buildMultiRoleVaultState();
  });

  it('allows switching between all held cooperative roles and enforces acting-role committee isolation', async () => {
    const multiUser = mockState.users[0];
    const borrowerUser = mockState.users[1];
    let currentToken = signAuthToken(multiUser, 'admin', 'admin');

    // Switch to accounts role -> only isAccountsMember is true on overview
    const switchAccountsRes = await fetch(`${baseUrl}/api/auth/switch-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': currentToken,
      },
      body: JSON.stringify({ role: 'accounts' }),
    });
    expect(switchAccountsRes.status).toBe(200);
    const accountsBody = (await switchAccountsRes.json()) as {
      sessionToken: string;
      user: PublicUser;
    };
    expect(accountsBody.user.role).toBe('member');
    expect(accountsBody.user.actingRole).toBe('accounts');
    expect(accountsBody.user.availableRoles).toEqual([
      'admin',
      'shura',
      'accounts',
      'bank_holder',
      'member',
    ]);
    currentToken = accountsBody.sessionToken;

    const accountsOverviewRes = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { 'x-amanah-session': currentToken },
    });
    expect(accountsOverviewRes.status).toBe(200);
    const accountsOverview = (await accountsOverviewRes.json()) as {
      personal: {
        isShuraMember: boolean;
        isAccountsMember: boolean;
        isBankHolderMember: boolean;
        isSmsReceiver: boolean;
      };
    };
    expect(accountsOverview.personal.isAccountsMember).toBe(true);
    expect(accountsOverview.personal.isShuraMember).toBe(false);
    expect(accountsOverview.personal.isBankHolderMember).toBe(false);

    // Shura review is blocked while acting as accounts
    const blockedShuraRes = await fetch(`${baseUrl}/api/loans/loan-shura-test/shura-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': currentToken,
      },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(blockedShuraRes.status).toBe(403);

    // Switch to shura -> shura review succeeds and isAccountsMember is false
    const switchShuraRes = await fetch(`${baseUrl}/api/auth/switch-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': currentToken,
      },
      body: JSON.stringify({ role: 'shura' }),
    });
    expect(switchShuraRes.status).toBe(200);
    const shuraBody = (await switchShuraRes.json()) as { sessionToken: string; user: PublicUser };
    expect(shuraBody.user.actingRole).toBe('shura');
    currentToken = shuraBody.sessionToken;

    const allowedShuraRes = await fetch(`${baseUrl}/api/loans/loan-shura-test/shura-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': currentToken,
      },
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(allowedShuraRes.status).toBe(200);

    // Switch to bank_holder -> only bank_holder / sms receiver flags active
    const switchBankRes = await fetch(`${baseUrl}/api/auth/switch-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': currentToken,
      },
      body: JSON.stringify({ role: 'bank_holder' }),
    });
    expect(switchBankRes.status).toBe(200);
    const bankBody = (await switchBankRes.json()) as { sessionToken: string; user: PublicUser };
    expect(bankBody.user.actingRole).toBe('bank_holder');
    const bankOverviewRes = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { 'x-amanah-session': bankBody.sessionToken },
    });
    expect(bankOverviewRes.status).toBe(200);
    const bankOverview = (await bankOverviewRes.json()) as {
      personal: {
        isShuraMember: boolean;
        isAccountsMember: boolean;
        isBankHolderMember: boolean;
        isSmsReceiver: boolean;
      };
    };
    expect(bankOverview.personal.isBankHolderMember).toBe(true);
    expect(bankOverview.personal.isSmsReceiver).toBe(true);
    expect(bankOverview.personal.isShuraMember).toBe(false);
    expect(bankOverview.personal.isAccountsMember).toBe(false);

    // Switch to plain member -> all committee flags disabled, availableRoles retained
    const switchMemberRes = await fetch(`${baseUrl}/api/auth/switch-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': bankBody.sessionToken,
      },
      body: JSON.stringify({ role: 'member' }),
    });
    expect(switchMemberRes.status).toBe(200);
    const memberBody = (await switchMemberRes.json()) as { sessionToken: string; user: PublicUser };
    expect(memberBody.user.actingRole).toBe('member');
    expect(memberBody.user.availableRoles).toContain('admin');
    expect(memberBody.user.availableRoles).toContain('shura');

    // Ordinary member without committee/admin rights gets 403 when trying to switch to shura
    const borrowerToken = signAuthToken(borrowerUser, 'member', 'member');
    const deniedSwitchRes = await fetch(`${baseUrl}/api/auth/switch-role`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': borrowerToken,
      },
      body: JSON.stringify({ role: 'shura' }),
    });
    expect(deniedSwitchRes.status).toBe(403);
  });
});
