import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type {
  AccountsDisbursementRecord,
  CommitteeMemberSeat,
  CommitteeTerm,
  LoanApplicantSignature,
  LoanRequest,
  LoanSensitiveDetails,
  PublicUser,
  SignedLoanApplicationDocument,
  UserRegistrationDetails,
} from '../types/coop.ts';
import { computeSha256Hash, decryptSensitiveObject } from './crypto.ts';
import type { StoredUser, VaultState } from './db.ts';
import {
  isValidFourDigitPin,
  MAX_PIN_FAILED_ATTEMPTS,
  PIN_LOCKOUT_MS,
} from './deviceAuthService.ts';
import { computeInstallmentDueDate } from '../utils/format.ts';

export type SecretAuthMethod = 'pin' | 'password' | 'auto';

export type VerifyMemberSecretResult =
  | { ok: true; method: 'pin' | 'password'; deviceId?: string }
  | { ok: false; status: number; code: string; message: string };

export function verifyMemberSecretCredential(
  user: StoredUser,
  authMethod: SecretAuthMethod | undefined,
  authSecret: string,
  nowMs = Date.now()
): VerifyMemberSecretResult {
  const rawSecret = String(authSecret || '');
  const trimmedSecret = rawSecret.trim();
  if (!trimmedSecret) {
    return {
      ok: false,
      status: 400,
      code: 'AUTH_SECRET_REQUIRED',
      message: 'Please enter your account password or 4-digit Mobile PIN to sign and submit.',
    };
  }

  const hasPassword = Boolean(user.passwordHash && /^\$2[aby]\$/.test(user.passwordHash));
  const devices = Array.isArray(user.registeredDevices) ? user.registeredDevices : [];
  const activeDevices = devices.filter(
    (d) => !(d.lockedUntil && new Date(d.lockedUntil).getTime() > nowMs)
  );
  const method: SecretAuthMethod =
    authMethod === 'pin' || authMethod === 'password' ? authMethod : 'auto';

  const tryPinDevices = (): VerifyMemberSecretResult => {
    if (!isValidFourDigitPin(trimmedSecret)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PIN_FORMAT',
        message: 'Enter a valid 4-digit numeric PIN.',
      };
    }
    if (devices.length === 0) {
      return {
        ok: false,
        status: 400,
        code: 'NO_PIN_REGISTERED',
        message:
          'No 4-digit Mobile PIN is registered on this account. Switch to Account Password or register a PIN in your Profile.',
      };
    }
    if (activeDevices.length === 0) {
      return {
        ok: false,
        status: 423,
        code: 'PIN_LOCKED',
        message:
          'Your 4-digit PIN is temporarily locked due to repeated failed attempts. Use your Account Password instead.',
      };
    }
    for (const dev of activeDevices) {
      if (bcrypt.compareSync(trimmedSecret, dev.pinHash)) {
        dev.failedAttempts = 0;
        dev.lockedUntil = undefined;
        dev.lastUsedAt = new Date(nowMs).toISOString();
        return { ok: true, method: 'pin', deviceId: dev.deviceId };
      }
    }
    for (const dev of activeDevices) {
      const nextFailed = (dev.failedAttempts || 0) + 1;
      dev.failedAttempts = nextFailed;
      if (nextFailed >= MAX_PIN_FAILED_ATTEMPTS) {
        dev.lockedUntil = new Date(nowMs + PIN_LOCKOUT_MS).toISOString();
      }
    }
    return {
      ok: false,
      status: 401,
      code: 'INVALID_PIN',
      message: 'Incorrect 4-digit PIN. Check your PIN or sign with your Account Password.',
    };
  };

  if (method === 'pin') {
    return tryPinDevices();
  }

  if (method === 'password') {
    if (!hasPassword) {
      return {
        ok: false,
        status: 400,
        code: 'NO_PASSWORD_SET',
        message:
          'No account password is configured on this account. Use your registered 4-digit PIN or set a password in your Profile.',
      };
    }
    if (bcrypt.compareSync(rawSecret, user.passwordHash)) {
      return { ok: true, method: 'password' };
    }
    return {
      ok: false,
      status: 401,
      code: 'INVALID_PASSWORD',
      message: 'Incorrect account password. Please verify and try again.',
    };
  }

  // Auto detection
  if (hasPassword && bcrypt.compareSync(rawSecret, user.passwordHash)) {
    return { ok: true, method: 'password' };
  }
  if (isValidFourDigitPin(trimmedSecret) && devices.length > 0) {
    return tryPinDevices();
  }
  if (!hasPassword && devices.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'NO_CREDENTIAL_SET',
      message:
        'Please set a password or register a 4-digit Mobile PIN in your Profile before signing a Qard Hasan application.',
    };
  }
  return {
    ok: false,
    status: 401,
    code: 'INVALID_CREDENTIAL',
    message: 'Incorrect password or 4-digit PIN. Please try again.',
  };
}

