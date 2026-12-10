import { ApEdition } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import {
  STATIC_PAGES,
  staticPageUtils,
  type StaticPage,
} from '@/app/components/global-search/static-pages';

const NOT_EMBEDDED = { isEmbedded: false, hideTables: false };
const ALLOW_ALL = () => true;

describe('global search Tiers page', () => {
  it.each([ApEdition.CLOUD, ApEdition.ENTERPRISE])(
    'shows to platform admins on %s',
    (edition) => {
      expect(
        staticPageUtils.isVisible({
          page: tiersPage(),
          isPlatformAdmin: true,
          edition,
          embed: NOT_EMBEDDED,
          checkAccess: ALLOW_ALL,
        }),
      ).toBe(true);
    },
  );

  it('stays hidden on community', () => {
    expect(
      staticPageUtils.isVisible({
        page: tiersPage(),
        isPlatformAdmin: true,
        edition: ApEdition.COMMUNITY,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(false);
  });

  it('stays hidden from non-admins on cloud', () => {
    expect(
      staticPageUtils.isVisible({
        page: tiersPage(),
        isPlatformAdmin: false,
        edition: ApEdition.CLOUD,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(false);
  });
});

describe('global search AI Usage page', () => {
  it.each([ApEdition.CLOUD, ApEdition.ENTERPRISE])(
    'shows to platform admins on %s',
    (edition) => {
      expect(
        staticPageUtils.isVisible({
          page: usagePage(),
          isPlatformAdmin: true,
          edition,
          embed: NOT_EMBEDDED,
          checkAccess: ALLOW_ALL,
        }),
      ).toBe(true);
    },
  );

  it('stays hidden on community', () => {
    expect(
      staticPageUtils.isVisible({
        page: usagePage(),
        isPlatformAdmin: true,
        edition: ApEdition.COMMUNITY,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(false);
  });
});

describe('global search history entries', () => {
  it('drops a page entry that is no longer a search page', () => {
    expect(
      staticPageUtils.isVisibleInHistory({
        entry: { id: 'page-impact', type: 'page' },
        isPlatformAdmin: true,
        edition: ApEdition.CLOUD,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(false);
  });

  it('keeps an admin-only page entry for a platform admin', () => {
    expect(
      staticPageUtils.isVisibleInHistory({
        entry: { id: 'page-platform-analytics', type: 'page' },
        isPlatformAdmin: true,
        edition: ApEdition.CLOUD,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(true);
  });

  it('drops an admin-only page entry for a non-admin', () => {
    expect(
      staticPageUtils.isVisibleInHistory({
        entry: { id: 'page-platform-analytics', type: 'page' },
        isPlatformAdmin: false,
        edition: ApEdition.CLOUD,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(false);
  });

  it('keeps entries that are not pages', () => {
    expect(
      staticPageUtils.isVisibleInHistory({
        entry: { id: 'flow-123', type: 'flow' },
        isPlatformAdmin: false,
        edition: ApEdition.CLOUD,
        embed: NOT_EMBEDDED,
        checkAccess: ALLOW_ALL,
      }),
    ).toBe(true);
  });
});

describe('global search embed and permissions', () => {
  const base = {
    isPlatformAdmin: true,
    edition: ApEdition.CLOUD,
    checkAccess: ALLOW_ALL,
  };

  it('hides Tables when the embed hides tables', () => {
    expect(
      staticPageUtils.isVisible({
        ...base,
        page: pageAt({ href: '/tables' }),
        embed: { isEmbedded: true, hideTables: true },
      }),
    ).toBe(false);
  });

  it('hides Tables without the read tables permission', () => {
    expect(
      staticPageUtils.isVisible({
        ...base,
        page: pageAt({ href: '/tables' }),
        embed: NOT_EMBEDDED,
        checkAccess: () => false,
      }),
    ).toBe(false);
  });

  it('hides admin pages in an embed', () => {
    expect(
      staticPageUtils.isVisible({
        ...base,
        page: pageAt({ href: '/platform/billing' }),
        embed: { isEmbedded: true, hideTables: false },
      }),
    ).toBe(false);
  });

  it('points Workers and Triggers at the Health tabs', () => {
    expect(STATIC_PAGES.map((page) => page.href)).toEqual(
      expect.arrayContaining([
        '/platform/health/workers',
        '/platform/health/triggers',
      ]),
    );
  });
});

function tiersPage(): StaticPage {
  return pageAt({ href: '/platform/ai/tiers' });
}

function usagePage(): StaticPage {
  return pageAt({ href: '/platform/ai/usage' });
}

function pageAt({ href }: { href: string }): StaticPage {
  const page = STATIC_PAGES.find((candidate) => candidate.href === href);
  if (page === undefined) {
    throw new Error(`${href} is missing from global search`);
  }
  return page;
}
