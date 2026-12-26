import type { Router } from 'express';
import {
  buildAbsoluteUrl,
} from '../../../utils/siteUrl.ts';
import {
  GoogleIdTokenError,
  appendAuditLog,
  authRateLimiter,
  bcrypt,
  broadcastRealtimeEvent,
  crypto,
  isSmtpConfigured,
  isValidEmailSyntax,
  loadDatabaseState,
  normalizeEmail,
  passwordResetRequestLimiter,
  passwordResetVerifyLimiter,
  queueEmailNotification,
  sanitizeUser,
  sanitizeUserWithSessionRoles,
  sendEmail,
  sendMembershipActivatedConfirmationEmail,
  sendPasswordResetOtpEmail,
  setAuthCookie,
  signActivationChallengeToken,
  signAuthToken,
  updateDatabaseState,
  verifyActivationChallengeToken,
  verifyGoogleFirebaseIdToken,
  verifyMemberActivationInState,
} from '../shared.ts';


export function registerLoginAndRecoveryRoutes(apiRouter: Router): void {
apiRouter.use('/auth', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

apiRouter.post('/auth/login', authRateLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    let state = await loadDatabaseState();
    if (state.users.length === 0) {
      state = await loadDatabaseState({ bypassCache: true });
    }
    if (state.users.length === 0) {
      res.status(401).json({
        error:
          'No member accounts exist yet. Use "Join Amanah" to register the first cooperative administrator account.',
      });
      return;
    }
    let user = state.users.find((u) => u.email.toLowerCase() === email);
    let passwordMatched =
      user && user.passwordHash ? await bcrypt.compare(password, user.passwordHash) : false;

    // Retry once against fresh storage in case a password reset just occurred on another worker
    if (!user || !passwordMatched) {
      const freshState = await loadDatabaseState({ bypassCache: true });
      const freshUser = freshState.users.find((u) => u.email.toLowerCase() === email);
      if (freshUser) {
        state = freshState;
        user = freshUser;
        passwordMatched = freshUser.passwordHash
          ? await bcrypt.compare(password, freshUser.passwordHash)
          : false;
      }
    }

    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!user.passwordHash) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!passwordMatched) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (user.status === 'pending_approval') {
      res.status(403).json({
        error:
          'Your membership application is awaiting administrator review. Once approved, your official Member ID and 6-digit Activation OTP will be emailed to you.',
      });
      return;
    }
    if (user.status === 'pending_activation') {
      const activationToken = signActivationChallengeToken(user);
      res.json({
        activationRequired: true,
        activationToken,
        applicant: {
          id: user.id,
          name: user.name,
          email: user.email,
          fundName: state.fundConfig.fundName,
        },
        message:
          'Your application has been approved. Enter your official Member ID and 6-digit Activation OTP to confirm your final agreement and activate your Amanah account.',
      });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Account is suspended. Contact an administrator.' });
      return;
    }

    const sanitized = sanitizeUserWithSessionRoles(state, user);
    const token = signAuthToken(user, sanitized.role);
    setAuthCookie(req, res, token);

    res.json({ user: sanitized, sessionToken: token });

    void updateDatabaseState((draft) => {
      appendAuditLog(draft, {
        actor: sanitized,
        action: 'AUTH_LOGIN',
        resourceType: 'auth',
        resourceId: sanitized.id,
        summary: `${sanitized.name} (${sanitized.role}) signed in via HttpOnly JWT session`,
        payload: { email: sanitized.email, role: sanitized.role },
      });
      return draft;
    })
      .then(() => {
        broadcastRealtimeEvent('audit:updated', {
          action: 'AUTH_LOGIN',
          resourceType: 'auth',
          resourceId: sanitized.id,
        });
      })
      .catch((auditErr) => {
        console.warn('Background login audit write failed:', auditErr);
      });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Authentication service failed.' });
  }
});

