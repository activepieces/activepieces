/**
 * @vitest-environment jsdom
 */
import { matchRoutes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { settingsRoutes } from '@/app/routes/settings/settings-routes';
import { settingsCatalog, settingsHighlight } from '@/features/settings-nav';

vi.mock('i18next', () => ({ t: (key: string) => key }));

const CATCH_ALL = new Set(['/settings/*', '/settings/:section']);

function matchedPath(path: string): string | undefined {
  return matchRoutes(settingsRoutes, path)?.at(-1)?.route.path;
}

describe('settings routes', () => {
  it('has a real route for every settings page', () => {
    settingsCatalog.pages.forEach((page) => {
      expect(CATCH_ALL.has(matchedPath(page.path) ?? '/settings/*')).toBe(
        false,
      );
    });
  });

  it('has a real route for every named setting, tabs included', () => {
    settingsCatalog.settings.forEach((setting) => {
      const path = settingsHighlight.pathFor(setting.id)?.split('?')[0];
      expect(path).toBeDefined();
      expect(CATCH_ALL.has(matchedPath(path ?? '') ?? '/settings/*')).toBe(
        false,
      );
    });
  });

  it('opens tabbed settings on their tab', () => {
    expect(settingsHighlight.pathFor('org.roles')).toBe(
      '/settings/org/people/roles?setting=org.roles',
    );
    expect(settingsHighlight.pathFor('org.app-sets')).toBe(
      '/settings/org/apps/sets?setting=org.app-sets',
    );
    expect(settingsHighlight.pathFor('org.ai-capabilities')).toBe(
      '/settings/org/ai/capabilities?setting=org.ai-capabilities',
    );
    expect(settingsHighlight.pathFor('org.ai-usage')).toBe(
      '/settings/org/ai/usage?setting=org.ai-usage',
    );
    expect(settingsHighlight.pathFor('system.workers')).toBe(
      '/settings/system/health/workers?setting=system.workers',
    );
  });
});
