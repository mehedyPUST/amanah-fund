import express from 'express';
import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  decryptActivationOtpForEmailDelivery,
  decryptAdminActivationView,
  issueMemberActivationInState,
  verifyMemberActivationInState,
} from '../src/server/activationService.ts';
import { signAuthToken } from '../src/server/auth.ts';
import { createEmptyVaultState, loadVaultState, normalizeVaultState, updateVaultState } from '../src/server/db.ts';
import { apiRouter } from '../src/server/routes.ts';
import type { PublicUser } from '../src/types/coop.ts';
import {
  DEFAULT_PREAPPROVED_PHONES,
  isValidBdMobile,
  normalizeBdMobile,
  parseMultipleBdMobiles,
} from '../src/utils/phoneWhitelist.ts';

const EXPECTED_SEEDED_NUMBERS = [
  '01779341835',
  '01342186862',
  '01743287474',
  '01946698489',
  '01521730893',
  '01722869654',
  '01711429643',
  '01784917942',
  '01749151825',
  '01515693746',
  '01933563492',
  '01755159997',
  '01516548775',
  '01674191971',
  '01771119817',
  '01521260952',
  '01768452335',
  '01751479474',
];

describe('Pre-approved phone whitelist & normalization', () => {
  it('seeds all 18 requested Bangladeshi mobile numbers and validates formats', () => {
    expect(DEFAULT_PREAPPROVED_PHONES).toHaveLength(18);
    expect([...DEFAULT_PREAPPROVED_PHONES]).toEqual(EXPECTED_SEEDED_NUMBERS);
    for (const num of DEFAULT_PREAPPROVED_PHONES) {
      expect(isValidBdMobile(num)).toBe(true);
      expect(normalizeBdMobile(num)).toBe(num);
    }

    expect(normalizeBdMobile('+880 1779-341835')).toBe('01779341835');
    expect(normalizeBdMobile('8801779341835')).toBe('01779341835');
    expect(normalizeBdMobile('008801779341835')).toBe('01779341835');
    expect(normalizeBdMobile('01234567890')).toBeNull(); // invalid operator prefix 012
    expect(normalizeBdMobile('12345')).toBeNull();

    const parsed = parseMultipleBdMobiles(
      '01779-341835, +8801812345678\n01812345678; invalid99'
    );
    expect(parsed.valid).toEqual(['01779341835', '01812345678']);
    expect(parsed.invalid).toEqual(['invalid99']);
  });

  it('seeds defaults on empty/legacy vault states without overwriting deliberate admin clearing', () => {
    const empty = createEmptyVaultState();
    expect(empty.fundConfig.preApprovedPhonesSeeded).toBe(true);
    expect(empty.preApprovedPhones?.map((p) => p.phone)).toEqual(EXPECTED_SEEDED_NUMBERS);

    // Legacy vault missing preApprovedPhones gets seeded once
    const legacy = createEmptyVaultState();
    delete legacy.preApprovedPhones;
    delete legacy.fundConfig.preApprovedPhonesSeeded;
    const migrated = normalizeVaultState(legacy);
    expect(migrated.fundConfig.preApprovedPhonesSeeded).toBe(true);
    expect(migrated.preApprovedPhones?.length).toBe(18);

    // Deliberately cleared list (when flag already true) is preserved empty
    const adminCleared = createEmptyVaultState();
    adminCleared.preApprovedPhones = [];
    adminCleared.fundConfig.preApprovedPhonesSeeded = true;
    const keptCleared = normalizeVaultState(adminCleared);
    expect(keptCleared.preApprovedPhones).toEqual([]);
  });

  it('auto-issues Member ID and unique 6-digit OTP for pre-approved registrants and completes activation', () => {
    const state = createEmptyVaultState();
    const joinedAt = '2026-12-13T00:00:00.000Z';
    state.users.push({
      id: 'usr-pre-1',
      name: 'Applicant Preapproved',
      email: 'preapproved@example.com',
      passwordHash: 'hash',
      role: 'member',
      memberCode: 'PENDING',
      status: 'pending_approval',
      joinedAt,
    });

    const autoActor: PublicUser = {
      id: 'system-preapproved-registry',
      name: 'Pre-Approved Number Registry',
      email: 'system@amanah.coop',
      role: 'admin',
      memberCode: 'SYSTEM',
      status: 'active',
      joinedAt,
    };

    const issued = issueMemberActivationInState(state, {
      targetUserId: 'usr-pre-1',
      admin: autoActor,
      nowIso: joinedAt,
      preApprovedAuto: true,
    });

    expect(issued.memberCode).toBe('AC001');
    expect(issued.otp).toMatch(/^\d{6}$/);
    expect(state.users[0].status).toBe('pending_activation');
    expect(decryptActivationOtpForEmailDelivery(state.users[0])).toBe(issued.otp);
    // OTP must remain hidden from admin metadata
    const adminView = decryptAdminActivationView(state.users[0]);
    expect(adminView?.hasActiveOtp).toBe(true);
    expect(JSON.stringify(adminView)).not.toContain(issued.otp);
    expect(state.auditLogs[0].action).toBe('MEMBER_ACTIVATION_AUTO_ISSUED_PREAPPROVED_PHONE');

    const verifyRes = verifyMemberActivationInState(state, {
      userId: 'usr-pre-1',
      memberCode: issued.memberCode,
      otp: issued.otp,
      agreedToTerms: true,
    });
    expect(verifyRes.ok).toBe(true);
    expect(state.users[0].status).toBe('active');
  });
});

