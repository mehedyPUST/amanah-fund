import { createHash } from 'node:crypto';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type {
  EmailQueueCategory,
  EmailQueueItem,
  EmailTemplateCollection,
  EmailTemplateKey,
} from '../types/cooperative.ts';
import {
  buildSampleTemplateVars,
  darkenHexColor,
  interpolateEmailTemplate,
  resolveEmailTemplate,
} from '../utils/emailTemplates.ts';
import { buildSemanticDownloadFileName } from '../utils/fileNames.ts';
import { stripCrlf, toSafeHref } from '../utils/safeUrl.ts';
import { buildAbsoluteUrl } from '../utils/siteUrl.ts';

export interface EmailSendResult {
  sent: boolean;
  messageId?: string;
  reason?: string;
  queuedId?: string;
}

export interface EmailAttachmentInput {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export type EmailFailureHandler = (
  payload: {
    to: string[];
    subject: string;
    text: string;
    html?: string;
    attachments?: EmailAttachmentInput[];
    category?: EmailQueueCategory;
  },
  reason: string
) => Promise<EmailQueueItem>;

let registeredFailureHandler: EmailFailureHandler | null = null;

export function registerEmailFailureHandler(handler: EmailFailureHandler): void {
  registeredFailureHandler = handler;
}

export interface TransactionEmailSummaryInput {
  to: string;
  recipientName: string;
  fundName: string;
  currency: string;
  eventTitle: string;
  transactionType: string;
  referenceId: string;
  amount: number;
  statusLabel: string;
  summaryText: string;
  details?: Array<{ label: string; value: string }>;
  timestampIso?: string;
  actionUrl?: string;
  actionLabel?: string;
  templateOverrides?: EmailTemplateCollection;
}

let cachedTransporter: Transporter | null = null;
let cachedConfigSignature = '';

const SMTP_AUTH_COOLDOWN_MS = 10 * 60 * 1000;
let smtpAuthBlock: {
  signature: string;
  reason: string;
  blockedUntilMs: number;
} | null = null;

export function normalizeSmtpPass(rawPass: string, host: string): string {
  const trimmed = rawPass.trim();
  if (!trimmed) return '';
  const isGmailHost = host.toLowerCase().includes('gmail');
  const isGroupedAppPass = /^[a-z0-9]{4}(?:\s+[a-z0-9]{4}){3}$/i.test(trimmed);
  if (isGmailHost || isGroupedAppPass) {
    return trimmed.replace(/\s+/g, '');
  }
  return trimmed;
}

function getSmtpConfig(env: NodeJS.ProcessEnv = process.env) {
  const host = env.SMTP_HOST?.trim() || '';
  const parsedPort = Number(env.SMTP_PORT?.trim() || 587);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const secure = String(env.SMTP_SECURE || '').trim().toLowerCase() === 'true' || port === 465;
  const user = env.SMTP_USER?.trim() || '';
  const pass = normalizeSmtpPass(env.SMTP_PASS || '', host);
  const from = env.SMTP_FROM?.trim() || user || 'noreply@amanah-coop.local';

  return { host, port, secure, user, pass, from };
}

function computeSmtpSignature(cfg: ReturnType<typeof getSmtpConfig>): string {
  const passHash = cfg.pass ? createHash('sha256').update(cfg.pass).digest('hex').slice(0, 12) : '0';
  return `${cfg.host}:${cfg.port}:${cfg.secure}:${cfg.user}:${passHash}:${cfg.from}`;
}

export function isSmtpAuthError(errOrReason: unknown): boolean {
  if (!errOrReason) return false;
  if (typeof errOrReason === 'object') {
    const record = errOrReason as { code?: unknown; responseCode?: unknown; message?: unknown };
    const code = String(record.code || '').toUpperCase();
    const responseCode = Number(record.responseCode || 0);
    if (code === 'EAUTH' || responseCode === 534 || responseCode === 535) {
      return true;
    }
    const msg = String(record.message || '');
    return isSmtpAuthError(msg);
  }
  const text = String(errOrReason);
  return /EAUTH|534-5\.7\.9|534\b|5\.7\.9|535\b|5\.7\.8|Invalid login|Username and Password not accepted|Application-specific password required|Authentication failed|Invalid credentials|Gmail SMTP rejected sign-in/i.test(
    text
  );
}

export function isFatalSmtpError(reason?: string): boolean {
  if (!reason) return false;
  if (reason === 'SMTP_NOT_CONFIGURED') return true;
  if (isSmtpAuthError(reason)) return true;
  return /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|ESOCKET|SMTP_TIMEOUT|EHOSTUNREACH/i.test(reason);
}

export function formatSmtpErrorMessage(err: unknown): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : 'SMTP delivery failed';

  if (/534-5\.7\.9|InvalidSignIn|Application-specific password required|Please log in with your web browser/i.test(raw)) {
    return 'Gmail SMTP rejected sign-in (534-5.7.9): Google requires 2-Step Verification and a 16-character App Password in SMTP_PASS (standard account passwords are blocked from cloud servers).';
  }
  if (/EAUTH|535\b|5\.7\.8|Username and Password not accepted|Invalid login/i.test(raw)) {
    return `SMTP authentication failed: verify SMTP_USER and SMTP_PASS (use a provider App Password or SMTP API token). Raw response: ${raw}`;
  }
  return raw;
}

export function getSmtpAuthCooldownStatus(env: NodeJS.ProcessEnv = process.env): {
  blocked: boolean;
  reason?: string;
  retryAt?: string;
} {
  const cfg = getSmtpConfig(env);
  if (!cfg.host || !smtpAuthBlock) {
    return { blocked: false };
  }
  const sig = computeSmtpSignature(cfg);
  if (smtpAuthBlock.signature !== sig) {
    smtpAuthBlock = null;
    return { blocked: false };
  }
  if (Date.now() >= smtpAuthBlock.blockedUntilMs) {
    smtpAuthBlock = null;
    return { blocked: false };
  }
  return {
    blocked: true,
    reason: smtpAuthBlock.reason,
    retryAt: new Date(smtpAuthBlock.blockedUntilMs).toISOString(),
  };
}

