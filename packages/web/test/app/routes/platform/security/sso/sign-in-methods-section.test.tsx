/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-node-access -- @testing-library/jest-dom is not a dependency of packages/web */
/* eslint-disable jest-dom/prefer-to-have-text-content -- @testing-library/jest-dom is not a dependency of packages/web */
import { PlatformWithoutSensitiveData } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { platformApiMock } = vi.hoisted(() => ({
  platformApiMock: { update: vi.fn() },
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/api/platforms-api', () => ({ platformApi: platformApiMock }));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: {
    queryKey: ['flags'],
    useFlag: (id: string) => ({
      data: id === 'EDITION' ? 'ee' : { google: true },
    }),
  },
}));

vi.mock('@/features/platform-admin', async () => ({
  ssoMutations: (await import('@/features/platform-admin/hooks/sso-hooks'))
    .ssoMutations,
  emailDomainQueries: {
    useEmailDomains: () => ({ isSuccess: true }),
    useVerifiedDomains: () => [],
  },
}));

vi.mock('@/components/ui/dialog', async () => {
  const { createContext, useContext } = await import('react');
  const DialogContext = createContext(false);
  return {
    Dialog: ({
      children,
      open,
    }: React.PropsWithChildren<{ open: boolean }>) => (
      <DialogContext.Provider value={open}>{children}</DialogContext.Provider>
    ),
    DialogTrigger: ({ children }: React.PropsWithChildren) => <>{children}</>,
    DialogContent: ({ children }: React.PropsWithChildren) => (
      <div
        role="dialog"
        data-state={useContext(DialogContext) ? 'open' : 'closed'}
      >
        {children}
      </div>
    ),
    DialogHeader: ({ children }: React.PropsWithChildren) => (
      <div>{children}</div>
    ),
    DialogTitle: ({ children }: React.PropsWithChildren) => (
      <div>{children}</div>
    ),
    DialogDescription: ({ children }: React.PropsWithChildren) => (
      <div>{children}</div>
    ),
    DialogFooter: ({ children }: React.PropsWithChildren) => (
      <div>{children}</div>
    ),
  };
});

import { SignInMethodsSection } from '@/app/routes/platform/security/sso/sign-in-methods-section';

function mount() {
  const platform = {
    id: 'platform-1',
    googleAuthEnabled: false,
    emailAuthEnabled: true,
    federatedAuthProviders: {},
  } as unknown as PlatformWithoutSensitiveData;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <SignInMethodsSection
          platform={platform}
          refetch={async () => undefined}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function googleDialog() {
  const dialog = screen
    .getAllByRole('dialog')
    .find((element) => element.textContent?.includes('Google sign-in'));
  if (!dialog) {
    throw new Error('no Google dialog');
  }
  return dialog;
}

function confirmButton(dialog: HTMLElement) {
  const button = Array.from(dialog.querySelectorAll('button')).find(
    (element) => element.textContent === 'Turn on',
  );
  if (!button) {
    throw new Error('no confirm button');
  }
  return button;
}

describe('SignInMethodsSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platformApiMock.update.mockResolvedValue(undefined);
  });

  it('sends no request from a Google dialog that is closing, and keeps its text while it closes', async () => {
    mount();
    fireEvent.click(
      screen.getByRole('switch', { name: 'Continue with Google' }),
    );
    expect(googleDialog().dataset.state).toBe('open');

    fireEvent.click(confirmButton(googleDialog()));
    await waitFor(() => expect(googleDialog().dataset.state).toBe('closed'));
    expect(platformApiMock.update).toHaveBeenCalledWith(
      { googleAuthEnabled: true },
      'platform-1',
    );
    expect(googleDialog().textContent).toContain('Turn on Google sign-in?');

    fireEvent.click(confirmButton(googleDialog()));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(platformApiMock.update).toHaveBeenCalledTimes(1);
  });
});
