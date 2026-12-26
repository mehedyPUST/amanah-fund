import {
  type AuditLogEntry,
  EmailNotification,
  NotificationType,
  PublicUser,
} from '../../types/cooperative.ts';



import {
  computeSha256Hash,
  encryptSensitiveObject,
} from '../crypto.ts';
import {
  isMeetingOrNoticeBoardNotification,
} from '../../utils/notificationAlerts.ts';







import {
  type DatabaseState,
} from '../database.ts';
import {
  getEffectiveMemberCommitteeAccess,
} from '../loanWorkflowService.ts';
import {
  normalizeIslamicGreeting,
} from '../../utils/greeting.ts';

export function queueEmailNotification(
  state: DatabaseState,
  params: {
    type: NotificationType;
    recipientEmail: string;
    recipientName: string;
    recipientUserId?: string;
    subject: string;
    body: string;
    relatedId?: string;
  }
): EmailNotification {
  const notif: EmailNotification = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: params.type,
    recipientEmail: params.recipientEmail,
    recipientName: params.recipientName,
    recipientUserId: params.recipientUserId,
    subject: params.subject,
    body: normalizeIslamicGreeting(params.body, { ensurePrefix: true }),
    deliveryChannel: 'in_app_outbox',
    deliveryStatus: 'queued',
    relatedId: params.relatedId,
    createdAt: new Date().toISOString(),
    readByRecipient: false,
  };
  state.emailNotifications.unshift(notif);
  return notif;
}

const ADMIN_OUTBOX_BROADCAST_TYPES = new Set<NotificationType>([
  'meeting_scheduled',
  'cooperative_notice',
  'decision_vote_requested',
  'loan_vote_requested',
  'monthly_contribution_reminder',
  'profit_distribution_notice',
  'signup_pending_admin',
  'profile_update_requested',
  'contribution_placed_manager',
  'loan_repayment_notice',
]);

export function filterNotificationsForViewer(
  state: DatabaseState,
  viewer: Pick<
    PublicUser,
    'id' | 'email' | 'role' | 'activeSessionRole' | 'sessionRoleLocked'
  >
): EmailNotification[] {
  const viewerEmail = (viewer.email || '').trim().toLowerCase();
  const isAdmin = viewer.role === 'admin';
  const access = getEffectiveMemberCommitteeAccess(state, viewer);
  const isGovernanceStaff = isAdmin || access.isAccountsMember || access.isShuraMember;

  return (state.emailNotifications || []).filter((n) => {
    const isDirectRecipient =
      n.recipientUserId === viewer.id ||
      (Boolean(n.recipientEmail) &&
        Boolean(viewerEmail) &&
        n.recipientEmail.trim().toLowerCase() === viewerEmail);
    if (isDirectRecipient) {
      return true;
    }

    const isUnaddressed = !n.recipientUserId && !n.recipientEmail;
    if (isGovernanceStaff && isUnaddressed) {
      return true;
    }

    if (isAdmin && ADMIN_OUTBOX_BROADCAST_TYPES.has(n.type)) {
      if (n.type === 'cooperative_notice' && !isMeetingOrNoticeBoardNotification(n)) {
        return false;
      }
      return true;
    }

    return false;
  });
}

export function appendAuditLog(
  state: DatabaseState,
  params: {
    actor: PublicUser;
    action: string;
    resourceType: AuditLogEntry['resourceType'];
    resourceId: string;
    summary: string;
    payload: Record<string, unknown>;
  }
): void {
  const prevHash =
    state.auditLogs.length > 0
      ? state.auditLogs[0].entryHash
      : '0000000000000000000000000000000000000000000000000000000000000000';

  const timestamp = new Date().toISOString();
  const id = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const encryptedPayload = encryptSensitiveObject(params.payload);
  const entryHash = computeSha256Hash({
    id,
    timestamp,
    actorId: params.actor.id,
    action: params.action,
    resourceId: params.resourceId,
    prevHash,
    payload: params.payload,
  });

  state.auditLogs.unshift({
    id,
    timestamp,
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.role,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    summary: params.summary,
    encryptedPayload,
    prevHash,
    entryHash,
  });
}

