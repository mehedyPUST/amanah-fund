import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VaultState } from '../src/server/db.ts';
import type {
  Contribution,
  FundConfig,
  LoanRequest,
  P2pPaymentAssignment,
  P2pTargetLoanOption,
  PreApprovedPhoneRecord,
} from '../src/types/coop.ts';
import { encryptSensitiveObject } from '../src/server/crypto.ts';
import { buildDashboardOverview } from '../src/server/coopService.ts';
import { collectIncomingP2pAckItems, countPendingP2pInstallmentAcks } from '../src/utils/p2pAckItems.ts';
import { buildP2pBorrowerGroups } from '../src/utils/p2pBorrowerCards.ts';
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

  function setupMultiBorrowerState() {
    const passwordHash = mockState.users[0].passwordHash!;
    mockState.users.push({
      id: 'u-recipient-2',
      name: 'Hasan Borrower Two',
      email: 'hasan@amanah.test',
      role: 'member',
      roles: ['member'],
      memberCode: 'AC-006',
      status: 'active',
      joinedAt: '2026-01-01T00:00:00.000Z',
      phoneMasked: '••••0006',
      authProvider: 'password',
      passwordHash,
      tokenVersion: 0,
    });
    mockState.loans.push({
      id: 'loan-p2p-target-2',
      applicationId: 'APP-P2P-2',
      borrowerId: 'u-recipient-2',
      borrowerName: 'Hasan Borrower Two',
      borrowerCode: 'AC-006',
      amount: 15000,
      installmentMonths: 3,
      monthlyInstallment: 5000,
      purpose: 'Small shop inventory',
      urgencyLevel: 'high',
      priorityScore: 900,
      encryptedSensitiveNotes: encryptSensitiveObject({
        channel: 'mfs',
        provider: 'Nagad',
        disbursementAccount: '01855667788',
      }),
      status: 'approved_pending_disbursement',
      requestedAt: '2026-04-05T00:00:00.000Z',
      votes: [],
      requiredApprovals: 5,
      totalEligibleVoters: 5,
      shuraReviews: [],
      accountsDecision: {
        decidedById: 'u-accounts',
        decidedByName: 'Accounts Committee Rep',
        decidedByCode: 'AC-001',
        decidedAt: '2026-04-06T00:00:00.000Z',
        action: 'approve_allocate',
        settlementChannel: 'p2p',
        fundingSource: 'monthly_contributions',
        fundingBreakdown: {
          fromMonthlyContributions: 15000,
          fromInstallmentRefunds: 0,
          fromCentralOwnFund: 0,
        },
        signatureHash: 'sig-p2p-target-2',
      },
      p2pFundedAmount: 0,
      installments: [
        {
          installmentNumber: 1,
          dueDate: '2026-06-10',
          amount: 5000,
          status: 'scheduled',
          paidAmount: 0,
        },
      ],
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
      entryHash: 'h-loan-target-2',
    });
    // Add a future #3 installment (2099-06-10) on Zayd's active loan to test relevantMonth filtering
    const zaydLoan = mockState.loans.find((l) => l.id === 'loan-zayd-active')!;
    zaydLoan.installments.push({
      installmentNumber: 3,
      dueDate: '2099-06-10',
      amount: 5000,
      status: 'scheduled',
      paidAmount: 0,
    });
    zaydLoan.remainingBalance = 15000;
  }

  it('computes instant payer dues breakdown and enforces multi-borrower cumulative & partial caps', async () => {
    setupMultiBorrowerState();
    const accountsToken = signAuthToken(mockState.users[0], 'member');
    const bystanderToken = signAuthToken(mockState.users[4], 'member');

    // Non-committee member cannot inspect payer dues
    const forbiddenRes = await fetch(`${baseUrl}/api/p2p-assignments/payer-dues?month=2026-05`, {
      headers: { 'x-amanah-session': bystanderToken },
    });
    expect(forbiddenRes.status).toBe(403);

    // Accounts Committee fetches dues breakdown for 2026-05
    const duesRes = await fetch(`${baseUrl}/api/p2p-assignments/payer-dues?month=2026-05`, {
      headers: { 'x-amanah-session': accountsToken },
    });
    expect(duesRes.status).toBe(200);
    const duesBody = (await duesRes.json()) as {
      relevantMonth: string;
      members: Array<{
        memberId: string;
        unpaidContributionMonths: Array<{ billingMonth: string; remainingAssignableAmount: number }>;
        totalContributionDueBeforeP2p: number;
        dueInstallments: Array<{ installmentNumber: number; remainingAssignableAmount: number }>;
        nextUpcomingInstallment?: { installmentNumber: number; dueDate: string };
        totalKistiDueBeforeP2p: number;
        remainingAssignableTotalDue: number;
      }>;
    };
    expect(duesBody.relevantMonth).toBe('2026-05');

    const zaydDues = duesBody.members.find((m) => m.memberId === 'u-payer-kisti')!;
    expect(zaydDues.unpaidContributionMonths.map((m) => m.billingMonth)).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
    ]);
    expect(zaydDues.totalContributionDueBeforeP2p).toBe(15000);
    expect(zaydDues.dueInstallments.map((i) => i.installmentNumber)).toEqual([1, 2]);
    expect(zaydDues.nextUpcomingInstallment?.installmentNumber).toBe(3);
    expect(zaydDues.totalKistiDueBeforeP2p).toBe(10000);
    expect(zaydDues.remainingAssignableTotalDue).toBe(25000);

    // 1. Assign BOTH partial contribution (1500 of 3000 for 2026-05) + partial kisti (2500 of 5000 on #1) to Borrower 1
    const assignBothRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        mode: 'both',
        payerUserId: 'u-payer-kisti',
        targetLoanId: 'loan-p2p-target',
        relevantMonth: '2026-05',
        billingMonth: '2026-05',
        contributionAmount: 1500,
        installmentNumber: 1,
        installmentAmount: 2500,
      }),
    });
    expect(assignBothRes.status).toBe(201);
    const assignBothBody = (await assignBothRes.json()) as {
      assignments: P2pPaymentAssignment[];
      payerDues: { remainingAssignableTotalDue: number; openCommitments: Array<{ assignedAmount: number }> };
    };
    expect(assignBothBody.assignments).toHaveLength(2);
    expect(assignBothBody.assignments.every((a) => a.isPartial)).toBe(true);
    expect(assignBothBody.assignments[0].batchGroupId).toBeTruthy();
    expect(assignBothBody.assignments[0].batchGroupId).toBe(assignBothBody.assignments[1].batchGroupId);
    expect(assignBothBody.payerDues.remainingAssignableTotalDue).toBe(21000);

    // 2. Assign remaining partial contribution (1500) + remaining kisti #1 (2500) to SECOND borrower (Hasan)
    const assignSecondBorrowerRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        mode: 'both',
        payerUserId: 'u-payer-kisti',
        targetLoanId: 'loan-p2p-target-2',
        relevantMonth: '2026-05',
        billingMonth: '2026-05',
        contributionAmount: 1500,
        installmentNumber: 1,
        installmentAmount: 2500,
      }),
    });
    expect(assignSecondBorrowerRes.status).toBe(201);

    // 3. Reject assigning 2026-05 again (0 remaining for 2026-05)
    const overMonthRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        paymentType: 'contribution',
        payerUserId: 'u-payer-kisti',
        targetLoanId: 'loan-p2p-target',
        relevantMonth: '2026-05',
        billingMonth: '2026-05',
        assignedAmount: 500,
      }),
    });
    expect(overMonthRes.status).toBe(400);

    // 4. Reject assigning future month (2026-06) or future installment (#3) ahead of relevantMonth 2026-05
    const futureMonthRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        paymentType: 'contribution',
        payerUserId: 'u-payer-kisti',
        targetLoanId: 'loan-p2p-target',
        relevantMonth: '2026-05',
        billingMonth: '2026-06',
        assignedAmount: 3000,
      }),
    });
    expect(futureMonthRes.status).toBe(400);

    const futureKistiRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        paymentType: 'installment',
        payerUserId: 'u-payer-kisti',
        targetLoanId: 'loan-p2p-target',
        relevantMonth: '2026-05',
        installmentNumber: 3,
        assignedAmount: 5000,
      }),
    });
    expect(futureKistiRes.status).toBe(400);

    // 5. Reject assigning more than remaining assignable kisti on #2 (5000 max)
    const overKistiRes = await fetch(`${baseUrl}/api/p2p-assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amanah-session': accountsToken,
      },
      body: JSON.stringify({
        paymentType: 'installment',
        payerUserId: 'u-payer-kisti',
        targetLoanId: 'loan-p2p-target',
        relevantMonth: '2026-05',
        installmentNumber: 2,
        assignedAmount: 5001,
      }),
    });
    expect(overKistiRes.status).toBe(400);
  });

  it('supports split partial P2P monthly contributions and split partial P2P kisti settlements across two borrowers', async () => {
    setupMultiBorrowerState();
    const accountsToken = signAuthToken(mockState.users[0], 'member');
    const recipient1Token = signAuthToken(mockState.users[1], 'member');
    const recipient2Token = signAuthToken(
      mockState.users.find((u) => u.id === 'u-recipient-2')!,
      'member'
    );
    const contribPayerToken = signAuthToken(mockState.users[2], 'member');
    const kistiPayerToken = signAuthToken(mockState.users[3], 'member');

    // A. Split Bilal's 2026-05 contribution (3000) into 1500 -> Borrower 1 and 1500 -> Borrower 2
    const cAssign1 = (await (
      await fetch(`${baseUrl}/api/p2p-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-amanah-session': accountsToken },
        body: JSON.stringify({
          paymentType: 'contribution',
          payerUserId: 'u-payer-contrib',
          targetLoanId: 'loan-p2p-target',
          relevantMonth: '2026-05',
          billingMonth: '2026-05',
          assignedAmount: 1500,
        }),
      })
    ).json()) as { assignment: P2pPaymentAssignment };
    const cAssign2 = (await (
      await fetch(`${baseUrl}/api/p2p-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-amanah-session': accountsToken },
        body: JSON.stringify({
          paymentType: 'contribution',
          payerUserId: 'u-payer-contrib',
          targetLoanId: 'loan-p2p-target-2',
          relevantMonth: '2026-05',
          billingMonth: '2026-05',
          assignedAmount: 1500,
        }),
      })
    ).json()) as { assignment: P2pPaymentAssignment };
    expect(cAssign1.assignment.isPartial).toBe(true);
    expect(cAssign2.assignment.isPartial).toBe(true);

    // Bilal pays first partial 1500 to Borrower 1
    const cSub1Res = await fetch(`${baseUrl}/api/contributions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-amanah-session': contribPayerToken },
      body: JSON.stringify({
        billingMonths: ['2026-05'],
        amount: 1500,
        channel: 'mfs',
        providerName: 'bKash',
        referenceId: 'TRX-PARTIAL-C1',
        senderAccount: '01811002233',
        settlementChannel: 'p2p',
        p2pTargetLoanId: 'loan-p2p-target',
        p2pAssignmentId: cAssign1.assignment.id,
      }),
    });
    expect(cSub1Res.status).toBe(201);
    const cSub1 = (await cSub1Res.json()) as { contribution: { id: string } };

    // Bilal pays second partial 1500 to Borrower 2 (same billingMonth 2026-05 allowed up to 3000!)
    const cSub2Res = await fetch(`${baseUrl}/api/contributions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-amanah-session': contribPayerToken },
      body: JSON.stringify({
        billingMonths: ['2026-05'],
        amount: 1500,
        channel: 'mfs',
        providerName: 'Nagad',
        referenceId: 'TRX-PARTIAL-C2',
        senderAccount: '01811002233',
        settlementChannel: 'p2p',
        p2pTargetLoanId: 'loan-p2p-target-2',
        p2pAssignmentId: cAssign2.assignment.id,
      }),
    });
    expect(cSub2Res.status).toBe(201);
    const cSub2 = (await cSub2Res.json()) as { contribution: { id: string } };

    // Both recipients acknowledge independently
    expect(
      (
        await fetch(`${baseUrl}/api/contributions/${cSub1.contribution.id}/p2p-acknowledge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-amanah-session': recipient1Token },
          body: JSON.stringify({ decision: 'acknowledge' }),
        })
      ).status
    ).toBe(200);
    expect(
      (
        await fetch(`${baseUrl}/api/contributions/${cSub2.contribution.id}/p2p-acknowledge`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-amanah-session': recipient2Token },
          body: JSON.stringify({ decision: 'acknowledge' }),
        })
      ).status
    ).toBe(200);

    // B. Split Zayd's Installment #1 (5000) into 2000 -> Borrower 1 and 3000 -> Borrower 2
    const kAssign1 = (await (
      await fetch(`${baseUrl}/api/p2p-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-amanah-session': accountsToken },
        body: JSON.stringify({
          paymentType: 'installment',
          payerUserId: 'u-payer-kisti',
          targetLoanId: 'loan-p2p-target',
          relevantMonth: '2026-05',
          installmentNumber: 1,
          assignedAmount: 2000,
        }),
      })
    ).json()) as { assignment: P2pPaymentAssignment };
    const kAssign2 = (await (
      await fetch(`${baseUrl}/api/p2p-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-amanah-session': accountsToken },
        body: JSON.stringify({
          paymentType: 'installment',
          payerUserId: 'u-payer-kisti',
          targetLoanId: 'loan-p2p-target-2',
          relevantMonth: '2026-05',
          installmentNumber: 1,
          assignedAmount: 3000,
        }),
      })
    ).json()) as { assignment: P2pPaymentAssignment };

    // Zayd submits both partial installments
    const kSub1Res = await fetch(`${baseUrl}/api/loans/loan-zayd-active/installments/1/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-amanah-session': kistiPayerToken },
      body: JSON.stringify({
        amount: 2000,
        channel: 'mfs',
        providerName: 'bKash',
        referenceId: 'TRX-PARTIAL-K1',
        senderAccount: '01911223344',
        settlementChannel: 'p2p',
        p2pTargetLoanId: 'loan-p2p-target',
        p2pAssignmentId: kAssign1.assignment.id,
      }),
    });
    expect(kSub1Res.status).toBe(200);

    const kSub2Res = await fetch(`${baseUrl}/api/loans/loan-zayd-active/installments/1/submit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-amanah-session': kistiPayerToken },
      body: JSON.stringify({
        amount: 3000,
        channel: 'mfs',
        providerName: 'Nagad',
        referenceId: 'TRX-PARTIAL-K2',
        senderAccount: '01911223344',
        settlementChannel: 'p2p',
        p2pTargetLoanId: 'loan-p2p-target-2',
        p2pAssignmentId: kAssign2.assignment.id,
      }),
    });
    expect(kSub2Res.status).toBe(200);

    const zaydInst1 = mockState.loans
      .find((l) => l.id === 'loan-zayd-active')!
      .installments.find((i) => i.installmentNumber === 1)!;
    expect(zaydInst1.partialSubmissions).toHaveLength(2);
    const subId1 = zaydInst1.partialSubmissions!.find((s) => s.amount === 2000)!.id;
    const subId2 = zaydInst1.partialSubmissions!.find((s) => s.amount === 3000)!.id;

    // Recipient 1 & 2 dashboards and acknowledgement window both surface 2 incoming items (contrib + partial kisti)
    const recipient2User = mockState.users.find((u) => u.id === 'u-recipient-2')!;
    expect(countPendingP2pInstallmentAcks(mockState.loans, 'u-recipient')).toBe(1);
    expect(countPendingP2pInstallmentAcks(mockState.loans, 'u-recipient-2')).toBe(1);
    expect(buildDashboardOverview(mockState, mockState.users[1]).personal.pendingP2pAckCount).toBe(1);
    expect(buildDashboardOverview(mockState, recipient2User).personal.pendingP2pAckCount).toBe(1);

    const [rec1ContribsRes, rec1LoansRes] = await Promise.all([
      fetch(`${baseUrl}/api/contributions`, { headers: { 'x-amanah-session': recipient1Token } }),
      fetch(`${baseUrl}/api/loans`, { headers: { 'x-amanah-session': recipient1Token } }),
    ]);
    const rec1Contribs = ((await rec1ContribsRes.json()) as { contributions: Contribution[] }).contributions;
    const rec1Loans = ((await rec1LoansRes.json()) as { loans: LoanRequest[] }).loans;
    const rec1AckItems = collectIncomingP2pAckItems({
      contributions: rec1Contribs,
      loans: rec1Loans,
      recipientUserId: 'u-recipient',
    });
    expect(rec1AckItems).toHaveLength(1);
    expect(rec1AckItems[0]).toMatchObject({
      kind: 'installment',
      amount: 2000,
      txNo: 'TRX-PARTIAL-K1',
      submissionId: subId1,
      isPartial: true,
    });

    // Recipient 1 acknowledges their 2000 share
    const ackK1 = await fetch(
      `${baseUrl}/api/loans/loan-zayd-active/installments/1/p2p-acknowledge`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-amanah-session': recipient1Token },
        body: JSON.stringify({ decision: 'acknowledge', submissionId: subId1 }),
      }
    );
    expect(ackK1.status).toBe(200);
    expect(buildDashboardOverview(mockState, mockState.users[1]).personal.pendingP2pAckCount).toBe(0);
    expect(buildDashboardOverview(mockState, recipient2User).personal.pendingP2pAckCount).toBe(1);
    const instAfterFirstAck = mockState.loans
      .find((l) => l.id === 'loan-zayd-active')!
      .installments.find((i) => i.installmentNumber === 1)!;
    expect(instAfterFirstAck.paidAmount).toBe(2000);
    expect(instAfterFirstAck.status).toBe('awaiting_recipient_ack');
    expect(mockState.p2pAssignments?.find((a) => a.id === kAssign1.assignment.id)?.status).toBe(
      'completed'
    );

    // Recipient 2 acknowledges their 3000 share -> installment #1 becomes paid
    const ackK2 = await fetch(
      `${baseUrl}/api/loans/loan-zayd-active/installments/1/p2p-acknowledge`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-amanah-session': recipient2Token },
        body: JSON.stringify({ decision: 'acknowledge', submissionId: subId2 }),
      }
    );
    expect(ackK2.status).toBe(200);
    const zaydLoanFinal = mockState.loans.find((l) => l.id === 'loan-zayd-active')!;
    const instAfterSecondAck = zaydLoanFinal.installments.find((i) => i.installmentNumber === 1)!;
    expect(instAfterSecondAck.paidAmount).toBe(5000);
    expect(instAfterSecondAck.status).toBe('paid');
    expect(zaydLoanFinal.totalRepaid).toBe(5000);
    expect(mockState.p2pAssignments?.find((a) => a.id === kAssign2.assignment.id)?.status).toBe(
      'completed'
    );
  });
});

