import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaultState } from '../src/server/db.ts';
import type { FundConfig, P2pPaymentAssignment, PreApprovedPhoneRecord } from '../src/types/coop.ts';
import { encryptSensitiveObject } from '../src/server/crypto.ts';
import { isUserRole, normalizeUserRoles } from '../src/utils/roles.ts';

function buildFundConfig(): FundConfig {
  return {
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
    updatedAt: '2026-01-01T00:00:00.000Z',
    updatedBy: 'Admin',
  };
}

function makeP2pAssignmentVaultState(): VaultState {
  const passwordHash = bcrypt.hashSync('Password123!', 10);
  const joinedAt = '2026-01-01T00:00:00.000Z';

  return {
    fundConfig: buildFundConfig(),
    users: [
      {
        id: 'u-accounts',
        name: 'Accounts Committee Rep',
        email: 'accounts@amanah.test',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-001',
        status: 'active',
        joinedAt,
        phoneMasked: '••••0001',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
      {
        id: 'u-recipient',
        name: 'Amina Borrower',
        email: 'amina@amanah.test',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-002',
        status: 'active',
        joinedAt,
        phoneMasked: '••••0002',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
      {
        id: 'u-payer-contrib',
        name: 'Bilal Saver',
        email: 'bilal@amanah.test',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-003',
        status: 'active',
        joinedAt,
        phoneMasked: '••••0003',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
      {
        id: 'u-payer-kisti',
        name: 'Zayd Repayer',
        email: 'zayd@amanah.test',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-004',
        status: 'active',
        joinedAt,
        phoneMasked: '••••0004',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
      {
        id: 'u-bystander',
        name: 'Tariq Observer',
        email: 'tariq@amanah.test',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-005',
        status: 'active',
        joinedAt,
        phoneMasked: '••••0005',
        authProvider: 'password',
        passwordHash,
        tokenVersion: 0,
      },
    ],
    preApprovedPhones: [] as PreApprovedPhoneRecord[],
    contributions: [],
    loans: [
      {
        id: 'loan-p2p-target',
        applicationId: 'APP-P2P-1',
        borrowerId: 'u-recipient',
        borrowerName: 'Amina Borrower',
        borrowerCode: 'AC-002',
        amount: 20000,
        installmentMonths: 4,
        monthlyInstallment: 5000,
        purpose: 'Medical necessity',
        urgencyLevel: 'emergency',
        priorityScore: 1000,
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'mfs',
          provider: 'bKash',
          disbursementAccount: '01711223344',
        }),
        status: 'approved_pending_disbursement',
        requestedAt: '2026-04-01T00:00:00.000Z',
        votes: [],
        requiredApprovals: 5,
        totalEligibleVoters: 5,
        shuraReviews: [],
        accountsDecision: {
          decidedById: 'u-accounts',
          decidedByName: 'Accounts Committee Rep',
          decidedByCode: 'AC-001',
          decidedAt: '2026-04-02T00:00:00.000Z',
          action: 'approve_allocate',
          settlementChannel: 'p2p',
          fundingSource: 'monthly_contributions',
          fundingBreakdown: {
            fromMonthlyContributions: 20000,
            fromInstallmentRefunds: 0,
            fromCentralOwnFund: 0,
          },
          signatureHash: 'sig-p2p-target',
        },
        p2pFundedAmount: 0,
        installments: [
          {
            installmentNumber: 1,
            dueDate: '2026-05-10',
            amount: 5000,
            status: 'scheduled',
            paidAmount: 0,
          },
        ],
        totalRepaid: 0,
        remainingBalance: 20000,
        eligibilitySnapshot: {
          noActiveLoan: true,
          noOverdueInstallments: true,
          overdueCount: 0,
          beforeMaturityDate: true,
          eligible: true,
          reasons: [],
        },
        entryHash: 'h-loan-target',
      },
      {
        id: 'loan-zayd-active',
        applicationId: 'APP-ACT-4',
        borrowerId: 'u-payer-kisti',
        borrowerName: 'Zayd Repayer',
        borrowerCode: 'AC-004',
        amount: 10000,
        installmentMonths: 2,
        monthlyInstallment: 5000,
        purpose: 'Family support',
        urgencyLevel: 'normal',
        priorityScore: 2000,
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'bank',
          provider: 'Islami Bank',
          disbursementAccount: '2050123456',
        }),
        status: 'active',
        requestedAt: '2026-03-01T00:00:00.000Z',
        disbursedAt: '2026-03-05T00:00:00.000Z',
        votes: [],
        requiredApprovals: 5,
        totalEligibleVoters: 5,
        shuraReviews: [],
        installments: [
          {
            installmentNumber: 1,
            dueDate: '2026-04-10',
            amount: 5000,
            status: 'scheduled',
            paidAmount: 0,
          },
          {
            installmentNumber: 2,
            dueDate: '2026-05-10',
            amount: 5000,
            status: 'scheduled',
            paidAmount: 0,
          },
        ],
        totalRepaid: 0,
        remainingBalance: 10000,
        eligibilitySnapshot: {
          noActiveLoan: true,
          noOverdueInstallments: true,
          overdueCount: 0,
          beforeMaturityDate: true,
          eligible: true,
          reasons: [],
        },
        entryHash: 'h-loan-zayd',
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
        id: 'term-1',
        termNumber: 1,
        title: 'Year 1 Committees',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        status: 'active',
        createdAt: joinedAt,
        updatedAt: joinedAt,
        createdBy: 'Admin',
        shuraMembers: [],
        accountsMembers: [
          {
            memberId: 'u-accounts',
            memberName: 'Accounts Committee Rep',
            memberCode: 'AC-001',
            role: 'member',
            assignedAt: joinedAt,
          },
        ],
        bankHolderMembers: [],
      },
    ],
    revokedTokens: [],
  };
}

