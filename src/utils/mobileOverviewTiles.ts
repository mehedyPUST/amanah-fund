import type {
  MobileMemberOverviewIconsConfig,
  MobileMemberTileId,
} from '../types/cooperative.ts';

export type MobileMemberTileNavKey =
  | 'contributions'
  | 'qardHasan'
  | 'requestLoan'
  | 'myAmanah'
  | 'members'
  | 'balanceSheet'
  | 'monthlyPaymentOrders'
  | 'transactions'
  | 'statistics'
  | 'committees'
  | 'meetings'
  | 'voting'
  | 'charter'
  | 'howItWorks'
  | 'about'
  | 'faq'
  | 'publicWebsite'
  | 'notifications'
  | 'profile'
  | 'managerDesk'
  | 'memberRegistry'
  | 'siteSettings'
  | 'siteActivity';

export type MobileMemberTileEditorKey =
  | 'tiles.monthlyPulse'
  | 'tiles.activeBorrowers'
  | 'tiles.approvalQueues'
  | 'tiles.managerContributions'
  | 'tiles.managerLoans'
  | 'tiles.managerInstallments';

export interface MobileMemberTileMeta {
  id: MobileMemberTileId;
  navKey?: MobileMemberTileNavKey;
  editorKey?: MobileMemberTileEditorKey;
  managerOnly?: boolean;
  adminOnly?: boolean;
  memberOnly?: boolean;
  iconBgClass: string;
  iconColorClass: string;
}

const MEDALLION_EMERALD_BG =
  'bg-gradient-to-br from-emerald-50 via-emerald-50/90 to-emerald-100/95 dark:bg-none dark:bg-[#023430] border-emerald-700/20 group-hover:border-emerald-600/45 dark:border-[#0B5340] dark:group-hover:border-[#00ED64]/50 dark:group-hover:bg-[#033F3A]';
const MEDALLION_EMERALD_ICON = 'text-emerald-700 mdb-icon-emerald';

const MEDALLION_TEAL_BG =
  'bg-gradient-to-br from-teal-50 via-teal-50/85 to-teal-100/95 dark:bg-none dark:bg-[#042E38] border-teal-700/20 group-hover:border-teal-600/45 dark:border-[#114B59] dark:group-hover:border-[#2DD4BF]/50 dark:group-hover:bg-[#063844]';
const MEDALLION_TEAL_ICON = 'text-teal-700 mdb-icon-teal';

const MEDALLION_GOLD_BG =
  'bg-gradient-to-br from-amber-50 via-amber-50/90 to-amber-100/90 dark:bg-none dark:bg-[#291F05] border-amber-700/20 group-hover:border-amber-600/45 dark:border-[#5C4408] dark:group-hover:border-[#FFC010]/55 dark:group-hover:bg-[#332707]';
const MEDALLION_GOLD_ICON = 'text-amber-700 mdb-icon-gold';

const MEDALLION_SAPPHIRE_BG =
  'bg-gradient-to-br from-blue-50 via-blue-50/80 to-blue-100/90 dark:bg-none dark:bg-[#072542] border-blue-700/20 group-hover:border-blue-600/45 dark:border-[#15467A] dark:group-hover:border-[#60A5FA]/55 dark:group-hover:bg-[#0A2E52]';
const MEDALLION_SAPPHIRE_ICON = 'text-blue-700 mdb-icon-sapphire';

const MEDALLION_VIOLET_BG =
  'bg-gradient-to-br from-purple-50 via-purple-50/80 to-purple-100/90 dark:bg-none dark:bg-[#1F163D] border-purple-700/20 group-hover:border-purple-600/45 dark:border-[#3E2C73] dark:group-hover:border-[#C4B5FD]/55 dark:group-hover:bg-[#271C4B]';
const MEDALLION_VIOLET_ICON = 'text-purple-700 mdb-icon-violet';

const MEDALLION_SKY_BG =
  'bg-gradient-to-br from-sky-50 via-sky-50/85 to-sky-100/90 dark:bg-none dark:bg-[#06293B] border-sky-700/20 group-hover:border-sky-600/45 dark:border-[#134C6B] dark:group-hover:border-[#38BDF8]/55 dark:group-hover:bg-[#09344A]';
