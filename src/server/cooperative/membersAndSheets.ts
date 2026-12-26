import {
  type Contribution,
  type FcmDeviceTokenRecord,
  type FcmPushPlatform,
  MemberActivationAdminView,
  MemberPublicProfile,
  type MemberPushNotificationStatus,
  MemberSummary,
  PublicUser,
  UserRegistrationDetails,
} from '../../types/cooperative.ts';



import {
  decryptSensitiveObject,
} from '../crypto.ts';

import {
  isAdminOnlyUser,
  normalizeUserRoles,
} from '../../utils/roles.ts';
import {
  resolveMonthlyContributionTarget,
  shiftYearMonth,
} from '../../utils/contributionSchedule.ts';
import {
  getDhakaCurrentYearMonth,
  round2,
} from '../../utils/format.ts';

import {
  computeEffectiveMemberStartMonth,
  isContributionOnOrAfterProjectStart,
  isIsoRecordOnOrAfterProjectStart,
  isLoanOnOrAfterProjectStart,
  resolveProjectStartDate,
} from '../../utils/projectDates.ts';


import {
  type DatabaseState,
} from '../database.ts';


import {
  buildMonthlySheetData,
} from './nomineesAndReports.ts';

export function buildMemberSummaries(
  state: DatabaseState,
  includeRegistrationDetails = false
): MemberSummary[] {
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const fcmTokensByUserId = includeRegistrationDetails
    ? (state.fcmTokens || []).reduce((map, rec) => {
        if (!rec?.userId || !rec?.token) return map;
        const list = map.get(rec.userId);
        if (list) list.push(rec);
        else map.set(rec.userId, [rec]);
        return map;
      }, new Map<string, FcmDeviceTokenRecord[]>())
    : null;
  return state.users.map((u) => {
    const approvedContribs = state.contributions.filter(
      (c) =>
        c.userId === u.id &&
        c.status === 'approved' &&
        isContributionOnOrAfterProjectStart(c, projectStartDate)
    );
    const totalContributed = round2(approvedContribs.reduce((s, c) => s + c.amount, 0));
    const userLoans = state.loans.filter(
      (l) => l.borrowerId === u.id && isLoanOnOrAfterProjectStart(l, projectStartDate)
    );
    const activeLoanBalance = round2(
      userLoans
        .filter((l) => l.status === 'active')
        .reduce((s, l) => s + l.remainingBalance, 0)
    );
    const hasActiveLoan = userLoans.some((l) =>
      [
        'pending_manager_review',
        'pending_shura_review',
        'pending_vote',
        'pending_accounts_decision',
        'approved_pending_disbursement',
        'deferred_next_month',
        'active',
      ].includes(l.status)
    );

    let registrationDetails: UserRegistrationDetails | undefined;
    if (includeRegistrationDetails && u.encryptedRegistrationDetails) {
      try {
        registrationDetails = decryptSensitiveObject<UserRegistrationDetails>(
          u.encryptedRegistrationDetails
        );
      } catch {
        registrationDetails = undefined;
      }
    }

    let activationCredentials: MemberActivationAdminView | undefined;
    if (includeRegistrationDetails && u.activationMeta) {
      activationCredentials = {
        memberCode: u.activationMeta.memberCode || u.memberCode,
        hasActiveOtp: Boolean(u.encryptedActivationOtp),
        issuedAt: u.activationMeta.issuedAt,
        issuedByName: u.activationMeta.issuedByName,
        emailSent: Boolean(u.activationMeta.emailSent),
        emailSentAt: u.activationMeta.emailSentAt,
        emailError: u.activationMeta.emailError,
        activatedAt: u.activationMeta.activatedAt,
        agreementAcceptedAt: u.activationMeta.agreementAcceptedAt,
        failedAttempts: u.activationMeta.failedAttempts || 0,
      };
    }

    let pushNotifications: MemberPushNotificationStatus | undefined;
    if (fcmTokensByUserId) {
      const userTokens = fcmTokensByUserId.get(u.id) || [];
      const platformSet = new Set<FcmPushPlatform>();
      let lastUpdatedAt: string | undefined;
      let lastSuccessAt: string | undefined;
      for (const rec of userTokens) {
        if (rec.platform) platformSet.add(rec.platform);
        if (rec.updatedAt && (!lastUpdatedAt || rec.updatedAt > lastUpdatedAt)) {
          lastUpdatedAt = rec.updatedAt;
        }
        if (rec.lastSuccessAt && (!lastSuccessAt || rec.lastSuccessAt > lastSuccessAt)) {
          lastSuccessAt = rec.lastSuccessAt;
        }
      }
      pushNotifications = {
        enabled: userTokens.length > 0,
        deviceCount: userTokens.length,
        platforms: Array.from(platformSet),
        lastUpdatedAt,
        lastSuccessAt,
      };
    }

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      roles: normalizeUserRoles(u.role, u.roles),
      memberCode: u.memberCode,
      status: u.status,
      joinedAt: u.joinedAt,
      phoneMasked: u.phoneMasked,
      photoUrl: u.photoUrl,
      registrationDetails,
      activationCredentials,
      pushNotifications,
      totalContributed,
      approvedContributionsCount: approvedContribs.length,
      activeLoanBalance,
      hasActiveLoan,
      ...(includeRegistrationDetails && u.createdByAdmin === true ? { createdByAdmin: true } : {}),
    };
  });
}

