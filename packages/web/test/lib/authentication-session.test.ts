/**
 * @vitest-environment jsdom
 */
import {
  AuthenticationResponse,
  PlatformRole,
  UserStatus,
} from '@activepieces/shared';
import { ActivepiecesClientEventName } from 'ee-embed-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticationApi } from '@/api/authentication-api';
import { authenticationSession } from '@/lib/authentication-session';

vi.mock('@/api/authentication-api', () => ({
  authenticationApi: {
    switchPlatform: vi.fn(),
  },
}));

vi.mock('@/app/query-client', () => ({
  queryClient: {
    invalidateQueries: vi.fn(),
  },
}));

const switchPlatform = vi.mocked(authenticationApi.switchPlatform);

describe('authenticationSession', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem('projectId', 'project-on-previous-platform');
    vi.stubGlobal('location', { href: '' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    switchPlatform.mockReset();
  });

  it('forgets the previous project when switching to a platform where they have none', async () => {
    switchPlatform.mockResolvedValue(
      switchResponse({ platformId: 'platform-b', projectId: null }),
    );

    await authenticationSession.switchToPlatform('platform-b');

    expect(authenticationSession.getProjectId()).toBeNull();
  });

  it('saves the project the switch lands in', async () => {
    switchPlatform.mockResolvedValue(
      switchResponse({ platformId: 'platform-b', projectId: 'project-b' }),
    );

    await authenticationSession.switchToPlatform('platform-b');

    expect(authenticationSession.getProjectId()).toBe('project-b');
  });

  it('forgets the previous project when signing in lands where they have none', () => {
    authenticationSession.saveResponse(
      switchResponse({ platformId: 'platform-b', projectId: null }),
      false,
    );

    expect(authenticationSession.getProjectId()).toBeNull();
  });

  it('keeps this tab in its project when another tab switches project', () => {
    signIn({ platformId: 'platform-a', projectId: 'project-a' });

    window.localStorage.setItem('projectId', 'project-b');

    expect(authenticationSession.getProjectId()).toBe('project-a');
  });

  it('opens a new tab in the last project used, then keeps it', () => {
    signIn({ platformId: 'platform-a', projectId: 'project-a' });
    window.sessionStorage.clear();

    expect(authenticationSession.getProjectId()).toBe('project-a');

    window.localStorage.setItem('projectId', 'project-b');

    expect(authenticationSession.getProjectId()).toBe('project-a');
  });

  it('follows another tab that signed in as someone else', () => {
    signIn({ platformId: 'platform-a', projectId: 'project-a' });

    window.localStorage.setItem(
      'token',
      userToken({ platformId: 'platform-a', userId: 'user-2' }),
    );
    window.localStorage.setItem('projectId', 'project-b');

    expect(authenticationSession.getProjectId()).toBe('project-b');
  });

  it('reads a malformed token as signed out instead of throwing', () => {
    window.localStorage.setItem('token', 'not-a-jwt');

    expect(authenticationSession.getCurrentUserId()).toBeNull();
    expect(authenticationSession.getPlatformId()).toBeNull();
    expect(authenticationSession.isOnboarding()).toBe(false);
    expect(authenticationSession.isLoggedIn()).toBe(false);
  });

  it('follows another tab that switched platform', () => {
    signIn({ platformId: 'platform-a', projectId: 'project-a' });

    window.localStorage.setItem(
      'token',
      userToken({ platformId: 'platform-b' }),
    );
    window.localStorage.setItem('projectId', 'project-b');

    expect(authenticationSession.getProjectId()).toBe('project-b');
  });
});

describe('authenticationSession in the embed document', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('tells the host app instead of navigating to sign-in on log out', async () => {
    const session = await loadSessionAt('/embed');
    const postMessage = vi.spyOn(window, 'postMessage');
    vi.stubGlobal('location', { pathname: '/embed', href: '' });

    session.logOut();

    expect(window.location.href).toBe('');
    expect(postMessage).toHaveBeenCalledWith(
      {
        type: ActivepiecesClientEventName.CLIENT_AUTHENTICATION_FAILED,
        data: {},
      },
      '*',
    );
  });

  it('still navigates to sign-in on log out outside the embed document', async () => {
    const session = await loadSessionAt('/flows');
    vi.stubGlobal('location', { pathname: '/flows', href: '' });

    session.logOut();

    expect(window.location.href).toBe('/sign-in');
  });

  it('ignores a token left in localStorage until the vendor JWT is exchanged', async () => {
    window.localStorage.setItem('token', userToken({ platformId: 'stale' }));

    const session = await loadSessionAt('/embed');

    expect(session.getToken()).toBeNull();
    expect(session.isLoggedIn()).toBe(false);
  });

  it('ignores a token left in sessionStorage until the vendor JWT is exchanged', async () => {
    window.sessionStorage.setItem('token', userToken({ platformId: 'stale' }));

    const session = await loadSessionAt('/embed');

    expect(session.getToken()).toBeNull();
  });

  it('uses the exchanged token once the embed has authenticated', async () => {
    window.localStorage.setItem('token', userToken({ platformId: 'stale' }));
    const session = await loadSessionAt('/embed');
    const exchanged = switchResponse({
      platformId: 'platform-a',
      projectId: 'project-a',
    });

    session.saveResponse(exchanged, true);

    expect(session.getToken()).toBe(exchanged.token);
  });

  it('still reads the stored token outside the embed document', async () => {
    const stored = userToken({ platformId: 'platform-a' });
    window.localStorage.setItem('token', stored);

    const session = await loadSessionAt('/flows');

    expect(session.getToken()).toBe(stored);
  });
});

async function loadSessionAt(pathname: string) {
  window.history.replaceState({}, '', pathname);
  vi.resetModules();
  const loaded = await import('@/lib/authentication-session');
  return loaded.authenticationSession;
}

function signIn({
  platformId,
  projectId,
}: {
  platformId: string;
  projectId: string;
}): void {
  authenticationSession.saveResponse(
    switchResponse({ platformId, projectId }),
    false,
  );
}

function switchResponse({
  platformId,
  projectId,
}: {
  platformId: string;
  projectId: string | null;
}): AuthenticationResponse {
  return {
    id: 'user-1',
    platformId,
    projectId,
    token: userToken({ platformId }),
    platformRole: PlatformRole.MEMBER,
    status: UserStatus.ACTIVE,
    externalId: null,
    verified: true,
    firstName: 'Maya',
    lastName: 'Doe',
    email: 'maya@example.com',
    trackEvents: false,
    newsLetter: false,
  };
}

function userToken({
  platformId,
  userId = 'user-1',
}: {
  platformId: string;
  userId?: string;
}): string {
  const encode = (value: object): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ id: userId, type: 'USER', platform: { id: platformId } }),
    'signature',
  ].join('.');
}