apiRouter.post('/auth/google', authRateLimiter, async (req, res) => {
  try {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!idToken) {
      res.status(400).json({ error: 'Google ID token is required.' });
      return;
    }

    const verified = await verifyGoogleFirebaseIdToken(idToken);

    let state = await loadDatabaseState();
    if (state.users.length === 0) {
      state = await loadDatabaseState({ bypassCache: true });
    }
    if (state.users.length === 0) {
      res.status(401).json({
        error:
          'No member accounts exist yet. Use "Join Amanah" to register the first cooperative administrator account.',
      });
      return;
    }

    let user = state.users.find((u) => (u.email || '').toLowerCase() === verified.email);
    if (!user) {
      const freshState = await loadDatabaseState({ bypassCache: true });
      const freshUser = freshState.users.find(
        (u) => (u.email || '').toLowerCase() === verified.email
      );
      if (freshUser) {
        state = freshState;
        user = freshUser;
      }
    }

    if (!user) {
      res.status(401).json({
        error:
          'No Amanah account is registered with this Gmail address. Please use your registered Gmail or apply via Join Amanah.',
      });
      return;
    }
    if (user.status === 'pending_approval') {
      res.status(403).json({
        error:
          'Your membership application is awaiting administrator review. Once approved, your official Member ID and 6-digit Activation OTP will be emailed to you.',
      });
      return;
    }
    if (user.status === 'pending_activation') {
      const activationToken = signActivationChallengeToken(user);
      res.json({
        activationRequired: true,
        activationToken,
        applicant: {
          id: user.id,
          name: user.name,
          email: user.email,
          fundName: state.fundConfig.fundName,
        },
        message:
          'Your application has been approved. Enter your official Member ID and 6-digit Activation OTP to confirm your final agreement and activate your Amanah account.',
      });
      return;
    }
    if (user.status !== 'active') {
      res.status(403).json({ error: 'Account is suspended. Contact an administrator.' });
      return;
    }

    const sanitized = sanitizeUserWithSessionRoles(state, user);
    const token = signAuthToken(user, sanitized.role);
    setAuthCookie(req, res, token);

    res.json({ user: sanitized, sessionToken: token });

    void updateDatabaseState((draft) => {
      appendAuditLog(draft, {
        actor: sanitized,
        action: 'AUTH_LOGIN',
        resourceType: 'auth',
        resourceId: sanitized.id,
        summary: `${sanitized.name} (${sanitized.role}) signed in via verified Google Sign-In`,
        payload: { email: sanitized.email, role: sanitized.role, authMethod: 'google' },
      });
      return draft;
    })
      .then(() => {
        broadcastRealtimeEvent('audit:updated', {
          action: 'AUTH_LOGIN',
          resourceType: 'auth',
          resourceId: sanitized.id,
        });
      })
      .catch((auditErr) => {
        console.warn('Background Google login audit write failed:', auditErr);
      });
  } catch (err) {
    if (err instanceof GoogleIdTokenError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    console.error('Google login error:', err);
    res.status(500).json({ error: 'Google authentication service failed.' });
  }
});