export function buildMemberPublicProfile(
  state: DatabaseState,
  targetUserId: string,
  viewer: PublicUser,
  referenceDate = new Date()
): MemberPublicProfile | null {
  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) return null;
  if (target.status !== 'active' && viewer.role !== 'admin') return null;
  if (isAdminOnlyUser(target) && viewer.role !== 'admin') return null;

  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const projectStartYm = projectStartDate.slice(0, 7);

  let reg: UserRegistrationDetails | undefined;
  if (target.encryptedRegistrationDetails) {
    try {
      reg = decryptSensitiveObject<UserRegistrationDetails>(target.encryptedRegistrationDetails);
    } catch {
      reg = undefined;
    }
  }

  const allApprovedContribs = state.contributions.filter(
    (c) => c.status === 'approved' && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const totalPool = round2(allApprovedContribs.reduce((sum, c) => sum + c.amount, 0));

  const memberContribs = state.contributions.filter(
    (c) => c.userId === target.id && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const memberApproved = memberContribs.filter((c) => c.status === 'approved');
  const memberPending = memberContribs.filter((c) => c.status === 'pending');

  const totalContributed = round2(memberApproved.reduce((sum, c) => sum + c.amount, 0));
  const memberApprovedByMonth = new Map<string, number>();
  for (const c of memberApproved) {
    memberApprovedByMonth.set(
      c.billingMonth,
      round2((memberApprovedByMonth.get(c.billingMonth) || 0) + c.amount)
    );
  }
  const paidMonths = new Set(
    Array.from(memberApprovedByMonth.entries())
      .filter(([ym, amt]) => {
        const ymTarget = round2(
          resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate)
        );
        return ymTarget <= 0 ? amt > 0 : amt >= ymTarget;
      })
      .map(([ym]) => ym)
  );
  const approvedMonthsCount = paidMonths.size;

  const now = referenceDate;
  const {
    year: dhakaYear,
    month: dhakaMonth,
    monthKey: currentMonthKey,
  } = getDhakaCurrentYearMonth(now);
  const prevMonthKey = shiftYearMonth(currentMonthKey, -1);

  const shiftMonthBack = (ym: string): string => {
    const [yStr, mStr] = ym.split('-');
    const d = new Date(Date.UTC(Number(yStr), Number(mStr) - 2, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  const currentMonthPaid = paidMonths.has(currentMonthKey);
  let streak = 0;
  let cursor = currentMonthPaid
    ? currentMonthKey
    : paidMonths.has(prevMonthKey)
      ? prevMonthKey
      : '';
  while (cursor && cursor >= projectStartYm && paidMonths.has(cursor) && streak < 120) {
    streak += 1;
    cursor = shiftMonthBack(cursor);
  }

  const effectiveStartYm = computeEffectiveMemberStartMonth(
    target.joinedAt,
    projectStartYm,
    currentMonthKey
  );
  let monthsSinceJoined = 0;
  if (effectiveStartYm <= currentMonthKey) {
    const [sy, sm] = effectiveStartYm.split('-').map(Number);
    monthsSinceJoined = Math.max(
      1,
      (dhakaYear - sy) * 12 + (dhakaMonth - sm) + 1
    );
  }
  const denominator = Math.max(monthsSinceJoined, approvedMonthsCount, 1);
  const consistencyScore = Math.min(100, Math.round((approvedMonthsCount / denominator) * 100));

  const fundSharePct =
    totalPool > 0 ? Math.round((totalContributed / totalPool) * 10000) / 100 : 0;

  const totalProfitDistributed =
    Math.round(
      state.halalProjects.reduce(
        (sum, proj) =>
          sum +
          (proj.distributions || [])
            .filter((dist) => isIsoRecordOnOrAfterProjectStart(dist.distributedAt, projectStartDate))
            .reduce(
              (dSum, dist) =>
                dSum +
                dist.allocations
                  .filter((a) => a.userId === target.id)
                  .reduce((aSum, a) => aSum + a.payoutAmount, 0),
              0
            ),
        0
      ) * 100
    ) / 100;

  const memberLoans = state.loans.filter(
    (l) => l.borrowerId === target.id && isLoanOnOrAfterProjectStart(l, projectStartDate)
  );
  const takenLoans = memberLoans.filter((l) => l.status === 'active' || l.status === 'repaid');
  const activeLoanBalance = round2(
    memberLoans
      .filter((l) => l.status === 'active')
      .reduce((sum, l) => sum + l.remainingBalance, 0)
  );
  const totalRepaid = round2(takenLoans.reduce((sum, l) => sum + l.totalRepaid, 0));
  const loansRepaidCount = memberLoans.filter((l) => l.status === 'repaid').length;

  const recentContributions = [...memberApproved]
    .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth) || b.submittedAt.localeCompare(a.submittedAt))
    .slice(0, 12)
    .map((c) => ({
      id: c.id,
      billingMonth: c.billingMonth,
      amount: c.amount,
      channel: c.channel,
      submittedAt: c.submittedAt,
      status: 'approved' as const,
    }));

  return {
    id: target.id,
    name: target.name,
    memberCode: target.memberCode,
    role: target.role,
    status: target.status,
    joinedAt: target.joinedAt,
    photoUrl: reg?.photoUrl || target.photoUrl,
    isSelf: target.id === viewer.id,
    about: {
      email: target.email,
      mobile: reg?.mobile || target.phoneMasked || undefined,
      occupation: reg?.occupation || undefined,
      companyOrganization: reg?.companyOrganization || undefined,
      presentAddress: reg?.presentAddress || undefined,
      referenceMemberName: reg?.referenceMemberName || undefined,
      joinedAt: target.joinedAt,
    },
    fundSummary: {
      currency: state.fundConfig.currency,
      monthlyTarget: resolveMonthlyContributionTarget(state.fundConfig, currentMonthKey, now),
      totalContributed,
      approvedContributionsCount: memberApproved.length,
      pendingContributionsCount: memberPending.length,
      approvedMonthsCount,
      currentStreakMonths: streak,
      consistencyScore,
      currentMonthPaid,
      fundSharePct,
      totalProfitDistributed,
      activeLoanBalance,
      totalRepaid,
      totalLoansTakenCount: takenLoans.length,
      loansRepaidCount,
      recentContributions,
    },
  };
}

export function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const raw = String(value);
  const safeFormula = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safeFormula)) {
    return `"${safeFormula.replace(/"/g, '""')}"`;
  }
  return safeFormula;
}

