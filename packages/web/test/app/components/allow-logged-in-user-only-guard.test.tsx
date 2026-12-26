/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AllowOnlyLoggedInUserOnlyGuard } from '@/app/components/allow-logged-in-user-only-guard';
import { authenticationSession } from '@/lib/authentication-session';

const embed = vi.hoisted(() => ({ value: false }));

vi.mock('@/lib/ap-browser-storage', () => ({
  isEmbedDocument: () => embed.value,
}));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: {
    isLoggedIn: () => false,
    isOnboarding: () => false,
    logOut: vi.fn(),
  },
}));
vi.mock('@/features/billing', () => ({ AutomaticTrialActivation: () => null }));
vi.mock('@/features/projects', () => ({
  projectCollectionUtils: { useCurrentProject: () => ({}) },
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlags: () => ({}) },
}));
vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: { useCurrentPlatform: () => ({}) },
}));

function openGuardAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/flows',
        element: (
          <AllowOnlyLoggedInUserOnlyGuard>
            protected page
          </AllowOnlyLoggedInUserOnlyGuard>
        ),
      },
      { path: '/sign-in', element: <>sign-in page</> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('AllowOnlyLoggedInUserOnlyGuard with an expired session', () => {
  afterEach(() => {
    cleanup();
    vi.mocked(authenticationSession.logOut).mockClear();
  });

  it('stays put in the embed instead of navigating to sign-in', () => {
    embed.value = true;

    const router = openGuardAt('/flows');

    expect(authenticationSession.logOut).toHaveBeenCalled();
    expect(router.state.location.pathname).toBe('/flows');
    expect(screen.queryByText('sign-in page')).toBeNull();
    expect(screen.queryByText('protected page')).toBeNull();
  });

  it('navigates to sign-in outside the embed', () => {
    embed.value = false;

    const router = openGuardAt('/flows');

    expect(router.state.location.pathname).toBe('/sign-in');
    expect(screen.getByText('sign-in page')).toBeTruthy();
  });
});