export function resetSmtpAuthCooldown(): void {
  smtpAuthBlock = null;
  cachedTransporter = null;
  cachedConfigSignature = '';
}

export function isSmtpConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const cfg = getSmtpConfig(env);
  return Boolean(cfg.host);
}

export function getSmtpStatusSummary(env: NodeJS.ProcessEnv = process.env): {
  configured: boolean;
  host: string | null;
  port: number;
  secure: boolean;
  from: string | null;
  authBlocked: boolean;
  authError: string | null;
} {
  const cfg = getSmtpConfig(env);
  const cooldown = getSmtpAuthCooldownStatus(env);
  return {
    configured: Boolean(cfg.host),
    host: cfg.host || null,
    port: cfg.port,
    secure: cfg.secure,
    from: cfg.host ? cfg.from : null,
    authBlocked: cooldown.blocked,
    authError: cooldown.blocked ? cooldown.reason || null : null,
  };
}

function getTransporter(): { transporter: Transporter; from: string; signature: string } | null {
  const cfg = getSmtpConfig();
  if (!cfg.host) return null;

  const sig = computeSmtpSignature(cfg);
  if (!cachedTransporter || cachedConfigSignature !== sig) {
    cachedTransporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      requireTLS: !cfg.secure && cfg.port === 587,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      ...(cfg.user && cfg.pass
        ? {
            auth: {
              user: cfg.user,
              pass: cfg.pass,
            },
          }
        : {}),
    });
    cachedConfigSignature = sig;
  }

  return { transporter: cachedTransporter, from: cfg.from, signature: sig };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeHtmlWithBreaks(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

function formatMoneyText(amount: number, currency: string): string {
  const formatted = Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency}`;
}

function formatEmailTimestamp(isoString?: string): string {
  const raw = isoString || new Date().toISOString();
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  try {
    return `${new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date)} BDT`;
  } catch {
    return date.toISOString();
  }
}

function resolveSafeEmailActionUrl(rawPathOrUrl: string): string {
  const trimmed = String(rawPathOrUrl || '').trim();
  if (!trimmed) return buildAbsoluteUrl('/dashboard');
  if (trimmed.startsWith('/')) {
    return buildAbsoluteUrl(trimmed);
  }
  const safe = toSafeHref(trimmed, { allowRelative: false });
  return safe || buildAbsoluteUrl('/dashboard');
}

function renderEmailCtaHtml(url: string, label: string, color = '#059669'): string {
  const safeUrl = resolveSafeEmailActionUrl(url);
  return `
      <div style="margin:18px 0 0;">
        <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer"
           style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 18px;border-radius:8px;">
          ${escapeHtml(label)}
        </a>
      </div>`;
}

function inferTransactionAction(input: {
  eventTitle?: string;
  transactionType?: string;
  actionUrl?: string;
  actionLabel?: string;
}): { url: string; label: string } {
  if (input.actionUrl) {
    return {
      url: resolveSafeEmailActionUrl(input.actionUrl),
      label: input.actionLabel || 'Open Page',
    };
  }
  const haystack = `${input.eventTitle || ''} ${input.transactionType || ''}`.toLowerCase();
  if (
    haystack.includes('shura verification') ||
    haystack.includes('re-submitted for shura') ||
    haystack.includes('appeal for reconsideration') ||
    haystack.includes('priority re-order')
  ) {
    return {
      url: resolveSafeEmailActionUrl('/dashboard?page=shura-desk&tab=qard-hasan'),
      label: 'Open Shura Desk',
    };
  }
  if (haystack.includes('savings') || haystack.includes('contribution')) {
    return {
      url: resolveSafeEmailActionUrl('/dashboard?page=monthly-contribution'),
      label: 'Open Monthly Savings',
    };
  }
  if (haystack.includes('profit') || haystack.includes('halal')) {
    return {
      url: resolveSafeEmailActionUrl('/dashboard?page=my-amanah'),
      label: 'Open My Amanah',
    };
  }
  if (
    haystack.includes('qard hasan') ||
    haystack.includes('loan') ||
    haystack.includes('installment') ||
    haystack.includes('repayment')
  ) {
    return {
      url: resolveSafeEmailActionUrl('/dashboard?page=qard-hasan'),
      label: 'Open Qard Hasan',
    };
  }
  return {
    url: resolveSafeEmailActionUrl('/dashboard?page=transaction-history'),
    label: 'View Ledger',
  };
}

export async function deliverEmailDirect(options: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailAttachmentInput[];
  bypassAuthCooldown?: boolean;
}): Promise<EmailSendResult> {
  const recipients = (Array.isArray(options.to) ? options.to : [options.to])
    .map((e) => stripCrlf(e, 320))
    .filter((e) => Boolean(e) && e.includes('@') && !/[<>]/.test(e));

  if (recipients.length === 0) {
    return { sent: false, reason: 'NO_RECIPIENTS' };
  }

  const client = getTransporter();
  if (!client) {
    return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
  }

  if (
    !options.bypassAuthCooldown &&
    smtpAuthBlock &&
    smtpAuthBlock.signature === client.signature &&
    Date.now() < smtpAuthBlock.blockedUntilMs
  ) {
    return { sent: false, reason: smtpAuthBlock.reason };
  }

  const safeSubject = stripCrlf(options.subject, 260) || 'Amanah Cooperative Notification';
  const safeFrom = stripCrlf(client.from, 320);

  try {
    const info = await client.transporter.sendMail({
      from: safeFrom,
      to: recipients.join(', '),
      subject: safeSubject,
      text: options.text,
      html: options.html,
      attachments: options.attachments?.map((a) => ({
        filename: stripCrlf(a.filename, 140) || 'attachment',
        content: a.content,
        contentType: stripCrlf(a.contentType || 'application/octet-stream', 120),
      })),
    });
    smtpAuthBlock = null;
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    cachedTransporter = null;
    cachedConfigSignature = '';
    const msg = formatSmtpErrorMessage(err);
    const isAuthFailure = isSmtpAuthError(err) || isSmtpAuthError(msg);
    if (isAuthFailure) {
      const alreadyBlocked = Boolean(
        smtpAuthBlock &&
          smtpAuthBlock.signature === client.signature &&
          Date.now() < smtpAuthBlock.blockedUntilMs
      );
      smtpAuthBlock = {
        signature: client.signature,
        reason: msg,
        blockedUntilMs: Date.now() + SMTP_AUTH_COOLDOWN_MS,
      };
      if (!alreadyBlocked && !process.env.VITEST) {
        console.info('[EmailService] SMTP authentication paused for 10m:', msg);
      }
    } else if (!process.env.VITEST) {
      console.warn('[EmailService] SMTP delivery deferred to retry queue:', msg);
    }
    return { sent: false, reason: msg };
  }
}

async function persistFailedDispatch(
  recipients: string[],
  options: {
    subject: string;
    text: string;
    html?: string;
    attachments?: EmailAttachmentInput[];
    category?: EmailQueueCategory;
  },
  reason: string
): Promise<string | undefined> {
  if (recipients.length === 0) return undefined;
  if (process.env.VITEST) return undefined;
  try {
    let handler = registeredFailureHandler;
    if (!handler) {
      await import('./emailQueueService.ts');
      handler = registeredFailureHandler;
    }
    if (!handler) return undefined;
    const queued = await handler(
      {
        to: recipients,
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments,
        category: options.category || 'general',
      },
      reason
    );
    return queued.id;
  } catch (err) {
    console.warn('[EmailService] Failed to enqueue failed email for retry:', err);
    return undefined;
  }
}

export async function sendEmail(options: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  attachments?: EmailAttachmentInput[];
  category?: EmailQueueCategory;
  skipQueue?: boolean;
  bypassAuthCooldown?: boolean;
}): Promise<EmailSendResult> {
  const recipients = (Array.isArray(options.to) ? options.to : [options.to])
    .map((e) => e.trim())
    .filter(Boolean);

  const res = await deliverEmailDirect(options);
  if (!res.sent && recipients.length > 0 && !options.skipQueue) {
    const queuedId = await persistFailedDispatch(
      recipients,
      options,
      res.reason || 'SMTP delivery failed'
    );
    if (queuedId) {
      return { ...res, queuedId };
    }
  }
  return res;
}

export function buildTransactionSummaryEmailPayload(
  input: TransactionEmailSummaryInput,
  templateOverrides?: EmailTemplateCollection
): {
  subject: string;
  text: string;
  html: string;
} {
  const formattedTime = formatEmailTimestamp(input.timestampIso);
  const amountFormatted = formatMoneyText(input.amount, input.currency);
  const action = inferTransactionAction(input);
  const resolved = resolveEmailTemplate(
    'transactionSummary',
    templateOverrides || input.templateOverrides
  );
  const rendered = interpolateEmailTemplate(resolved, {
    recipientName: input.recipientName,
    fundName: input.fundName,
    eventTitle: input.eventTitle,
    transactionType: input.transactionType,
    referenceId: input.referenceId,
    amount: amountFormatted,
    statusLabel: input.statusLabel,
    summaryText: input.summaryText,
  });

  const subject =
    rendered.subject || `[Amanah] ${input.eventTitle} — ${amountFormatted} (${input.referenceId})`;
  const headerTop = rendered.headerColor;
  const headerBottom = darkenHexColor(headerTop);

  const detailLines = [
    `Type: ${input.transactionType}`,
    `Ref: ${input.referenceId}`,
    `Amount: ${amountFormatted}`,
    `Status: ${input.statusLabel}`,
    ...(input.details || []).map((d) => `${d.label}: ${d.value}`),
    `Time: ${formattedTime}`,
  ];

  const text = [
    rendered.greeting,
    '',
    rendered.introBody,
    '',
    ...detailLines.map((l) => `- ${l}`),
    '',
    `${action.label}: ${action.url}`,
    ...(rendered.footerNote ? ['', rendered.footerNote] : []),
  ].join('\n');

  const rowsHtml = [
    { label: 'Type', value: input.transactionType },
    { label: 'Ref', value: input.referenceId },
    { label: 'Amount', value: amountFormatted },
    { label: 'Status', value: input.statusLabel },
    ...(input.details || []),
    { label: 'Time', value: formattedTime },
  ]
    .map(
      (row) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:12px;">${escapeHtml(row.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:12px;font-weight:600;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(input.fundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">${escapeHtml(input.eventTitle)}</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">${escapeHtmlWithBreaks(rendered.greeting)}</p>
      <p style="margin:0 0 16px;">${escapeHtmlWithBreaks(rendered.introBody)}</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;background:#f8fafc;">
        ${rowsHtml}
      </table>
      ${renderEmailCtaHtml(action.url, action.label, headerTop)}
      ${
        rendered.footerNote
          ? `<p style="margin:16px 0 0;font-size:12px;color:#64748b;">${escapeHtmlWithBreaks(rendered.footerNote)}</p>`
          : ''
      }
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendTransactionSummaryEmail(
  input: TransactionEmailSummaryInput,
  templateOverrides?: EmailTemplateCollection
): Promise<EmailSendResult> {
  const payload = buildTransactionSummaryEmailPayload(input, templateOverrides);
  return sendEmail({
    to: input.to,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
    category: 'transaction',
  });
}

export function buildTempPasswordEmailPayload(options: {
  memberName: string;
  memberCode: string;
  tempPassword: string;
  adminName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const resolved = resolveEmailTemplate('tempPassword', options.templateOverrides);
  const rendered = interpolateEmailTemplate(resolved, {
    memberName: options.memberName,
    memberCode: options.memberCode,
    tempPassword: options.tempPassword,
    adminName: options.adminName,
    fundName: options.fundName,
  });

  const subject = rendered.subject || `[Amanah] Temporary Password Issued (${options.memberCode})`;
  const headerTop = rendered.headerColor;
  const headerBottom = darkenHexColor(headerTop);
  const loginUrl = resolveSafeEmailActionUrl('/login');

  const text = [
    rendered.greeting,
    '',
    rendered.introBody,
    '',
    `Member Code: ${options.memberCode}`,
    `Temporary Password: ${options.tempPassword}`,
    '',
    `Sign In: ${loginUrl}`,
    ...(rendered.footerNote ? ['', rendered.footerNote] : []),
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Temporary Password Issued</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">${escapeHtmlWithBreaks(rendered.greeting)}</p>
      <p style="margin:0 0 14px;">${escapeHtmlWithBreaks(rendered.introBody)}</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;">
        <div style="font-size:11px;color:#166534;text-transform:uppercase;letter-spacing:0.05em;">Temporary Password</div>
        <div style="font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;font-size:18px;font-weight:700;color:#064e3b;margin-top:4px;letter-spacing:0.05em;">${escapeHtml(options.tempPassword)}</div>
      </div>
      ${renderEmailCtaHtml(loginUrl, 'Sign In & Change Password', headerTop)}
      ${
        rendered.footerNote
          ? `<p style="margin:14px 0 0;font-size:12px;color:#64748b;">${escapeHtmlWithBreaks(rendered.footerNote)}</p>`
          : ''
      }
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendTempPasswordEmail(options: {
  to: string;
  memberName: string;
  memberCode: string;
  tempPassword: string;
  adminName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): Promise<EmailSendResult> {
  const payload = buildTempPasswordEmailPayload(options);
  return sendEmail({
    to: options.to,
    ...payload,
    category: 'password_reset',
    skipQueue: true,
  });
}

export function buildPasswordResetAdminAlertEmailPayload(options: {
  memberName: string;
  memberCode: string;
  memberEmail: string;
  reason?: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const resolved = resolveEmailTemplate('passwordResetAdminAlert', options.templateOverrides);
  const rendered = interpolateEmailTemplate(resolved, {
    memberName: options.memberName,
    memberCode: options.memberCode,
    memberEmail: options.memberEmail,
    reason: options.reason || '',
    fundName: options.fundName,
  });

  const subject =
    rendered.subject || `[Amanah] Manual Password Reset Request: ${options.memberName} (${options.memberCode})`;
  const headerTop = rendered.headerColor;
  const headerBottom = darkenHexColor(headerTop);
  const registryUrl = resolveSafeEmailActionUrl('/dashboard?page=member-registry');

  const text = [
    rendered.greeting,
    '',
    rendered.introBody,
    options.reason ? `Reason: ${options.reason}` : '',
    '',
    `Open Member Registry: ${registryUrl}`,
    rendered.footerNote ? `\n${rendered.footerNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:4px 0 0;font-size:17px;">Password Reset Request</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">${escapeHtmlWithBreaks(rendered.greeting)}</p>
      <p style="margin:0 0 12px;">${escapeHtmlWithBreaks(rendered.introBody)}</p>
      ${
        options.reason
          ? `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;font-size:13px;margin:0 0 12px;"><strong>Note:</strong> ${escapeHtml(options.reason)}</div>`
          : ''
      }
      ${renderEmailCtaHtml(registryUrl, 'Open Member Registry', headerTop)}
      ${
        rendered.footerNote
          ? `<p style="margin:14px 0 0;font-size:12px;color:#64748b;">${escapeHtmlWithBreaks(rendered.footerNote)}</p>`
          : ''
      }
    </div>
  </div>`;

  return { subject, text, html };
}

export function buildPasswordResetOtpEmailPayload(options: {
  memberName: string;
  memberCode: string;
  otp: string;
  expiresMinutes: number;
  fundName: string;
}): { subject: string; text: string; html: string } {
  const safeFundName = options.fundName || 'Amanah Cooperative Treasury';
  const subject = `[${safeFundName}] Password Reset OTP`;
  const headerTop = '#047857';
  const headerBottom = darkenHexColor(headerTop);
  const loginUrl = resolveSafeEmailActionUrl('/login');

  const text = [
    `As-Salamu Alaikum ${options.memberName},`,
    '',
    `Your one-time password reset OTP (${options.memberCode}): ${options.otp}`,
    `Expires in ${options.expiresMinutes} minutes (single use).`,
    '',
    `Reset Password: ${loginUrl}`,
    '',
    'Never share this OTP with anyone. Ignore this email if you did not request a reset.',
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla',sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(safeFundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Password Reset Code (OTP)</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">As-Salamu Alaikum ${escapeHtml(options.memberName)},</p>
      <p style="margin:0 0 14px;">Use this one-time code to reset the password for account <strong>${escapeHtml(options.memberCode)}</strong>.</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:14px 20px;text-align:center;">
        <div style="font-size:11px;color:#166534;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;">6-Digit OTP</div>
        <div style="font-family:'Manrope','Anek Bangla',monospace;font-variant-numeric:tabular-nums;font-size:28px;font-weight:800;color:#064e3b;margin-top:4px;letter-spacing:0.22em;">${escapeHtml(options.otp)}</div>
        <div style="font-size:12px;color:#15803d;margin-top:6px;">Expires in ${options.expiresMinutes} min &bull; Single use</div>
      </div>
      ${renderEmailCtaHtml(loginUrl, 'Go to Sign In & Reset', headerTop)}
      <p style="margin:14px 0 0;font-size:12px;color:#991b1b;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:9px 12px;"><strong>Security:</strong> Never share this OTP. Ignore if you did not request a reset.</p>
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendPasswordResetOtpEmail(options: {
  to: string;
  memberName: string;
  memberCode: string;
  otp: string;
  expiresMinutes: number;
  fundName: string;
}): Promise<EmailSendResult> {
  const payload = buildPasswordResetOtpEmailPayload(options);
  return sendEmail({
    to: options.to,
    ...payload,
    category: 'password_reset',
    skipQueue: true,
    bypassAuthCooldown: true,
  });
}

export function buildAdminDeleteMemberOtpEmailPayload(options: {
  adminName: string;
  targetName: string;
  targetMemberCode: string;
  targetEmail: string;
  otp: string;
  expiresMinutes: number;
  fundName: string;
}): { subject: string; text: string; html: string } {
  const safeFundName = stripCrlf(options.fundName || 'Amanah Cooperative Treasury');
  const safeOtp = stripCrlf(options.otp);
  const subject = `[${safeFundName}] Admin Verification OTP (Account Removal)`;
  const headerTop = '#b91c1c';
  const headerBottom = darkenHexColor(headerTop);
  const registryUrl = resolveSafeEmailActionUrl('/dashboard?page=member-registry');

  const text = [
    `As-Salamu Alaikum ${options.adminName},`,
    '',
    `OTP to permanently remove ${options.targetName}${options.targetMemberCode ? ` (${options.targetMemberCode})` : ''} <${options.targetEmail}>: ${safeOtp}`,
    `Expires in ${options.expiresMinutes} minutes (single use).`,
    '',
    `Member Registry: ${registryUrl}`,
    '',
    'Never share this OTP. If you did not request this removal, change your admin password immediately.',
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla',sans-serif;max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(safeFundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Account Removal OTP</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">As-Salamu Alaikum ${escapeHtml(options.adminName)},</p>
      <p style="margin:0 0 12px;">Confirm permanent removal of:</p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:13px;">
        <div style="font-weight:700;color:#0f172a;">${escapeHtml(options.targetName)}${options.targetMemberCode ? ` (${escapeHtml(options.targetMemberCode)})` : ''}</div>
        <div style="color:#475569;margin-top:2px;">${escapeHtml(options.targetEmail)}</div>
      </div>
      <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:14px 20px;text-align:center;">
        <div style="font-size:11px;color:#991b1b;text-transform:uppercase;letter-spacing:0.08em;font-weight:600;">6-Digit OTP</div>
        <div style="font-family:'Manrope','Anek Bangla',monospace;font-variant-numeric:tabular-nums;font-size:28px;font-weight:800;color:#7f1d1d;margin-top:4px;letter-spacing:0.22em;">${escapeHtml(safeOtp)}</div>
        <div style="font-size:12px;color:#b91c1c;margin-top:6px;">Expires in ${options.expiresMinutes} min &bull; Single use</div>
      </div>
      ${renderEmailCtaHtml(registryUrl, 'Open Member Registry', headerTop)}
      <p style="margin:14px 0 0;font-size:12px;color:#991b1b;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:9px 12px;"><strong>Security:</strong> Never share this OTP. If unrequested, secure your admin account now.</p>
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendAdminDeleteMemberOtpEmail(options: {
  to: string;
  adminName: string;
  targetName: string;
  targetMemberCode: string;
  targetEmail: string;
  otp: string;
  expiresMinutes: number;
  fundName: string;
}): Promise<EmailSendResult> {
  const payload = buildAdminDeleteMemberOtpEmailPayload(options);
  return sendEmail({
    to: options.to,
    ...payload,
    category: 'general',
    skipQueue: true,
    bypassAuthCooldown: true,
  });
}

export function buildMonthlyPdfSummaryEmailPayload(options: {
  recipientName: string;
  monthKey: string;
  fundName: string;
  currency: string;
  amanahHeight: number;
  currentBalance: number;
  monthlyCollected: number;
  activeLoanTotal: number;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const amanahHeightText = formatMoneyText(options.amanahHeight, options.currency);
  const currentBalanceText = formatMoneyText(options.currentBalance, options.currency);
  const activeLoanTotalText = formatMoneyText(options.activeLoanTotal, options.currency);
  const monthlyCollectedText = formatMoneyText(options.monthlyCollected, options.currency);

  const resolved = resolveEmailTemplate('monthlyPdfSummary', options.templateOverrides);
  const rendered = interpolateEmailTemplate(resolved, {
    recipientName: options.recipientName,
    monthKey: options.monthKey,
    fundName: options.fundName,
    currency: options.currency,
    amanahHeight: amanahHeightText,
    currentBalance: currentBalanceText,
    monthlyCollected: monthlyCollectedText,
    activeLoanTotal: activeLoanTotalText,
  });

  const subject = rendered.subject || `[Amanah] Monthly Fund Summary — ${options.monthKey}`;
  const headerTop = rendered.headerColor;
  const headerBottom = darkenHexColor(headerTop);
  const balanceSheetUrl = resolveSafeEmailActionUrl('/dashboard?page=balance-sheet');

  const text = [
    rendered.greeting,
    '',
    rendered.introBody,
    '',
    `- Total Raised (Amanah Height): ${amanahHeightText}`,
    `- Available Balance: ${currentBalanceText}`,
    `- Active Qard Hasan: ${activeLoanTotalText}`,
    `- Collected (${options.monthKey}): ${monthlyCollectedText}`,
    '',
    `View Balance Sheet: ${balanceSheetUrl}`,
    ...(rendered.footerNote ? ['', rendered.footerNote] : []),
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Monthly Fund Summary · ${escapeHtml(options.monthKey)}</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">${escapeHtmlWithBreaks(rendered.greeting)}</p>
      <p style="margin:0 0 14px;">${escapeHtmlWithBreaks(rendered.introBody)}</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;background:#f8fafc;">
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Total Raised (Amanah Height)</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:700;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;">${escapeHtml(amanahHeightText)}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Available Balance</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:700;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;">${escapeHtml(currentBalanceText)}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Active Qard Hasan</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:700;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;">${escapeHtml(activeLoanTotalText)}</td></tr>
        <tr><td style="padding:8px 12px;font-size:12px;color:#475569;">Collected (${escapeHtml(options.monthKey)})</td><td style="padding:8px 12px;font-size:12px;font-weight:700;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;">${escapeHtml(monthlyCollectedText)}</td></tr>
      </table>
      ${renderEmailCtaHtml(balanceSheetUrl, 'View Balance Sheet', headerTop)}
      ${
        rendered.footerNote
          ? `<p style="margin:14px 0 0;font-size:12px;color:#64748b;">${escapeHtmlWithBreaks(rendered.footerNote)}</p>`
          : ''
      }
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendMonthlyPdfSummaryEmail(options: {
  recipients: Array<{ email: string; name: string }>;
  monthKey: string;
  fundName: string;
  currency: string;
  amanahHeight: number;
  currentBalance: number;
  monthlyCollected: number;
  activeLoanTotal: number;
  pdfBuffer: Buffer;
  templateOverrides?: EmailTemplateCollection;
}): Promise<{
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  errors: string[];
}> {
  if (options.recipients.length === 0) {
    return { totalRecipients: 0, sentCount: 0, failedCount: 0, errors: [] };
  }

  const filename = buildSemanticDownloadFileName({
    category: 'monthly-summary',
    dateStamp: options.monthKey,
    ext: 'pdf',
  });

  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (let idx = 0; idx < options.recipients.length; idx += 1) {
    const recipient = options.recipients[idx];
    const payload = buildMonthlyPdfSummaryEmailPayload({
      recipientName: recipient.name,
      monthKey: options.monthKey,
      fundName: options.fundName,
      currency: options.currency,
      amanahHeight: options.amanahHeight,
      currentBalance: options.currentBalance,
      monthlyCollected: options.monthlyCollected,
      activeLoanTotal: options.activeLoanTotal,
      templateOverrides: options.templateOverrides,
    });

    const attachments: EmailAttachmentInput[] = [
      {
        filename,
        content: options.pdfBuffer,
        contentType: 'application/pdf',
      },
    ];

    const res = await sendEmail({
      to: recipient.email,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      attachments,
      category: 'monthly_pdf',
    });

    if (res.sent) {
      sentCount += 1;
    } else {
      failedCount += 1;
      if (res.reason && !errors.includes(res.reason)) {
        errors.push(res.reason);
      }
      const fatalSmtpError = isFatalSmtpError(res.reason);
      if (fatalSmtpError) {
        // Persist any remaining recipients into the retry queue without hanging on broken SMTP
        for (let j = idx + 1; j < options.recipients.length; j += 1) {
          const remaining = options.recipients[j];
          const remainingPayload = buildMonthlyPdfSummaryEmailPayload({
            recipientName: remaining.name,
            monthKey: options.monthKey,
            fundName: options.fundName,
            currency: options.currency,
            amanahHeight: options.amanahHeight,
            currentBalance: options.currentBalance,
            monthlyCollected: options.monthlyCollected,
            activeLoanTotal: options.activeLoanTotal,
            templateOverrides: options.templateOverrides,
          });
          await persistFailedDispatch(
            [remaining.email.trim()].filter(Boolean),
            {
              subject: remainingPayload.subject,
              text: remainingPayload.text,
              html: remainingPayload.html,
              attachments,
              category: 'monthly_pdf',
            },
            res.reason || 'SMTP delivery failed'
          );
        }
        failedCount = options.recipients.length - sentCount;
        break;
      }
    }
  }

  return {
    totalRecipients: options.recipients.length,
    sentCount,
    failedCount,
    errors,
  };
}

export function buildRegistrationPendingAdminEmailPayload(options: {
  applicantName: string;
  applicantCode: string;
  applicantEmail: string;
  mobile: string;
  referenceMemberName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const resolved = resolveEmailTemplate('registrationPendingAdmin', options.templateOverrides);
  const rendered = interpolateEmailTemplate(resolved, {
    applicantName: options.applicantName,
    applicantCode: options.applicantCode,
    applicantEmail: options.applicantEmail,
    mobile: options.mobile,
    referenceMemberName: options.referenceMemberName,
    fundName: options.fundName,
  });

  const subject =
    rendered.subject ||
    `[Amanah] New Signup Request: ${options.applicantName} (${options.applicantCode})`;
  const headerTop = rendered.headerColor;
  const headerBottom = darkenHexColor(headerTop);
  const registryUrl = resolveSafeEmailActionUrl('/dashboard?page=member-registry');

  const text = [
    rendered.greeting,
    '',
    rendered.introBody,
    '',
    `- Applicant: ${options.applicantName} (${options.applicantCode})`,
    `- Email: ${options.applicantEmail}`,
    `- Mobile: ${options.mobile}`,
    `- Reference: ${options.referenceMemberName}`,
    '',
    `Review Pending Signups: ${registryUrl}`,
    ...(rendered.footerNote ? ['', rendered.footerNote] : []),
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:4px 0 0;font-size:17px;">New Signup Pending Approval</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">${escapeHtmlWithBreaks(rendered.greeting)}</p>
      <p style="margin:0 0 14px;">${escapeHtmlWithBreaks(rendered.introBody)}</p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;background:#f8fafc;">
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Email</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:600;text-align:right;">${escapeHtml(options.applicantEmail)}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Mobile</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:600;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;">${escapeHtml(options.mobile)}</td></tr>
        <tr><td style="padding:8px 12px;font-size:12px;color:#475569;">Reference</td><td style="padding:8px 12px;font-size:12px;font-weight:600;text-align:right;">${escapeHtml(options.referenceMemberName)}</td></tr>
      </table>
      ${renderEmailCtaHtml(registryUrl, 'Review Pending Signups', headerTop)}
      ${
        rendered.footerNote
          ? `<p style="margin:14px 0 0;font-size:12px;color:#64748b;">${escapeHtmlWithBreaks(rendered.footerNote)}</p>`
          : ''
      }
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendRegistrationPendingAdminEmail(options: {
  adminEmails: string[];
  applicantName: string;
  applicantCode: string;
  applicantEmail: string;
  mobile: string;
  referenceMemberName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): Promise<EmailSendResult> {
  if (options.adminEmails.length === 0) {
    return { sent: false, reason: 'NO_ADMIN_EMAILS' };
  }
  const payload = buildRegistrationPendingAdminEmailPayload(options);
  return sendEmail({ to: options.adminEmails, ...payload, category: 'registration' });
}

export function buildRegistrationApprovedEmailPayload(options: {
  memberName: string;
  memberCode: string;
  adminName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const resolved = resolveEmailTemplate('registrationApproved', options.templateOverrides);
  const rendered = interpolateEmailTemplate(resolved, {
    memberName: options.memberName,
    memberCode: options.memberCode,
    adminName: options.adminName,
    fundName: options.fundName,
  });

  const subject = rendered.subject || `[Amanah] Membership Approved — ${options.memberCode}`;
  const headerTop = rendered.headerColor;
  const headerBottom = darkenHexColor(headerTop);
  const loginUrl = resolveSafeEmailActionUrl('/login');

  const text = [
    rendered.greeting,
    '',
    rendered.introBody,
    `Member ID: ${options.memberCode}`,
    '',
    `Sign In: ${loginUrl}`,
    ...(rendered.footerNote ? ['', rendered.footerNote] : []),
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Membership Approved</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">${escapeHtmlWithBreaks(rendered.greeting)}</p>
      <p style="margin:0 0 14px;">${escapeHtmlWithBreaks(rendered.introBody)}</p>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;">
        <div style="font-size:11px;color:#166534;text-transform:uppercase;letter-spacing:0.05em;">Member ID</div>
        <div style="font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;font-size:18px;font-weight:700;color:#064e3b;margin-top:4px;">${escapeHtml(options.memberCode)}</div>
      </div>
      ${renderEmailCtaHtml(loginUrl, 'Sign In to Portal', headerTop)}
      ${
        rendered.footerNote
          ? `<p style="margin:14px 0 0;font-size:12px;color:#64748b;">${escapeHtmlWithBreaks(rendered.footerNote)}</p>`
          : ''
      }
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendRegistrationApprovedEmail(options: {
  to: string;
  memberName: string;
  memberCode: string;
  adminName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): Promise<EmailSendResult> {
  const payload = buildRegistrationApprovedEmailPayload(options);
  return sendEmail({ to: options.to, ...payload, category: 'registration' });
}

export function buildMemberActivationCodesEmailPayload(options: {
  memberName: string;
  memberCode: string;
  otp: string;
  adminName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const resolved = resolveEmailTemplate('registrationApproved', options.templateOverrides);
  const headerTop = resolved.headerColor || '#059669';
  const headerBottom = darkenHexColor(headerTop);
  const subject = `[Amanah] Activation Codes — Member ID (${options.memberCode})`;
  const loginUrl = resolveSafeEmailActionUrl('/login');

  const text = [
    `As-Salamu Alaikum ${options.memberName},`,
    '',
    `Approved by ${options.adminName} for ${options.fundName}. Sign in and enter both codes below to activate your account:`,
    `- Member ID: ${options.memberCode}`,
    `- Activation OTP: ${options.otp}`,
    '',
    `Sign In & Activate: ${loginUrl}`,
    '',
    'Keep these codes confidential. This OTP is single-use for your account.',
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Activation Required</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">As-Salamu Alaikum ${escapeHtml(options.memberName)},</p>
      <p style="margin:0 0 14px;">
        Approved by <strong>${escapeHtml(options.adminName)}</strong>. Sign in and enter both codes below to confirm your agreement and activate your account.
      </p>
      <table style="width:100%;border-collapse:separate;border-spacing:0 8px;">
        <tr>
          <td style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;">
            <div style="font-size:11px;color:#166534;text-transform:uppercase;letter-spacing:0.05em;">Member ID</div>
            <div style="font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;font-size:20px;font-weight:700;color:#064e3b;margin-top:4px;letter-spacing:0.04em;">${escapeHtml(options.memberCode)}</div>
          </td>
        </tr>
        <tr>
          <td style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:12px 16px;">
            <div style="font-size:11px;color:#1e40af;text-transform:uppercase;letter-spacing:0.05em;">6-Digit Activation OTP</div>
            <div style="font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;font-size:24px;font-weight:700;color:#1e3a8a;margin-top:4px;letter-spacing:0.22em;">${escapeHtml(options.otp)}</div>
          </td>
        </tr>
      </table>
      ${renderEmailCtaHtml(loginUrl, 'Sign In & Activate Account', headerTop)}
      <p style="margin:14px 0 0;font-size:12px;color:#64748b;">Keep these codes confidential. This OTP is single-use for your account.</p>
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendMemberActivationCodesEmail(options: {
  to: string;
  memberName: string;
  memberCode: string;
  otp: string;
  adminName: string;
  fundName: string;
  templateOverrides?: EmailTemplateCollection;
}): Promise<EmailSendResult> {
  const payload = buildMemberActivationCodesEmailPayload(options);
  return sendEmail({ to: options.to, ...payload, category: 'registration' });
}

export function buildMembershipActivatedConfirmationEmailPayload(options: {
  memberName: string;
  memberCode: string;
  adminName: string;
  fundName: string;
  activatedAtIso: string;
  templateOverrides?: EmailTemplateCollection;
}): { subject: string; text: string; html: string } {
  const resolved = resolveEmailTemplate('registrationApproved', options.templateOverrides);
  const headerTop = resolved.headerColor || '#059669';
  const headerBottom = darkenHexColor(headerTop);
  const activatedAtText = formatEmailTimestamp(options.activatedAtIso);
  const dashboardUrl = resolveSafeEmailActionUrl('/dashboard?page=fund-overview');

  const subject = `[Amanah] Account Activated — Welcome (${options.memberCode})`;

  const text = [
    `As-Salamu Alaikum ${options.memberName},`,
    '',
    `Your account (${options.memberCode}) for ${options.fundName} is now active and verified.`,
    `- Status: Active Member`,
    `- Agreement: Confirmed via OTP`,
    `- Activated: ${activatedAtText}`,
    '',
    `Open Dashboard: ${dashboardUrl}`,
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,${headerTop},${headerBottom});padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(options.fundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Account Activated — Welcome</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">As-Salamu Alaikum ${escapeHtml(options.memberName)},</p>
      <p style="margin:0 0 14px;">
        Your Member ID and activation OTP are verified. Your <strong>${escapeHtml(options.fundName)}</strong> account is now active.
      </p>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;background:#f8fafc;">
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Member ID</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;font-weight:700;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;color:#065f46;">${escapeHtml(options.memberCode)}</td></tr>
        <tr><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">Status</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:600;text-align:right;color:#059669;">Active &amp; Verified</td></tr>
        <tr><td style="padding:8px 12px;font-size:12px;color:#475569;">Activated</td><td style="padding:8px 12px;font-size:12px;font-weight:600;text-align:right;font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;color:#0f172a;">${escapeHtml(activatedAtText)}</td></tr>
      </table>
      ${renderEmailCtaHtml(dashboardUrl, 'Open Dashboard', headerTop)}
      <p style="margin:14px 0 0;font-size:12px;color:#64748b;">Visit the dashboard anytime for savings, Qard Hasan, and cooperative updates.</p>
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendMembershipActivatedConfirmationEmail(options: {
  to: string;
  memberName: string;
  memberCode: string;
  adminName: string;
  fundName: string;
  activatedAtIso: string;
  templateOverrides?: EmailTemplateCollection;
}): Promise<EmailSendResult> {
  const payload = buildMembershipActivatedConfirmationEmailPayload(options);
  return sendEmail({ to: options.to, ...payload, category: 'registration' });
}

export function buildEmailTemplatePreview(options: {
  key: EmailTemplateKey;
  templateOverrides?: EmailTemplateCollection;
  fundName?: string;
  currency?: string;
}): { subject: string; text: string; html: string } {
  const fundName = options.fundName?.trim() || 'Amanah Cooperative Treasury';
  const currency = options.currency?.trim() || 'BDT';
  const sample = buildSampleTemplateVars(options.key, fundName, currency);

  switch (options.key) {
    case 'transactionSummary':
      return buildTransactionSummaryEmailPayload(
        {
          to: 'preview@amanahcoop.org',
          recipientName: sample.recipientName,
          fundName,
          currency,
          eventTitle: sample.eventTitle,
          transactionType: sample.transactionType,
          referenceId: sample.referenceId,
          amount: 3000,
          statusLabel: sample.statusLabel,
          summaryText: sample.summaryText,
          details: [{ label: 'Billing Month', value: '2026-11' }],
          timestampIso: new Date().toISOString(),
        },
        options.templateOverrides
      );
    case 'registrationApproved':
      return buildRegistrationApprovedEmailPayload({
        memberName: sample.memberName,
        memberCode: sample.memberCode,
        adminName: sample.adminName,
        fundName,
        templateOverrides: options.templateOverrides,
      });
    case 'registrationPendingAdmin':
      return buildRegistrationPendingAdminEmailPayload({
        applicantName: sample.applicantName,
        applicantCode: sample.applicantCode,
        applicantEmail: sample.applicantEmail,
        mobile: sample.mobile,
        referenceMemberName: sample.referenceMemberName,
        fundName,
        templateOverrides: options.templateOverrides,
      });
    case 'tempPassword':
      return buildTempPasswordEmailPayload({
        memberName: sample.memberName,
        memberCode: sample.memberCode,
        tempPassword: sample.tempPassword,
        adminName: sample.adminName,
        fundName,
        templateOverrides: options.templateOverrides,
      });
    case 'passwordResetAdminAlert':
      return buildPasswordResetAdminAlertEmailPayload({
        memberName: sample.memberName,
        memberCode: sample.memberCode,
        memberEmail: sample.memberEmail,
        reason: sample.reason,
        fundName,
        templateOverrides: options.templateOverrides,
      });
    case 'monthlyPdfSummary':
      return buildMonthlyPdfSummaryEmailPayload({
        recipientName: sample.recipientName,
        monthKey: sample.monthKey,
        fundName,
        currency,
        amanahHeight: 485000,
        currentBalance: 390000,
        monthlyCollected: 65000,
        activeLoanTotal: 95000,
        templateOverrides: options.templateOverrides,
      });
  }
}

export function buildMemberCodeUpdatedEmailPayload(options: {
  memberName: string;
  previousMemberCode: string;
  newMemberCode: string;
  adminName: string;
  fundName: string;
}): { subject: string; text: string; html: string } {
  const safeFundName = options.fundName.trim() || 'Amanah Cooperative Treasury';
  const subject = `[Amanah] Member ID Updated: ${options.previousMemberCode} → ${options.newMemberCode}`;
  const profileUrl = resolveSafeEmailActionUrl('/dashboard?page=my-profile');

  const text = [
    `As-Salamu Alaikum ${options.memberName},`,
    '',
    `Admin ${options.adminName} updated your Member ID in ${safeFundName}:`,
    `- Previous: ${options.previousMemberCode}`,
    `- New: ${options.newMemberCode}`,
    '',
    `Use ${options.newMemberCode} going forward.`,
    `View Profile: ${profileUrl}`,
  ].join('\n');

  const html = `
  <div style="font-family:'Manrope','Anek Bangla';max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#059669,#065f46);padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.06em;text-transform:uppercase;opacity:0.9;">${escapeHtml(safeFundName)}</div>
      <h2 style="margin:6px 0 0;font-size:17px;font-weight:700;">Member ID Updated</h2>
    </div>
    <div style="padding:20px 24px;color:#334155;font-size:14px;line-height:1.6;">
      <p style="margin:0 0 10px;font-weight:600;color:#0f172a;">As-Salamu Alaikum ${escapeHtml(options.memberName)},</p>
      <p style="margin:0 0 14px;">Admin <strong>${escapeHtml(options.adminName)}</strong> updated your Member ID:</p>
      <table style="width:100%;border-collapse:separate;border-spacing:0 8px;">
        <tr>
          <td style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 16px;">
            <div style="font-size:11px;color:#475569;text-transform:uppercase;letter-spacing:0.05em;">Previous ID</div>
            <div style="font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;font-size:16px;font-weight:600;color:#475569;margin-top:4px;text-decoration:line-through;">${escapeHtml(options.previousMemberCode)}</div>
          </td>
        </tr>
        <tr>
          <td style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px 16px;">
            <div style="font-size:11px;color:#166534;text-transform:uppercase;letter-spacing:0.05em;">New Member ID</div>
            <div style="font-family:'Manrope','Anek Bangla';font-variant-numeric:tabular-nums;font-size:20px;font-weight:700;color:#064e3b;margin-top:4px;letter-spacing:0.04em;">${escapeHtml(options.newMemberCode)}</div>
          </td>
        </tr>
      </table>
      ${renderEmailCtaHtml(profileUrl, 'Open My Profile', '#059669')}
    </div>
  </div>`;

  return { subject, text, html };
}

export async function sendMemberCodeUpdatedEmail(options: {
  to: string;
  memberName: string;
  previousMemberCode: string;
  newMemberCode: string;
  adminName: string;
  fundName: string;
}): Promise<EmailSendResult> {
  const payload = buildMemberCodeUpdatedEmailPayload(options);
  return sendEmail({ to: options.to, ...payload, category: 'general' });
}

