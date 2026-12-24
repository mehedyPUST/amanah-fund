import { describe, expect, it } from 'vitest';
import enMessages from '../src/i18n/messages/en.json' with { type: 'json' };
import bnMessages from '../src/i18n/messages/bn.json' with { type: 'json' };
import {
  areMobileOverviewConfigsEqual,
  DEFAULT_MOBILE_ACCOUNTS_OVERVIEW_ICONS,
  DEFAULT_MOBILE_ADMIN_OVERVIEW_ICONS,
  DEFAULT_MOBILE_BANK_OVERVIEW_ICONS,
  DEFAULT_MOBILE_BANK_SMS_OVERVIEW_ICONS,
  DEFAULT_MOBILE_DUAL_ADMIN_MEMBER_OVERVIEW_ICONS,
  DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS,
  DEFAULT_MOBILE_SHURA_OVERVIEW_ICONS,
  filterMobileTileCatalog,
  MOBILE_MEMBER_TILE_CATALOG,
  resolveMemberMobileOverviewIcons,
  sanitizeMobileMemberOverviewIcons,
  shouldShowManagerTileBadge,
} from '../src/utils/mobileOverviewTiles.ts';

describe('mobileOverviewTiles sanitization & resolution', () => {
  it('filters unknown IDs, enforces uniqueness across sections, and strips manager-only icons unless permitted', () => {
    const cleanedMember = sanitizeMobileMemberOverviewIcons(
      {
        services: ['my-amanah', 'unknown-tile', 'qard-hasan', 'committee-desk', 'my-amanah'],
        more: ['qard-hasan', 'notifications', 'member-registry', 'voting'],
      },
      { allowManagerTiles: false }
    );

    expect(cleanedMember).toEqual({
      services: ['my-amanah', 'qard-hasan'],
      more: ['notifications', 'voting'],
    });

    const cleanedManager = sanitizeMobileMemberOverviewIcons(
      {
        services: ['committee-desk', 'qard-hasan'],
        more: ['member-registry', 'committee-desk'],
      },
      { allowManagerTiles: true }
    );

    expect(cleanedManager).toEqual({
      services: ['committee-desk', 'qard-hasan'],
      more: ['member-registry'],
    });

    const migratedLegacy = sanitizeMobileMemberOverviewIcons(
      {
        services: ['quard-hasan', 'manager-desk'],
        more: ['notification', 'manager-contributions', 'manager-loans', 'manager-installments'],
      },
      { allowManagerTiles: true }
    );

    expect(migratedLegacy).toEqual({
      services: ['qard-hasan', 'committee-desk'],
      more: ['notifications', 'verify-contributions', 'review-qard-hasan', 'verify-installments'],
    });
  });

  it('allows all extended action, sheet, and public portal icons for members and manager desk shortcuts for managers', () => {
    const nonManagerIds = MOBILE_MEMBER_TILE_CATALOG.filter((item) => !item.managerOnly).map(
      (item) => item.id
    );
    const managerIds = MOBILE_MEMBER_TILE_CATALOG.filter((item) => item.managerOnly).map(
      (item) => item.id
    );

    expect(nonManagerIds).toContain('request-loan');
    expect(nonManagerIds).toContain('meetings');
    expect(nonManagerIds).toContain('monthly-pulse');
    expect(nonManagerIds).toContain('active-borrowers');
    expect(nonManagerIds).toContain('approval-queues');
    expect(nonManagerIds).toContain('how-it-works');
    expect(nonManagerIds).toContain('about');
    expect(nonManagerIds).toContain('faq');
    expect(nonManagerIds).toContain('public-website');
    expect(managerIds).toContain('verify-contributions');
    expect(managerIds).toContain('review-qard-hasan');
    expect(managerIds).toContain('verify-installments');

    const memberAttemptWithAll = sanitizeMobileMemberOverviewIcons(
      {
        services: ['request-loan', 'meetings', 'monthly-pulse', 'verify-contributions'],
        more: ['how-it-works', 'about', 'faq', 'public-website', 'active-borrowers', 'approval-queues'],
      },
      { allowManagerTiles: false }
    );
    expect(memberAttemptWithAll).toEqual({
      services: ['request-loan', 'meetings', 'monthly-pulse'],
      more: ['how-it-works', 'about', 'faq', 'public-website', 'active-borrowers', 'approval-queues'],
    });

    const managerAttemptWithAll = sanitizeMobileMemberOverviewIcons(
      {
        services: ['verify-contributions', 'review-qard-hasan'],
        more: ['verify-installments', 'request-loan'],
      },
      { allowManagerTiles: true }
    );
    expect(managerAttemptWithAll).toEqual({
      services: ['verify-contributions', 'review-qard-hasan'],
      more: ['verify-installments', 'request-loan'],
    });
  });

  it('rejects non-object or malformed payloads cleanly', () => {
    expect(sanitizeMobileMemberOverviewIcons(null)).toBeNull();
    expect(sanitizeMobileMemberOverviewIcons([])).toBeNull();
    expect(sanitizeMobileMemberOverviewIcons({ services: 'voting', more: [] })).toBeNull();
  });

  it('resolves priority user > coop > default and auto-attaches manager tiles only until manager customizes personally', () => {
    const builtInMember = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: null,
      isManager: false,
    });
    expect(builtInMember).toEqual(DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS);

    const builtInManager = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: null,
      isManager: true,
    });
    expect(builtInManager.more).toContain('committee-desk');
    expect(builtInManager.more).toContain('member-registry');

    const coopOverride = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: {
        services: ['my-amanah', 'pay-monthly-contribution'],
        more: ['voting', 'notifications'],
      },
      isManager: false,
    });
    expect(coopOverride).toEqual({
      services: ['my-amanah', 'pay-monthly-contribution'],
      more: ['voting', 'notifications'],
    });

    const personalOverride = resolveMemberMobileOverviewIcons({
      userIcons: {
        services: ['voting'],
        more: ['my-profile'],
      },
      coopIcons: {
        services: ['my-amanah', 'pay-monthly-contribution'],
        more: ['voting', 'notifications'],
      },
      isManager: true,
    });
    expect(personalOverride).toEqual({
      services: ['voting'],
      more: ['my-profile'],
    });
  });

  it('compares configurations accurately', () => {
    expect(
      areMobileOverviewConfigsEqual(
        DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS,
        {
          services: [...DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS.services],
          more: [...DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS.more],
        }
      )
    ).toBe(true);

    expect(
      areMobileOverviewConfigsEqual(DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS, {
        services: ['voting'],
        more: ['charter'],
      })
    ).toBe(false);
  });

  it('supports admin tile sanitization while filtering member-only and admin-only permissions accurately', () => {
    const cleanedForAdmin = sanitizeMobileMemberOverviewIcons(
      {
        services: ['site-settings', 'pay-monthly-contribution', 'committee-desk', 'qard-hasan'],
        more: ['site-activity', 'request-loan', 'my-amanah', 'verify-contributions'],
      },
      { allowManagerTiles: true, allowAdminTiles: true }
    );

    expect(cleanedForAdmin).toEqual({
      services: ['site-settings', 'committee-desk'],
      more: ['site-activity', 'verify-contributions'],
    });

    const cleanedForManager = sanitizeMobileMemberOverviewIcons(
      {
        services: ['site-settings', 'committee-desk', 'pay-monthly-contribution'],
        more: ['site-activity', 'review-qard-hasan'],
      },
      { allowManagerTiles: true, allowAdminTiles: false }
    );

    expect(cleanedForManager).toEqual({
      services: ['committee-desk', 'pay-monthly-contribution'],
      more: ['review-qard-hasan'],
    });
  });

  it('resolves admin defaults independently of member coop overrides and honors personal admin customizations', () => {
    const adminDefault = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: {
        services: ['pay-monthly-contribution', 'qard-hasan'],
        more: ['my-amanah'],
      },
      isManager: false,
      isAdmin: true,
    });
    expect(adminDefault).toEqual(DEFAULT_MOBILE_ADMIN_OVERVIEW_ICONS);

    const adminPersonal = resolveMemberMobileOverviewIcons({
      userIcons: {
        services: ['site-settings', 'member-registry', 'committee-desk'],
        more: ['site-activity', 'voting'],
      },
      coopIcons: null,
      isManager: false,
      isAdmin: true,
    });
    expect(adminPersonal).toEqual({
      services: ['site-settings', 'member-registry', 'committee-desk'],
      more: ['site-activity', 'voting'],
    });
  });

  it('filters catalog accurately per role and suppresses misleading Manager badge for Admin governance tiles', () => {
    const memberIds = filterMobileTileCatalog({ allowManagerTiles: false, allowAdminTiles: false }).map(
      (i) => i.id
    );
    expect(memberIds).toContain('pay-monthly-contribution');
    expect(memberIds).not.toContain('committee-desk');
    expect(memberIds).not.toContain('site-settings');

    const adminIds = filterMobileTileCatalog({ allowManagerTiles: true, allowAdminTiles: true }).map(
      (i) => i.id
    );
    expect(adminIds).toContain('site-settings');
    expect(adminIds).toContain('committee-desk');
    expect(adminIds).not.toContain('pay-monthly-contribution');
    expect(adminIds).not.toContain('request-loan');

    expect(
      shouldShowManagerTileBadge({ id: 'member-registry', managerOnly: true }, { allowAdminTiles: true })
    ).toBe(false);
    expect(
      shouldShowManagerTileBadge({ id: 'committee-desk', managerOnly: true }, { allowAdminTiles: true })
    ).toBe(false);
    expect(
      shouldShowManagerTileBadge(
        { id: 'verify-contributions', managerOnly: true },
        { allowAdminTiles: true }
      )
    ).toBe(true);
    expect(
      shouldShowManagerTileBadge({ id: 'committee-desk', managerOnly: true }, { allowAdminTiles: false })
    ).toBe(true);
  });

  it('maintains MobileIconEditor translation key parity between en and bn', () => {
    const enKeys = Object.keys(enMessages.MobileIconEditor).sort();
    const bnKeys = Object.keys(bnMessages.MobileIconEditor).sort();
    expect(enKeys).toEqual(bnKeys);
    expect(enKeys).toContain('clearSearch');

    const enTabKeys = Object.keys(enMessages.Navigation.mobileTabs).sort();
    const bnTabKeys = Object.keys(bnMessages.Navigation.mobileTabs).sort();
    expect(enTabKeys).toEqual(bnTabKeys);
    expect(enTabKeys).toEqual(['alerts', 'amanah', 'home', 'meetings', 'settings', 'sheet', 'users']);
  });

  it('aligns all 7 role default grids with the sidebar structure, includes every remaining allowed tile in Other, and keeps Meetings before Polls', () => {
    const roleCases = [
      {
        cfg: DEFAULT_MOBILE_MEMBER_OVERVIEW_ICONS,
        expectedServices: [
          'my-amanah',
          'balance-sheet',
          'statistics',
          'meetings',
          'voting',
          'members',
          'notifications',
          'my-profile',
        ],
        access: { allowManagerTiles: false, allowAdminTiles: false, hasMemberRole: true },
      },
      {
        cfg: DEFAULT_MOBILE_SHURA_OVERVIEW_ICONS,
        expectedServices: [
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
        access: {
          allowManagerTiles: true,
          allowAdminTiles: false,
          hasMemberRole: true,
          isGovernanceCommittee: true,
          isAccountsMember: false,
          isShuraMember: true,
          isBankHolderMember: false,
          isSmsReceiver: false,
        },
      },
      {
        cfg: DEFAULT_MOBILE_ACCOUNTS_OVERVIEW_ICONS,
        expectedServices: [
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
        access: {
          allowManagerTiles: true,
          allowAdminTiles: false,
          hasMemberRole: true,
          isGovernanceCommittee: true,
          isAccountsMember: true,
          isShuraMember: false,
          isBankHolderMember: false,
          isSmsReceiver: false,
        },
      },
      {
        cfg: DEFAULT_MOBILE_BANK_SMS_OVERVIEW_ICONS,
        expectedServices: [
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
        access: {
          allowManagerTiles: true,
          allowAdminTiles: false,
          hasMemberRole: true,
          isGovernanceCommittee: false,
          isAccountsMember: false,
          isShuraMember: false,
          isBankHolderMember: true,
          isSmsReceiver: true,
        },
      },
      {
        cfg: DEFAULT_MOBILE_BANK_OVERVIEW_ICONS,
        expectedServices: [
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
        access: {
          allowManagerTiles: true,
          allowAdminTiles: false,
          hasMemberRole: true,
          isGovernanceCommittee: false,
          isAccountsMember: false,
          isShuraMember: false,
          isBankHolderMember: true,
          isSmsReceiver: false,
        },
      },
      {
        cfg: DEFAULT_MOBILE_DUAL_ADMIN_MEMBER_OVERVIEW_ICONS,
        expectedServices: [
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
        access: { allowManagerTiles: true, allowAdminTiles: true, hasMemberRole: true },
      },
      {
        cfg: DEFAULT_MOBILE_ADMIN_OVERVIEW_ICONS,
        expectedServices: [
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
        access: { allowManagerTiles: true, allowAdminTiles: true, hasMemberRole: false },
      },
    ];

    for (const { cfg, expectedServices, access } of roleCases) {
      expect(cfg.services).toEqual(expectedServices);
      const combined = [...cfg.services, ...cfg.more];
      expect(new Set(combined).size).toBe(combined.length);
      expect(combined).toContain('monthly-payment-orders');

      const allowedIds = filterMobileTileCatalog(access).map((i) => i.id).sort();
      expect([...combined].sort()).toEqual(allowedIds);

      const meetingsIdx = combined.indexOf('meetings');
      const votingIdx = combined.indexOf('voting');
      expect(meetingsIdx).toBeGreaterThanOrEqual(0);
      expect(votingIdx).toBeGreaterThanOrEqual(0);
      expect(meetingsIdx).toBeLessThan(votingIdx);
    }

    expect(bnMessages.Dashboard.mobile.more).toBe('অন্যান্য');
    expect(bnMessages.Dashboard.mobile.governanceLedgerPages).toBe('অন্যান্য');
    expect(enMessages.Dashboard.mobile.more).toBe('Other');
    expect(enMessages.Dashboard.mobile.governanceLedgerPages).toBe('Other');
  });

  it('keeps memberOnly tiles for dual-role admin+member while stripping them for pure admin', () => {
    const dualResolved = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: null,
      isManager: true,
      isAdmin: true,
      hasMemberRole: true,
    });
    expect(dualResolved).toEqual(DEFAULT_MOBILE_DUAL_ADMIN_MEMBER_OVERVIEW_ICONS);
    expect(dualResolved.services).toContain('my-amanah');
    expect(dualResolved.services).toContain('site-settings');
    expect(dualResolved.more).toContain('pay-monthly-contribution');
    expect(dualResolved.more).toContain('qard-hasan');
    expect(dualResolved.more).toContain('request-loan');

    const pureAdminResolved = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: null,
      isManager: true,
      isAdmin: true,
      hasMemberRole: false,
    });
    expect(pureAdminResolved).toEqual(DEFAULT_MOBILE_ADMIN_OVERVIEW_ICONS);
    const pureAdminAll = [...pureAdminResolved.services, ...pureAdminResolved.more];
    expect(pureAdminAll).not.toContain('my-amanah');
    expect(pureAdminAll).not.toContain('pay-monthly-contribution');
    expect(pureAdminAll).not.toContain('qard-hasan');
    expect(pureAdminAll).not.toContain('request-loan');
  });

  it('unions permitted committee tiles for multi-committee members without personal overrides or duplicates', () => {
    const multiCommittee = resolveMemberMobileOverviewIcons({
      userIcons: null,
      coopIcons: null,
      isManager: true,
      isAdmin: false,
      isGovernanceCommittee: true,
      isAccountsMember: true,
      isShuraMember: true,
      isBankHolderMember: true,
      isSmsReceiver: true,
    });
    const combined = [...multiCommittee.services, ...multiCommittee.more];
    expect(new Set(combined).size).toBe(combined.length);
    for (const expectedId of [
      'committee-desk',
      'member-registry',
      'review-qard-hasan',
      'verify-contributions',
      'verify-installments',
      'approval-queues',
    ]) {
      expect(combined).toContain(expectedId);
    }
  });
});