let mockState: VaultState = makeP2pAssignmentVaultState();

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

describe('Accounts Committee P2P routing assignments (masik chada & kisti)', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '16mb' }));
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
    mockState = makeP2pAssignmentVaultState();
  });

  it('eliminates the legacy manager role and coerces legacy manager strings to member', () => {
    expect(isUserRole('manager')).toBe(false);
    expect(isUserRole('admin')).toBe(true);
    expect(isUserRole('member')).toBe(true);
    expect(normalizeUserRoles('manager')).toEqual(['member']);
    expect(normalizeUserRoles('admin')).toEqual(['admin']);
    expect(normalizeUserRoles('unknown')).toEqual(['member']);
  });

  it('restricts P2P assignment creation & cancellation to seated Accounts Committee members', async () => {
    const bystanderToken = signAuthToken(mockState.users[4], 'member');
    const createRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': bystanderToken,
      },
      body: JSON.stringify({
        paymentType: 'contribution',
        payerUserId: 'u-payer-contrib',
        targetLoanId: 'loan-p2p-target',
        assignedAmount: 3000,
      }),
    });
    expect(createRes.status).toBe(403);
  });

  it('completes end-to-end Accounts assignment -> payer payment -> recipient confirmation -> cancellation lifecycle', async () => {
    const accountsToken = signAuthToken(mockState.users[0], 'member');
    const recipientToken = signAuthToken(mockState.users[1], 'member');
    const contribPayerToken = signAuthToken(mockState.users[2], 'member');
    const kistiPayerToken = signAuthToken(mockState.users[3], 'member');
    const bystanderToken = signAuthToken(mockState.users[4], 'member');

    // 1. Accounts Committee assigns monthly contribution (masik chada) to Bilal -> Amina
    const assignContribRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        paymentType: 'contribution',
        payerUserId: 'u-payer-contrib',
        targetLoanId: 'loan-p2p-target',
        assignedAmount: 3000,
        note: 'Send monthly savings directly via bKash',
      }),
    });
    expect(assignContribRes.status).toBe(201);
    const assignContribBody = (await assignContribRes.json()) as { assignment: P2pPaymentAssignment };
    expect(assignContribBody.assignment.status).toBe('assigned');
    expect(assignContribBody.assignment.paymentType).toBe('contribution');
    expect(assignContribBody.assignment.recipientAccountFull).toBe('01711223344');

    // Verify notification & audit trail created
    expect(
      mockState.emailNotifications.some(
        (n) => n.recipientUserId === 'u-payer-contrib' && n.type === 'p2p_payment_assigned'
      )
    ).toBe(true);
    expect(mockState.auditLogs.some((a) => a.action === 'P2P_PAYMENT_ASSIGNED')).toBe(true);

    // 2. Payer visibility: Bilal sees full recipient account; unrelated bystander sees neither assignment nor unmasked account
    const bilalListRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      headers: { 'x-amanah-session': contribPayerToken },
    });
    expect(bilalListRes.status).toBe(200);
    const bilalList = (await bilalListRes.json()) as { assignments: P2pPaymentAssignment[] };
    expect(bilalList.assignments).toHaveLength(1);
    expect(bilalList.assignments[0].recipientAccountFull).toBe('01711223344');

    const bystanderListRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      headers: { 'x-amanah-session': bystanderToken },
    });
    const bystanderList = (await bystanderListRes.json()) as { assignments: P2pPaymentAssignment[] };
    expect(bystanderList.assignments).toHaveLength(0);

    // 3. Bilal submits monthly contribution linked to p2pAssignmentId
    const submitContribRes = await fetch(`${baseUrl}/api/contributions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': contribPayerToken,
      },
      body: JSON.stringify({
        billingMonths: ['2026-05'],
        amount: 3000,
        channel: 'mfs',
        providerName: 'bKash',
        referenceId: 'TRX-P2P-CHADA-1',
        senderAccount: '01811002233',
        settlementChannel: 'p2p',
        p2pTargetLoanId: 'loan-p2p-target',
        p2pAssignmentId: assignContribBody.assignment.id,
      }),
    });
    expect(submitContribRes.status).toBe(201);
    const contribCreated = (await submitContribRes.json()) as { contribution: { id: string } };
    expect(mockState.p2pAssignments?.find((a) => a.id === assignContribBody.assignment.id)?.status).toBe(
      'submitted'
    );

    // 4. Recipient Amina confirms receipt -> assignment completes
    const ackContribRes = await fetch(
      `${baseUrl}/api/contributions/${contribCreated.contribution.id}/p2p-acknowledge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-amanah-session': recipientToken,
        },
        body: JSON.stringify({ decision: 'acknowledge', note: 'Received in bKash' }),
      }
    );
    expect(ackContribRes.status).toBe(200);
    expect(mockState.p2pAssignments?.find((a) => a.id === assignContribBody.assignment.id)?.status).toBe(
      'completed'
    );

    // 5. Accounts Committee assigns loan installment (kistir tk) to Zayd -> Amina
    const assignKistiRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        paymentType: 'installment',
        payerUserId: 'u-payer-kisti',
        payerLoanId: 'loan-zayd-active',
        installmentNumber: 1,
        targetLoanId: 'loan-p2p-target',
        assignedAmount: 5000,
      }),
    });
    expect(assignKistiRes.status).toBe(201);
    const kistiAssignment = ((await assignKistiRes.json()) as { assignment: P2pPaymentAssignment })
      .assignment;
    expect(kistiAssignment.paymentType).toBe('installment');
    expect(kistiAssignment.installmentNumber).toBe(1);

    // 6. Zayd pays installment #1 linked to kistiAssignment.id
    const submitKistiRes = await fetch(`${baseUrl}/api/loans/loan-zayd-active/installments/1/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': kistiPayerToken,
      },
      body: JSON.stringify({
        channel: 'mfs',
        providerName: 'bKash',
        referenceId: 'TRX-KISTI-1',
        senderAccount: '01911223344',
        settlementChannel: 'p2p',
        p2pTargetLoanId: 'loan-p2p-target',
        p2pAssignmentId: kistiAssignment.id,
      }),
    });
    expect(submitKistiRes.status).toBe(200);
    expect(mockState.p2pAssignments?.find((a) => a.id === kistiAssignment.id)?.status).toBe('submitted');

    // 7. Recipient Amina disputes kisti receipt -> assignment reverts to 'assigned' so Zayd can resubmit
    const disputeKistiRes = await fetch(
      `${baseUrl}/api/loans/loan-zayd-active/installments/1/p2p-acknowledge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-amanah-session': recipientToken,
        },
        body: JSON.stringify({ decision: 'dispute', note: 'TrxID not matched yet' }),
      }
    );
    expect(disputeKistiRes.status).toBe(200);
    expect(mockState.p2pAssignments?.find((a) => a.id === kistiAssignment.id)?.status).toBe('assigned');

    // 8. Accounts Committee cancels reassigned kisti directive cleanly
    const cancelRes = await fetch(`${baseUrl}/api/p2p-assignments/${kistiAssignment.id}/cancel`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({ reason: 'Routing to central pool instead' }),
    });
    expect(cancelRes.status).toBe(200);
    expect(mockState.p2pAssignments?.find((a) => a.id === kistiAssignment.id)?.status).toBe('cancelled');
  });
});
