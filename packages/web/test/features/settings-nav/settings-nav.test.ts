import { describe, expect, it, vi } from 'vitest';

import { settingsCatalog, settingsHighlight } from '@/features/settings-nav';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('settingsHighlight.pathFor', () => {
  it('opens the page that holds a named setting', () => {
    expect(settingsHighlight.pathFor('space.approval')).toBe(
      '/settings/space/general?setting=space.approval',
    );
    expect(settingsHighlight.pathFor('org.ai-tiers')).toBe(
      '/settings/org/ai/tiers?setting=org.ai-tiers',
    );
  });

  it('opens a page by its id', () => {
    expect(settingsHighlight.pathFor('org-people')).toBe(
      '/settings/org/people?setting=org-people',
    );
  });

  it('returns null for an unknown id', () => {
    expect(settingsHighlight.pathFor('nope')).toBeNull();
  });
});

describe('settingsCatalog', () => {
  it('points every named setting at a page that exists', () => {
    const pageIds = settingsCatalog.pages.map((page) => page.id);
    settingsCatalog.settings.forEach((setting) =>
      expect(pageIds).toContain(setting.page),
    );
  });

  it('finds the deepest page for a sub-path', () => {
    expect(settingsCatalog.pageForPath('/settings/org/apps/sets/abc')?.id).toBe(
      'org-apps',
    );
    expect(settingsCatalog.pageForPath('/settings/org/ai/tiers')?.id).toBe(
      'org-ai',
    );
  });
});