describe('buildP2pBorrowerGroups (1 card per borrower + calculations)', () => {
  it('aggregates multiple payers and payment types for the same borrower into 1 card with exact totals', () => {
    const encryptedNotes = encryptSensitiveObject({
      channel: 'bank',
      provider: 'Islami Bank',
      disbursementAccount: '20501111',
    });
    const loans: LoanRequest[] = [
      {
        id: 'loan-amina-1',
        applicationId: 'APP-AMINA-1',
        borrowerId: 'u-amina',
        borrowerName: 'Amina Borrower',
        borrowerCode: 'AC-010',
        amount: 20000,
        installmentMonths: 4,
        monthlyInstallment: 5000,
        purpose: 'Medical',
        urgencyLevel: 'emergency',
        priorityScore: 1000,
        encryptedSensitiveNotes: encryptedNotes,
        status: 'approved_pending_disbursement',
        requestedAt: '2026-04-01T00:00:00.000Z',
        votes: [],
        requiredApprovals: 5,
        totalEligibleVoters: 5,
        shuraReviews: [],
        p2pFundedAmount: 6000,
        installments: [],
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
        entryHash: 'h1',
      },
      {
        id: 'loan-kareem-1',
        applicationId: 'APP-KAREEM-1',
        borrowerId: 'u-kareem',
        borrowerName: 'Kareem Borrower',
        borrowerCode: 'AC-011',
        amount: 10000,
        installmentMonths: 2,
        monthlyInstallment: 5000,
        purpose: 'Education',
        urgencyLevel: 'normal',
        priorityScore: 2000,
        encryptedSensitiveNotes: encryptedNotes,
        status: 'approved_pending_disbursement',
        requestedAt: '2026-04-02T00:00:00.000Z',
        votes: [],
        requiredApprovals: 5,
        totalEligibleVoters: 5,
        shuraReviews: [],
        p2pFundedAmount: 0,
        installments: [],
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
        entryHash: 'h2',
      },
    ];

    const allAssignments: P2pPaymentAssignment[] = [
      {
        id: 'a-1',
        payerUserId: 'u-p1',
        payerName: 'Bilal',
        payerCode: 'AC-001',
        recipientUserId: 'u-amina',
        recipientName: 'Amina Borrower',
        recipientCode: 'AC-010',
        targetLoanId: 'loan-amina-1',
        targetApplicationId: 'APP-AMINA-1',
        paymentType: 'contribution',
        billingMonth: '2026-04',
        assignedAmount: 6000,
        recipientChannel: 'bank',
        recipientProvider: 'Islami Bank',
        recipientAccountMasked: '••••1111',
        status: 'completed',
        assignedById: 'u-acc',
        assignedByName: 'Accounts',
        assignedByCode: 'AC-099',
        createdAt: '2026-04-03T00:00:00.000Z',
        updatedAt: '2026-04-03T00:00:00.000Z',
      },
      {
        id: 'a-2',
        payerUserId: 'u-p2',
        payerName: 'Zayd',
        payerCode: 'AC-002',
        recipientUserId: 'u-amina',
        recipientName: 'Amina Borrower',
        recipientCode: 'AC-010',
        targetLoanId: 'loan-amina-1',
        targetApplicationId: 'APP-AMINA-1',
        paymentType: 'installment',
        installmentNumber: 1,
        assignedAmount: 5000,
        recipientChannel: 'bank',
        recipientProvider: 'Islami Bank',
        recipientAccountMasked: '••••1111',
        status: 'submitted',
        assignedById: 'u-acc',
        assignedByName: 'Accounts',
        assignedByCode: 'AC-099',
        createdAt: '2026-04-04T00:00:00.000Z',
        updatedAt: '2026-04-04T00:00:00.000Z',
      },
      {
        id: 'a-3',
        payerUserId: 'u-p3',
        payerName: 'Tariq',
        payerCode: 'AC-003',
        recipientUserId: 'u-amina',
        recipientName: 'Amina Borrower',
        recipientCode: 'AC-010',
        targetLoanId: 'loan-amina-1',
        targetApplicationId: 'APP-AMINA-1',
        paymentType: 'contribution',
        billingMonth: '2026-04',
        assignedAmount: 3000,
        recipientChannel: 'bank',
        recipientProvider: 'Islami Bank',
        recipientAccountMasked: '••••1111',
        status: 'assigned',
        assignedById: 'u-acc',
        assignedByName: 'Accounts',
        assignedByCode: 'AC-099',
        createdAt: '2026-04-05T00:00:00.000Z',
        updatedAt: '2026-04-05T00:00:00.000Z',
      },
      {
        id: 'a-4-cancelled',
        payerUserId: 'u-p4',
        payerName: 'Cancelled Payer',
        payerCode: 'AC-004',
        recipientUserId: 'u-amina',
        recipientName: 'Amina Borrower',
        recipientCode: 'AC-010',
        targetLoanId: 'loan-amina-1',
        targetApplicationId: 'APP-AMINA-1',
        paymentType: 'contribution',
        billingMonth: '2026-04',
        assignedAmount: 3000,
        recipientChannel: 'bank',
        recipientProvider: 'Islami Bank',
        recipientAccountMasked: '••••1111',
        status: 'cancelled',
        assignedById: 'u-acc',
        assignedByName: 'Accounts',
        assignedByCode: 'AC-099',
        createdAt: '2026-04-02T00:00:00.000Z',
        updatedAt: '2026-04-02T00:00:00.000Z',
      },
      {
        id: 'a-5',
        payerUserId: 'u-p5',
        payerName: 'Hasan',
        payerCode: 'AC-005',
        recipientUserId: 'u-kareem',
        recipientName: 'Kareem Borrower',
        recipientCode: 'AC-011',
        targetLoanId: 'loan-kareem-1',
        targetApplicationId: 'APP-KAREEM-1',
        paymentType: 'contribution',
        billingMonth: '2026-04',
        assignedAmount: 4000,
        recipientChannel: 'mfs',
        recipientProvider: 'bKash',
        recipientAccountMasked: '••••2222',
        status: 'assigned',
        assignedById: 'u-acc',
        assignedByName: 'Accounts',
        assignedByCode: 'AC-099',
        createdAt: '2026-04-06T00:00:00.000Z',
        updatedAt: '2026-04-06T00:00:00.000Z',
      },
    ];

    const targets: P2pTargetLoanOption[] = [
      {
        loanId: 'loan-amina-1',
        applicationId: 'APP-AMINA-1',
        borrowerId: 'u-amina',
        borrowerName: 'Amina Borrower',
        borrowerCode: 'AC-010',
        amount: 20000,
        p2pFundedAmount: 6000,
        remainingToFund: 14000,
        urgencyLevel: 'emergency',
        priorityScore: 1000,
        isDesignatedP2p: true,
        fundingSource: 'monthly_contributions',
        payoutChannel: 'bank',
        provider: 'Islami Bank',
        disbursementAccount: '20501111',
        accountMasked: '••••1111',
      },
    ];

    const groups = buildP2pBorrowerGroups({
      allAssignments,
      filteredAssignments: allAssignments,
      loans,
      targets,
    });

    expect(groups).toHaveLength(2);
    const aminaGroup = groups.find((g) => g.recipientUserId === 'u-amina')!;
    expect(aminaGroup.loanTargetAmount).toBe(20000);
    expect(aminaGroup.settledAmount).toBe(6000);
    expect(aminaGroup.submittedAmount).toBe(5000);
    expect(aminaGroup.assignedOpenAmount).toBe(3000);
    expect(aminaGroup.cancelledAmount).toBe(3000);
    expect(aminaGroup.totalCommittedAmount).toBe(14000);
    expect(aminaGroup.remainingUnassignedAmount).toBe(6000);
    expect(aminaGroup.remainingToSettleAmount).toBe(14000);
    expect(aminaGroup.contributionRoutedAmount).toBe(9000);
    expect(aminaGroup.installmentRoutedAmount).toBe(5000);
    expect(aminaGroup.activePayersCount).toBe(3);
    expect(aminaGroup.settledPercent).toBe(30);
    expect(aminaGroup.submittedPercent).toBe(25);
    expect(aminaGroup.assignedPercent).toBe(15);
    expect(aminaGroup.canAssignMore).toBe(true);
    expect(aminaGroup.assignments).toHaveLength(4);

    // Filtered list keeps visible rows scoped while preserving exact borrower totals
    const submittedOnlyGroups = buildP2pBorrowerGroups({
      allAssignments,
      filteredAssignments: allAssignments.filter((a) => a.status === 'submitted'),
      loans,
    });
    expect(submittedOnlyGroups).toHaveLength(1);
    expect(submittedOnlyGroups[0].recipientUserId).toBe('u-amina');
    expect(submittedOnlyGroups[0].assignments).toHaveLength(1);
    expect(submittedOnlyGroups[0].settledAmount).toBe(6000);
    expect(submittedOnlyGroups[0].remainingUnassignedAmount).toBe(6000);
  });
});

