import { describe, expect, it } from 'vitest';
import {
  buildCoopRegisterLoansResponse,
  buildCoopRegisterSavingsResponse,
  projectCoopRegisterLoan,
  projectCoopRegisterSavings,
} from '../src/server/routes/coopRegister.ts';
import type { DatabaseState } from '../src/server/database.ts';
import type { Contribution, LoanRequest } from '../src/types/cooperative.ts';

const dummyEnvelope = {
  iv: 'dGVzdGl2MTIzNDU2',
  tag: 'dGVzdHRhZzEyMzQ1Njc4OTA=',
  ciphertext: 'c2VjcmV0LWNpcGhlcnRleHQ=',
  keyVersion: 'aes-256-gcm-v1',
};

function createSampleLoan(): LoanRequest {
  return {
    id: 'LN-001',
    applicationId: 'APP-2026-001',
    borrowerId: 'usr-1',
    borrowerName: 'Rahim Uddin',
    borrowerCode: 'AC-001',
    amount: 20000,
    installmentMonths: 4,
    monthlyInstallment: 5000,
    purpose: 'Medical emergency support',
    urgencyLevel: 'high',
    encryptedSensitiveNotes: dummyEnvelope,
    decryptedSensitiveNotes: {
      emergencyContext: 'TOP SECRET MEDICAL NOTE',
      disbursementAccount: '01700000000',
      channel: 'mfs',
      provider: 'bKash',
      bankBranch: 'Secret Branch',
      bankAccountName: 'Rahim Secret Holder',
    },
    status: 'active',
    eligibilitySnapshot: {
      noActiveLoan: true,
      noOverdueInstallments: true,
      beforeMaturityDate: true,
      eligible: true,
      reasons: [],
    },
    shuraReviewRound: 1,
    shuraRequiredSignatures: 3,
    shuraVotesCount: 3,
    accountsDisbursement: {
      disbursedById: 'usr-acc',
      disbursedByName: 'Treasurer',
      disbursedAt: '2026-10-05T10:00:00.000Z',
      channel: 'mfs',
      provider: 'bKash',
      transactionNumber: 'TXN-987654321',
      receiptPhotoUrl: 'https://example.com/private-disbursement.jpg',
      notes: 'PRIVATE TREASURER NOTE',
      signatureHash: 'hash-1',
      settlementChannel: 'central_account',
    },
    votes: [],
    requiredApprovals: 3,
    totalEligibleVoters: 10,
    installments: [
      {
        installmentNumber: 1,
        dueDate: '2026-11-05',
        amount: 5000,
        paidAmount: 5000,
        status: 'paid',
        settlementChannel: 'central_account',
        repaymentChannel: 'mfs',
        repaymentProvider: 'Nagad',
        maskedReference: 'FULLREF123456',
        receiptPhotoUrl: 'https://example.com/private-installment.jpg',
        encryptedReceipt: dummyEnvelope,
        decryptedReceipt: {
          referenceId: 'FULLREF123456',
          senderAccount: '01811111111',
          notes: 'SECRET REPAYMENT NOTE',
        },
        rejectionNote: 'PRIVATE REJECTION NOTE',
        submittedAt: '2026-11-03T10:00:00.000Z',
        paidAt: '2026-11-04T10:00:00.000Z',
      },
    ],
    totalRepaid: 5000,
    remainingBalance: 15000,
    requestedAt: '2026-10-01T10:00:00.000Z',
    approvedAt: '2026-10-04T10:00:00.000Z',
    disbursedAt: '2026-10-05T10:00:00.000Z',
    entryHash: 'entry-hash-1',
  };
}

function createSampleContribution(): Contribution {
  return {
    id: 'CON-001',
    userId: 'usr-1',
    memberName: 'Rahim Uddin',
    memberCode: 'AC-001',
    billingMonth: '2026-11',
    amount: 5000,
    channel: 'bank',
    providerName: 'Islami Bank',
    maskedReference: 'IBBL99887766',
    receiptPhotoUrl: 'https://example.com/private-receipt.jpg',
    receiptAiSummary: 'PRIVATE AI SUMMARY',
    encryptedDetails: dummyEnvelope,
    decryptedDetails: {
      referenceId: 'IBBL99887766',
      senderAccount: '2050123456789',
      senderAccountHolder: 'Rahim Private Holder',
      notes: 'PRIVATE DEPOSIT NOTE',
    },
    status: 'approved',
    settlementChannel: 'p2p',
    p2pRecipientAccountMasked: '01900001234',
    p2pRecipientNote: 'PRIVATE P2P NOTE',
    submittedAt: '2026-11-02T09:00:00.000Z',
    reviewedAt: '2026-11-02T12:00:00.000Z',
    reviewNote: 'PRIVATE REVIEW NOTE',
    entryHash: 'entry-hash-c1',
  };
}