const MEDALLION_SKY_ICON = 'text-sky-700 mdb-icon-sky';

const MEDALLION_SLATE_BG =
  'bg-gradient-to-br from-slate-50 via-slate-50/90 to-slate-200/75 dark:bg-none dark:bg-[#112733] border-slate-300/80 group-hover:border-slate-400/80 dark:border-[#214152] dark:group-hover:border-[#889397]/55 dark:group-hover:bg-[#163140]';
const MEDALLION_SLATE_ICON = 'text-slate-700 mdb-icon-slate';

const MEDALLION_CRIMSON_BG =
  'bg-gradient-to-br from-rose-50 via-rose-50/90 to-rose-100/90 dark:bg-none dark:bg-[#360E14] border-rose-700/20 group-hover:border-rose-600/45 dark:border-[#6B1D28] dark:group-hover:border-[#FF6960]/55 dark:group-hover:bg-[#42121A]';
const MEDALLION_CRIMSON_ICON = 'text-rose-700 mdb-icon-rose';

export const MOBILE_MEMBER_TILE_CATALOG: readonly MobileMemberTileMeta[] = [
  // Personal member hub & direct actions
  {
    id: 'my-amanah',
    navKey: 'myAmanah',
    memberOnly: true,
    iconBgClass: MEDALLION_TEAL_BG,
    iconColorClass: MEDALLION_TEAL_ICON,
  },
  {
    id: 'pay-monthly-contribution',
    navKey: 'contributions',
    memberOnly: true,
    iconBgClass: MEDALLION_EMERALD_BG,
    iconColorClass: MEDALLION_EMERALD_ICON,
  },
  {
    id: 'qard-hasan',
    navKey: 'qardHasan',
    memberOnly: true,
    iconBgClass: MEDALLION_GOLD_BG,
    iconColorClass: MEDALLION_GOLD_ICON,
  },
  {
    id: 'request-loan',
    navKey: 'requestLoan',
    memberOnly: true,
    iconBgClass: MEDALLION_EMERALD_BG,
    iconColorClass: MEDALLION_EMERALD_ICON,
  },
  // Treasury & chart-first analytics
  {
    id: 'transaction-history',
    navKey: 'transactions',
    iconBgClass: MEDALLION_VIOLET_BG,
    iconColorClass: MEDALLION_VIOLET_ICON,
  },
  {
    id: 'balance-sheet',
    navKey: 'balanceSheet',
    iconBgClass: MEDALLION_TEAL_BG,
    iconColorClass: MEDALLION_TEAL_ICON,
  },
  {
    id: 'monthly-payment-orders',
    navKey: 'monthlyPaymentOrders',
    iconBgClass: MEDALLION_SKY_BG,
    iconColorClass: MEDALLION_SKY_ICON,
  },
  {
    id: 'statistics',
    navKey: 'statistics',
    iconBgClass: MEDALLION_EMERALD_BG,
    iconColorClass: MEDALLION_EMERALD_ICON,
  },
  // Cooperative governance & Shura
  {
    id: 'voting',
    navKey: 'voting',
    iconBgClass: MEDALLION_GOLD_BG,
    iconColorClass: MEDALLION_GOLD_ICON,
  },
  {
    id: 'meetings',
    navKey: 'meetings',
    iconBgClass: MEDALLION_TEAL_BG,
    iconColorClass: MEDALLION_TEAL_ICON,
  },
  {
    id: 'members',
    navKey: 'members',
    iconBgClass: MEDALLION_SAPPHIRE_BG,
    iconColorClass: MEDALLION_SAPPHIRE_ICON,
  },
  {
    id: 'committees',
    navKey: 'committees',
    iconBgClass: MEDALLION_EMERALD_BG,
    iconColorClass: MEDALLION_EMERALD_ICON,
  },
  {
    id: 'monthly-pulse',
    editorKey: 'tiles.monthlyPulse',
    iconBgClass: MEDALLION_TEAL_BG,
    iconColorClass: MEDALLION_TEAL_ICON,
  },
  {
    id: 'active-borrowers',
    editorKey: 'tiles.activeBorrowers',
    iconBgClass: MEDALLION_GOLD_BG,
    iconColorClass: MEDALLION_GOLD_ICON,
  },
  {
    id: 'approval-queues',
    editorKey: 'tiles.approvalQueues',
    iconBgClass: MEDALLION_SAPPHIRE_BG,
    iconColorClass: MEDALLION_SAPPHIRE_ICON,
  },
  {
    id: 'charter',
    navKey: 'charter',
    iconBgClass: MEDALLION_VIOLET_BG,
    iconColorClass: MEDALLION_VIOLET_ICON,
  },
  {
    id: 'how-it-works',
    navKey: 'howItWorks',
    iconBgClass: MEDALLION_TEAL_BG,
    iconColorClass: MEDALLION_TEAL_ICON,
  },
  {
    id: 'about',
    navKey: 'about',
    iconBgClass: MEDALLION_SKY_BG,
    iconColorClass: MEDALLION_SKY_ICON,
  },
  {
    id: 'faq',
    navKey: 'faq',
    iconBgClass: MEDALLION_SLATE_BG,
    iconColorClass: MEDALLION_SLATE_ICON,
  },
  {
    id: 'public-website',
    navKey: 'publicWebsite',
    iconBgClass: MEDALLION_SAPPHIRE_BG,
    iconColorClass: MEDALLION_SAPPHIRE_ICON,
  },
  {
    id: 'notifications',
    navKey: 'notifications',
    iconBgClass: MEDALLION_GOLD_BG,
    iconColorClass: MEDALLION_GOLD_ICON,
  },
  {
    id: 'my-profile',
    navKey: 'profile',
    iconBgClass: MEDALLION_SLATE_BG,
    iconColorClass: MEDALLION_SLATE_ICON,
  },
  {
    id: 'committee-desk',
    navKey: 'managerDesk',
    managerOnly: true,
    iconBgClass: MEDALLION_GOLD_BG,
    iconColorClass: MEDALLION_GOLD_ICON,
  },
  {
    id: 'member-registry',
    navKey: 'memberRegistry',
    managerOnly: true,
    iconBgClass: MEDALLION_SAPPHIRE_BG,
    iconColorClass: MEDALLION_SAPPHIRE_ICON,
  },
  {
    id: 'verify-contributions',
    editorKey: 'tiles.managerContributions',
    managerOnly: true,
    iconBgClass: MEDALLION_EMERALD_BG,
    iconColorClass: MEDALLION_EMERALD_ICON,
  },
  {
    id: 'review-qard-hasan',
    editorKey: 'tiles.managerLoans',
    managerOnly: true,
    iconBgClass: MEDALLION_GOLD_BG,
    iconColorClass: MEDALLION_GOLD_ICON,
  },
  {
    id: 'verify-installments',
    editorKey: 'tiles.managerInstallments',
    managerOnly: true,
    iconBgClass: MEDALLION_CRIMSON_BG,
    iconColorClass: MEDALLION_CRIMSON_ICON,
  },
  {
    id: 'site-settings',
    navKey: 'siteSettings',
    adminOnly: true,
    iconBgClass: MEDALLION_SLATE_BG,
    iconColorClass: MEDALLION_SLATE_ICON,
  },
  {
    id: 'site-activity',
    navKey: 'siteActivity',
    adminOnly: true,
    iconBgClass: MEDALLION_TEAL_BG,
    iconColorClass: MEDALLION_TEAL_ICON,
  },
] as const;

