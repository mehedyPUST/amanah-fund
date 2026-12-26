import {
  type DashboardOverview,
  LoanRequest,
  MonthlySheetData,
  MonthlySheetMemberRow,
  NomineeGender,
  NomineeInfo,
  ProfileChangePayload,
  ProfileChangeRequest,
  PublicAgreementVerification,
  StructuredBdAddress,
  UserRegistrationDetails,
  UserRole,
} from '../../types/cooperative.ts';
import {
  computeAgreementFallbackId,
} from '../../utils/agreementQr.ts';
import {
  formatBdAddress,
} from '../../utils/bangladeshLocations.ts';
import {
  containsBanglaScript,
  isValidBanglaName,
  normalizeRelationToEnglish,
} from '../../utils/inputLanguage.ts';
import {
  decryptSensitiveObject,
} from '../crypto.ts';

import {
  isAdminOnlyUser,
} from '../../utils/roles.ts';
import {
  resolveMonthlyContributionTarget,
} from '../../utils/contributionSchedule.ts';
import {
  getDhakaCurrentYearMonth,
  getDhakaYearMonthFromIso,
  round2,
} from '../../utils/format.ts';

import {
  computeEffectiveMemberStartMonth,
  isContributionOnOrAfterProjectStart,
  isLoanOnOrAfterProjectStart,
  resolveProjectStartDate,
} from '../../utils/projectDates.ts';


import {
  type StoredUser,
  type DatabaseState,
} from '../database.ts';


import {
  listBillingMonthsBetween,
} from './overdueAndEligibility.ts';

export function addUtcMonthsKeepingDay(dateStr: string, monthsToAdd: number): Date {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const y = Number(yStr) || 2026;
  const m = (Number(mStr) || 1) - 1;
  const d = Number(dStr) || 1;
  const targetMonthTotal = m + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthTotal / 12);
  const targetMonth = ((targetMonthTotal % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(d, daysInTargetMonth)));
}