export interface SheetTabBlueprint {
  sheetName: string;
  rows: (string | number)[][];
}

export function extractGoogleSpreadsheetId(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  return /^[a-zA-Z0-9-_]{12,}$/.test(candidate) ? candidate : '';
}

export function buildGoogleSheetsBlueprint(
  state: DatabaseState,
  targetMonth?: string
): SheetTabBlueprint[] {
  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const balanceSheet = buildMonthlySheetData(state, targetMonth);
  const approvedContribs = state.contributions.filter(
    (c) => c.status === 'approved' && isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const totalContrib = round2(approvedContribs.reduce((s, c) => s + c.amount, 0));
  // Only disbursed loans ('active' or 'repaid') deduct from central treasury balance
  const approvedLoans = state.loans.filter(
    (l) =>
      isLoanOnOrAfterProjectStart(l, projectStartDate) &&
      (l.status === 'active' || l.status === 'repaid')
  );
  const totalLoansDeducted = round2(approvedLoans.reduce((s, l) => s + l.amount, 0));
  const totalRepaid = round2(approvedLoans.reduce((s, l) => s + l.totalRepaid, 0));
  const centralBalance = round2(totalContrib - totalLoansDeducted + totalRepaid);

  const prevNetTotal = round2(
    balanceSheet.previousMonthSummary.contributionAmount -
      balanceSheet.previousMonthSummary.dueHasanaAmount
  );
  const closeNetTotal = round2(
    balanceSheet.thisMonthSummary.contributionAmount -
      balanceSheet.thisMonthSummary.dueHasanaAmount
  );
  const prevDueCount = balanceSheet.rows.filter(
    (r) => r.previousSummary.dueHasanaAmount > 0
  ).length;
  const closePaidCount = balanceSheet.rows.filter((r) => r.contributionStatus === 'paid').length;
  const closeInstDueCount = balanceSheet.rows.filter(
    (r) => (r.installmentDueThisMonth || 0) > 0 || (r.overallQardDueMonths || 0) > 0
  ).length;

  const balanceSheetRows: (string | number)[][] = [
    [
      'SL',
      'Member Name',
      'Member ID',
      'Phone',
      `Prev Cumul Contrib (< ${balanceSheet.month})`,
      `Prev Cumul Qard (< ${balanceSheet.month})`,
      'Prev Qard Due',
      `Curr Month Contrib (${balanceSheet.month})`,
      `Curr Month Qard (${balanceSheet.month})`,
      `Curr Month Refund Qard (${balanceSheet.month})`,
      'Closing Cumul Contrib',
      'Closing Cumul Qard',
      'Closing Qard Due',
      'Status',
      'Prev Net Amanah',
      'Prev Comment',
      'Closing Net Amanah',
      'Closing Comment',
    ],
    ...balanceSheet.rows.map((r) => {
      const prevNet = round2(
        r.previousSummary.contributionAmount - r.previousSummary.dueHasanaAmount
      );
      const prevComment =
        r.previousSummary.dueHasanaAmount > 0
          ? prevNet < 0
            ? 'Due > Savings'
            : 'Qard due'
          : r.previousSummary.contributionAmount > 0 && r.previousSummary.qardHasanAmount > 0
            ? 'Qard cleared'
            : r.previousSummary.contributionAmount > 0
              ? 'Clear'
              : '-';
      const closeNet =
        typeof r.netAmanahBalance === 'number'
          ? r.netAmanahBalance
          : round2(r.thisMonthSummary.contributionAmount - r.thisMonthSummary.dueHasanaAmount);
      const baseStatus =
        r.contributionStatus === 'paid'
          ? 'Paid'
          : r.contributionStatus === 'partial'
            ? 'Partial'
            : r.contributionStatus === 'pending'
              ? 'Pending'
              : 'Due';
      const hasInstDue =
        (r.installmentDueThisMonth || 0) > 0 || (r.overallQardDueMonths || 0) > 0;
      const closeComment = hasInstDue
        ? `${baseStatus} · Inst. due`
        : r.thisMonthSummary.dueHasanaAmount > 0
          ? `${baseStatus} · Qard due`
          : r.previousSummary.dueHasanaAmount > 0 && r.thisMonthSummary.dueHasanaAmount <= 0
            ? `${baseStatus} · Cleared`
            : baseStatus;
      return [
        r.serialNo,
        r.name,
        r.memberCode,
        r.mobile,
        r.previousSummary.contributionAmount,
        r.previousSummary.qardHasanAmount,
        r.previousSummary.dueHasanaAmount,
        r.thisMonth.contributionAmount,
        r.thisMonth.qardHasanAmount,
        r.thisMonth.repaidAmount,
        r.thisMonthSummary.contributionAmount,
        r.thisMonthSummary.qardHasanAmount,
        r.thisMonthSummary.dueHasanaAmount,
        r.contributionStatus.toUpperCase(),
        prevNet,
        prevComment,
        closeNet,
        closeComment,
      ];
    }),
    [
      'TOTAL',
      `${balanceSheet.rows.length} Active Members`,
      balanceSheet.month,
      balanceSheet.currency,
      balanceSheet.previousMonthSummary.contributionAmount,
      balanceSheet.previousMonthSummary.qardHasanAmount,
      balanceSheet.previousMonthSummary.dueHasanaAmount,
      balanceSheet.thisMonthOnly.contributionAmount,
      balanceSheet.thisMonthOnly.qardHasanAmount,
      balanceSheet.thisMonthRepaidAmount,
      balanceSheet.thisMonthSummary.contributionAmount,
      balanceSheet.thisMonthSummary.qardHasanAmount,
      balanceSheet.thisMonthSummary.dueHasanaAmount,
      'BALANCED',
      prevNetTotal,
      prevDueCount > 0 ? `${prevDueCount} w/ due` : 'All clear',
      closeNetTotal,
      closeInstDueCount > 0
        ? `${closePaidCount}/${balanceSheet.rows.length} paid · ${closeInstDueCount} inst. due`
        : `${closePaidCount}/${balanceSheet.rows.length} paid`,
    ],
  ];

  const summaryRows: (string | number)[][] = [
    ['Metric', 'Value', 'Notes'],
    ['Fund Name', state.fundConfig.fundName, 'Cooperative entity'],
    ['Currency', state.fundConfig.currency, 'Active ledger currency'],
    ['Project Start Date', projectStartDate, 'Anchor date from which all calculations begin'],
    ['Balance Sheet Period', balanceSheet.month, 'Active monthly sheet period synced'],
    ['Maturity Date', state.fundConfig.maturityDate, 'Pre-specified Halal investment transition date'],
    ['Approved Contributions (+)', totalContrib, `${approvedContribs.length} approved deposits`],
    ['Approved Loans Deducted (-)', totalLoansDeducted, `${approvedLoans.length} approved/active/repaid loans`],
    ['Verified Repayments (+)', totalRepaid, 'Installments returned to fund'],
    ['Central Fund Balance (=)', centralBalance, 'Live available cooperative treasury'],
    ['Active Members', state.users.filter((u) => u.status === 'active').length, 'Eligible voters'],
    ['Last Blueprint Generated', new Date().toISOString(), 'Amanah'],
  ];

  const memberSummaries = buildMemberSummaries(state).filter((m) => !isAdminOnlyUser(m));
  const memberRows: (string | number)[][] = [
    [
      'Member Code',
      'Name',
      'Email',
      'Role',
      'Status',
      'Total Contributed',
      'Active Loan Balance',
      'Joined At',
    ],
    ...memberSummaries.map((m) => [
      m.memberCode,
      m.name,
      m.email,
      normalizeUserRoles(m.role, m.roles).join(' + '),
      m.status,
      m.totalContributed,
      m.activeLoanBalance,
      m.joinedAt,
    ]),
  ];

  const contribRows: (string | number)[][] = [
    [
      'Contribution ID',
      'Member Code',
      'Member Name',
      'Billing Month',
      'Amount',
      'Channel',
      'Provider',
      'Masked Ref',
      'Status',
      'Submitted At',
      'Reviewed By',
    ],
    ...state.contributions
      .filter((c) => isContributionOnOrAfterProjectStart(c, projectStartDate))
      .map((c) => [
        c.id,
        c.memberCode,
        c.memberName,
        c.billingMonth,
        c.amount,
        c.channel.toUpperCase(),
        c.providerName,
        c.maskedReference,
        c.status,
        c.submittedAt,
        c.reviewerName || '',
      ]),
  ];

  const scopedLoans = state.loans.filter((l) => isLoanOnOrAfterProjectStart(l, projectStartDate));
  const loanRows: (string | number)[][] = [
    [
      'Loan ID',
      'Borrower Code',
      'Borrower Name',
      'Principal',
      'Installments',
      'Monthly Installment',
      'Total Repaid',
      'Remaining Balance',
      'Approvals',
      'Required Quorum',
      'Status',
      'Requested At',
    ],
    ...scopedLoans.map((l) => [
      l.id,
      l.borrowerCode,
      l.borrowerName,
      l.amount,
      l.installmentMonths,
      l.monthlyInstallment,
      l.totalRepaid,
      l.remainingBalance,
      l.votes.filter((v) => v.decision === 'approve').length,
      l.requiredApprovals,
      l.status,
      l.requestedAt,
    ]),
  ];

  const installmentRows: (string | number)[][] = [
    [
      'Loan ID',
      'Borrower',
      'Installment #',
      'Due Date',
      'Amount',
      'Paid Amount',
      'Status',
      'Provider',
      'Paid At',
    ],
    ...scopedLoans.flatMap((l) =>
      l.installments.map((inst) => [
        l.id,
        l.borrowerName,
        inst.installmentNumber,
        inst.dueDate,
        inst.amount,
        inst.paidAmount,
        inst.status,
        inst.repaymentProvider || '',
        inst.paidAt || '',
      ])
    ),
  ];

  const placementRows: (string | number)[][] = [
    [
      'Project ID',
      'Title',
      'Sector',
      'Shariah Structure',
      'Target Allocation',
      'Yes Votes',
      'No Votes',
      'Required Quorum',
      'Voting Status',
      'Project Status',
    ],
    ...state.halalProjects.map((p) => [
      p.id,
      p.title,
      p.sector,
      p.shariahStructure,
      p.targetAllocation,
      p.votes.filter((v) => v.decision === 'yes').length,
      p.votes.filter((v) => v.decision === 'no').length,
      p.requiredApprovals,
      p.votingStatus,
      p.status,
    ]),
  ];

  const notificationRows: (string | number)[][] = [
    ['Notification ID', 'Type', 'Recipient Email', 'Subject', 'Status', 'Channel', 'Created At'],
    ...state.emailNotifications.map((n) => [
      n.id,
      n.type,
      n.recipientEmail,
      n.subject,
      n.deliveryStatus,
      n.deliveryChannel,
      n.createdAt,
    ]),
  ];

  return [
    { sheetName: 'Balance_Sheet', rows: balanceSheetRows },
    { sheetName: 'Fund_Summary', rows: summaryRows },
    { sheetName: 'Members', rows: memberRows },
    { sheetName: 'Contributions', rows: contribRows },
    { sheetName: 'Loans', rows: loanRows },
    { sheetName: 'Installments', rows: installmentRows },
    { sheetName: 'Investment_Placements', rows: placementRows },
    { sheetName: 'Email_Notifications', rows: notificationRows },
  ];
}

