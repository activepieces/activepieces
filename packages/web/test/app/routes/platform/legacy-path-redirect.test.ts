import { describe, expect, it } from 'vitest';

import { legacyPathUtils } from '@/app/routes/platform/legacy-path-redirect';

describe('legacyPathUtils.resolve', () => {
  it.each([
    ['/platform/security/sso', '/platform/sso'],
    ['/platform/security/embed', '/platform/embedding'],
    ['/platform/security/project-roles', '/platform/users/roles'],
    ['/platform/setup/connections', '/platform/connections'],
    ['/platform/setup/usage', '/platform/billing'],
    ['/platform/infrastructure/triggers', '/platform/health/triggers'],
    ['/platform/infrastructure/configurations', '/platform/general'],
    ['/platform/setup/branding', '/platform/general'],
    ['/platform/setup/ai-capabilities', '/platform/ai/capabilities'],
    ['/platform/setup/ai/capabilities', '/platform/ai/capabilities'],
    [
      '/platform/setup/pieces/piece-sets/abc123',
      '/platform/pieces/piece-sets/abc123',
    ],
    ['/platform/setup/billing/success', '/platform/billing/success'],
    [
      '/platform/infrastructure/event-destinations',
      '/platform/audit-log/streaming',
    ],
    ['/platform/infrastructure/workers/groups', '/platform/workers/groups'],
    ['/platform/infrastructure/health/queue', '/platform/health/queue'],
    ['/platform/setup', '/platform/ai'],
    ['/platform/security', '/platform/audit-log'],
    ['/platform/infrastructure', '/platform/health'],
  ])('%s -> %s', (from, to) => {
    expect(legacyPathUtils.resolve(from)).toBe(to);
  });

  it('drops an unknown sub-path under a retired group folder', () => {
    expect(legacyPathUtils.resolve('/platform/setup/unknown')).toBe(
      '/platform/ai',
    );
    expect(legacyPathUtils.resolve('/platform/security/unknown/x')).toBe(
      '/platform/audit-log',
    );
  });

  it('does not treat a longer sibling segment as a match', () => {
    expect(legacyPathUtils.resolve('/platform/setup/ai-capabilities')).not.toBe(
      '/platform/ai-capabilities',
    );
  });
});

describe('legacyPathUtils.toSettings', () => {
  it.each([
    ['/platform/users/roles', '/settings/org/people/roles'],
    ['/platform/projects', '/settings/org/spaces'],
    ['/platform/pieces/piece-sets/abc', '/settings/org/apps/sets/abc'],
    ['/platform/sso/saml', '/settings/org/sign-in/saml'],
    ['/platform/workers/groups', '/settings/system/worker-groups'],
    ['/platform/workers', '/settings/system/workers'],
    ['/platform/health/queue', '/settings/system/health/queue'],
    ['/platform/triggers', '/settings/system/health/triggers'],
    ['/platform/connections/global', '/settings/org/connections'],
    [
      '/platform/audit-log/streaming/new',
      '/settings/org/audit-log/streaming/new',
    ],
    ['/platform/ai/usage/flows/f1', '/settings/org/ai/usage/flows/f1'],
    ['/platform', '/settings/org'],
    ['/platform/unknown', '/settings/org/unknown'],
  ])('%s -> %s', (from, to) => {
    expect(legacyPathUtils.toSettings(from)).toBe(to);
  });

  it('resolves a retired group folder before mapping it to Settings', () => {
    expect(
      legacyPathUtils.toSettings(
        legacyPathUtils.resolveLegacy('/platform/security/sso'),
      ),
    ).toBe('/settings/org/sign-in');
    expect(
      legacyPathUtils.toSettings(legacyPathUtils.resolveLegacy('/impact')),
    ).toBe('/settings/org/analytics');
  });
});