describe('Pre-approved mobile API routes (/api/auth/check-preapproved-mobile & /api/admin/preapproved-phones)', () => {
  let server: http.Server;
  let baseUrl = '';
  let adminToken = '';
  let memberToken = '';
  let restoreSnapshot: string | null = null;
  const addedTestPhone = '01888776655';

  beforeAll(async () => {
    const initial = await loadVaultState({ bypassCache: true });
    restoreSnapshot = JSON.stringify(initial);

    // Ensure test admin & regular member exist in vault
    await updateVaultState((draft) => {
      const adminUser = {
        id: 'test-adm-phone',
        name: 'Test Admin',
        email: 'test-adm-phone@example.com',
        passwordHash: 'hash',
        role: 'admin' as const,
        memberCode: 'ADMIN-TEST',
        status: 'active' as const,
        joinedAt: new Date().toISOString(),
      };
      const regularUser = {
        id: 'test-mem-phone',
        name: 'Test Member',
        email: 'test-mem-phone@example.com',
        passwordHash: 'hash',
        role: 'member' as const,
        memberCode: 'AC999',
        status: 'active' as const,
        joinedAt: new Date().toISOString(),
      };
      draft.users = [
        ...draft.users.filter((u) => u.id !== adminUser.id && u.id !== regularUser.id),
        adminUser,
        regularUser,
      ];
      adminToken = signAuthToken(adminUser);
      memberToken = signAuthToken(regularUser);
      return draft;
    });

    const app = express();
    app.use(express.json());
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
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (restoreSnapshot) {
      const parsed = JSON.parse(restoreSnapshot);
      await updateVaultState(() => parsed);
    }
  });

  it('checks listed, unlisted, and invalid numbers without exposing full list', async () => {
    const listedRes = await fetch(`${baseUrl}/api/auth/check-preapproved-mobile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '+880 1779-341835' }),
    });
    expect(listedRes.status).toBe(200);
    const listedBody = await listedRes.json();
    expect(listedBody).toEqual({
      validFormat: true,
      normalizedMobile: '01779341835',
      listed: true,
    });

    const unlistedRes = await fetch(`${baseUrl}/api/auth/check-preapproved-mobile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '01811223344' }),
    });
    expect(unlistedRes.status).toBe(200);
    expect(await unlistedRes.json()).toEqual({
      validFormat: true,
      normalizedMobile: '01811223344',
      listed: false,
    });

    const invalidRes = await fetch(`${baseUrl}/api/auth/check-preapproved-mobile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: '999' }),
    });
    expect(invalidRes.status).toBe(200);
    expect(await invalidRes.json()).toEqual({
      validFormat: false,
      normalizedMobile: null,
      listed: false,
    });
  });

  it('enforces admin-only access and lets admins add and remove pre-approved numbers', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/admin/preapproved-phones`);
    expect(unauthRes.status).toBe(401);

    const memberRes = await fetch(`${baseUrl}/api/admin/preapproved-phones`, {
      headers: { 'X-Amanah-Session': memberToken },
    });
    expect(memberRes.status).toBe(403);

    const listRes = await fetch(`${baseUrl}/api/admin/preapproved-phones`, {
      headers: { 'X-Amanah-Session': adminToken },
    });
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.phones.some((p: { phone: string }) => p.phone === '01779341835')).toBe(true);

    // Add new number via admin API
    const addRes = await fetch(`${baseUrl}/api/admin/preapproved-phones`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Amanah-Session': adminToken,
      },
      body: JSON.stringify({ phones: addedTestPhone, label: 'VIP Test Batch' }),
    });
    expect(addRes.status).toBe(201);
    const addData = await addRes.json();
    expect(addData.added).toContain(addedTestPhone);
    const createdEntry = addData.phones.find((p: { phone: string }) => p.phone === addedTestPhone);
    expect(createdEntry).toBeTruthy();

    // Verify public check endpoint sees the newly added number
    const checkAfterAdd = await fetch(`${baseUrl}/api/auth/check-preapproved-mobile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: addedTestPhone }),
    });
    expect((await checkAfterAdd.json()).listed).toBe(true);

    // Delete the added number via admin API
    const delRes = await fetch(
      `${baseUrl}/api/admin/preapproved-phones/${encodeURIComponent(createdEntry.id)}`,
      {
        method: 'DELETE',
        headers: { 'X-Amanah-Session': adminToken },
      }
    );
    expect(delRes.status).toBe(200);

    // Verify public check endpoint reflects deletion
    const checkAfterDelete = await fetch(`${baseUrl}/api/auth/check-preapproved-mobile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: addedTestPhone }),
    });
    expect((await checkAfterDelete.json()).listed).toBe(false);
  });

  it('bypasses admin approval and auto-issues OTP during registration when mobile is listed, while requiring manual approval when unlisted', async () => {
    const buildPayload = (email: string, mobile: string) => ({
      name: 'Test Applicant',
      email,
      password: 'Amanah#Strong2026!',
      fatherName: 'Abdul Karim',
      motherName: 'Fatema Begum',
      gender: 'female',
      maritalStatus: 'single',
      dateOfBirth: '1996-05-12',
      referenceMemberName: 'Test Admin',
      mobile,
      occupation: 'Engineer',
      companyOrganization: 'Amanah Tech Ltd',
      nid: '1996123456789',
      presentAddress: 'House 10, Road 4, Dhanmondi, Dhaka',
      permanentAddress: 'Village Rampur, Cumilla',
      primaryBankInfo: {
        bankName: 'Islami Bank Bangladesh PLC',
        branchName: 'Dhanmondi Branch',
        accountName: 'Test Applicant',
        accountNo: '20501234567890123',
      },
      nidFrontUrl: 'https://example.com/nid-front.png',
      nidBackUrl: 'https://example.com/nid-back.png',
      nominees: [
        {
          name: 'Nadia Rahman',
          dateOfBirth: '2000-01-15',
          gender: 'female',
          occupation: 'Student',
          relation: 'Sister',
          nidOrBirthReg: '2000123456789',
          identityDocType: 'nid',
          identityFrontUrl: 'https://example.com/nom-front.png',
          identityBackUrl: 'https://example.com/nom-back.png',
          mobile: '01711111111',
          address: 'Dhaka, Bangladesh',
        },
      ],
    });

    // 1. Pre-approved mobile (+880 1779-341835 -> 01779341835) skips manual admin approval
    const preApprovedRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload('listed-applicant@gmail.com', '+880 1779-341835')),
    });
    expect(preApprovedRes.status).toBe(201);
    const preApprovedBody = await preApprovedRes.json();
    expect(preApprovedBody.preApprovedPhone).toBe(true);
    expect(preApprovedBody.pendingApproval).toBe(false);
    expect(preApprovedBody.pendingActivation).toBe(true);
    expect(preApprovedBody.user.status).toBe('pending_activation');
    expect(preApprovedBody.user.memberCode).toMatch(/^AC\d+/);
    expect(typeof preApprovedBody.activationToken).toBe('string');
    expect(preApprovedBody.activationToken.length).toBeGreaterThan(20);

    // 2. Unlisted mobile (01811223344) still goes to manual admin approval
    const unlistedRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload('unlisted-applicant@gmail.com', '01811223344')),
    });
    expect(unlistedRes.status).toBe(201);
    const unlistedBody = await unlistedRes.json();
    expect(unlistedBody.preApprovedPhone).toBe(false);
    expect(unlistedBody.pendingApproval).toBe(true);
    expect(unlistedBody.pendingActivation).toBe(false);
    expect(unlistedBody.activationToken).toBeUndefined();
    expect(unlistedBody.user.status).toBe('pending_approval');

    // 3. Invalid mobile numbers (not starting with 01 or wrong length) are rejected
    const invalidMobileRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload('invalid-phone@gmail.com', '02123456789')),
    });
    expect(invalidMobileRes.status).toBe(400);

    const shortMobileRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildPayload('short-phone@gmail.com', '017514794')),
    });
    expect(shortMobileRes.status).toBe(400);

    // Confirm vault state has valid encrypted OTP on listed registrant and correct audit actions
    const stateAfter = await loadVaultState({ bypassCache: true });
    const listedStored = stateAfter.users.find((u) => u.email === 'listed-applicant@gmail.com');
    expect(listedStored?.status).toBe('pending_activation');
    const issuedOtp = decryptActivationOtpForEmailDelivery(listedStored!);
    expect(issuedOtp).toMatch(/^\d{6}$/);
    expect(
      stateAfter.auditLogs.some(
        (log) =>
          log.action === 'MEMBER_ACTIVATION_AUTO_ISSUED_PREAPPROVED_PHONE' &&
          log.resourceId === listedStored?.id
      )
    ).toBe(true);

    // 4. If user closes post-registration modal, first login still prompts for Member ID + OTP
    const firstLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'listed-applicant@gmail.com',
        password: 'Amanah#Strong2026!',
      }),
    });
    expect(firstLoginRes.status).toBe(200);
    const firstLoginBody = await firstLoginRes.json();
    expect(firstLoginBody.activationRequired).toBe(true);

    // 5. Submitting Member ID + OTP with registration activationToken immediately activates account
    const activateRes = await fetch(`${baseUrl}/api/auth/activate-membership`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        activationToken: preApprovedBody.activationToken,
        memberCode: preApprovedBody.user.memberCode,
        otp: issuedOtp,
        agreedToTerms: true,
      }),
    });
    expect(activateRes.status).toBe(200);
    const activateBody = await activateRes.json();
    expect(activateBody.activated).toBe(true);
    expect(activateBody.user.status).toBe('active');
    expect(activateBody.user.memberCode).toBe(preApprovedBody.user.memberCode);
  }, 15000);
});

