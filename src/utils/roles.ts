import type { CooperativeRole, UserRole } from '../types/coop.ts';

export const ALL_USER_ROLES: readonly UserRole[] = ['admin', 'member'] as const;

export const ALL_COOPERATIVE_ROLES: readonly CooperativeRole[] = [
  'admin',
  'shura',
  'accounts',
  'bank_holder',
  'member',
] as const;

const ROLE_PRIORITY: Record<UserRole, number> = {
  admin: 0,
  member: 1,
};

const COOP_ROLE_PRIORITY: Record<CooperativeRole, number> = {
  admin: 0,
  shura: 1,
  accounts: 2,
  bank_holder: 3,
  member: 4,
};

export function isUserRole(value: unknown): value is UserRole {
  return value === 'admin' || value === 'member';
}

export function isCooperativeRole(value: unknown): value is CooperativeRole {
  return (
    value === 'admin' ||
    value === 'shura' ||
    value === 'accounts' ||
    value === 'bank_holder' ||
    value === 'member'
  );
}

export function toBaseUserRole(role: CooperativeRole): UserRole {
  return role === 'admin' ? 'admin' : 'member';
}

function coerceLegacyRole(value: unknown): UserRole | null {
  if (isUserRole(value)) return value;
  if (value === 'manager') return 'member';
  if (value === 'shura' || value === 'accounts' || value === 'bank_holder') return 'member';
  return null;
}

export function coerceLegacyCooperativeRole(value: unknown): CooperativeRole | null {
  if (isCooperativeRole(value)) return value;
  if (value === 'manager') return 'accounts';
  return null;
}

export function sanitizeRoleArray(rawRoles: unknown): UserRole[] {
  if (!Array.isArray(rawRoles)) return [];
  const seen = new Set<UserRole>();
  for (const item of rawRoles) {
    const coerced = coerceLegacyRole(item);
    if (coerced) {
      seen.add(coerced);
    }
  }
  return Array.from(seen).sort((a, b) => ROLE_PRIORITY[a] - ROLE_PRIORITY[b]);
}

/**
 * Normalizes a user's assigned roles list while staying backward-compatible
 * with legacy single-role records (including retired `manager` values mapped to `member`).
 */
export function normalizeUserRoles(
  primaryRole: unknown,
  roles?: unknown
): UserRole[] {
  const seen = new Set<UserRole>(sanitizeRoleArray(roles));
  const coercedPrimary = coerceLegacyRole(primaryRole);
  if (coercedPrimary) {
    seen.add(coercedPrimary);
  }
  if (seen.size === 0) {
    return ['member'];
  }
  return Array.from(seen).sort((a, b) => ROLE_PRIORITY[a] - ROLE_PRIORITY[b]);
}

/**
 * Resolves the effective session role against the user's granted DB roles.
 * Never allows escalating to a role not present in the user's granted roles.
 */
export function resolveEffectiveSessionRole(
  grantedRoles: readonly UserRole[],
  requestedActiveRole?: unknown,
  fallbackPrimaryRole?: unknown
): UserRole {
  const normalizedGranted = normalizeUserRoles(fallbackPrimaryRole, grantedRoles);
  const coercedRequested = coerceLegacyRole(requestedActiveRole);
  if (coercedRequested && normalizedGranted.includes(coercedRequested)) {
    return coercedRequested;
  }
  const coercedFallback = coerceLegacyRole(fallbackPrimaryRole);
  if (coercedFallback && normalizedGranted.includes(coercedFallback)) {
    return coercedFallback;
  }
  return normalizedGranted[0] || 'member';
}

export function sanitizeCooperativeRoleArray(rawRoles: unknown): CooperativeRole[] {
  if (!Array.isArray(rawRoles)) return [];
  const seen = new Set<CooperativeRole>();
  for (const item of rawRoles) {
    const coerced = coerceLegacyCooperativeRole(item);
    if (coerced) {
      seen.add(coerced);
    }
  }
  return Array.from(seen).sort((a, b) => COOP_ROLE_PRIORITY[a] - COOP_ROLE_PRIORITY[b]);
}

export function resolveAvailableCooperativeRoles(params: {
  grantedRoles: readonly UserRole[];
  isShuraMember?: boolean;
  isAccountsMember?: boolean;
  isBankHolderMember?: boolean;
  isSmsReceiver?: boolean;
}): CooperativeRole[] {
  const seen = new Set<CooperativeRole>();
  if (params.grantedRoles.includes('admin')) {
    seen.add('admin');
  }
  if (params.isShuraMember) {
    seen.add('shura');
  }
  if (params.isAccountsMember) {
    seen.add('accounts');
  }
  if (params.isBankHolderMember || params.isSmsReceiver) {
    seen.add('bank_holder');
  }
  if (params.grantedRoles.includes('member')) {
    seen.add('member');
  }
  if (seen.size === 0) {
    return ['member'];
  }
  return Array.from(seen).sort((a, b) => COOP_ROLE_PRIORITY[a] - COOP_ROLE_PRIORITY[b]);
}

export function resolveEffectiveActingRole(params: {
  availableRoles: readonly CooperativeRole[];
  requestedActingRole?: unknown;
  effectiveBaseRole: UserRole;
}): CooperativeRole {
  const { availableRoles, requestedActingRole, effectiveBaseRole } = params;
  const coerced = coerceLegacyCooperativeRole(requestedActingRole);
  if (coerced && availableRoles.includes(coerced)) {
    if (effectiveBaseRole === 'admin' && coerced === 'admin') return 'admin';
    if (effectiveBaseRole === 'member' && coerced !== 'admin') return coerced;
    if (!requestedActingRole) return coerced;
  }
  if (effectiveBaseRole === 'admin' && availableRoles.includes('admin')) {
    return 'admin';
  }
  return availableRoles.find((r) => r !== 'admin') || availableRoles[0] || 'member';
}

export function userHasRole(
  user: { role?: unknown; roles?: unknown } | null | undefined,
  targetRole: UserRole
): boolean {
  if (!user) return false;
  return normalizeUserRoles(user.role, user.roles).includes(targetRole);
}

/**
 * True only when the user holds solely the `admin` role (no `member` role).
 * Pure-admin governance accounts do not participate in monthly dues, loans, or voting.
 * Dual-role accounts (e.g., `['admin', 'member']`) ARE participating cooperative members.
 */
export function isAdminOnlyUser(
  user: { role?: unknown; roles?: unknown } | null | undefined
): boolean {
  if (!user) return false;
  const roles = normalizeUserRoles(user.role, user.roles);
  return roles.length === 1 && roles[0] === 'admin';
}

