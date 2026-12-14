import { describe, expect, it } from 'vitest';
import { sanitizeUser } from '../src/server/auth.ts';
import { buildDashboardOverview, buildMonthlySheetData } from '../src/server/coopService.ts';
import { encryptSensitiveObject } from '../src/server/crypto.ts';
import { createEmptyVaultState, normalizeVaultState, type VaultState } from '../src/server/db.ts';
import { buildMonthlyFundSummaryData } from '../src/server/pdfSummaryService.ts';
import type { Contribution } from '../src/types/coop.ts';
import {
  applyMonthlyContributionRateChange,
  resolveMonthlyContributionTarget,
} from '../src/utils/contributionSchedule.ts';

function createSixMonthFixture(opts?: { omitMonths?: string[]; includeJuly5k?: boolean }): VaultState {
  const state = createEmptyVaultState();
  state.fundConfig = {
    ...state.fundConfig,
    projectStartDate: '2026-01-01',
    maturityDate: '2036-12-31',
    monthlyContributionAmount: 3000,
  };

  state.users = [
    {
      id: 'mem-1',
      name: 'Tariq Mahmud',
      email: 'tariq@amanah.test',
      memberCode: 'AC001',
      role: 'member',
      status: 'active',
      joinedAt: '2026-01-01T00:00:00.000Z',
      passwordHash: 'hash',
    },
  ];

  const encContrib = encryptSensitiveObject({
    senderAccount: '01700000001',
    referenceId: 'TXN-001',
  });

  const omit = new Set(opts?.omitMonths || []);
  const contributions: Contribution[] = [];
  for (let m = 1; m <= 6; m += 1) {
    const ym = `2026-${String(m).padStart(2, '0')}`;
    if (omit.has(ym)) continue;
    contributions.push({
      id: `c-${ym}`,
      userId: 'mem-1',
      memberCode: 'AC001',
      memberName: 'Tariq Mahmud',
      billingMonth: ym,
      amount: 3000,
      channel: 'mfs',
      providerName: 'bKash',
      maskedReference: `***00${m}`,
      encryptedDetails: encContrib,
      status: 'approved',
      submittedAt: `${ym}-10T10:00:00.000Z`,
      entryHash: `hash-${ym}`,
    });
  }

  if (opts?.includeJuly5k) {
    contributions.push({
      id: 'c-2026-07',
      userId: 'mem-1',
      memberCode: 'AC001',
      memberName: 'Tariq Mahmud',
      billingMonth: '2026-07',
      amount: 5000,
      channel: 'mfs',
      providerName: 'bKash',
      maskedReference: '***007',
      encryptedDetails: encContrib,
      status: 'approved',
      submittedAt: '2026-07-08T10:00:00.000Z',
      entryHash: 'hash-2026-07',
    });
  }

  state.contributions = contributions;
  return state;
}