export function generateUniqueLoanApplicationId(
  loans: LoanRequest[],
  now = new Date()
): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const existing = new Set<string>();
  for (const loan of loans) {
    if (loan.applicationId) existing.add(loan.applicationId);
    if (loan.id) existing.add(loan.id);
  }
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const candidate = `APP-QH-${y}${m}${d}-${suffix}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `APP-QH-${y}${m}${d}-${Date.now().toString(36).toUpperCase()}`;
}

export function getActiveCommitteeTerm(state: VaultState): CommitteeTerm | null {
  const terms = [...(state.committeeTerms || [])].sort(
    (a, b) =>
      (b.termNumber || 0) - (a.termNumber || 0) ||
      (b.startDate || '').localeCompare(a.startDate || '') ||
      (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  return terms.find((t) => t.status === 'active') || null;
}

export interface CommitteeAccessSummary {
  activeTerm: CommitteeTerm | null;
  shuraMembers: CommitteeMemberSeat[];
  accountsMembers: CommitteeMemberSeat[];
  bankHolderMembers: CommitteeMemberSeat[];
  isShuraMember: boolean;
  isAccountsMember: boolean;
  isBankHolderMember: boolean;
}

export function getMemberCommitteeAccess(
  state: VaultState,
  userId: string
): CommitteeAccessSummary {
  const activeTerm = getActiveCommitteeTerm(state);
  const shuraMembers = activeTerm?.shuraMembers || [];
  const accountsMembers = activeTerm?.accountsMembers || [];
  const bankHolderMembers = activeTerm?.bankHolderMembers || [];
  return {
    activeTerm,
    shuraMembers,
    accountsMembers,
    bankHolderMembers,
    isShuraMember: shuraMembers.some((m) => m.memberId === userId),
    isAccountsMember: accountsMembers.some((m) => m.memberId === userId),
    isBankHolderMember: bankHolderMembers.some((m) => m.memberId === userId),
  };
}

export function canUserViewLoanDossier(
  state: VaultState,
  viewer: Pick<PublicUser, 'id' | 'role'>,
  loan: LoanRequest
): boolean {
  if (viewer.role === 'admin' || viewer.role === 'manager' || viewer.id === loan.borrowerId) {
    return true;
  }
  const access = getMemberCommitteeAccess(state, viewer.id);
  if (access.isShuraMember || access.isAccountsMember) {
    return true;
  }
  const signedInShura = (loan.shuraReviews || []).some((r) => r.memberId === viewer.id);
  if (signedInShura) return true;
  if (loan.accountsDisbursement?.disbursedById === viewer.id) return true;
  return false;
}

function maskPayoutAccount(raw?: string): string | undefined {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return undefined;
  if (cleaned.length <= 4) return cleaned;
  return `${'*'.repeat(Math.min(8, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

export function buildApplicantSignatureRecord(params: {
  user: StoredUser;
  applicationId: string;
  loanId: string;
  amount: number;
  installmentMonths: number;
  authMethod: 'pin' | 'password';
  signedAt: string;
  signatureImageUrl?: string;
}): LoanApplicantSignature {
  const statement = `I, ${params.user.name} (${params.user.memberCode}), attest that this Qard Hasan application (${params.applicationId}) for ${params.amount} across ${params.installmentMonths} months is truthful and verified via my ${params.authMethod === 'pin' ? '4-digit Mobile PIN' : 'account password'}.`;
  return {
    signedById: params.user.id,
    signedByName: params.user.name,
    signedByCode: params.user.memberCode,
    authMethod: params.authMethod,
    signedAt: params.signedAt,
    statement,
    signatureHash: computeSha256Hash({
      kind: 'loan_applicant_signature',
      applicationId: params.applicationId,
      loanId: params.loanId,
      userId: params.user.id,
      amount: params.amount,
      installmentMonths: params.installmentMonths,
      authMethod: params.authMethod,
      signedAt: params.signedAt,
    }),
    ...(params.signatureImageUrl ? { signatureImageUrl: params.signatureImageUrl } : {}),
  };
}

export function extractApplicantProfileForDossier(user?: StoredUser): {
  mobile?: string;
  signatureUrl?: string;
} {
  if (!user) return {};
  let reg: UserRegistrationDetails | undefined;
  if (user.encryptedRegistrationDetails) {
    try {
      reg = decryptSensitiveObject<UserRegistrationDetails>(user.encryptedRegistrationDetails);
    } catch {
      reg = undefined;
    }
  }
  return {
    mobile: reg?.mobile || user.phoneMasked,
    signatureUrl: reg?.signatureUrl,
  };
}

export function buildSignedLoanApplicationJson(params: {
  state: VaultState;
  loan: LoanRequest;
  sensitiveNotes?: LoanSensitiveDetails;
  nowIso?: string;
}): SignedLoanApplicationDocument {
  const { state, loan } = params;
  const generatedAt = params.nowIso || new Date().toISOString();
  const applicantUser = state.users.find((u) => u.id === loan.borrowerId);
  const profileExtras = extractApplicantProfileForDossier(applicantUser);

  let sensitive = params.sensitiveNotes;
  if (!sensitive && loan.encryptedSensitiveNotes) {
    try {
      sensitive = decryptSensitiveObject<LoanSensitiveDetails>(loan.encryptedSensitiveNotes);
    } catch {
      sensitive = undefined;
    }
  }

  const savingsCapPct =
    typeof state.fundConfig.loanSavingsCapPct === 'number' && state.fundConfig.loanSavingsCapPct > 0
      ? state.fundConfig.loanSavingsCapPct
      : 75;
  const hardCap = Math.min(state.fundConfig.maxLoanAmount || 50000, 50000);
  const memberSavings = loan.eligibilitySnapshot?.memberTotalSavings ?? 0;
  const effectiveMax =
    loan.eligibilitySnapshot?.effectiveMaxLoanAmount ??
    Math.min(Math.floor((memberSavings * savingsCapPct) / 100), hardCap);

  const firstInstallmentDueDate =
    loan.installments?.[0]?.dueDate ||
    computeInstallmentDueDate(
      loan.disbursedAt || loan.requestedAt,
      1,
      state.fundConfig.monthlyDueDay ?? 10
    );

  const applicationId = loan.applicationId || loan.id;
  const applicantSignature: LoanApplicantSignature = loan.applicantSignature || {
    signedById: loan.borrowerId,
    signedByName: loan.borrowerName,
    signedByCode: loan.borrowerCode,
    authMethod: 'password',
    signedAt: loan.requestedAt,
    statement: `Attested by ${loan.borrowerName} (${loan.borrowerCode}) for application ${applicationId}.`,
    signatureHash: loan.entryHash,
    ...(profileExtras.signatureUrl ? { signatureImageUrl: profileExtras.signatureUrl } : {}),
  };

  const accountsDisbursement: AccountsDisbursementRecord | undefined =
    loan.accountsDisbursement ||
    (loan.disbursementSignature
      ? {
          disbursedById: loan.disbursementSignature.signedById,
          disbursedByName: loan.disbursementSignature.signedByName,
          disbursedByRole: loan.disbursementSignature.signedByRole,
          disbursedAt: loan.disbursementSignature.signedAt,
          channel: sensitive?.channel || 'bank',
          provider: sensitive?.provider || 'Cooperative Treasury',
          transactionNumber: loan.disbursementSignature.transactionNumber || loan.id,
          signatureHash: loan.disbursementSignature.signatureHash,
        }
      : undefined);

  const payloadWithoutHash: Omit<SignedLoanApplicationDocument, 'documentSha256'> = {
    schemaVersion: '1.0',
    applicationId,
    loanId: loan.id,
    generatedAt,
    status: loan.status,
    applicant: {
      userId: loan.borrowerId,
      name: loan.borrowerName,
      memberCode: loan.borrowerCode,
      ...(applicantUser?.email ? { email: applicantUser.email } : {}),
      ...(profileExtras.mobile ? { mobile: profileExtras.mobile } : {}),
      ...(profileExtras.signatureUrl ? { signatureUrl: profileExtras.signatureUrl } : {}),
    },
    request: {
      amount: loan.amount,
      currency: state.fundConfig.currency || 'BDT',
      installmentMonths: loan.installmentMonths,
      monthlyInstallment: loan.monthlyInstallment,
      purpose: loan.purpose,
      ...(sensitive?.emergencyContext ? { emergencyContext: sensitive.emergencyContext } : {}),
      ...(sensitive?.channel ? { channel: sensitive.channel } : {}),
      ...(sensitive?.provider ? { provider: sensitive.provider } : {}),
      ...(sensitive?.disbursementAccount
        ? { disbursementAccountMasked: maskPayoutAccount(sensitive.disbursementAccount) }
        : {}),
      firstInstallmentDueDate,
      requestedAt: loan.requestedAt,
    },
    eligibilitySnapshot: {
      memberTotalSavings: memberSavings,
      savingsCapPct,
      effectiveMaxLoanAmount: effectiveMax,
      capRule: `min(${savingsCapPct}% of own savings, ${hardCap.toLocaleString('en-US')})`,
      noActiveLoan: Boolean(loan.eligibilitySnapshot?.noActiveLoan ?? true),
      eligible: Boolean(loan.eligibilitySnapshot?.eligible ?? true),
    },
    applicantSignature,
    shuraReviews: [...(loan.shuraReviews || [])],
    shuraRequiredSignatures: loan.shuraRequiredSignatures || 5,
    ...(accountsDisbursement ? { accountsDisbursement } : {}),
  };

  const documentSha256 = computeSha256Hash(payloadWithoutHash);
  return {
    ...payloadWithoutHash,
    documentSha256,
  };
}
