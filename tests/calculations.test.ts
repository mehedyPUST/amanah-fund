import { describe, expect, it } from 'vitest';
import {
  buildDashboardOverview,
  buildGoogleSheetsBlueprint,
  buildMemberPublicProfile,
  evaluateLoanEligibility,
  validateAndNormalizeNominees,
} from '../src/server/coopService.ts';
import { encryptSensitiveObject } from '../src/server/crypto.ts';
import type { VaultState } from '../src/server/db.ts';
import { buildMonthlyFundSummaryData } from '../src/server/pdfSummaryService.ts';
import type { PublicUser } from '../src/types/coop.ts';
import { computeInstallmentDueDate, round2 } from '../src/utils/format.ts';

function makeCalculationState(): VaultState {
  return {
    users: [
      {
        id: 'u-admin',
        name: 'Pure Admin',
        email: 'admin@amanahcoop.org',
        passwordHash: 'h1',
        role: 'admin',
        roles: ['admin'],
        memberCode: 'AC-000',
        status: 'active',
        joinedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'u-dual',
        name: 'Dual Role Member',
        email: 'dual@amanahcoop.org',
        passwordHash: 'h2',
        role: 'admin',
        roles: ['admin', 'member'],
        memberCode: 'AC-001',
        status: 'active',
        joinedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'u-m2',
        name: 'Bilal Hasan',
        email: 'bilal@amanahcoop.org',
        passwordHash: 'h3',
        role: 'member',
        roles: ['member'],
        memberCode: 'AC-002',
        status: 'active',
        joinedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    fundConfig: {
      id: 'default-config',
      fundName: 'Amanah',
      currency: 'BDT',
      projectStartDate: '2026-01-01',
      monthlyContributionAmount: 5000,
      monthlyDueDay: 15,
      maxLoanAmount: 50000,
      maxInstallmentMonths: 10,
      guarantorThresholdAmount: 40000,
      requiredGuarantorsCount: 1,
      voteThresholdNumerator: 2,
      voteThresholdDenominator: 3,
      maturityDate: '2026-12-31',
      halalInvestmentThesis: 'Halal post-maturity ventures.',
      updatedAt: '2026-01-01T00:00:00.000Z',
      updatedBy: 'Pure Admin',
    },
    contributions: [],
    loans: [],
    halalProjects: [],
    emailNotifications: [],
    auditLogs: [],
    communityPosts: [],
    decisionPolls: [],
    meetings: [],
    profileChangeRequests: [],
  };
}

function toPublic(u: VaultState['users'][number]): PublicUser {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    roles: u.roles,
    memberCode: u.memberCode,
    status: u.status,
    joinedAt: u.joinedAt,
  };
}

describe('Calculation fixes & financial precision', () => {
  it('round2 normalizes non-finite values, -0, and eliminates floating-point drift', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(Object.is(round2(-0.0001), 0)).toBe(true);
    expect(Object.is(round2(-0), 0)).toBe(true);
    expect(round2(Number.NaN)).toBe(0);
    expect(round2(Number.POSITIVE_INFINITY)).toBe(0);
    expect(round2(1234.567)).toBe(1234.57);
  });

  it('computeInstallmentDueDate honors custom dueDay and clamps days > 28 across February', () => {
    const anchor = new Date('2026-01-10T10:00:00.000Z');
    expect(computeInstallmentDueDate(anchor, 1, 15)).toBe('2026-02-15');
    expect(computeInstallmentDueDate(anchor, 1, 31)).toBe('2026-02-28');
    expect(computeInstallmentDueDate(anchor, 1, 0)).toBe('2026-02-01');
  });

  it('evaluateLoanEligibility caps effectiveMaxInstallmentMonths to 1 in the maturity calendar month', () => {
    const state = makeCalculationState();
    state.contributions.push({
      id: 'c-1',
      userId: 'u-m2',
      memberName: 'Bilal Hasan',
      memberCode: 'AC-002',
      billingMonth: '2026-11',
      amount: 40000,
      channel: 'bank',
      providerName: 'Islami Bank',
      maskedReference: '••1111',
      encryptedDetails: encryptSensitiveObject({ referenceId: 'R1', senderAccount: '001' }),
      status: 'approved',
      submittedAt: '2026-11-05T00:00:00.000Z',
      entryHash: 'h-c1',
    });

    // Reference date is in 2026-12 before maturityDate 2026-12-31
    const res = evaluateLoanEligibility(
      state,
      'u-m2',
      new Date('2026-12-10T00:00:00.000Z'),
      'member'
    );
    expect(res.beforeMaturityDate).toBe(true);
    expect(res.effectiveMaxInstallmentMonths).toBe(1);
  });

  it('buildGoogleSheetsBlueprint does not deduct approved_pending_disbursement loans from Central Fund Balance', () => {
    const state = makeCalculationState();
    state.contributions.push({
      id: 'c-1',
      userId: 'u-m2',
      memberName: 'Bilal Hasan',
      memberCode: 'AC-002',
      billingMonth: '2026-05',
      amount: 30000.12,
      channel: 'bank',
      providerName: 'Islami Bank',
      maskedReference: '••1111',
      encryptedDetails: encryptSensitiveObject({ referenceId: 'R1', senderAccount: '001' }),
      status: 'approved',
      submittedAt: '2026-05-05T00:00:00.000Z',
      entryHash: 'h-c1',
    });
    state.loans.push(
      {
        id: 'loan-pending-disb',
        borrowerId: 'u-m2',
        borrowerName: 'Bilal Hasan',
        borrowerCode: 'AC-002',
        amount: 20000,
        installmentMonths: 4,
        monthlyInstallment: 5000,
        purpose: 'Medical',
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'bank',
          provider: 'Islami Bank',
          disbursementAccount: '001',
        }),
        status: 'approved_pending_disbursement',
        requestedAt: '2026-05-10T00:00:00.000Z',
        approvedAt: '2026-05-12T00:00:00.000Z',
        votes: [],
        requiredApprovals: 2,
        totalEligibleVoters: 3,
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
        entryHash: 'h-l1',
      },
      {
        id: 'loan-active',
        borrowerId: 'u-dual',
        borrowerName: 'Dual Role Member',
        borrowerCode: 'AC-001',
        amount: 10000,
        installmentMonths: 2,
        monthlyInstallment: 5000,
        purpose: 'Equipment',
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'bank',
          provider: 'Islami Bank',
          disbursementAccount: '002',
        }),
        status: 'active',
        requestedAt: '2026-05-06T00:00:00.000Z',
        approvedAt: '2026-05-07T00:00:00.000Z',
        disbursedAt: '2026-05-08T00:00:00.000Z',
        votes: [],
        requiredApprovals: 2,
        totalEligibleVoters: 3,
        installments: [
          {
            installmentNumber: 1,
            dueDate: '2026-06-15',
            amount: 5000,
            status: 'paid',
            paidAmount: 5000,
            paidAt: '2026-06-14T00:00:00.000Z',
          },
          {
            installmentNumber: 2,
            dueDate: '2026-07-15',
            amount: 5000,
            status: 'scheduled',
            paidAmount: 0,
          },
        ],
        totalRepaid: 5000,
        remainingBalance: 5000,
        eligibilitySnapshot: {
          noActiveLoan: true,
          noOverdueInstallments: true,
          overdueCount: 0,
          beforeMaturityDate: true,
          eligible: true,
          reasons: [],
        },
        entryHash: 'h-l2',
      }
    );

    const tabs = buildGoogleSheetsBlueprint(state, '2026-05');
    const summary = tabs.find((t) => t.sheetName === 'Fund_Summary');
    expect(summary).toBeDefined();
    const rows = summary!.rows;
    const findMetric = (label: string) => rows.find((r) => r[0] === label)?.[1];

    expect(findMetric('Approved Contributions (+)')).toBe(30000.12);
    expect(findMetric('Approved Loans Deducted (-)')).toBe(10000);
    expect(findMetric('Verified Repayments (+)')).toBe(5000);
    expect(findMetric('Central Fund Balance (=)')).toBe(25000.12);
  });

  it('buildDashboardOverview aligns installment collected vs need, dual-role personal dues, and monthlySeries fallback', () => {
    const state = makeCalculationState();
    const now = new Date();
    const currentYm = now.toISOString().slice(0, 7);
    const prevDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const prevYm = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
    state.fundConfig.projectStartDate = `${prevYm}-01`;
    state.fundConfig.maturityDate = `${now.getUTCFullYear() + 2}-12-31`;

    state.contributions.push(
      {
        id: 'c-1',
        userId: 'u-m2',
        memberName: 'Bilal Hasan',
        memberCode: 'AC-002',
        billingMonth: prevYm,
        amount: 20000.1,
        channel: 'bank',
        providerName: 'Islami Bank',
        maskedReference: '••11',
        encryptedDetails: encryptSensitiveObject({ referenceId: 'R1', senderAccount: '1' }),
        status: 'approved',
        submittedAt: `${prevYm}-05T00:00:00.000Z`,
        entryHash: 'h1',
      },
      {
        id: 'c-2',
        userId: 'u-m2',
        memberName: 'Bilal Hasan',
        memberCode: 'AC-002',
        billingMonth: currentYm,
        amount: 5000.2,
        channel: 'bank',
        providerName: 'Islami Bank',
        maskedReference: '••12',
        encryptedDetails: encryptSensitiveObject({ referenceId: 'R2', senderAccount: '1' }),
        status: 'approved',
        submittedAt: `${currentYm}-05T00:00:00.000Z`,
        entryHash: 'h2',
      }
    );

    // Active loan missing disbursedAt (uses approvedAt fallback in monthlySeries)
    // and has a prior-month overdue installment paid in currentYm
    state.loans.push({
      id: 'loan-1',
      borrowerId: 'u-m2',
      borrowerName: 'Bilal Hasan',
      borrowerCode: 'AC-002',
      amount: 10000,
      installmentMonths: 2,
      monthlyInstallment: 5000,
      purpose: 'Tuition',
      encryptedSensitiveNotes: encryptSensitiveObject({
        channel: 'bank',
        provider: 'Islami Bank',
        disbursementAccount: '1',
      }),
      status: 'active',
      requestedAt: `${prevYm}-06T00:00:00.000Z`,
      approvedAt: `${prevYm}-07T00:00:00.000Z`,
      votes: [],
      requiredApprovals: 2,
      totalEligibleVoters: 3,
      installments: [
        {
          installmentNumber: 1,
          dueDate: `${prevYm}-15`,
          amount: 5000,
          status: 'paid',
          paidAmount: 5000,
          paidAt: `${currentYm}-02T10:00:00.000Z`,
        },
        {
          installmentNumber: 2,
          dueDate: `${currentYm}-15`,
          amount: 5000,
          status: 'scheduled',
          paidAmount: 0,
        },
      ],
      totalRepaid: 5000,
      remainingBalance: 5000,
      eligibilitySnapshot: {
        noActiveLoan: true,
        noOverdueInstallments: true,
        overdueCount: 0,
        beforeMaturityDate: true,
        eligible: true,
        reasons: [],
      },
      entryHash: 'hl1',
    });

    const dualUser = toPublic(state.users[1]);
    const overview = buildDashboardOverview(state, dualUser);

    expect(overview.treasury.totalContributionsPool).toBe(25000.3);
    expect(overview.treasury.thisMonthHasanInstallmentCollected).toBe(5000);
    expect(overview.treasury.thisMonthHasanInstallmentNeed).toBe(10000);
    expect(overview.treasury.thisMonthHasanInstallmentCollected).toBeLessThanOrEqual(
      overview.treasury.thisMonthHasanInstallmentNeed
    );

    // Dual-role user (`role: 'admin', roles: ['admin', 'member']`) should still have personal contribution dues computed
    expect(overview.treasury.contributingMembersCount).toBe(2);
    expect(overview.personal.dueContributionMonths).toBeGreaterThanOrEqual(1);
    expect(overview.personal.dueContributionAmount).toBe(
      overview.personal.dueContributionMonths * 5000
    );

    // monthlySeries disbursed total should reconcile with treasury.totalLoansDisbursed even without disbursedAt
    const seriesDisbursed = round2(
      overview.monthlySeries.reduce((sum, pt) => sum + pt.disbursed, 0)
    );
    expect(seriesDisbursed).toBe(overview.treasury.totalLoansDisbursed);
  });

  it('buildMonthlyFundSummaryData includes dual-role members and requires full target for clearedMembersCount', () => {
    const state = makeCalculationState();
    state.contributions.push(
      // Dual-role member makes two partial deposits in 2026-04 totaling 5000 (cleared)
      {
        id: 'c-dual-1',
        userId: 'u-dual',
        memberName: 'Dual Role Member',
        memberCode: 'AC-001',
        billingMonth: '2026-04',
        amount: 2000,
        channel: 'mfs',
        providerName: 'bKash',
        maskedReference: '••21',
        encryptedDetails: encryptSensitiveObject({ referenceId: 'D1', senderAccount: '2' }),
        status: 'approved',
        submittedAt: '2026-04-03T00:00:00.000Z',
        entryHash: 'hc1',
      },
      {
        id: 'c-dual-2',
        userId: 'u-dual',
        memberName: 'Dual Role Member',
        memberCode: 'AC-001',
        billingMonth: '2026-04',
        amount: 3000,
        channel: 'mfs',
        providerName: 'bKash',
        maskedReference: '••22',
        encryptedDetails: encryptSensitiveObject({ referenceId: 'D2', senderAccount: '2' }),
        status: 'approved',
        submittedAt: '2026-04-06T00:00:00.000Z',
        entryHash: 'hc2',
      },
      // Member 2 only deposits 1500 (< 5000 target, NOT cleared)
      {
        id: 'c-m2-partial',
        userId: 'u-m2',
        memberName: 'Bilal Hasan',
        memberCode: 'AC-002',
        billingMonth: '2026-04',
        amount: 1500,
        channel: 'mfs',
        providerName: 'Nagad',
        maskedReference: '••23',
        encryptedDetails: encryptSensitiveObject({ referenceId: 'D3', senderAccount: '3' }),
        status: 'approved',
        submittedAt: '2026-04-08T00:00:00.000Z',
        entryHash: 'hc3',
      }
    );

    const summary = buildMonthlyFundSummaryData(state, '2026-04');
    expect(summary.contributingMembersCount).toBe(2);
    expect(summary.monthContributionsTarget).toBe(10000);
    expect(summary.monthContributionsCollected).toBe(6500);
    expect(summary.clearedMembersCount).toBe(1);
  });

  it('buildMemberPublicProfile only counts active and repaid loans in takenLoans', () => {
    const state = makeCalculationState();
    state.loans.push(
      {
        id: 'loan-pending',
        borrowerId: 'u-m2',
        borrowerName: 'Bilal Hasan',
        borrowerCode: 'AC-002',
        amount: 15000,
        installmentMonths: 3,
        monthlyInstallment: 5000,
        purpose: 'Pending',
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'bank',
          provider: 'Islami Bank',
          disbursementAccount: '1',
        }),
        status: 'approved_pending_disbursement',
        requestedAt: '2026-04-01T00:00:00.000Z',
        votes: [],
        requiredApprovals: 2,
        totalEligibleVoters: 3,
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
        entryHash: 'hp1',
      },
      {
        id: 'loan-repaid',
        borrowerId: 'u-m2',
        borrowerName: 'Bilal Hasan',
        borrowerCode: 'AC-002',
        amount: 12000,
        installmentMonths: 3,
        monthlyInstallment: 4000,
        purpose: 'Repaid',
        encryptedSensitiveNotes: encryptSensitiveObject({
          channel: 'bank',
          provider: 'Islami Bank',
          disbursementAccount: '1',
        }),
        status: 'repaid',
        requestedAt: '2026-02-01T00:00:00.000Z',
        disbursedAt: '2026-02-05T00:00:00.000Z',
        votes: [],
        requiredApprovals: 2,
        totalEligibleVoters: 3,
        installments: [],
        totalRepaid: 12000,
        remainingBalance: 0,
        eligibilitySnapshot: {
          noActiveLoan: true,
          noOverdueInstallments: true,
          overdueCount: 0,
          beforeMaturityDate: true,
          eligible: true,
          reasons: [],
        },
        entryHash: 'hr1',
      }
    );

    const profile = buildMemberPublicProfile(state, 'u-m2', toPublic(state.users[0]));
    expect(profile).not.toBeNull();
    expect(profile!.fundSummary.totalLoansTakenCount).toBe(1);
    expect(profile!.fundSummary.loansRepaidCount).toBe(1);
    expect(profile!.fundSummary.totalRepaid).toBe(12000);
  });

  it('enforces single nominee when maxCount is 1', () => {
    const res = validateAndNormalizeNominees(
      [
        {
          name: 'Nusrat Jahan',
          dateOfBirth: '1994-03-10',
          gender: 'female',
          occupation: 'Doctor',
          relation: 'Spouse',
          sharePercentage: 50,
          nidOrBirthReg: '19941122334455',
          address: 'Uttara, Dhaka',
        },
        {
          name: 'Tariq Hasan',
          dateOfBirth: '2018-09-01',
          gender: 'male',
          occupation: 'Student',
          relation: 'Son',
          sharePercentage: 50,
          nidOrBirthReg: 'BR-201899887766',
          address: 'Uttara, Dhaka',
          photoUrl: 'https://i.ibb.co/example/tariq.jpg',
        },
      ],
      { maxCount: 1 }
    );
    expect(res.ok).toBe(false);
    if (res.ok === false) {
      expect(res.error).toContain('Only 1 nominee');
    }
  });
});
