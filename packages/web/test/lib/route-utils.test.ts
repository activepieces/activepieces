import { Permission } from '@activepieces/core-utils';
import { describe, expect, it, vi } from 'vitest';

import { determineDefaultRoute } from '@/lib/route-utils';

const session = vi.hoisted(() => ({ projectId: 'p1' as string | null }));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: {
    appendProjectRoutePrefix: (path: string) => path,
    getProjectId: () => session.projectId,
  },
}));

const allow =
  (permissions: Permission[]) =>
  (permission: Permission): boolean =>
    permissions.includes(permission);

describe('determineDefaultRoute', () => {
  it('lands on Home when the role can see a Home section', () => {
    expect(
      determineDefaultRoute({ checkAccess: allow([Permission.READ_FLOW]) }),
    ).toBe('/home');
    expect(
      determineDefaultRoute({ checkAccess: allow([Permission.READ_RUN]) }),
    ).toBe('/home');
    expect(
      determineDefaultRoute({
        checkAccess: allow([Permission.READ_APP_CONNECTION]),
        chatEnabled: true,
      }),
    ).toBe('/home');
  });

  it('keeps the old landing when embedded', () => {
    expect(
      determineDefaultRoute({
        checkAccess: allow([Permission.READ_FLOW]),
        embedded: true,
      }),
    ).toBe('/flows');
    expect(
      determineDefaultRoute({
        checkAccess: allow([Permission.READ_RUN]),
        chatEnabled: true,
        embedded: true,
      }),
    ).toBe('/runs');
  });

  it('falls back to the first readable page without Home sections', () => {
    expect(
      determineDefaultRoute({ checkAccess: allow([Permission.READ_TABLE]) }),
    ).toBe('/tables');
    expect(
      determineDefaultRoute({
        checkAccess: allow([Permission.READ_TABLE]),
        chatEnabled: true,
      }),
    ).toBe('/tables');
    expect(determineDefaultRoute({ checkAccess: () => false })).toBe(
      '/settings',
    );
  });

  it('skips Home when there is no current project, and never lands on a chat page', () => {
    session.projectId = null;
    expect(
      determineDefaultRoute({
        checkAccess: allow([Permission.READ_FLOW]),
        chatEnabled: true,
      }),
    ).toBe('/flows');
    session.projectId = 'p1';
  });
});