export function isSafeUploadedUrl(raw: unknown): boolean {
  const val = String(raw || '').trim();
  if (!val) return false;
  if (/^\/api\/uploads\/[a-zA-Z0-9._-]+$/.test(val)) return true;
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function validateAndNormalizeNominees(
  rawNominees: unknown,
  options?: { requireIdentityDocs?: boolean; maxCount?: number }
): { ok: true; nominees: NomineeInfo[] } | { ok: false; error: string } {
  const maxCount =
    typeof options?.maxCount === 'number' && options.maxCount >= 1
      ? Math.trunc(options.maxCount)
      : 10;
  if (!Array.isArray(rawNominees) || rawNominees.length === 0) {
    return { ok: false, error: 'At least one nominee is required for membership registration.' };
  }
  if (rawNominees.length > maxCount) {
    return {
      ok: false,
      error:
        maxCount === 1
          ? 'Only 1 nominee is permitted per member.'
          : `A maximum of ${maxCount} nominees may be registered per member.`,
    };
  }

  const normalized: NomineeInfo[] = [];
  const multiple = rawNominees.length > 1;
  let shareSum = 0;

  for (let idx = 0; idx < rawNominees.length; idx += 1) {
    const raw = (rawNominees[idx] || {}) as Record<string, unknown>;
    const label = multiple ? `Nominee #${idx + 1}` : 'Nominee';

    const name = String(raw.name || '').trim();
    const nameBn = String(raw.nameBn || '').trim() || undefined;
    const dateOfBirth = String(raw.dateOfBirth || '').trim();
    const genderRaw = String(raw.gender || '').trim().toLowerCase();
    const occupation = String(raw.occupation || '').trim();
    const relation = normalizeRelationToEnglish(String(raw.relation || '').trim());
    const nidOrBirthReg = String(raw.nidOrBirthReg || '').trim();
    const rawDocType = String(raw.identityDocType || '').trim().toLowerCase();
    const identityDocType = rawDocType === 'birth_reg' ? 'birth_reg' : 'nid';
    const identityFrontUrl = String(raw.identityFrontUrl || '').trim();
    const identityBackUrl = String(raw.identityBackUrl || '').trim();
    const mobile = String(raw.mobile || '').trim();
    const rawAddrDetails =
      raw.addressDetails && typeof raw.addressDetails === 'object'
        ? (raw.addressDetails as Record<string, unknown>)
        : null;
    const normalizedAddressDetails: StructuredBdAddress | undefined = rawAddrDetails
      ? (() => {
          const cleaned: StructuredBdAddress = {
            careOf: String(rawAddrDetails.careOf || '').trim(),
            villageRoadHouse: String(rawAddrDetails.villageRoadHouse || '').trim(),
            division: String(rawAddrDetails.division || '').trim(),
            district: String(rawAddrDetails.district || '').trim(),
            upazila: String(rawAddrDetails.upazila || '').trim(),
            postOffice: String(rawAddrDetails.postOffice || '').trim(),
            postCode: String(rawAddrDetails.postCode || '').trim(),
          };
          return Object.values(cleaned).some(Boolean) ? cleaned : undefined;
        })()
      : undefined;
    const address =
      String(raw.address || '').trim() ||
      (normalizedAddressDetails ? formatBdAddress(normalizedAddressDetails) : '');
    const photoUrl = String(raw.photoUrl || '').trim();

    if (!name) {
      return { ok: false, error: `${label}: Nominee name is required.` };
    }
    if (containsBanglaScript(name)) {
      return { ok: false, error: `${label}: Nominee Name (English) must be entered in English only.` };
    }
    if (nameBn && !isValidBanglaName(nameBn)) {
      return { ok: false, error: `${label}: Nominee Name (Bangla) must be entered in Bangla script.` };
    }
    if (!dateOfBirth) {
      return { ok: false, error: `${label}: Date of birth is required.` };
    }
    if (genderRaw !== 'male' && genderRaw !== 'female' && genderRaw !== 'other') {
      return { ok: false, error: `${label}: Gender must be Male, Female, or Other.` };
    }
    const gender = genderRaw as NomineeGender;

    if (!occupation) {
      return { ok: false, error: `${label}: Occupation is required.` };
    }
    if (containsBanglaScript(occupation)) {
      return { ok: false, error: `${label}: Occupation must be entered in English only.` };
    }
    if (!relation) {
      return { ok: false, error: `${label}: Relation to applicant is required.` };
    }
    if (containsBanglaScript(relation)) {
      return { ok: false, error: `${label}: Relation must be entered in English only.` };
    }
    if (!nidOrBirthReg) {
      return { ok: false, error: `${label}: NID or Birth Registration number is required.` };
    }
    if (containsBanglaScript(nidOrBirthReg)) {
      return { ok: false, error: `${label}: NID or Birth Registration number must be entered in English only.` };
    }
    if (mobile && containsBanglaScript(mobile)) {
      return { ok: false, error: `${label}: Mobile number must be entered in English only.` };
    }
    if (!address) {
      return { ok: false, error: `${label}: Address is required.` };
    }
    if (
      containsBanglaScript(address) ||
      (normalizedAddressDetails &&
        Object.values(normalizedAddressDetails).some((v) => v && containsBanglaScript(v)))
    ) {
      return { ok: false, error: `${label}: Address must be entered in English only.` };
    }
    if (photoUrl && !isSafeUploadedUrl(photoUrl)) {
      return { ok: false, error: `${label}: Invalid nominee photo URL.` };
    }
    if (gender !== 'female' && !photoUrl) {
      return {
        ok: false,
        error: `${label}: Nominee photo is required unless the nominee is female.`,
      };
    }

    if (identityFrontUrl && !isSafeUploadedUrl(identityFrontUrl)) {
      return { ok: false, error: `${label}: Invalid identity document front side URL.` };
    }
    if (identityBackUrl && !isSafeUploadedUrl(identityBackUrl)) {
      return { ok: false, error: `${label}: Invalid identity document back side URL.` };
    }

    const shouldValidateIdentityDocs =
      Boolean(options?.requireIdentityDocs) ||
      raw.identityDocType !== undefined ||
      Boolean(identityFrontUrl) ||
      Boolean(identityBackUrl);

    if (shouldValidateIdentityDocs) {
      if (!identityFrontUrl) {
        return {
          ok: false,
          error:
            identityDocType === 'birth_reg'
              ? `${label}: Front copy of Birth Registration certificate (max 2 MB) is required.`
              : `${label}: Front side of National ID (NID) (max 2 MB) is required.`,
        };
      }
      if (identityDocType === 'nid' && !identityBackUrl) {
        return {
          ok: false,
          error: `${label}: Back side of National ID (NID) (max 2 MB) is required.`,
        };
      }
    }

    let sharePercentage = 100;
    if (multiple) {
      const parsedShare = Number(raw.sharePercentage);
      if (!Number.isFinite(parsedShare) || parsedShare <= 0 || parsedShare > 100) {
        return {
          ok: false,
          error: `${label}: Share percentage must be between 0.01% and 100% when registering multiple nominees.`,
        };
      }
      sharePercentage = Math.round(parsedShare * 100) / 100;
      shareSum += sharePercentage;
    } else {
      shareSum = 100;
    }

    normalized.push({
      name,
      nameBn,
      dateOfBirth,
      gender,
      occupation,
      relation,
      sharePercentage,
      nidOrBirthReg,
      ...(shouldValidateIdentityDocs || identityFrontUrl || identityBackUrl
        ? {
            identityDocType,
            identityFrontUrl: identityFrontUrl || undefined,
            identityBackUrl: identityBackUrl || undefined,
          }
        : {}),
      mobile: mobile || undefined,
      address,
      ...(normalizedAddressDetails ? { addressDetails: normalizedAddressDetails } : {}),
      photoUrl: photoUrl || undefined,
    });
  }

  if (multiple && Math.abs(shareSum - 100) > 0.05) {
    return {
      ok: false,
      error: `Total nominee share percentage must equal 100% (currently ${Math.round(shareSum * 100) / 100}%).`,
    };
  }

  return { ok: true, nominees: normalized };
}

export function buildMonthlySheetData(
  state: DatabaseState,
  requestedMonth?: string,
  referenceDate = new Date()
): MonthlySheetData {
  const shiftYm = (ym: string, deltaMonths: number): string => {
    const match = ym.match(/^(\d{4})-(\d{2})$/);
    if (!match) return ym;
    const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  };

  const projectStartDate = resolveProjectStartDate(state.fundConfig);
  const projectStartYm = projectStartDate.slice(0, 7);

  const { monthKey: currentMonthKey } = getDhakaCurrentYearMonth(referenceDate);
  const defaultSheetMonth =
    currentMonthKey >= projectStartYm ? currentMonthKey : projectStartYm;
  const month =
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth.trim())
      ? requestedMonth.trim()
      : defaultSheetMonth;
  const previousMonth = shiftYm(month, -1);
  const nextMonth = shiftYm(month, 1);

  const monthlyTarget = round2(
    resolveMonthlyContributionTarget(state.fundConfig, month, referenceDate)
  );
  const scopedContributions = state.contributions.filter((c) =>
    isContributionOnOrAfterProjectStart(c, projectStartDate)
  );
  const approvedContribs = scopedContributions.filter((c) => c.status === 'approved');
  const pendingContribs = scopedContributions.filter((c) => c.status === 'pending');

  const scopedLoans = state.loans.filter((l) =>
    isLoanOnOrAfterProjectStart(l, projectStartDate)
  );
  const disbursedLoans = scopedLoans.filter(
    (l) => l.status === 'active' || l.status === 'repaid'
  );

  const getLoanMonth = (loan: LoanRequest): string =>
    getDhakaYearMonthFromIso(loan.disbursedAt || loan.approvedAt || loan.requestedAt || '');

  const getInstallmentPaidMonth = (
    inst: NonNullable<LoanRequest['installments']>[number],
    loan: LoanRequest
  ): string =>
    getDhakaYearMonthFromIso(inst.paidAt || inst.submittedAt || loan.completedAt || getLoanMonth(loan) || '');

  const getInstallmentPaidInRange = (
    inst: NonNullable<LoanRequest['installments']>[number],
    loan: LoanRequest,
    targetMonth: string,
    inclusive: boolean
  ): number => {
    const matches = (ym: string) => (!ym ? true : inclusive ? ym <= targetMonth : ym < targetMonth);
    const fallbackPaidMonth = getInstallmentPaidMonth(inst, loan);
    const subs = Array.isArray(inst.partialSubmissions) ? inst.partialSubmissions : [];
    const totalPaid = round2(
      inst.status === 'paid' ? inst.paidAmount || inst.amount || 0 : inst.paidAmount || 0
    );
    if (totalPaid <= 0 && subs.length === 0) return 0;

    if (subs.length > 0) {
      let sum = 0;
      let subPaidTotal = 0;
      for (const sub of subs) {
        if (sub.status !== 'paid') continue;
        const subAmt = round2(Math.max(0, sub.amount || 0));
        subPaidTotal = round2(subPaidTotal + subAmt);
        const subYm = getDhakaYearMonthFromIso(sub.paidAt) || fallbackPaidMonth;
        if (matches(subYm)) {
          sum = round2(sum + subAmt);
        }
      }
      const residual = round2(Math.max(0, totalPaid - subPaidTotal));
      if (residual > 0 && matches(fallbackPaidMonth)) {
        sum = round2(sum + residual);
      }
      return sum;
    }

    return matches(fallbackPaidMonth) ? totalPaid : 0;
  };

  const getPaidBeforeMonth = (loan: LoanRequest, targetMonth: string): number => {
    let repaid = 0;
    for (const inst of loan.installments || []) {
      repaid = round2(repaid + getInstallmentPaidInRange(inst, loan, targetMonth, false));
    }
    return round2(repaid);
  };

  const getPaidThroughMonth = (loan: LoanRequest, targetMonth: string): number => {
    let repaid = 0;
    for (const inst of loan.installments || []) {
      repaid = round2(repaid + getInstallmentPaidInRange(inst, loan, targetMonth, true));
    }
    return round2(repaid);
  };

  // Collect all relevant months from projectStartYm onward so users can browse cleanly
  const monthSet = new Set<string>([
    projectStartYm,
    defaultSheetMonth,
    shiftYm(defaultSheetMonth, 1),
    month,
    nextMonth,
  ]);
  for (const c of scopedContributions) {
    if (/^\d{4}-\d{2}$/.test(c.billingMonth)) {
      monthSet.add(c.billingMonth);
    }
  }
  for (const l of disbursedLoans) {
    const lm = getLoanMonth(l);
    if (/^\d{4}-\d{2}$/.test(lm) && lm >= projectStartYm) {
      monthSet.add(lm);
    }
    for (const inst of l.installments || []) {
      const pm = getDhakaYearMonthFromIso(inst.paidAt || '');
      if (/^\d{4}-\d{2}$/.test(pm) && pm >= projectStartYm) {
        monthSet.add(pm);
      }
      for (const sub of inst.partialSubmissions || []) {
        if (sub.status !== 'paid') continue;
        const sm = getDhakaYearMonthFromIso(sub.paidAt || '');
        if (/^\d{4}-\d{2}$/.test(sm) && sm >= projectStartYm) {
          monthSet.add(sm);
        }
      }
    }
  }
  const availableMonths = Array.from(monthSet)
    .filter((m) => m >= projectStartYm || m === month)
    .sort((a, b) => b.localeCompare(a));

  // Contributing active members (non-admin-only), sorted by memberCode ascending
  const activeMembers = state.users
    .filter((u) => u.status === 'active' && !isAdminOnlyUser(u))
    .sort((a, b) => a.memberCode.localeCompare(b.memberCode));

  const rows: MonthlySheetMemberRow[] = activeMembers.map((member, index) => {
    let reg: UserRegistrationDetails | undefined;
    if (member.encryptedRegistrationDetails) {
      try {
        reg = decryptSensitiveObject<UserRegistrationDetails>(member.encryptedRegistrationDetails);
      } catch {
        reg = undefined;
      }
    }
    const mobile = reg?.mobile || member.phoneMasked || '—';

    const memberApprovedContribs = approvedContribs.filter((c) => c.userId === member.id);
    const prevApprovedAmt = round2(
      memberApprovedContribs
        .filter((c) => c.billingMonth < month)
        .reduce((sum, c) => sum + c.amount, 0)
    );

    const memberMonthContribs = scopedContributions.filter(
      (c) => c.userId === member.id && c.billingMonth === month
    );
    const approvedAmt = round2(
      memberMonthContribs
        .filter((c) => c.status === 'approved')
        .reduce((sum, c) => sum + c.amount, 0)
    );
    const pendingAmt = round2(
      memberMonthContribs
        .filter((c) => c.status === 'pending' || c.status === 'awaiting_recipient_ack')
        .reduce((sum, c) => sum + c.amount, 0)
    );
    const effectiveStartYm = computeEffectiveMemberStartMonth(
      member.joinedAt,
      projectStartYm,
      month
    );
    const effectiveMonthTarget =
      month < projectStartYm || month < effectiveStartYm ? 0 : monthlyTarget;

    let contributionStatus: MonthlySheetMemberRow['contributionStatus'] = 'due';
    if (month < projectStartYm || month < effectiveStartYm) {
      contributionStatus = 'paid';
    } else if (approvedAmt >= effectiveMonthTarget) {
      contributionStatus = 'paid';
    } else if (approvedAmt > 0) {
      contributionStatus = 'partial';
    } else if (pendingAmt > 0) {
      contributionStatus = 'pending';
    }

    let overallContributionDueMonths = 0;
    let overallContributionDueAmount = 0;
    if (effectiveStartYm <= month) {
      const billingMonths = listBillingMonthsBetween(effectiveStartYm, month);
      for (const ym of billingMonths) {
        const ymTarget = round2(
          resolveMonthlyContributionTarget(state.fundConfig, ym, referenceDate)
        );
        const ymPaid = round2(
          memberApprovedContribs
            .filter((c) => c.billingMonth === ym)
            .reduce((sum, c) => sum + c.amount, 0)
        );
        if (ymPaid < ymTarget) {
          overallContributionDueMonths += 1;
          overallContributionDueAmount = round2(
            overallContributionDueAmount + round2(ymTarget - ymPaid)
          );
        }
      }
    }

    // Loans for this member disbursed on or before `month`
    const memberLoansUpToMonth = disbursedLoans.filter((l) => {
      if (l.borrowerId !== member.id) return false;
      const lm = getLoanMonth(l);
      return lm ? lm <= month : true;
    });

    const relevantLoansForMonth: LoanRequest[] = [];
    let prevQardHasan = 0;
    let prevDueHasana = 0;
    let thisMonthQardHasan = 0;
    let thisMonthRepaid = 0;
    let totalDueAsOfMonth = 0;
    let installmentDueThisMonth = 0;
    let thisMonthInstTarget = 0;
    let thisMonthInstPaid = 0;
    let thisMonthInstUnpaid = 0;
    let thisMonthInstPending = false;
    let overallQardDueMonths = 0;

    for (const loan of memberLoansUpToMonth) {
      const lm = getLoanMonth(loan);
      const isPriorLoan = !lm || lm < month;
      const paidBefore = isPriorLoan ? getPaidBeforeMonth(loan, month) : 0;
      const paidThrough = getPaidThroughMonth(loan, month);

      const openingRemaining = isPriorLoan ? Math.max(0, round2(loan.amount - paidBefore)) : 0;
      const closingRemaining = Math.max(0, round2(loan.amount - paidThrough));

      if (isPriorLoan) {
        prevQardHasan = round2(prevQardHasan + loan.amount);
        prevDueHasana = round2(prevDueHasana + openingRemaining);
        thisMonthRepaid = round2(
          thisMonthRepaid + Math.max(0, round2(openingRemaining - closingRemaining))
        );
      } else {
        thisMonthQardHasan = round2(thisMonthQardHasan + loan.amount);
        thisMonthRepaid = round2(
          thisMonthRepaid + Math.max(0, round2(loan.amount - closingRemaining))
        );
      }

      if (closingRemaining > 0) {
        totalDueAsOfMonth = round2(totalDueAsOfMonth + closingRemaining);
        relevantLoansForMonth.push(loan);
      } else {
        const completedMonth = getDhakaYearMonthFromIso(loan.completedAt || '');
        if (completedMonth === month) {
          relevantLoansForMonth.push(loan);
        }
      }

      for (const inst of loan.installments || []) {
        const dueYm = (inst.dueDate || '').slice(0, 7);
        const paidMonth = getInstallmentPaidMonth(inst, loan);
        const isPaidByMonth = inst.status === 'paid' && (!paidMonth || paidMonth <= month);
        const partialPaid = !isPaidByMonth
          ? getInstallmentPaidInRange(inst, loan, month, true)
          : 0;
        const remainingForInst = isPaidByMonth
          ? 0
          : Math.max(0, round2((inst.amount || 0) - partialPaid));

        if (dueYm && dueYm <= month && !isPaidByMonth) {
          installmentDueThisMonth = round2(installmentDueThisMonth + remainingForInst);
          overallQardDueMonths += 1;
        }

        if (dueYm === month) {
          thisMonthInstTarget = round2(thisMonthInstTarget + (inst.amount || 0));
          if (isPaidByMonth) {
            thisMonthInstPaid = round2(thisMonthInstPaid + (inst.paidAmount || inst.amount || 0));
          } else {
            thisMonthInstUnpaid = round2(thisMonthInstUnpaid + remainingForInst);
            thisMonthInstPaid = round2(thisMonthInstPaid + partialPaid);
            if (inst.status === 'pending_verification' || inst.status === 'awaiting_recipient_ack') {
              thisMonthInstPending = true;
            }
          }
        }
      }
    }

    const activeLoanForMonth = relevantLoansForMonth[0];
    const hasQardHasan = relevantLoansForMonth.length > 0;
    const qardHasanAmount = round2(
      relevantLoansForMonth.reduce((sum, l) => sum + l.amount, 0)
    );

    const prevContribRounded = round2(prevApprovedAmt);
    const thisContribRounded = round2(approvedAmt);
    const closingContribRounded = round2(prevContribRounded + thisContribRounded);

    const prevQardRounded = round2(prevQardHasan);
    const thisQardRounded = round2(thisMonthQardHasan);
    const closingQardRounded = round2(prevQardRounded + thisQardRounded);

    const prevDueRounded = round2(prevDueHasana);
    const closingDueRounded = round2(totalDueAsOfMonth);
    const dueChangeRounded = round2(closingDueRounded - prevDueRounded);
    const repaidRounded = round2(thisMonthRepaid);

    let thisMonthInstallmentStatus: NonNullable<
      MonthlySheetMemberRow['thisMonthInstallmentStatus']
    > = 'none';
    let finalInstTarget = round2(thisMonthInstTarget);
    let finalInstPaid = round2(thisMonthInstPaid);
    let finalInstDue = round2(thisMonthInstUnpaid);

    if (thisMonthInstTarget > 0) {
      if (thisMonthInstUnpaid <= 0) {
        thisMonthInstallmentStatus = 'paid';
      } else if (thisMonthInstPending) {
        thisMonthInstallmentStatus = 'pending';
      } else if (thisMonthInstPaid > 0) {
        thisMonthInstallmentStatus = 'partial';
      } else {
        thisMonthInstallmentStatus = 'due';
      }
    } else if (installmentDueThisMonth > 0) {
      thisMonthInstallmentStatus = 'due';
      finalInstTarget = round2(installmentDueThisMonth + repaidRounded);
      finalInstDue = round2(installmentDueThisMonth);
      finalInstPaid = repaidRounded;
    } else if (repaidRounded > 0) {
      thisMonthInstallmentStatus = 'paid';
      finalInstTarget = repaidRounded;
      finalInstPaid = repaidRounded;
      finalInstDue = 0;
    }

    const netAmanahBalance = round2(closingContribRounded - closingDueRounded);

    return {
      serialNo: index + 1,
      userId: member.id,
      name: member.name,
      memberCode: member.memberCode,
      photoUrl: reg?.photoUrl || member.photoUrl || undefined,
      role: member.role,
      mobile,
      email: member.email,
      contributionStatus,
      contributionAmount: thisContribRounded,
      contributionPendingAmount: round2(pendingAmt),
      contributionTarget: effectiveMonthTarget,
      hasQardHasan,
      qardHasanAmount,
      activeLoanId: activeLoanForMonth?.id,
      activeApplicationId: activeLoanForMonth?.applicationId || activeLoanForMonth?.id,
      dueHasanaAmount: closingDueRounded,
      installmentDueThisMonth: round2(installmentDueThisMonth),
      thisMonthInstallmentStatus,
      thisMonthInstallmentTarget: finalInstTarget,
      thisMonthInstallmentPaid: finalInstPaid,
      thisMonthInstallmentDue: finalInstDue,
      overallQardDueMonths,
      overallContributionDueMonths,
      overallContributionDueAmount: round2(overallContributionDueAmount),
      netAmanahBalance,
      previousSummary: {
        contributionAmount: prevContribRounded,
        qardHasanAmount: prevQardRounded,
        dueHasanaAmount: prevDueRounded,
      },
      thisMonth: {
        contributionAmount: thisContribRounded,
        qardHasanAmount: thisQardRounded,
        dueHasanaAmount: dueChangeRounded,
        repaidAmount: repaidRounded,
        dueChangeAmount: dueChangeRounded,
      },
      thisMonthSummary: {
        contributionAmount: closingContribRounded,
        qardHasanAmount: closingQardRounded,
        dueHasanaAmount: closingDueRounded,
      },
    };
  });

  // Previous month cumulative summary (strictly < month)
  const prevContributionAmount = round2(
    approvedContribs
      .filter((c) => c.billingMonth < month)
      .reduce((sum, c) => sum + c.amount, 0)
  );

  const thisMonthContributionAmount = round2(
    approvedContribs
      .filter((c) => c.billingMonth === month)
      .reduce((sum, c) => sum + c.amount, 0)
  );

  let prevQardHasanAmount = 0;
  let thisMonthQardHasanAmount = 0;
  let prevDueHasanaAmount = 0;
  let endOfMonthDueHasanaAmount = 0;
  let totalRepaidInMonth = 0;

  for (const loan of disbursedLoans) {
    const lm = getLoanMonth(loan);
    const isPriorLoan = !lm || lm < month;
    const isThisMonthLoan = lm === month;

    if (isPriorLoan) {
      prevQardHasanAmount = round2(prevQardHasanAmount + loan.amount);
    } else if (isThisMonthLoan) {
      thisMonthQardHasanAmount = round2(thisMonthQardHasanAmount + loan.amount);
    }

    if (isPriorLoan) {
      const paidBeforeMonth = getPaidBeforeMonth(loan, month);
      const openingRemaining = Math.max(0, round2(loan.amount - paidBeforeMonth));
      prevDueHasanaAmount = round2(prevDueHasanaAmount + openingRemaining);

      const paidThrough = getPaidThroughMonth(loan, month);
      const closingRemaining = Math.max(0, round2(loan.amount - paidThrough));
      endOfMonthDueHasanaAmount = round2(endOfMonthDueHasanaAmount + closingRemaining);
      totalRepaidInMonth = round2(
        totalRepaidInMonth + Math.max(0, round2(openingRemaining - closingRemaining))
      );
    } else if (isThisMonthLoan) {
      const paidThrough = getPaidThroughMonth(loan, month);
      const closingRemaining = Math.max(0, round2(loan.amount - paidThrough));
      endOfMonthDueHasanaAmount = round2(endOfMonthDueHasanaAmount + closingRemaining);
      totalRepaidInMonth = round2(
        totalRepaidInMonth + Math.max(0, round2(loan.amount - closingRemaining))
      );
    }
  }

  // All-time fund totals from project start date matching DashboardOverview
  const fundHeight = round2(approvedContribs.reduce((sum, c) => sum + c.amount, 0));
  const totalQardHasan = round2(disbursedLoans.reduce((sum, l) => sum + l.amount, 0));
  const totalDueHasana = round2(
    scopedLoans
      .filter((l) => l.status === 'active')
      .reduce((sum, l) => sum + l.remainingBalance, 0)
  );

  // Include pending contributions in nothing misleading — keep all figures strictly verified
  void pendingContribs;

  return {
    month,
    previousMonth,
    nextMonth,
    currency: state.fundConfig.currency,
    monthlyTarget: month < projectStartYm ? 0 : monthlyTarget,
    availableMonths,
    previousMonthSummary: {
      contributionAmount: round2(prevContributionAmount),
      qardHasanAmount: round2(prevQardHasanAmount),
      dueHasanaAmount: round2(prevDueHasanaAmount),
    },
    thisMonthOnly: {
      contributionAmount: round2(thisMonthContributionAmount),
      qardHasanAmount: round2(thisMonthQardHasanAmount),
      dueHasanaAmount: round2(endOfMonthDueHasanaAmount - prevDueHasanaAmount),
    },
    thisMonthRepaidAmount: round2(totalRepaidInMonth),
    thisMonthSummary: {
      contributionAmount: round2(prevContributionAmount + thisMonthContributionAmount),
      qardHasanAmount: round2(prevQardHasanAmount + thisMonthQardHasanAmount),
      dueHasanaAmount: round2(endOfMonthDueHasanaAmount),
    },
    fundSummary: {
      fundHeight: round2(fundHeight),
      totalQardHasan: round2(totalQardHasan),
      totalDueHasana: round2(totalDueHasana),
    },
    rows,
  };
}