describe('Co-op Register privacy projections', () => {
  it('masks references and strips all sensitive loan fields', () => {
    const projected = projectCoopRegisterLoan(createSampleLoan());
    const serialized = JSON.stringify(projected);

    expect(projected.disbursementRefMasked).toBe('••••4321');
    expect(projected.installments[0]?.maskedReference).toBe('••••3456');

    expect(serialized).not.toContain('TXN-987654321');
    expect(serialized).not.toContain('FULLREF123456');
    expect(serialized).not.toContain('01700000000');
    expect(serialized).not.toContain('01811111111');
    expect(serialized).not.toContain('TOP SECRET MEDICAL NOTE');
    expect(serialized).not.toContain('PRIVATE TREASURER NOTE');
    expect(serialized).not.toContain('PRIVATE REPAYMENT NOTE');
    expect(serialized).not.toContain('PRIVATE REJECTION NOTE');
    expect(serialized).not.toContain('private-disbursement.jpg');
    expect(serialized).not.toContain('private-installment.jpg');
    expect(serialized).not.toContain('encryptedSensitiveNotes');
    expect(serialized).not.toContain('decryptedSensitiveNotes');
    expect(serialized).not.toContain('encryptedReceipt');
    expect(serialized).not.toContain('decryptedReceipt');
    expect(serialized).not.toContain('c2VjcmV0LWNpcGhlcnRleHQ=');
  });

  it('masks references and strips all sensitive savings fields', () => {
    const projected = projectCoopRegisterSavings(createSampleContribution());
    const serialized = JSON.stringify(projected);

    expect(projected.maskedReference).toBe('••••7766');

    expect(serialized).not.toContain('IBBL99887766');
    expect(serialized).not.toContain('2050123456789');
    expect(serialized).not.toContain('Rahim Private Holder');
    expect(serialized).not.toContain('PRIVATE DEPOSIT NOTE');
    expect(serialized).not.toContain('PRIVATE REVIEW NOTE');
    expect(serialized).not.toContain('PRIVATE P2P NOTE');
    expect(serialized).not.toContain('PRIVATE AI SUMMARY');
    expect(serialized).not.toContain('private-receipt.jpg');
    expect(serialized).not.toContain('01900001234');
    expect(serialized).not.toContain('encryptedDetails');
    expect(serialized).not.toContain('decryptedDetails');
    expect(serialized).not.toContain('c2VjcmV0LWNpcGhlcnRleHQ=');
  });

  it('computes accurate summary counts and supports status/month filtering', () => {
    const loan = createSampleLoan();
    const contribution = createSampleContribution();
    const state = {
      users: [],
      fundConfig: {
        id: 'cfg',
        fundName: 'Amanah',
        currency: 'BDT',
        monthlyContributionAmount: 5000,
        maxLoanAmount: 50000,
        maxInstallmentMonths: 10,
        voteThresholdNumerator: 2,
        voteThresholdDenominator: 3,
        maturityDate: '2036-12-31',
        halalInvestmentThesis: 'Vision',
        updatedAt: '2026-01-01T00:00:00.000Z',
        updatedBy: 'System',
      },
      contributions: [
        contribution,
        {
          ...contribution,
          id: 'CON-002',
          billingMonth: '2026-10',
          status: 'pending',
        },
      ],
      loans: [
        loan,
        {
          ...loan,
          id: 'LN-002',
          status: 'repaid',
          totalRepaid: 20000,
          remainingBalance: 0,
          disbursedAt: '2026-11-05T10:00:00.000Z',
        },
      ],
      halalProjects: [],
      emailNotifications: [],
      auditLogs: [],
      fcmTokens: [],
    } as DatabaseState;

    const loansAll = buildCoopRegisterLoansResponse(state, 'all');
    expect(loansAll.availableMonths).toEqual(['2026-11', '2026-10']);
    expect(loansAll.counts).toMatchObject({ total: 2, active: 1, repaid: 1 });
    expect(buildCoopRegisterLoansResponse(state, 'repaid').items).toHaveLength(1);
    expect(
      buildCoopRegisterLoansResponse(state, { monthFilter: '2026-10', statusFilter: 'active' })
        .items
    ).toHaveLength(1);
    expect(
      buildCoopRegisterLoansResponse(state, { monthFilter: '2026-11', statusFilter: 'active' })
        .items
    ).toHaveLength(0);

    const savingsAll = buildCoopRegisterSavingsResponse(state);
    expect(savingsAll.availableMonths).toEqual(['2026-11', '2026-10']);
    expect(savingsAll.counts).toMatchObject({
      total: 2,
      approved: 1,
      pending: 1,
      totalApprovedAmount: 5000,
    });
    expect(
      buildCoopRegisterSavingsResponse(state, { monthFilter: '2026-10', statusFilter: 'pending' })
        .items
    ).toHaveLength(1);
  });
});
