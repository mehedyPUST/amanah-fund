import {
  ArrowLeftRight,
  Bell,
  BellRing,
  CalendarClock,
  HandCoins,
  UserCheck,
  Vote,
  Wallet,
} from 'lucide-react';
import type {
  CoopMeeting,
  DashboardSectionId,
  NotificationPreferences,
  NotificationType,
  PublicUser,
} from '../../../types/cooperative.ts';
import {
  type WorkspaceSessionInfo,
} from '../../../utils/googleWorkspace.ts';
import type {
  CommitteeDeskTab,
} from '../../governance/CommitteeDeskView.tsx';

export function formatCompactNotifTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay =
    d.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' }) ===
    now.toLocaleDateString('en-CA', { timeZone: 'Asia/Dhaka' });
  if (sameDay) {
    return d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Dhaka',
    });
  }
  const sameYear =
    d.toLocaleDateString('en-CA', { year: 'numeric', timeZone: 'Asia/Dhaka' }) ===
    now.toLocaleDateString('en-CA', { year: 'numeric', timeZone: 'Asia/Dhaka' });
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'Asia/Dhaka',
  });
}

export interface NotificationsViewProps {
  user: PublicUser;
  isCommitteeStaff?: boolean;
  isAccountsMember?: boolean;
  isShuraMember?: boolean;
  isBankHolderMember?: boolean;
  isSmsReceiver?: boolean;
  workspace: WorkspaceSessionInfo;
  meetings?: CoopMeeting[];
  connectingGoogle: boolean;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onNavigate?: (section: DashboardSectionId) => void;
  onOpenManagerDeskTab?: (tab: CommitteeDeskTab) => void;
  onRefresh: () => Promise<void>;
}

export const TYPE_LABELS: Record<NotificationType, string> = {
  signup_pending_admin: 'Signup Approval Request',
  signup_activation_issued: 'Activation Codes Issued',
  signup_approved: 'Account Approved',
  contribution_placed_manager: 'Savings Placed',
  contribution_accepted: 'Savings Accepted',
  contribution_rejected: 'Savings Correction Needed',
  loan_vote_requested: 'Qard Hasan Vote Open',
  loan_shura_review_requested: 'Shura Verification Needed',
  loan_shura_declined: 'Shura Committee Returned Application',
  loan_shura_all_signed: 'All 5 Shura Signatures Verified',
  loan_accounts_handover: 'Forwarded to Accounts Committee',
  loan_accounts_decision_needed: 'Accounts Committee Decision Needed',
  loan_deferred_next_month: 'Qard Hasan Deferred to Next Month',
  loan_disbursed_active: 'Qard Hasan Disbursed & Active',
  loan_approved_confirmation: 'Qard Hasan Approved',
  loan_rejected_notice: 'Qard Hasan Declined',
  loan_repayment_notice: 'Qard Hasan Installment Notice',
  loan_repayment_rejected: 'Installment Correction Needed',
  p2p_payment_assigned: 'Accounts Committee P2P Payment Directive',
  p2p_assignment_reassignment_needed: 'P2P Reassignment Required',
  p2p_assignment_payment_details: 'P2P Payment Details Submitted',
  p2p_transfer_ack_requested: 'P2P Receipt Confirmation Requested',
  p2p_transfer_acknowledged: 'P2P Transfer Confirmed',
  p2p_transfer_disputed: 'P2P Transfer Disputed',
  monthly_contribution_reminder: 'Monthly Savings Reminder',
  monthly_payment_order_issued: 'Monthly Payment Order Issued',
  profit_distribution_notice: 'Halal Profit Distribution',
  meeting_scheduled: 'Cooperative Meeting Notice',
  decision_vote_requested: 'Decision Poll Open',
  profile_update_requested: 'Profile Update Request',
  profile_update_reviewed: 'Profile Update Decision',
  member_code_updated: 'Member Account ID Updated',
  cooperative_notice: 'Cooperative Notice',
};

export type CategoryFilter = 'all' | 'contributions' | 'loans' | 'meetings' | 'voting' | 'community_profile';
export type StatusFilter = 'all' | 'unread' | 'queued' | 'sent';

export function getNotificationCategory(type: NotificationType): Exclude<CategoryFilter, 'all'> {
  if (
    type === 'contribution_placed_manager' ||
    type === 'contribution_accepted' ||
    type === 'contribution_rejected' ||
    type === 'monthly_contribution_reminder' ||
    type === 'monthly_payment_order_issued'
  ) {
    return 'contributions';
  }
  if (type === 'loan_vote_requested' || type === 'decision_vote_requested') {
    return 'voting';
  }
  if (type === 'meeting_scheduled') {
    return 'meetings';
  }
  if (
    type === 'loan_shura_review_requested' ||
    type === 'loan_shura_declined' ||
    type === 'loan_shura_all_signed' ||
    type === 'loan_accounts_handover' ||
    type === 'loan_accounts_decision_needed' ||
    type === 'loan_deferred_next_month' ||
    type === 'loan_disbursed_active' ||
    type === 'loan_approved_confirmation' ||
    type === 'loan_rejected_notice' ||
    type === 'loan_repayment_notice' ||
    type === 'loan_repayment_rejected' ||
    type === 'p2p_payment_assigned' ||
    type === 'p2p_assignment_reassignment_needed' ||
    type === 'p2p_assignment_payment_details' ||
    type === 'p2p_transfer_ack_requested' ||
    type === 'p2p_transfer_acknowledged' ||
    type === 'p2p_transfer_disputed'
  ) {
    return 'loans';
  }
  return 'community_profile';
}

export function getCategoryVisual(type: NotificationType, isUnread: boolean, isPriorityAlert: boolean) {
  if (isUnread && isPriorityAlert) {
    return {
      Icon: type === 'meeting_scheduled' ? CalendarClock : BellRing,
      tileClass:
        'bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 border-red-200/80 dark:border-red-900/70',
      labelClass: 'text-red-600 dark:text-red-400',
    };
  }
  if (type.startsWith('p2p_')) {
    return {
      Icon: ArrowLeftRight,
      tileClass:
        'bg-sky-50 dark:bg-sky-950/45 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-900/60',
      labelClass: 'text-sky-700 dark:text-sky-400',
    };
  }
  const cat = getNotificationCategory(type);
  switch (cat) {
    case 'contributions':
      return {
        Icon: Wallet,
        tileClass:
          'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-900/60',
        labelClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'loans':
      return {
        Icon: HandCoins,
        tileClass:
          'bg-teal-50 dark:bg-teal-950/45 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-900/60',
        labelClass: 'text-teal-700 dark:text-teal-400',
      };
    case 'voting':
      return {
        Icon: Vote,
        tileClass:
          'bg-amber-50 dark:bg-amber-950/45 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-900/60',
        labelClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'meetings':
      return {
        Icon: CalendarClock,
        tileClass:
          'bg-teal-50 dark:bg-teal-950/45 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-900/60',
        labelClass: 'text-teal-700 dark:text-teal-400',
      };
    default:
      return {
        Icon:
          type === 'signup_pending_admin' ||
          type === 'signup_approved' ||
          type === 'profile_update_requested' ||
          type === 'profile_update_reviewed'
            ? UserCheck
            : Bell,
        tileClass:
          'bg-slate-100 dark:bg-slate-800/75 text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/70',
        labelClass: 'text-slate-600 dark:text-slate-400',
      };
  }
}

export const DEFAULT_PREFS: NotificationPreferences = {
  inAppAlerts: true,
  soundEnabled: false,
  emailBallots: true,
  emailRepayments: true,
  pushAlerts: true,
};