describe('Monthly contribution schedule & non-retroactive due calculation', () => {
  it('never adds retroactive 2000 due to prior 3000-paid months after raising rate to 5000', () => {
    const refJuly = new Date('2026-07-15T10:00:00.000Z');
    const state = createSixMonthFixture({ includeJuly5k: true });

    const applied = applyMonthlyContributionRateChange(state.fundConfig, {
      amount: 5000,
      effectiveFromMonth: '2026-07',
      actorName: 'System Admin',
      earliestAnchorMonth: '2026-01',
      referenceDate: refJuly,
    });
    state.fundConfig.monthlyContributionSchedule = applied.schedule;
    state.fundConfig.monthlyContributionEffectiveMonth = applied.effectiveFromMonth;
    state.fundConfig.monthlyContributionAmount = applied.activeAmount;

    expect(applied.activeAmount).toBe(5000);
    expect(applied.schedule).toHaveLength(2);
    expect(resolveMonthlyContributionTarget(state.fundConfig, '2026-01', refJuly)).toBe(3000);
    expect(resolveMonthlyContributionTarget(state.fundConfig, '2026-06', refJuly)).toBe(3000);
    expect(resolveMonthlyContributionTarget(state.fundConfig, '2026-07', refJuly)).toBe(5000);

    const overviewPaid = buildDashboardOverview(state, sanitizeUser(state.users[0]), refJuly);
    expect(overviewPaid.personal.dueContributionMonths).toBe(0);
    expect(overviewPaid.personal.dueContributionAmount).toBe(0);
    expect(overviewPaid.treasury.thisMonthDueTarget).toBe(23000); // 6*3000 + 5000
    expect(overviewPaid.treasury.thisMonthDueRemaining).toBe(0);

    // If July itself is unpaid, ONLY July (5000) is due — zero phantom 12000 from Jan..Jun
    const stateJulyUnpaid = createSixMonthFixture({ includeJuly5k: false });
    stateJulyUnpaid.fundConfig = { ...state.fundConfig };
    const overviewJulyDue = buildDashboardOverview(
      stateJulyUnpaid,
      sanitizeUser(stateJulyUnpaid.users[0]),
      refJuly
    );
    expect(overviewJulyDue.personal.dueContributionMonths).toBe(1);
    expect(overviewJulyDue.personal.dueContributionAmount).toBe(5000);
    expect(overviewJulyDue.treasury.thisMonthDueRemaining).toBe(5000);

    // If May (3000) and July (5000) were both unpaid, total due is exactly 8000 across 2 months
    const stateMayAndJulyUnpaid = createSixMonthFixture({
      omitMonths: ['2026-05'],
      includeJuly5k: false,
    });
    stateMayAndJulyUnpaid.fundConfig = { ...state.fundConfig };
    const overviewMixedDue = buildDashboardOverview(
      stateMayAndJulyUnpaid,
      sanitizeUser(stateMayAndJulyUnpaid.users[0]),
      refJuly
    );
    expect(overviewMixedDue.personal.dueContributionMonths).toBe(2);
    expect(overviewMixedDue.personal.dueContributionAmount).toBe(8000);
    expect(overviewMixedDue.treasury.thisMonthDueRemaining).toBe(8000);
  });

  it('preserves historical monthlyTarget and Paid status in Balance Sheet and Monthly PDF Summary', () => {
    const refJuly = new Date('2026-07-15T10:00:00.000Z');
    const state = createSixMonthFixture({ includeJuly5k: true });
    const applied = applyMonthlyContributionRateChange(state.fundConfig, {
      amount: 5000,
      effectiveFromMonth: '2026-07',
      actorName: 'System Admin',
      referenceDate: refJuly,
    });
    state.fundConfig.monthlyContributionSchedule = applied.schedule;
    state.fundConfig.monthlyContributionAmount = applied.activeAmount;

    const marchSheet = buildMonthlySheetData(state, '2026-03', refJuly);
    expect(marchSheet.monthlyTarget).toBe(3000);
    expect(marchSheet.rows[0]?.contributionTarget).toBe(3000);
    expect(marchSheet.rows[0]?.contributionStatus).toBe('paid');

    const julySheet = buildMonthlySheetData(state, '2026-07', refJuly);
    expect(julySheet.monthlyTarget).toBe(5000);
    expect(julySheet.rows[0]?.contributionTarget).toBe(5000);
    expect(julySheet.rows[0]?.contributionStatus).toBe('paid');

    const marchPdf = buildMonthlyFundSummaryData(state, '2026-03');
    expect(marchPdf.monthContributionsTarget).toBe(3000);
    expect(marchPdf.monthDueRemaining).toBe(0);

    const julyPdf = buildMonthlyFundSummaryData(state, '2026-07');
    expect(julyPdf.monthContributionsTarget).toBe(5000);
    expect(julyPdf.monthDueRemaining).toBe(0);
  });

  it('keeps active rate unchanged until a future-scheduled effective month arrives and sanitizes vault state', () => {
    const refJuly = new Date('2026-07-15T10:00:00.000Z');
    const refAugust = new Date('2026-08-02T10:00:00.000Z');
    const state = createSixMonthFixture();

    const scheduled = applyMonthlyContributionRateChange(state.fundConfig, {
      amount: 5000,
      effectiveFromMonth: '2026-08',
      actorName: 'System Admin',
      referenceDate: refJuly,
    });
    state.fundConfig.monthlyContributionSchedule = scheduled.schedule;
    state.fundConfig.monthlyContributionEffectiveMonth = scheduled.effectiveFromMonth;
    state.fundConfig.monthlyContributionAmount = scheduled.activeAmount;

    // During July, rate remains 3000
    expect(scheduled.activeAmount).toBe(3000);
    const julyOverview = buildDashboardOverview(state, sanitizeUser(state.users[0]), refJuly);
    expect(julyOverview.config.monthlyContributionAmount).toBe(3000);

    // Once August arrives, rate automatically becomes 5000 without touching July's 3000 target
    const augustOverview = buildDashboardOverview(state, sanitizeUser(state.users[0]), refAugust);
    expect(augustOverview.config.monthlyContributionAmount).toBe(5000);
    expect(resolveMonthlyContributionTarget(state.fundConfig, '2026-07', refAugust)).toBe(3000);

    // normalizeVaultState filters invalid entries safely
    state.fundConfig.monthlyContributionSchedule.push({
      effectiveFromMonth: 'bad-month',
      amount: -100,
    });
    const normalized = normalizeVaultState(state);
    expect(normalized.fundConfig.monthlyContributionSchedule).toHaveLength(2);
  });
});