export const MOBILE_MEMBER_TILE_MAP: Record<MobileMemberTileId, MobileMemberTileMeta> =
  Object.fromEntries(
    MOBILE_MEMBER_TILE_CATALOG.map((item) => [item.id, item])
  ) as Record<MobileMemberTileId, MobileMemberTileMeta>;

const ALL_VALID_IDS = new Set<MobileMemberTileId>(
  MOBILE_MEMBER_TILE_CATALOG.map((item) => item.id)
);

const NON_MANAGER_VALID_IDS = new Set<MobileMemberTileId>(
  MOBILE_MEMBER_TILE_CATALOG.filter((item) => !item.managerOnly && !item.adminOnly).map(
    (item) => item.id
  )
);

const MANAGER_VALID_IDS = new Set<MobileMemberTileId>(
  MOBILE_MEMBER_TILE_CATALOG.filter((item) => !item.adminOnly).map((item) => item.id)
);

const ADMIN_VALID_IDS = new Set<MobileMemberTileId>(
  MOBILE_MEMBER_TILE_CATALOG.filter((item) => !item.memberOnly).map((item) => item.id)
);

export const DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order (excluding current Overview): Money, Shura (Meetings before Polls), Account
    'my-amanah',
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'notifications',
    'my-profile',
  ],
  more: [
    // All remaining permitted shortcuts & pages
    'pay-monthly-contribution',
    'qard-hasan',
    'request-loan',
    'transaction-history',
    'monthly-payment-orders',
    'committees',
    'monthly-pulse',
    'active-borrowers',
    'approval-queues',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

export const DEFAULT_MOBILE_SHURA_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order: Money, Shura (Meetings before Polls), Shura Desk + Registry, Account
    'my-amanah',
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'committee-desk',
    'member-registry',
    'notifications',
    'my-profile',
  ],
  more: [
    'pay-monthly-contribution',
    'qard-hasan',
    'request-loan',
    'transaction-history',
    'monthly-payment-orders',
    'review-qard-hasan',
    'approval-queues',
    'monthly-pulse',
    'active-borrowers',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

export const DEFAULT_MOBILE_ACCOUNTS_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order: Money, Shura (Meetings before Polls), Accounts Desk + Registry, Account
    'my-amanah',
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'committee-desk',
    'member-registry',
    'notifications',
    'my-profile',
  ],
  more: [
    'pay-monthly-contribution',
    'qard-hasan',
    'request-loan',
    'transaction-history',
    'monthly-payment-orders',
    'verify-contributions',
    'verify-installments',
    'review-qard-hasan',
    'approval-queues',
    'monthly-pulse',
    'active-borrowers',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

export const DEFAULT_MOBILE_BANK_SMS_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order: Money, Shura (Meetings before Polls), Bank Desk, Account
    'my-amanah',
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'committee-desk',
    'notifications',
    'my-profile',
  ],
  more: [
    'pay-monthly-contribution',
    'qard-hasan',
    'request-loan',
    'transaction-history',
    'monthly-payment-orders',
    'verify-contributions',
    'verify-installments',
    'approval-queues',
    'monthly-pulse',
    'active-borrowers',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

export const DEFAULT_MOBILE_BANK_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order: Money, Shura (Meetings before Polls), Bank Desk, Account
    'my-amanah',
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'committee-desk',
    'notifications',
    'my-profile',
  ],
  more: [
    'pay-monthly-contribution',
    'qard-hasan',
    'request-loan',
    'transaction-history',
    'monthly-payment-orders',
    'monthly-pulse',
    'active-borrowers',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

export const DEFAULT_MOBILE_DUAL_ADMIN_MEMBER_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order: Money, Shura (Meetings before Polls), Admin Panel, Account
    'my-amanah',
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'committee-desk',
    'site-settings',
    'member-registry',
    'site-activity',
    'notifications',
    'my-profile',
  ],
  more: [
    'pay-monthly-contribution',
    'qard-hasan',
    'request-loan',
    'transaction-history',
    'monthly-payment-orders',
    'verify-contributions',
    'review-qard-hasan',
    'verify-installments',
    'approval-queues',
    'committees',
    'monthly-pulse',
    'active-borrowers',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

export const DEFAULT_MOBILE_ADMIN_OVERVIEW_ICONS: MobileMemberOverviewIconsConfig = {
  services: [
    // Sidebar order: Money (no member-only My Amanah), Shura (Meetings before Polls), Admin Panel, Account
    'balance-sheet',
    'statistics',
    'meetings',
    'voting',
    'members',
    'committee-desk',
    'site-settings',
    'member-registry',
    'site-activity',
    'notifications',
    'my-profile',
  ],
  more: [
    'transaction-history',
    'monthly-payment-orders',
    'verify-contributions',
    'review-qard-hasan',
    'verify-installments',
    'approval-queues',
    'committees',
    'monthly-pulse',
    'active-borrowers',
    'charter',
    'how-it-works',
    'about',
    'faq',
    'public-website',
  ],
};

const MANAGER_EXTRA_TILES: readonly MobileMemberTileId[] = [
  'committee-desk',
  'member-registry',
];

const COMMITTEE_UNION_TILES: readonly MobileMemberTileId[] = [
  'committee-desk',
  'member-registry',
  'review-qard-hasan',
  'verify-contributions',
  'verify-installments',
  'approval-queues',
];

const LEGACY_MOBILE_TILE_ID_MAP: Record<string, MobileMemberTileId> = {
  'quard-hasan': 'qard-hasan',
  notification: 'notifications',
  'manager-desk': 'committee-desk',
  'manager-contributions': 'verify-contributions',
  'manager-loans': 'review-qard-hasan',
  'manager-installments': 'verify-installments',
};

function resolveCanonicalMobileTileId(rawId: string): MobileMemberTileId {
  const trimmed = rawId.trim();
  return LEGACY_MOBILE_TILE_ID_MAP[trimmed] ?? (trimmed as MobileMemberTileId);
}

export interface MobileTileAccessOptions {
  allowManagerTiles?: boolean;
  allowAdminTiles?: boolean;
  hasMemberRole?: boolean;
  isGovernanceCommittee?: boolean;
  isAccountsMember?: boolean;
  isShuraMember?: boolean;
  isBankHolderMember?: boolean;
  isSmsReceiver?: boolean;
}

export function isMobileTileAllowed(
  item: Pick<MobileMemberTileMeta, 'id' | 'managerOnly' | 'adminOnly' | 'memberOnly'>,
  options?: MobileTileAccessOptions
): boolean {
  const allowManagerTiles = Boolean(options?.allowManagerTiles);
  const allowAdminTiles = Boolean(options?.allowAdminTiles);

  if (allowAdminTiles) {
    const allowMemberTiles = options?.hasMemberRole === true;
    return (allowMemberTiles || !item.memberOnly) && (allowManagerTiles || !item.managerOnly);
  }
  if (item.adminOnly) {
    return false;
  }

  const hasCommitteeDetail =
    options?.isGovernanceCommittee !== undefined ||
    options?.isAccountsMember !== undefined ||
    options?.isShuraMember !== undefined ||
    options?.isBankHolderMember !== undefined ||
    options?.isSmsReceiver !== undefined;

  if (!hasCommitteeDetail) {
    return allowManagerTiles ? true : !item.managerOnly;
  }

  const isAccounts = Boolean(options?.isAccountsMember);
  const isShura = Boolean(options?.isShuraMember);
  const isGovernance =
    options?.isGovernanceCommittee !== undefined
      ? Boolean(options.isGovernanceCommittee)
      : isAccounts || isShura;
  const isBankHolder = Boolean(options?.isBankHolderMember);
  const isSms = Boolean(options?.isSmsReceiver);
  const hasAnyCommitteeAccess = allowManagerTiles || isGovernance || isBankHolder || isSms;

  if (item.id === 'approval-queues' && isBankHolder && !isSms && !isGovernance) {
    return false;
  }

  if (item.id === 'committees' && !allowAdminTiles && hasAnyCommitteeAccess) {
    return false;
  }

  if (!item.managerOnly) {
    return true;
  }

  if (!hasAnyCommitteeAccess) {
    return false;
  }

  switch (item.id) {
    case 'member-registry':
    case 'review-qard-hasan':
      return isGovernance;
    case 'verify-contributions':
    case 'verify-installments':
      return isAccounts || isSms;
    case 'committee-desk':
      return true;
    default:
      return true;
  }
}

export function filterMobileTileCatalog(
  options?: MobileTileAccessOptions
): MobileMemberTileMeta[] {
  return MOBILE_MEMBER_TILE_CATALOG.filter((item) => isMobileTileAllowed(item, options));
}

export function shouldShowManagerTileBadge(
  meta: Pick<MobileMemberTileMeta, 'id' | 'managerOnly'>,
  options?: { allowAdminTiles?: boolean }
): boolean {
  if (!meta.managerOnly) return false;
  if (
    options?.allowAdminTiles &&
    (meta.id === 'member-registry' || meta.id === 'committee-desk')
  ) {
    return false;
  }
  return true;
}

export function sanitizeMobileMemberOverviewIcons(
  raw: unknown,
  options?: MobileTileAccessOptions
): MobileMemberOverviewIconsConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as { services?: unknown; more?: unknown };
  if (!Array.isArray(obj.services) || !Array.isArray(obj.more)) {
    return null;
  }

  const hasCommitteeDetail =
    options?.isGovernanceCommittee !== undefined ||
    options?.isAccountsMember !== undefined ||
    options?.isShuraMember !== undefined ||
    options?.isBankHolderMember !== undefined ||
    options?.isSmsReceiver !== undefined;

  const allowed =
    hasCommitteeDetail || (options?.allowAdminTiles && options?.hasMemberRole)
      ? new Set<MobileMemberTileId>(
          filterMobileTileCatalog(options).map((item) => item.id)
        )
      : options?.allowAdminTiles
        ? ADMIN_VALID_IDS
        : options?.allowManagerTiles
          ? MANAGER_VALID_IDS
          : NON_MANAGER_VALID_IDS;

  const seen = new Set<MobileMemberTileId>();

  const pickValid = (arr: unknown[]): MobileMemberTileId[] => {
    const out: MobileMemberTileId[] = [];
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const id = resolveCanonicalMobileTileId(item);
      if (!allowed.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };

  return {
    services: pickValid(obj.services),
    more: pickValid(obj.more),
  };
}

export function resolveMemberMobileOverviewIcons(params: {
  userIcons?: MobileMemberOverviewIconsConfig | null;
  coopIcons?: MobileMemberOverviewIconsConfig | null;
  isManager: boolean;
  isAdmin?: boolean;
  hasMemberRole?: boolean;
  isGovernanceCommittee?: boolean;
  isAccountsMember?: boolean;
  isShuraMember?: boolean;
  isBankHolderMember?: boolean;
  isSmsReceiver?: boolean;
}): MobileMemberOverviewIconsConfig {
  const {
    userIcons,
    coopIcons,
    isManager,
    isAdmin = false,
    hasMemberRole = false,
    isGovernanceCommittee,
    isAccountsMember,
    isShuraMember,
    isBankHolderMember,
    isSmsReceiver,
  } = params;

  if (isAdmin) {
    const adminOptions: MobileTileAccessOptions = {
      allowManagerTiles: true,
      allowAdminTiles: true,
      hasMemberRole,
    };
    const sanitizedAdmin = userIcons
      ? sanitizeMobileMemberOverviewIcons(userIcons, adminOptions)
      : null;
    const defaultAdminConfig = hasMemberRole
      ? DEFAULT_MOBILE_DUAL_ADMIN_MEMBER_OVERVIEW_ICONS
      : DEFAULT_MOBILE_ADMIN_OVERVIEW_ICONS;
    const base = sanitizedAdmin ?? defaultAdminConfig;
    const services = [...base.services];
    const more = [...base.more];
    if (!sanitizedAdmin) {
      const present = new Set<MobileMemberTileId>([...services, ...more]);
      for (const item of filterMobileTileCatalog(adminOptions)) {
        if (!present.has(item.id)) {
          present.add(item.id);
          more.push(item.id);
        }
      }
    }
    return { services, more };
  }

  const accessOptions: MobileTileAccessOptions = {
    allowManagerTiles: isManager,
    allowAdminTiles: false,
    hasMemberRole: true,
    isGovernanceCommittee,
    isAccountsMember,
    isShuraMember,
    isBankHolderMember,
    isSmsReceiver,
  };

  const hasCommitteeDetail =
    isGovernanceCommittee !== undefined ||
    isAccountsMember !== undefined ||
    isShuraMember !== undefined ||
    isBankHolderMember !== undefined ||
    isSmsReceiver !== undefined;

  const hasSpecificCommitteeSeat =
    Boolean(isAccountsMember) ||
    Boolean(isShuraMember) ||
    Boolean(isBankHolderMember) ||
    Boolean(isSmsReceiver);

  const roleDefaultConfig: MobileMemberOverviewIconsConfig = isAccountsMember
    ? DEFAULT_MOBILE_ACCOUNTS_OVERVIEW_ICONS
    : isShuraMember
      ? DEFAULT_MOBILE_SHURA_OVERVIEW_ICONS
      : isBankHolderMember && isSmsReceiver
        ? DEFAULT_MOBILE_BANK_SMS_OVERVIEW_ICONS
        : isBankHolderMember
          ? DEFAULT_MOBILE_BANK_OVERVIEW_ICONS
          : DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS;

  const sanitizedUser = userIcons
    ? sanitizeMobileMemberOverviewIcons(userIcons, accessOptions)
    : null;
  const sanitizedCoop =
    coopIcons && (!hasCommitteeDetail || !hasSpecificCommitteeSeat)
      ? sanitizeMobileMemberOverviewIcons(coopIcons, {
          ...accessOptions,
          allowManagerTiles: false,
          isGovernanceCommittee:
            isGovernanceCommittee !== undefined ? false : undefined,
          isAccountsMember: isAccountsMember !== undefined ? false : undefined,
          isShuraMember: isShuraMember !== undefined ? false : undefined,
          isBankHolderMember,
          isSmsReceiver,
        })
      : null;

  const usingDefaultLayout = !sanitizedUser && (hasSpecificCommitteeSeat || !sanitizedCoop);

  const base =
    sanitizedUser ??
    (hasCommitteeDetail && hasSpecificCommitteeSeat
      ? sanitizeMobileMemberOverviewIcons(roleDefaultConfig, accessOptions) ?? roleDefaultConfig
      : sanitizedCoop ??
        sanitizeMobileMemberOverviewIcons(roleDefaultConfig, accessOptions) ??
        roleDefaultConfig);

  const services = base.services.filter((id) => {
    const meta = MOBILE_MEMBER_TILE_MAP[id];
    return Boolean(meta && isMobileTileAllowed(meta, accessOptions));
  });
  const more = base.more.filter((id) => {
    const meta = MOBILE_MEMBER_TILE_MAP[id];
    return Boolean(meta && isMobileTileAllowed(meta, accessOptions));
  });

  // For managers/committee members who haven't customized their personal layout yet,
  // union all permitted committee desk & verification tools without duplicates.
  if (isManager && !sanitizedUser) {
    const present = new Set<MobileMemberTileId>([...services, ...more]);
    const extraCandidates = hasCommitteeDetail ? COMMITTEE_UNION_TILES : MANAGER_EXTRA_TILES;
    for (const mgrId of extraCandidates) {
      const meta = MOBILE_MEMBER_TILE_MAP[mgrId];
      if (!present.has(mgrId) && meta && isMobileTileAllowed(meta, accessOptions)) {
        present.add(mgrId);
        more.push(mgrId);
      }
    }
  }

  // On default layouts, include every remaining tile permitted for the user's access level in Other.
  if (usingDefaultLayout) {
    const present = new Set<MobileMemberTileId>([...services, ...more]);
    for (const item of filterMobileTileCatalog(accessOptions)) {
      if (!present.has(item.id)) {
        present.add(item.id);
        more.push(item.id);
      }
    }
  }

  return { services, more };
}

function sanitizeAnyValidMobileIcons(
  raw: unknown
): MobileMemberOverviewIconsConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as { services?: unknown; more?: unknown };
  if (!Array.isArray(obj.services) || !Array.isArray(obj.more)) {
    return null;
  }
  const seen = new Set<MobileMemberTileId>();
  const pickValid = (arr: unknown[]): MobileMemberTileId[] => {
    const out: MobileMemberTileId[] = [];
    for (const item of arr) {
      if (typeof item !== 'string') continue;
      const id = resolveCanonicalMobileTileId(item);
      if (!ALL_VALID_IDS.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  };
  return {
    services: pickValid(obj.services),
    more: pickValid(obj.more),
  };
}

export function areMobileOverviewConfigsEqual(
  a?: MobileMemberOverviewIconsConfig | null,
  b?: MobileMemberOverviewIconsConfig | null
): boolean {
  const normA = sanitizeAnyValidMobileIcons(a) ?? DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS;
  const normB = sanitizeAnyValidMobileIcons(b) ?? DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS;

  if (normA.services.length !== normB.services.length) return false;
  if (normA.more.length !== normB.more.length) return false;

  for (let i = 0; i < normA.services.length; i += 1) {
    if (normA.services[i] !== normB.services[i]) return false;
  }
  for (let i = 0; i < normA.more.length; i += 1) {
    if (normA.more[i] !== normB.more[i]) return false;
  }
  return true;
}