export function extractPreviousProfileValues(
  requestedChanges: ProfileChangePayload,
  member: Pick<StoredUser, 'name' | 'email' | 'photoUrl'>,
  regDetails?: UserRegistrationDetails
): ProfileChangePayload {
  const prev: ProfileChangePayload = {};

  if (requestedChanges.name !== undefined) prev.name = member.name || '';
  if (requestedChanges.nameBn !== undefined) prev.nameBn = regDetails?.nameBn || '';
  if (requestedChanges.email !== undefined) prev.email = member.email || '';
  if (requestedChanges.secondaryEmail !== undefined) {
    prev.secondaryEmail = regDetails?.secondaryEmail || '';
  }
  if (requestedChanges.fatherName !== undefined) prev.fatherName = regDetails?.fatherName || '';
  if (requestedChanges.fatherNameBn !== undefined) prev.fatherNameBn = regDetails?.fatherNameBn || '';
  if (requestedChanges.motherName !== undefined) prev.motherName = regDetails?.motherName || '';
  if (requestedChanges.motherNameBn !== undefined) prev.motherNameBn = regDetails?.motherNameBn || '';
  if (requestedChanges.gender !== undefined && regDetails?.gender) prev.gender = regDetails.gender;
  if (requestedChanges.maritalStatus !== undefined && regDetails?.maritalStatus) {
    prev.maritalStatus = regDetails.maritalStatus;
  }
  if (requestedChanges.spouseName !== undefined) prev.spouseName = regDetails?.spouseName || '';
  if (requestedChanges.spouseNameBn !== undefined) prev.spouseNameBn = regDetails?.spouseNameBn || '';
  if (requestedChanges.dateOfBirth !== undefined) prev.dateOfBirth = regDetails?.dateOfBirth || '';
  if (requestedChanges.referenceMemberName !== undefined) {
    prev.referenceMemberName = regDetails?.referenceMemberName || '';
  }
  if (requestedChanges.mobile !== undefined) prev.mobile = regDetails?.mobile || '';
  if (requestedChanges.occupation !== undefined) prev.occupation = regDetails?.occupation || '';
  if (requestedChanges.companyOrganization !== undefined) {
    prev.companyOrganization = regDetails?.companyOrganization || '';
  }
  if (requestedChanges.nid !== undefined) prev.nid = regDetails?.nid || '';
  if (requestedChanges.presentAddress !== undefined) {
    prev.presentAddress = regDetails?.presentAddress || '';
  }
  if (requestedChanges.permanentAddress !== undefined) {
    prev.permanentAddress = regDetails?.permanentAddress || '';
  }
  if (requestedChanges.presentAddressDetails !== undefined && regDetails?.presentAddressDetails) {
    prev.presentAddressDetails = regDetails.presentAddressDetails;
  }
  if (requestedChanges.permanentAddressDetails !== undefined && regDetails?.permanentAddressDetails) {
    prev.permanentAddressDetails = regDetails.permanentAddressDetails;
  }
  if (requestedChanges.socialMedia !== undefined) {
    prev.socialMedia = regDetails?.socialMedia || {};
  }
  if (requestedChanges.primaryBankInfo !== undefined) {
    prev.primaryBankInfo = regDetails?.primaryBankInfo;
  }
  if (requestedChanges.photoUrl !== undefined) {
    prev.photoUrl = regDetails?.photoUrl || member.photoUrl || '';
  }
  if (requestedChanges.nidFrontUrl !== undefined) {
    prev.nidFrontUrl = regDetails?.nidFrontUrl || '';
  }
  if (requestedChanges.nidBackUrl !== undefined) {
    prev.nidBackUrl = regDetails?.nidBackUrl || '';
  }
  if (requestedChanges.signatureUrl !== undefined) {
    prev.signatureUrl = regDetails?.signatureUrl || '';
  }
  if (requestedChanges.nominees !== undefined) {
    prev.nominees = regDetails?.nominees || [];
  }

  return prev;
}