apiRouter.post('/auth/activate-membership', authRateLimiter, async (req, res) => {
  try {
    const activationToken = String(req.body?.activationToken || '').trim();
    const fallbackEmail = String(req.body?.email || '').trim().toLowerCase();
    const fallbackPassword = String(req.body?.password || '');
    const memberCode = String(req.body?.memberCode || '').trim();
    const otp = String(req.body?.otp || '').trim();
    const agreedToTerms = Boolean(req.body?.agreedToTerms);

    let targetUserId = '';
    if (activationToken) {
      const payload = verifyActivationChallengeToken(activationToken);
      if (!payload) {
        res.status(401).json({
          error: 'Your activation session expired. Please sign in with your email and password again.',
          code: 'ACTIVATION_SESSION_EXPIRED',
        });
        return;
      }
      targetUserId = payload.sub;
    } else if (fallbackEmail && fallbackPassword) {
      const currentState = await loadDatabaseState();
      const matched = currentState.users.find((u) => u.email.toLowerCase() === fallbackEmail);
      if (!matched || !matched.passwordHash || !bcrypt.compareSync(fallbackPassword, matched.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      targetUserId = matched.id;
    } else {
      res.status(401).json({
        error: 'Activation session token is required. Please sign in first.',
        code: 'ACTIVATION_SESSION_EXPIRED',
      });
      return;
    }

    let verificationOutcome: ReturnType<typeof verifyMemberActivationInState> | null = null;
    const nextState = await updateDatabaseState((draft) => {
      verificationOutcome = verifyMemberActivationInState(draft, {
        userId: targetUserId,
        memberCode,
        otp,
        agreedToTerms,
      });
      return draft;
    });

    if (!verificationOutcome) {
      res.status(500).json({ error: 'Activation verification could not be completed.' });
      return;
    }

    const result = verificationOutcome as ReturnType<typeof verifyMemberActivationInState>;
    if ('code' in result) {
      const statusCode =
        result.code === 'TOO_MANY_ATTEMPTS'
          ? 429
          : result.code === 'ACCOUNT_SUSPENDED' || result.code === 'AWAITING_ADMIN_APPROVAL'
            ? 403
            : 400;
      res.status(statusCode).json({ error: result.message, code: result.code });
      return;
    }

    const activatedUser = result.user;
    const activatedAt = result.activatedAt;
    const sanitized = sanitizeUserWithSessionRoles(nextState, activatedUser);
    const sessionToken = signAuthToken(activatedUser, sanitized.role);
    setAuthCookie(req, res, sessionToken);

    let confirmationEmailSent = false;
    let confirmationEmailReason: string | undefined;
    try {
      const emailRes = await Promise.race([
        sendMembershipActivatedConfirmationEmail({
          to: activatedUser.email,
          memberName: activatedUser.name,
          memberCode: activatedUser.memberCode,
          adminName: activatedUser.activationMeta?.issuedByName || 'Amanah Administration',
          fundName: nextState.fundConfig.fundName,
          activatedAtIso: activatedAt,
          templateOverrides: nextState.fundConfig.emailTemplates,
        }),
        new Promise<{ sent: false; reason: string }>((resolve) =>
          setTimeout(() => resolve({ sent: false, reason: 'SMTP_TIMEOUT' }), 6000)
        ),
      ]);
      confirmationEmailSent = emailRes.sent;
      confirmationEmailReason = emailRes.reason;
    } catch (emailErr) {
      confirmationEmailSent = false;
      confirmationEmailReason =
        emailErr instanceof Error ? emailErr.message : 'SMTP delivery failed';
      console.warn(
        '[EmailService] Final membership confirmation email failed safely:',
        confirmationEmailReason
      );
    }

    broadcastRealtimeEvent('members:updated', { userId: activatedUser.id });
    broadcastRealtimeEvent('notification:created', { type: 'signup_approved' });
    broadcastRealtimeEvent('audit:updated', {
      action: 'MEMBER_ACTIVATION_COMPLETED',
      resourceType: 'auth',
      resourceId: activatedUser.id,
    });

    res.json({
      activated: true,
      user: sanitized,
      sessionToken,
      activatedAt,
      confirmationEmailSent,
      confirmationEmailReason,
    });
  } catch (err) {
    console.error('Membership activation error:', err);
    res.status(500).json({ error: 'Failed to verify activation codes.' });
  }
});

const PASSWORD_RESET_OTP_EXPIRES_MINUTES = 15;
const PASSWORD_RESET_OTP_COOLDOWN_SECONDS = 60;
const PASSWORD_RESET_OTP_MAX_ATTEMPTS = 5;

function hashPasswordResetOtp(otp: string, salt: string): string {
  return crypto.scryptSync(otp, salt, 32).toString('hex');
}

function verifyPasswordResetOtpHash(otp: string, salt: string, expectedHashHex: string): boolean {
  if (!salt || !expectedHashHex) return false;
  const actualBuf = Buffer.from(hashPasswordResetOtp(otp, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHashHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

apiRouter.post('/auth/forgot-password', passwordResetRequestLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);

    if (!email || !isValidEmailSyntax(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address.' });
      return;
    }

    const smtpReady = isSmtpConfigured();
    if (!smtpReady) {
      console.warn('[PasswordResetOTP] SMTP is not configured; skipping outbound OTP dispatch while returning uniform response.');
    }

    const uniformMessage =
      'If your email matches an approved member account, a 6-digit verification code (OTP) has been sent to your inbox. Please check your inbox and spam folder.';

    let dispatchTarget: {
      userId: string;
      email: string;
      name: string;
      memberCode: string;
      otp: string;
      fundName: string;
    } | null = null;
    let shouldSend = false;

    await updateDatabaseState((draft) => {
      if (!smtpReady) return draft;
      const target = draft.users.find((u) => u.email.toLowerCase() === email);
      if (!target || target.status !== 'active') return draft;

      const nowMs = Date.now();
      const existing = target.passwordResetOtp;
      if (existing?.issuedAt) {
        const issuedMs = Date.parse(existing.issuedAt);
        if (
          Number.isFinite(issuedMs) &&
          nowMs - issuedMs < PASSWORD_RESET_OTP_COOLDOWN_SECONDS * 1000
        ) {
          return draft;
        }
      }

      const otp = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(16).toString('hex');
      const otpHash = hashPasswordResetOtp(otp, salt);
      const issuedAt = new Date(nowMs).toISOString();
      const expiresAt = new Date(
        nowMs + PASSWORD_RESET_OTP_EXPIRES_MINUTES * 60 * 1000
      ).toISOString();

      target.passwordResetOtp = {
        otpHash,
        salt,
        issuedAt,
        expiresAt,
        failedAttempts: 0,
      };

      shouldSend = true;
      dispatchTarget = {
        userId: target.id,
        email: target.email,
        name: target.name,
        memberCode: target.memberCode,
        otp,
        fundName: draft.fundConfig.fundName,
      };
      return draft;
    });

    if (shouldSend && dispatchTarget) {
      const info = dispatchTarget as {
        userId: string;
        email: string;
        name: string;
        memberCode: string;
        otp: string;
        fundName: string;
      };
      const emailResult = await sendPasswordResetOtpEmail({
        to: info.email,
        memberName: info.name,
        memberCode: info.memberCode,
        otp: info.otp,
        expiresMinutes: PASSWORD_RESET_OTP_EXPIRES_MINUTES,
        fundName: info.fundName,
      });

      if (!emailResult.sent) {
        await updateDatabaseState((draft) => {
          const target = draft.users.find((u) => u.id === info.userId);
          if (target) {
            delete target.passwordResetOtp;
          }
          return draft;
        });
        console.warn('[PasswordResetOTP] Instant email dispatch failed:', emailResult.reason);
      } else {

        await updateDatabaseState((draft) => {
          const target = draft.users.find((u) => u.id === info.userId);
          if (!target) return draft;
          appendAuditLog(draft, {
            actor: sanitizeUser(target),
            action: 'PASSWORD_RESET_OTP_SENT',
            resourceType: 'auth',
            resourceId: target.id,
            summary: `Instant password-reset OTP emailed to ${target.name} (${target.memberCode})`,
            payload: {
              email: target.email,
              expiresMinutes: PASSWORD_RESET_OTP_EXPIRES_MINUTES,
            },
          });
          return draft;
        });
        broadcastRealtimeEvent('audit:updated', {
          action: 'PASSWORD_RESET_OTP_SENT',
          resourceType: 'auth',
          resourceId: info.userId,
        });
      }
    }

    res.json({
      ok: true,
      step: 'otp_sent',
      message: uniformMessage,
      expiresMinutes: PASSWORD_RESET_OTP_EXPIRES_MINUTES,
      cooldownSeconds: PASSWORD_RESET_OTP_COOLDOWN_SECONDS,
    });
  } catch (err) {
    console.error('Forgot password OTP request error:', err);
    res.status(500).json({ error: 'Failed to send password reset OTP.' });
  }
});

apiRouter.post('/auth/reset-password-otp', passwordResetVerifyLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const otp = String(req.body?.otp || '').replace(/\D/g, '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!email || !isValidEmailSyntax(email)) {
      res.status(400).json({ error: 'Please enter a valid registered email address.' });
      return;
    }
    if (!/^\d{6}$/.test(otp)) {
      res.status(400).json({ error: 'Please enter the 6-digit verification code sent to your email.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      return;
    }

    let failureStatus: number | null = null;
    let failureMessage: string | null = null;
    let resetUserSummary: {
      id: string;
      email: string;
      name: string;
      memberCode: string;
      fundName: string;
    } | null = null;

    await updateDatabaseState((draft) => {
      const target = draft.users.find((u) => u.email.toLowerCase() === email);
      if (!target || target.status !== 'active' || !target.passwordResetOtp) {
        failureStatus = 400;
        failureMessage = 'Invalid or expired verification code. Please request a new OTP.';
        return draft;
      }

      const challenge = target.passwordResetOtp;
      const nowMs = Date.now();
      const expiresMs = Date.parse(challenge.expiresAt);
      if (!Number.isFinite(expiresMs) || nowMs > expiresMs) {
        delete target.passwordResetOtp;
        failureStatus = 400;
        failureMessage = 'Invalid or expired verification code. Please request a new OTP.';
        return draft;
      }

      if (challenge.failedAttempts >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
        delete target.passwordResetOtp;
        failureStatus = 429;
        failureMessage = 'Too many incorrect OTP attempts. Please request a new code.';
        return draft;
      }

      const matches = verifyPasswordResetOtpHash(otp, challenge.salt, challenge.otpHash);
      if (!matches) {
        challenge.failedAttempts = (challenge.failedAttempts || 0) + 1;
        challenge.lastFailedAt = new Date(nowMs).toISOString();
        if (challenge.failedAttempts >= PASSWORD_RESET_OTP_MAX_ATTEMPTS) {
          delete target.passwordResetOtp;
          failureStatus = 429;
          failureMessage = 'Too many incorrect OTP attempts. Please request a new code.';
        } else {
          failureStatus = 400;
          failureMessage = 'Invalid or expired verification code. Please check the 6-digit code and try again.';
        }
        return draft;
      }

      target.passwordHash = bcrypt.hashSync(newPassword, 10);
      target.authProvider =
        target.authProvider === 'google' || target.authProvider === 'both' ? 'both' : 'password';
      target.tokenVersion = (target.tokenVersion || 0) + 1;
      delete target.passwordResetOtp;
      delete target.mustChangePassword;

      const nowIso = new Date(nowMs).toISOString();
      draft.passwordResetRequests = Array.isArray(draft.passwordResetRequests)
        ? draft.passwordResetRequests
        : [];
      draft.passwordResetRequests.forEach((r) => {
        if (r.userId === target.id && r.status === 'pending') {
          r.status = 'completed';
          r.resolvedAt = nowIso;
          r.resolvedByName = 'Self-Service Email OTP';
          r.emailSent = true;
        }
      });

      queueEmailNotification(draft, {
        type: 'cooperative_notice',
        recipientEmail: target.email,
        recipientName: target.name,
        recipientUserId: target.id,
        subject: `Password Updated (${target.memberCode})`,
        body: 'Your account password was successfully reset via email OTP verification. All previous active sessions were signed out for your security. If you did not perform this change, please contact an administrator immediately.',
        relatedId: target.id,
      });

      appendAuditLog(draft, {
        actor: sanitizeUser(target),
        action: 'PASSWORD_RESET_OTP_COMPLETED',
        resourceType: 'auth',
        resourceId: target.id,
        summary: `${target.name} (${target.memberCode}) reset password via self-service email OTP`,
        payload: {
          email: target.email,
          method: 'self_service_email_otp',
        },
      });

      resetUserSummary = {
        id: target.id,
        email: target.email,
        name: target.name,
        memberCode: target.memberCode,
        fundName: draft.fundConfig.fundName,
      };
      return draft;
    });

    if (failureStatus && failureMessage) {
      res.status(failureStatus).json({ error: failureMessage });
      return;
    }

    if (resetUserSummary) {
      const info = resetUserSummary as {
        id: string;
        email: string;
        name: string;
        memberCode: string;
        fundName: string;
      };
      broadcastRealtimeEvent('members:updated', { userId: info.id });
      broadcastRealtimeEvent('audit:updated', {
        action: 'PASSWORD_RESET_OTP_COMPLETED',
        resourceType: 'auth',
        resourceId: info.id,
      });
      const loginUrl = buildAbsoluteUrl('/login');
      void sendEmail({
        to: info.email,
        subject: `[${info.fundName}] Password Changed`,
        text: `As-Salamu Alaikum ${info.name},\n\nYour password (${info.memberCode}) was updated via OTP. Previous sessions were signed out.\n\nSign In: ${loginUrl}\n\nIf this wasn't you, contact an admin immediately.`,
        category: 'password_reset',
      }).catch((err) => {
        console.warn('[EmailService] Password change confirmation email error:', err);
      });
    }

    res.json({
      ok: true,
      message: 'Your password has been updated. You can now sign in with your new password.',
    });
  } catch (err) {
    console.error('Reset password OTP error:', err);
    res.status(500).json({ error: 'Failed to reset password.' });
  }
});


}