export function hydrateProfileChangeRequestsForViewer(
  state: DatabaseState,
  viewer: { id: string; role: UserRole }
): ProfileChangeRequest[] {
  const isAdmin = viewer.role === 'admin';
  return (state.profileChangeRequests || [])
    .filter((r) => (isAdmin ? true : r.userId === viewer.id))
    .map((req) => {
      if (req.previousValues || req.status !== 'pending') {
        return req;
      }
      const member = state.users.find((u) => u.id === req.userId);
      if (!member) return req;
      let regDetails: UserRegistrationDetails | undefined;
      if (member.encryptedRegistrationDetails) {
        try {
          regDetails = decryptSensitiveObject<UserRegistrationDetails>(
            member.encryptedRegistrationDetails
          );
        } catch {
          regDetails = undefined;
        }
      }
      return {
        ...req,
        previousValues: extractPreviousProfileValues(req.requestedChanges, member, regDetails),
      };
    });
}

function safeDecodeToken(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function resolveMemberApprovalDate(
  state: DatabaseState,
  user: StoredUser,
  reg?: UserRegistrationDetails
): string | null {
  if (user.status === 'pending_approval') {
    return null;
  }

  if (user.activationMeta?.issuedAt) {
    return user.activationMeta.issuedAt;
  }

  const matchingAudit = (state.auditLogs || []).find(
    (entry) =>
      entry.resourceId === user.id &&
      (entry.action === 'MEMBER_ACTIVATION_CODES_ISSUED' ||
        entry.action === 'MEMBER_SIGNUP_APPROVED' ||
        entry.action === 'BOOTSTRAP_ADMIN_CREATED')
  );
  if (matchingAudit?.timestamp) {
    return matchingAudit.timestamp;
  }

  if (reg?.digitalAgreement?.activatedAt) {
    return reg.digitalAgreement.activatedAt;
  }

  return user.joinedAt || null;
}

/**
 * Resolves a public QR verification token (Digital Agreement ID, Member ID, or deterministic fallback seal ID)
 * to non-sensitive membership verification metadata suitable for public display.
 */
export function verifyDigitalAgreementByToken(
  state: DatabaseState,
  rawToken: string
): PublicAgreementVerification | null {
  const cleaned = safeDecodeToken(String(rawToken || '')).trim();
  if (!cleaned || cleaned.length > 128) {
    return null;
  }

  const needle = cleaned.toUpperCase();
  const projectHeading = state.fundConfig?.fundName?.trim() || 'Amanah Cooperative';

  for (const user of state.users || []) {
    let reg: UserRegistrationDetails | undefined;
    if (user.encryptedRegistrationDetails) {
      try {
        reg = decryptSensitiveObject<UserRegistrationDetails>(user.encryptedRegistrationDetails);
      } catch {
        reg = undefined;
      }
    }

    const effectiveMemberCode = (user.activationMeta?.memberCode || user.memberCode || '').trim();
    const hasAssignedMemberCode =
      Boolean(effectiveMemberCode) && effectiveMemberCode.toUpperCase() !== 'PENDING';

    const candidates = new Set<string>();
    if (hasAssignedMemberCode) {
      candidates.add(effectiveMemberCode.toUpperCase());
    }
    if (user.memberCode && user.memberCode.trim().toUpperCase() !== 'PENDING') {
      candidates.add(user.memberCode.trim().toUpperCase());
    }
    if (reg?.digitalAgreement?.agreementId) {
      candidates.add(reg.digitalAgreement.agreementId.trim().toUpperCase());
    }

    if (reg) {
      candidates.add(
        computeAgreementFallbackId({
          applicantName: user.name,
          memberCode: user.memberCode,
          submittedAt: user.joinedAt,
          fundName: projectHeading,
          signedAt: reg.digitalAgreement?.signedAt,
        }).toUpperCase()
      );
      candidates.add(
        computeAgreementFallbackId({
          applicantName: user.name,
          memberCode: user.memberCode,
          submittedAt: user.joinedAt,
          fundName: 'Amanah Cooperative',
          signedAt: reg.digitalAgreement?.signedAt,
        }).toUpperCase()
      );
    }

    if (!candidates.has(needle)) {
      continue;
    }

    const approvalDate = resolveMemberApprovalDate(state, user, reg);
    const activationDate =
      user.status === 'active' || user.status === 'suspended'
        ? user.activationMeta?.activatedAt ||
          reg?.digitalAgreement?.activatedAt ||
          (user.status === 'active' ? approvalDate || user.joinedAt : null)
        : null;
    const verified =
      user.status === 'active' ||
      (user.status === 'suspended' &&
        Boolean(user.activationMeta?.activatedAt || reg?.digitalAgreement?.activatedAt));
    const active = user.status === 'active';

    return {
      found: true,
      projectHeading,
      name: user.name,
      ...(reg?.nameBn ? { nameBn: reg.nameBn } : {}),
      memberCode: hasAssignedMemberCode ? effectiveMemberCode : 'Pending',
      ...(reg?.digitalAgreement?.agreementId
        ? { agreementId: reg.digitalAgreement.agreementId }
        : {}),
      joiningDate: user.joinedAt,
      approvalDate,
      activationDate,
      verified,
      active,
      status: user.status,
    };
  }

  return null;
}

