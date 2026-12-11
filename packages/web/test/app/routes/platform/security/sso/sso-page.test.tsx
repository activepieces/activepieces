/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute -- @testing-library/jest-dom is not a dependency of packages/web */
import { SsoDomainVerificationStatus } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import * as React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

const {
  toastMock,
  platformApiMock,
  emailDomainApiMock,
  ssoProviderApiMock,
  providerState,
  domainState,
  platformState,
  refetchMock,
  flagState,
} = vi.hoisted(() => {
  function initialFlagState(): {
    edition: string;
    thirdPartyProviders: Record<string, boolean>;
  } {
    return { edition: 'ee', thirdPartyProviders: { google: false } };
  }
  const state: { current: Record<string, unknown> } = { current: {} };
  return {
    flagState: initialFlagState(),
    toastMock: { success: vi.fn(), error: vi.fn(), message: vi.fn() },
    platformApiMock: { update: vi.fn() },
    emailDomainApiMock: {
      list: vi.fn(),
      add: vi.fn(),
      verify: vi.fn(),
      remove: vi.fn(),
    },
    ssoProviderApiMock: {
      list: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    },
    providerState: { current: null as unknown[] | null },
    domainState: { current: [] as unknown[] },
    platformState: state,
    refetchMock: vi.fn(async () => undefined),
  };
});

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string | number>) =>
    Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, String(value)),
      key,
    ),
}));

vi.mock('sonner', () => ({ toast: toastMock }));

vi.mock('@/lib/api', () => ({
  api: {
    extractServerErrorMessage: (error: unknown, fallback: string) =>
      error instanceof Error ? error.message : fallback,
    isApError: (error: unknown, code: string) =>
      error instanceof Error && error.message === code,
  },
}));

vi.mock('@/api/platforms-api', () => ({ platformApi: platformApiMock }));

vi.mock('@/features/platform-admin/api/email-domain-api', () => ({
  emailDomainApi: emailDomainApiMock,
}));

vi.mock('@/features/platform-admin/api/sso-provider-api', () => ({
  ssoProviderApi: ssoProviderApiMock,
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: platformState.current,
      refetch: refetchMock,
    }),
  },
}));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: {
    queryKey: ['flags'],
    useFlag: (id: string) => ({
      data:
        id === 'EDITION'
          ? flagState.edition
          : id === 'THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP'
          ? flagState.thirdPartyProviders
          : 'https://cloud.test/acs',
    }),
  },
}));

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: React.PropsWithChildren) => <>{children}</>,
  DropdownMenuTrigger: ({ children }: React.PropsWithChildren) => (
    <>{children}</>
  ),
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => (
    <div>{children}</div>
  ),
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({
    children,
    onSelect,
    disabled,
  }: React.PropsWithChildren<{
    onSelect?: (event: { preventDefault: () => void }) => void;
    disabled?: boolean;
    variant?: string;
  }>) => (
    <div
      role="menuitem"
      aria-disabled={disabled}
      onClick={() => onSelect?.({ preventDefault: () => undefined })}
    >
      {children}
    </div>
  ),
}));

vi.mock('@/components/ui/dialog', async () => {
  const { createContext, useContext } = await import('react');
  const DialogContext = createContext<{
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }>({ open: false, onOpenChange: () => undefined });
  return {
    Dialog: ({
      children,
      open,
      onOpenChange,
    }: React.PropsWithChildren<{
      open: boolean;
      onOpenChange: (open: boolean) => void;
    }>) => (
      <DialogContext.Provider value={{ open, onOpenChange }}>
        {children}
      </DialogContext.Provider>
    ),
    DialogTrigger: ({ children }: React.PropsWithChildren) => {
      const { onOpenChange } = useContext(DialogContext);
      return <span onClick={() => onOpenChange(true)}>{children}</span>;
    },
    DialogContent: ({ children }: React.PropsWithChildren) => {
      const { open } = useContext(DialogContext);
      return open ? <div role="dialog">{children}</div> : null;
    },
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

vi.mock('@/components/ui/button', () => ({
  Button: ({
    children,
    asChild: _asChild,
    variant: _variant,
    size: _size,
    loading: _loading,
    ...props
  }: React.ComponentProps<'button'> & {
    asChild?: boolean;
    variant?: string;
    size?: string;
    loading?: boolean;
  }) => (
    <button type="button" {...props}>
      {children}
    </button>
  ),
}));

import { SSOPage } from '@/app/routes/platform/security/sso';
import { SamlSetupPage } from '@/app/routes/platform/security/sso/saml-setup-page';

const pendingDomain = {
  id: 'domain-1',
  created: '2026-10-14T00:00:00.000Z',
  updated: '2026-10-14T00:00:00.000Z',
  platformId: 'platform-1',
  domain: 'acme.com',
  verificationStatus: SsoDomainVerificationStatus.PENDING_VERIFICATION,
  verificationRecordName: '_activepieces.acme.com',
  verificationRecordValue: 'ap-verify=1',
  peopleCount: 0,
};

const verifiedDomain = {
  ...pendingDomain,
  verificationStatus: SsoDomainVerificationStatus.VERIFIED,
};

const otherVerifiedDomain = {
  ...verifiedDomain,
  id: 'domain-2',
  domain: 'ap.com',
};

const samlConfig = { idpMetadata: '<xml />', idpCertificate: 'cert' };

const enabledProvider = {
  id: 'provider-1',
  created: '2026-10-14T00:00:00.000Z',
  updated: '2026-10-14T00:00:00.000Z',
  platformId: 'platform-1',
  protocol: 'SAML',
  status: 'ENABLED',
};

const disabledProvider = { ...enabledProvider, status: 'DISABLED' };

describe('SSOPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platformApiMock.update.mockResolvedValue(undefined);
    mockEmailDomainApi();
    mockSsoProviderApi();
    setProviders(null);
    setDomains([]);
    setPlatform({});
    flagState.edition = 'ee';
    flagState.thirdPartyProviders = { google: false };
  });

  it('shows the empty states when nothing is set up', async () => {
    await mount();

    expect(screen.getByText('No domain verified')).toBeDefined();
    expect(screen.getByText('No allowed domains')).toBeDefined();
    expect(findButton('Set up')).toBeDefined();
    expect(screen.queryByText('Connected')).toBeNull();
  });

  it('adds a domain from its own dialog, not the SAML walkthrough', async () => {
    await mount();

    click(findButton('Add domain'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Add a domain')).toBeDefined();
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: ' Acme.com ' },
    });
    await waitFor(() =>
      expect(findButton('Add domain', dialog)?.disabled).toBe(false),
    );
    click(findButton('Add domain', dialog));

    await waitFor(() =>
      expect(emailDomainApiMock.add).toHaveBeenCalledWith({
        domain: 'acme.com',
      }),
    );
  });

  it('lets the admin add a domain again after a refused add once the plan allows it', async () => {
    setPlatform({
      plan: { ssoEnabled: true, multipleEmailDomainsEnabled: true },
    });
    setDomains([pendingDomain]);
    emailDomainApiMock.add.mockRejectedValue(new Error('FEATURE_DISABLED'));
    refetchMock.mockImplementation(async () => {
      setPlatform({});
      return undefined;
    });
    await mount();

    click(findButton('Add domain'));
    const addDialog = screen.getByRole('dialog');
    fireEvent.change(within(addDialog).getByRole('textbox'), {
      target: { value: 'beta.com' },
    });
    await waitFor(() =>
      expect(findButton('Add domain', addDialog)?.disabled).toBe(false),
    );
    click(findButton('Add domain', addDialog));
    await waitFor(() => expect(refetchMock).toHaveBeenCalled());

    setDomains([]);
    click(menuItem('Cancel verification'));
    click(findButton('Cancel verification', screen.getByRole('dialog')));
    await waitFor(() => expect(screen.queryByText('acme.com')).toBeNull());

    click(findButton('Add domain'));
    expect(
      within(screen.getByRole('dialog')).getByText('Add a domain'),
    ).toBeDefined();
  });

  it('shows the domain another admin added and the upsell when an add is refused', async () => {
    await mount();
    setDomains([pendingDomain]);
    emailDomainApiMock.add.mockRejectedValue(new Error('FEATURE_DISABLED'));

    click(findButton('Add domain'));
    const addDialog = screen.getByRole('dialog');
    fireEvent.change(within(addDialog).getByRole('textbox'), {
      target: { value: 'beta.com' },
    });
    await waitFor(() =>
      expect(findButton('Add domain', addDialog)?.disabled).toBe(false),
    );
    click(findButton('Add domain', addDialog));

    expect(await screen.findByText('acme.com')).toBeDefined();
    expect(await screen.findByText('Unlock multiple domains')).toBeDefined();
  });

  it('shows a domain being verified and continues verifying from its menu', async () => {
    setDomains([pendingDomain]);
    emailDomainApiMock.verify.mockResolvedValue(pendingDomain);
    await mount();

    expect(screen.getByText('acme.com')).toBeDefined();
    expect(screen.getByText('Verifying')).toBeDefined();
    click(menuItem('Continue verifying'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Verify acme.com')).toBeDefined();
    expect(within(dialog).getByText('Verify later')).toBeDefined();
    click(findButton('Verify DNS', dialog));

    await waitFor(() =>
      expect(emailDomainApiMock.verify).toHaveBeenCalledWith('domain-1'),
    );
    await waitFor(() =>
      expect(toastMock.message).toHaveBeenCalledWith(
        'TXT record not found yet — DNS can take a few minutes.',
      ),
    );
  });

  it('cancels a verification in progress', async () => {
    setDomains([pendingDomain]);
    await mount();

    click(menuItem('Cancel verification'));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Cancel verifying acme.com?'),
    ).toBeDefined();
    click(findButton('Cancel verification', dialog));

    await waitFor(() =>
      expect(emailDomainApiMock.remove).toHaveBeenCalledWith('domain-1'),
    );
  });

  it('shows which day of the 7-day window a pending domain is on', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.setSystemTime(new Date('2026-10-16T12:00:00.000Z'));
    setDomains([pendingDomain]);
    await mount();

    expect(screen.getByText('Waiting for DNS · day 3 of 7')).toBeDefined();
  });

  it('stays on day 7 once the window has passed but the domain is not dropped yet', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.setSystemTime(new Date('2026-10-21T00:30:00.000Z'));
    setDomains([pendingDomain]);
    await mount();

    expect(screen.getByText('Waiting for DNS · day 7 of 7')).toBeDefined();
    expect(screen.queryByText('Waiting for DNS · day 8 of 7')).toBeNull();
  });

  it('shows a verified domain without the DNS check', async () => {
    setDomains([verifiedDomain]);
    await mount();

    expect(screen.getByText('Verified')).toBeDefined();
    expect(screen.queryByText('Check DNS again')).toBeNull();
  });

  it('shows the TXT record from the domain menu', async () => {
    setDomains([verifiedDomain]);
    await mount();

    click(menuItem('View DNS record'));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('DNS record for acme.com')).toBeDefined();
    expect(within(dialog).getByDisplayValue('ap-verify=1')).toBeDefined();
  });

  it('removes the domain and turns off single sign-on in one request', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      id: 'platform-1',
      federatedAuthProviders: { saml: samlConfig },
    });
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText('Remove acme.com and turn off single sign-on?'),
    ).toBeDefined();
    expect(
      within(dialog).getByText(
        'People who use single sign-on will have to sign in another way. The SAML setup is kept, so you can turn it back on after you verify a domain again.',
      ),
    ).toBeDefined();
    expect(findButton('Remove and turn off', dialog)?.disabled).toBe(true);
    typeToConfirm(dialog, 'acme.com');
    click(findButton('Remove and turn off', dialog));

    await waitFor(() =>
      expect(emailDomainApiMock.remove).toHaveBeenCalledWith('domain-1'),
    );
    expect(emailDomainApiMock.remove).toHaveBeenCalledTimes(1);
    expect(platformApiMock.update).not.toHaveBeenCalled();
  });

  it('shows single sign-on off right after removing the last domain turns it off', async () => {
    setDomains([verifiedDomain]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    setProviders([enabledProvider]);
    emailDomainApiMock.remove.mockImplementation(async () => {
      setDomains([]);
      setProviders([{ ...enabledProvider, status: 'DISABLED' }]);
    });
    await mount();
    expect(samlSwitch().getAttribute('aria-checked')).toBe('true');

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    typeToConfirm(dialog, 'acme.com');
    click(findButton('Remove and turn off', dialog));

    await waitFor(() =>
      expect(samlSwitch().getAttribute('aria-checked')).toBe('false'),
    );
  });

  it('warns that no other sign-in method is on before removing a domain with SAML connected', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
      emailAuthEnabled: false,
    });
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).getByText(
        "You can't do this while single sign-on is the only way to sign in. Turn on email or Google sign-in first.",
      ),
    ).toBeDefined();
  });

  it('blocks removing the domain when SAML is the only working sign-in method', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
      emailAuthEnabled: false,
    });
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).queryByLabelText('Type acme.com to confirm'),
    ).toBeNull();
    expect(findButton('Remove and turn off', dialog)?.disabled).toBe(true);
  });

  it('does not warn about other sign-in methods while Google sign-in is on', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
      emailAuthEnabled: false,
      googleAuthEnabled: true,
    });
    flagState.thirdPartyProviders = { google: true };
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).queryByText(
        "You can't do this while single sign-on is the only way to sign in. Turn on email or Google sign-in first.",
      ),
    ).toBeNull();
  });

  it('still warns when the Google switch is on but Google sign-in is not set up', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
      emailAuthEnabled: false,
      googleAuthEnabled: true,
    });
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).getByText(
        "You can't do this while single sign-on is the only way to sign in. Turn on email or Google sign-in first.",
      ),
    ).toBeDefined();
  });

  it('drops the add-your-company-domain hint once the company domain is listed', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      allowedAuthDomains: ['acme.com', 'contractors.io'],
    });
    await mount();

    expect(
      screen.queryByText(
        "Add your company domain too, or people at your company can't join or sign in with email and password.",
      ),
    ).toBeNull();
  });

  it('keeps the remove dialog open with the server error when removing the domain fails', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
    });
    emailDomainApiMock.remove.mockRejectedValue(new Error('Request failed'));
    await mount();

    click(menuItem('Remove domain'));
    typeToConfirm(screen.getByRole('dialog'), 'acme.com');
    click(findButton('Remove and turn off', screen.getByRole('dialog')));

    await within(screen.getByRole('dialog')).findByText('Request failed');
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it('on self-hosted, says single sign-on can be turned back on when the last domain goes while SAML is set up but off', async () => {
    setDomains([verifiedDomain]);
    setProviders([{ ...enabledProvider, status: 'DISABLED' }]);
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).getByText(
        "To turn single sign-on back on, you'll need to verify a domain again with a new DNS record.",
      ),
    ).toBeDefined();
  });

  it('on self-hosted, only mentions the DNS record when other domains remain while SAML is set up but off', async () => {
    setDomains([verifiedDomain, otherVerifiedDomain]);
    setProviders([{ ...enabledProvider, status: 'DISABLED' }]);
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).getByText(
        "To verify acme.com again, you'll need a new DNS record.",
      ),
    ).toBeDefined();
  });

  it('removes a domain that has no SAML connection', async () => {
    setDomains([verifiedDomain]);
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(
        "To set up single sign-on later, you'll need to verify the domain again with a new DNS record.",
      ),
    ).toBeDefined();
    typeToConfirm(dialog, 'acme.com');
    click(findButton('Remove domain', dialog));

    await waitFor(() =>
      expect(emailDomainApiMock.remove).toHaveBeenCalledWith('domain-1'),
    );
    expect(platformApiMock.update).not.toHaveBeenCalled();
  });

  it('on Cloud, says members of a removed domain lose single sign-on while other domains keep it', async () => {
    flagState.edition = 'cloud';
    setDomains([{ ...verifiedDomain, peopleCount: 3 }, otherVerifiedDomain]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Remove acme.com?')).toBeDefined();
    expect(
      within(dialog).getByText('domainRemoveLeavesSignInRules'),
    ).toBeDefined();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('on self-hosted, says single sign-on stays on when other domains remain', async () => {
    setDomains([{ ...verifiedDomain, peopleCount: 3 }, otherVerifiedDomain]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).queryByText('domainRemoveLeavesSignInRules'),
    ).toBeNull();
    expect(
      within(dialog).getByText(
        "Single sign-on stays on. To verify acme.com again, you'll need a new DNS record.",
      ),
    ).toBeDefined();
  });

  it('on self-hosted, says everyone loses single sign-on with the last domain instead of counting its members', async () => {
    setDomains([{ ...verifiedDomain, peopleCount: 3 }]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByText('domainRemoveTurnsSamlOff')).toBeNull();
    expect(
      within(dialog).getByText(
        'People who use single sign-on will have to sign in another way. The SAML setup is kept, so you can turn it back on after you verify a domain again.',
      ),
    ).toBeDefined();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it('shows a connected SAML provider as Manage with its switch on', async () => {
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();

    expect(samlSwitch().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('link', { name: 'Manage' })).toBeDefined();
  });

  it('shows single sign-on on with its switch locked when the provider fails to load', async () => {
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    ssoProviderApiMock.list.mockRejectedValue(new Error('network'));
    await mount();

    expect(samlSwitch().getAttribute('aria-checked')).toBe('true');
    expect(samlSwitch().hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('link', { name: 'Manage' })).toBeDefined();
  });

  it('shows no SAML switch before single sign-on is set up', async () => {
    await mount();

    expect(screen.queryByRole('switch', { name: 'Single sign-on' })).toBeNull();
  });

  it('counts domains instead of listing them when more than two are verified', async () => {
    setDomains([
      verifiedDomain,
      otherVerifiedDomain,
      { ...verifiedDomain, id: 'domain-3', domain: 'acme.de' },
    ]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();

    click(samlSwitch());

    expect(
      within(screen.getByRole('dialog')).getByText(
        'samlWhoLosesSsoOnDomains The SAML setup is kept, so you can turn it back on.',
      ),
    ).toBeDefined();
  });

  it('on Cloud, still shows single sign-on as set up when the plan no longer includes it', async () => {
    flagState.edition = 'cloud';
    setDomains([verifiedDomain]);
    setPlatform({
      plan: { ssoEnabled: false, multipleEmailDomainsEnabled: false },
      federatedAuthProviders: { saml: samlConfig },
    });
    await mount();

    expect(samlSwitch().getAttribute('aria-checked')).toBe('true');
    expect(samlSwitch().hasAttribute('disabled')).toBe(true);
    expect(screen.getByText('Manage')).toBeDefined();
    expect(
      screen.queryByText('Verify a domain to turn single sign-on on.'),
    ).toBeNull();
    expect(screen.queryByText('Verify your domain to unlock')).toBeNull();
  });

  it('shows the domains card as locked when the plan does not include single sign-on', async () => {
    flagState.edition = 'cloud';
    setPlatform({
      plan: { ssoEnabled: false, multipleEmailDomainsEnabled: false },
    });
    await mount();

    expect(
      screen.getByText('Domains are part of single sign-on'),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Your domains show here once your plan includes single sign-on.',
      ),
    ).toBeDefined();
    expect(screen.queryByText('No domain verified')).toBeNull();
  });

  it('keeps the dialog open with the reason and reloads when the server refuses a single sign-on change', async () => {
    setDomains([verifiedDomain]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();
    ssoProviderApiMock.update.mockRejectedValue(
      new Error('Verify a domain before you turn on single sign-on.'),
    );
    const listCallsBefore = ssoProviderApiMock.list.mock.calls.length;
    const domainCallsBefore = emailDomainApiMock.list.mock.calls.length;

    click(samlSwitch());
    click(findButton('Turn off', screen.getByRole('dialog')));

    await within(screen.getByRole('dialog')).findByText(
      'Verify a domain before you turn on single sign-on.',
    );
    expect(toastMock.error).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(ssoProviderApiMock.list.mock.calls.length).toBeGreaterThan(
        listCallsBefore,
      ),
    );
    expect(emailDomainApiMock.list.mock.calls.length).toBeGreaterThan(
      domainCallsBefore,
    );
  });

  it('turns single sign-on off after confirming and keeps its setup', async () => {
    setDomains([{ ...verifiedDomain, peopleCount: 3 }]);
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    await mount();

    click(samlSwitch());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Turn off single sign-on?')).toBeDefined();
    expect(
      within(dialog).getByText(
        'samlWhoLosesSso The SAML setup is kept, so you can turn it back on.',
      ),
    ).toBeDefined();
    click(findButton('Turn off', dialog));

    await waitFor(() =>
      expect(ssoProviderApiMock.update).toHaveBeenCalledWith({
        id: 'provider-1',
        request: {
          status: 'DISABLED',
        },
      }),
    );
    expect(ssoProviderApiMock.remove).not.toHaveBeenCalled();
    expect(platformApiMock.update).not.toHaveBeenCalled();
  });

  it('turns single sign-on back on from its switch', async () => {
    setDomains([verifiedDomain]);
    setProviders([disabledProvider]);
    await mount();

    expect(samlSwitch().getAttribute('aria-checked')).toBe('false');
    click(samlSwitch());
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Turn on single sign-on?')).toBeDefined();
    click(findButton('Turn on', dialog));

    await waitFor(() =>
      expect(ssoProviderApiMock.update).toHaveBeenCalledWith({
        id: 'provider-1',
        request: {
          status: 'ENABLED',
        },
      }),
    );
  });

  it('blocks turning single sign-on off when it is the only working sign-in method', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
      emailAuthEnabled: false,
    });
    await mount();

    click(samlSwitch());
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).getByText(
        "You can't turn this off while it's the only way to sign in. Turn on another sign-in method first.",
      ),
    ).toBeDefined();
    expect(findButton('Turn off', dialog)?.disabled).toBe(true);
  });

  it('keeps a turned-off single sign-on off until a domain is verified', async () => {
    setProviders([disabledProvider]);
    await mount();

    expect(samlSwitch().hasAttribute('disabled')).toBe(true);
    expect(
      screen.getByText('Verify a domain to turn single sign-on on.'),
    ).toBeDefined();
  });

  it('asks before turning Google off and email on, then sends the same requests as before', async () => {
    setPlatform({
      id: 'platform-1',
      googleAuthEnabled: true,
      emailAuthEnabled: false,
    });
    await mount();

    click(screen.getByRole('switch', { name: 'Continue with Google' }));
    expect(platformApiMock.update).not.toHaveBeenCalled();
    let dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Turn off Google sign-in?')).toBeDefined();
    click(findButton('Turn off', dialog));
    await waitFor(() =>
      expect(platformApiMock.update).toHaveBeenCalledWith(
        { googleAuthEnabled: false },
        'platform-1',
      ),
    );

    click(screen.getByRole('switch', { name: 'Email and password' }));
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Turn on email sign-in?')).toBeDefined();
    click(findButton('Turn on', dialog));
    await waitFor(() =>
      expect(platformApiMock.update).toHaveBeenCalledWith(
        { emailAuthEnabled: true },
        'platform-1',
      ),
    );
  });

  it('refreshes the flags after changing Google so the sign-in checks use the new state', async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    setPlatform({ id: 'platform-1' });
    await mount();

    click(screen.getByRole('switch', { name: 'Continue with Google' }));
    click(findButton('Turn on', screen.getByRole('dialog')));

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: ['flags'] }),
    );
    invalidate.mockRestore();
  });

  it('says Google is not set up on a self-hosted server without Google credentials', async () => {
    setPlatform({ googleAuthEnabled: true });
    await mount();

    expect(screen.getByText('Not set up')).toBeDefined();
    expect(
      screen.getByText('Needs a Google OAuth client on this server.'),
    ).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'Setup guide' }).getAttribute('href'),
    ).toBe('https://www.activepieces.com/docs/admin-guide/guides/sso#google');
  });

  it('shows no Google note once Google sign-in works', async () => {
    setPlatform({ googleAuthEnabled: true });
    flagState.thirdPartyProviders = { google: true };
    await mount();

    expect(screen.queryByText('Not set up')).toBeNull();
  });

  it('never shows the Google note on Cloud', async () => {
    flagState.edition = 'cloud';
    setPlatform({ googleAuthEnabled: true });
    await mount();

    expect(screen.queryByText('Not set up')).toBeNull();
  });

  it('says what self-hosted needs when turning Google on', async () => {
    await mount();
    click(screen.getByRole('switch', { name: 'Continue with Google' }));
    expect(
      within(screen.getByRole('dialog')).getByText(
        'On a self-hosted server it also needs a Google OAuth client.',
        { exact: false },
      ),
    ).toBeDefined();
  });

  it('does not mention self-hosted setup when turning Google on in Cloud', async () => {
    flagState.edition = 'cloud';
    setDomains([verifiedDomain]);
    await mount();
    click(screen.getByRole('switch', { name: 'Continue with Google' }));
    expect(
      within(screen.getByRole('dialog')).queryByText(
        'On a self-hosted server it also needs a Google OAuth client.',
        { exact: false },
      ),
    ).toBeNull();
  });

  it('blocks turning email off when it is the last working sign-in method', async () => {
    setPlatform({ emailAuthEnabled: true, googleAuthEnabled: true });
    await mount();

    click(screen.getByRole('switch', { name: 'Email and password' }));
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).getByText(
        "You can't turn this off while it's the only way to sign in. Turn on another sign-in method first.",
      ),
    ).toBeDefined();
    expect(findButton('Turn off', dialog)?.disabled).toBe(true);
  });

  it('lets email be turned off when single sign-on is connected', async () => {
    setPlatform({
      emailAuthEnabled: true,
      federatedAuthProviders: { saml: samlConfig },
    });
    await mount();

    click(screen.getByRole('switch', { name: 'Email and password' }));
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).queryByText(
        "You can't turn this off while it's the only way to sign in. Turn on another sign-in method first.",
      ),
    ).toBeNull();
    expect(findButton('Turn off', dialog)?.disabled).toBe(false);
  });

  it('lets email be turned off when Google sign-in works', async () => {
    setPlatform({ emailAuthEnabled: true, googleAuthEnabled: true });
    flagState.thirdPartyProviders = { google: true };
    await mount();

    click(screen.getByRole('switch', { name: 'Email and password' }));

    expect(findButton('Turn off', screen.getByRole('dialog'))?.disabled).toBe(
      false,
    );
  });

  it('blocks turning Google off when it works and is the last sign-in method', async () => {
    setPlatform({ emailAuthEnabled: false, googleAuthEnabled: true });
    flagState.thirdPartyProviders = { google: true };
    await mount();

    click(screen.getByRole('switch', { name: 'Continue with Google' }));
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).getByText(
        "You can't turn this off while it's the only way to sign in. Turn on another sign-in method first.",
      ),
    ).toBeDefined();
    expect(findButton('Turn off', dialog)?.disabled).toBe(true);
  });

  it('lets Google be turned off when it does not actually work', async () => {
    setPlatform({ emailAuthEnabled: false, googleAuthEnabled: true });
    await mount();

    click(screen.getByRole('switch', { name: 'Continue with Google' }));
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).queryByText(
        "You can't turn this off while it's the only way to sign in. Turn on another sign-in method first.",
      ),
    ).toBeNull();
    expect(findButton('Turn off', dialog)?.disabled).toBe(false);
  });

  it('locks every sign-in method on Cloud until a domain is verified', async () => {
    flagState.edition = 'cloud';
    await mount();

    expect(screen.getByText('Verify your domain to unlock')).toBeDefined();
    expect(
      screen
        .getByRole('switch', { name: 'Continue with Google' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(
      screen
        .getByRole('switch', { name: 'Email and password' })
        .hasAttribute('disabled'),
    ).toBe(true);
    expect(findButton('Set up')?.disabled).toBe(true);
    expect(
      screen.getByText(
        'Applies to people with your company email. Guests can use any method.',
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        "Verify your company's email domain to control how its people sign in.",
      ),
    ).toBeDefined();
  });

  it('on Cloud, keeps Manage open for a kept SAML setup while the sign-in methods are locked', async () => {
    flagState.edition = 'cloud';
    setProviders([disabledProvider]);
    await mount();

    expect(screen.getByText('Verify your domain to unlock')).toBeDefined();
    expect(
      screen.getByRole('link', { name: 'Manage' }).getAttribute('href'),
    ).toBe('/settings/org/sign-in/saml');
    expect(samlSwitch().hasAttribute('disabled')).toBe(true);
  });

  it('keeps the sign-in methods locked on Cloud while the domain is being verified', async () => {
    flagState.edition = 'cloud';
    setDomains([pendingDomain]);
    await mount();

    expect(screen.getByText('Verify your domain to unlock')).toBeDefined();
    expect(
      screen
        .getByRole('switch', { name: 'Email and password' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });

  it('leaves the sign-in methods unlocked on Cloud while the domains load, then locks them', async () => {
    flagState.edition = 'cloud';
    let resolveList: (domains: unknown[]) => void = () => undefined;
    emailDomainApiMock.list.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );
    const client = await mount({ settle: false });

    expect(emailDomainApiMock.list).toHaveBeenCalledTimes(1);
    expect(client.getQueryState(['email-domains'])?.status).toBe('pending');
    expect(screen.queryByText('Verify your domain to unlock')).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Email and password' })
        .hasAttribute('disabled'),
    ).toBe(false);

    await act(async () => resolveList([]));

    expect(
      await screen.findByText('Verify your domain to unlock'),
    ).toBeDefined();
  });

  it('does not lock the sign-in methods on Cloud when the domains fail to load', async () => {
    flagState.edition = 'cloud';
    emailDomainApiMock.list.mockRejectedValue(new Error('Request failed'));
    const client = await mount();

    expect(client.getQueryState(['email-domains'])?.status).toBe('error');
    expect(screen.queryByText('Verify your domain to unlock')).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Email and password' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });

  it('unlocks the sign-in methods on Cloud and names the verified domain', async () => {
    flagState.edition = 'cloud';
    setDomains([verifiedDomain]);
    await mount();

    expect(screen.queryByText('Verify your domain to unlock')).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Email and password' })
        .hasAttribute('disabled'),
    ).toBe(false);
    expect(screen.getByRole('link', { name: 'Set up' })).toBeDefined();
    expect(
      screen.getByText(
        'Applies to people at acme.com. Guests can use any method.',
      ),
    ).toBeDefined();
  });

  it('names every verified domain on Cloud', async () => {
    flagState.edition = 'cloud';
    setDomains([
      verifiedDomain,
      otherVerifiedDomain,
      { ...pendingDomain, id: 'domain-3', domain: 'later.com' },
    ]);
    await mount();

    expect(
      screen.getByText(
        'Applies to people at acme.com, ap.com. Guests can use any method.',
      ),
    ).toBeDefined();
  });

  it('never locks the sign-in methods on self-hosted', async () => {
    await mount();

    expect(screen.queryByText('Verify your domain to unlock')).toBeNull();
    expect(
      screen
        .getByRole('switch', { name: 'Email and password' })
        .hasAttribute('disabled'),
    ).toBe(false);
    expect(screen.getByText('Applies to everyone who signs in.')).toBeDefined();
    expect(
      screen.getByText(
        "Verify your company's email domain to set up single sign-on.",
      ),
    ).toBeDefined();
  });

  it('shows the self-hosted copy on Community', async () => {
    flagState.edition = 'ce';
    await mount();

    expect(screen.queryByText('Verify your domain to unlock')).toBeNull();
    expect(screen.getByText('Applies to everyone who signs in.')).toBeDefined();
    expect(
      screen.getByText(
        "Verify your company's email domain to set up single sign-on.",
      ),
    ).toBeDefined();
  });

  it('says removing the last domain on Cloud gives up control of how its people sign in', async () => {
    flagState.edition = 'cloud';
    setDomains([verifiedDomain]);
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).getByText(
        "You'll lose control of how people at acme.com sign in until you verify it again with a new DNS record.",
      ),
    ).toBeDefined();
  });

  it('says removing the last domain on Cloud also stops single sign-on when SAML is connected', async () => {
    flagState.edition = 'cloud';
    setPlatform({ federatedAuthProviders: { saml: samlConfig } });
    setDomains([verifiedDomain]);
    await mount();

    click(menuItem('Remove domain'));

    expect(
      within(screen.getByRole('dialog')).getByText('domainRemoveTurnsSamlOff'),
    ).toBeDefined();
  });

  it('shows no Google note while the edition is still loading', async () => {
    flagState.edition = '';
    setPlatform({ googleAuthEnabled: true });
    await mount();

    expect(screen.queryByText('Not set up')).toBeNull();
  });

  it('changes nothing when a method change is cancelled', async () => {
    setPlatform({ emailAuthEnabled: true });
    await mount();

    click(screen.getByRole('switch', { name: 'Email and password' }));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(
        'People can no longer sign in with email and password.',
      ),
    ).toBeDefined();
    click(findButton('Cancel', dialog));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(platformApiMock.update).not.toHaveBeenCalled();
  });

  it('on Cloud, names the verified domains when Google sign-in is turned off', async () => {
    flagState.edition = 'cloud';
    setDomains([verifiedDomain]);
    setPlatform({ googleAuthEnabled: true });
    await mount();

    click(screen.getByRole('switch', { name: 'Continue with Google' }));

    expect(
      within(screen.getByRole('dialog')).getByText(
        'People with @acme.com emails can no longer sign in with Google.',
      ),
    ).toBeDefined();
  });

  it('on self-hosted, says everyone loses Google sign-in when it is turned off', async () => {
    setDomains([verifiedDomain]);
    setPlatform({ googleAuthEnabled: true });
    await mount();

    click(screen.getByRole('switch', { name: 'Continue with Google' }));

    expect(
      within(screen.getByRole('dialog')).getByText(
        'People can no longer sign in with Google.',
      ),
    ).toBeDefined();
  });

  it('says on self-hosted that allowed domains also limit who can join', async () => {
    await mount();

    expect(
      screen.getByText(
        'Limit who can join, and who can sign in with email and password, to the domains you add.',
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        'Anyone can join or sign in with email and password until you add a domain.',
      ),
    ).toBeDefined();
  });

  it('says on Cloud that allowed domains limit email and password sign-in only', async () => {
    flagState.edition = 'cloud';
    setPlatform({ allowedAuthDomains: ['contractors.io', 'partners.io'] });
    await mount();

    expect(
      screen.getByText(
        'Limit email and password sign-in to the domains you add.',
      ),
    ).toBeDefined();
    expect(
      screen.getByText(
        "Add your company domain too, or people at your company can't sign in with email and password.",
      ),
    ).toBeDefined();
    expect(screen.queryByText(/join/)).toBeNull();

    click(menuItem('Remove domain'));
    expect(
      within(screen.getByRole('dialog')).getByText(
        'People at contractors.io can no longer sign in with email and password.',
      ),
    ).toBeDefined();
  });

  it('describes adding the first allowed domain on Cloud without mentioning joining', async () => {
    flagState.edition = 'cloud';
    await mount();

    click(findLastButton('Add domain'));
    expect(
      within(screen.getByRole('dialog')).getByText(
        'Once a domain is on this list, only people at listed domains can sign in with email and password. Add your company domain too.',
      ),
    ).toBeDefined();
  });

  it('removes one allowed domain and keeps the list enforced', async () => {
    setPlatform({
      id: 'platform-1',
      allowedAuthDomains: ['contractors.io', 'partners.io'],
    });
    await mount();

    expect(screen.getByText('contractors.io')).toBeDefined();
    click(menuItem('Remove domain'));
    click(findButton('Remove domain', screen.getByRole('dialog')));

    await waitFor(() =>
      expect(platformApiMock.update).toHaveBeenCalledWith(
        {
          allowedAuthDomains: ['partners.io'],
          enforceAllowedAuthDomains: true,
        },
        'platform-1',
      ),
    );
  });

  it('stops enforcing the list when the last allowed domain is removed', async () => {
    setPlatform({ id: 'platform-1', allowedAuthDomains: ['contractors.io'] });
    await mount();

    click(menuItem('Remove domain'));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(
        'With no domains left, anyone can join or sign in with email and password.',
      ),
    ).toBeDefined();
    click(findButton('Remove domain', dialog));

    await waitFor(() =>
      expect(platformApiMock.update).toHaveBeenCalledWith(
        { allowedAuthDomains: [], enforceAllowedAuthDomains: false },
        'platform-1',
      ),
    );
  });

  it('adds the first allowed domain in one step and warns to add your company domain', async () => {
    setDomains([verifiedDomain]);
    await mount();

    click(findLastButton('Add domain'));
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByText(
        'Once a domain is on this list, only people at listed domains can join or sign in with email and password. Add your company domain too.',
      ),
    ).toBeDefined();
    fireEvent.change(within(dialog).getByLabelText('Domain'), {
      target: { value: ' Contractors.IO ' },
    });
    await submitWhenValid(dialog);

    await waitFor(() =>
      expect(platformApiMock.update).toHaveBeenCalledWith(
        {
          allowedAuthDomains: ['contractors.io'],
          enforceAllowedAuthDomains: true,
        },
        'platform-1',
      ),
    );
  });

  it('appends a allowed domain to the existing list', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      allowedAuthDomains: ['contractors.io'],
    });
    await mount();

    click(findLastButton('Add domain'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'partners.io' },
    });
    await submitWhenValid(dialog);

    await waitFor(() =>
      expect(platformApiMock.update).toHaveBeenCalledWith(
        {
          allowedAuthDomains: ['contractors.io', 'partners.io'],
          enforceAllowedAuthDomains: true,
        },
        'platform-1',
      ),
    );
  });

  it('refuses a allowed domain that is already on the list', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      allowedAuthDomains: ['contractors.io'],
    });
    await mount();

    click(findLastButton('Add domain'));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox'), {
      target: { value: 'contractors.io' },
    });

    expect(await within(dialog).findByText('duplicateDomain')).toBeDefined();
    expect(findButton('Add domain', dialog)?.disabled).toBe(true);
  });
});

describe('SamlSetupPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    platformApiMock.update.mockResolvedValue(undefined);
    mockEmailDomainApi();
    mockSsoProviderApi();
    setProviders(null);
    setDomains([]);
    setPlatform({});
    flagState.edition = 'ee';
    flagState.thirdPartyProviders = { google: false };
  });

  it('is opened from the sign-in methods row as a page, not a dialog', async () => {
    await mount();

    expect(
      screen.getByRole('link', { name: 'Set up' }).getAttribute('href'),
    ).toBe('/settings/org/sign-in/saml');
  });

  it('saves a new SAML connection through the SSO provider API and returns to Authentication', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      id: 'platform-1',
    });
    await mountSetupPage();

    fireEvent.change(screen.getByLabelText('Identity provider metadata'), {
      target: { value: '<xml />' },
    });
    fireEvent.change(screen.getByLabelText('Identity provider certificate'), {
      target: { value: 'cert' },
    });
    await waitFor(() => expect(findButton('Save')?.disabled).toBe(false));
    click(findButton('Save'));

    await waitFor(() =>
      expect(ssoProviderApiMock.create).toHaveBeenCalledWith({
        protocol: 'SAML',
        config: { idpMetadata: '<xml />', idpCertificate: 'cert' },
      }),
    );
    expect(await screen.findByText('authentication page')).toBeDefined();
  });

  it('saves a new setup for a turned-off single sign-on without turning it on', async () => {
    setDomains([verifiedDomain]);
    setProviders([disabledProvider]);
    await mountSetupPage();

    fireEvent.change(screen.getByLabelText('Identity provider metadata'), {
      target: { value: '<xml />' },
    });
    fireEvent.change(screen.getByLabelText('Identity provider certificate'), {
      target: { value: 'cert' },
    });
    await waitFor(() => expect(findButton('Save')?.disabled).toBe(false));
    click(findButton('Save'));

    await waitFor(() =>
      expect(ssoProviderApiMock.update).toHaveBeenCalledWith({
        id: 'provider-1',
        request: { config: { idpMetadata: '<xml />', idpCertificate: 'cert' } },
      }),
    );
    expect(toastMock.success).toHaveBeenCalledWith(
      'Single sign-on setup saved. It stays off until you turn it on.',
      { duration: 3000 },
    );
  });

  it('saves a new setup for a kept single sign-on without a verified domain', async () => {
    setProviders([disabledProvider]);
    await mountSetupPage();

    expect(
      screen.queryByText(
        'Verify your domain before saving. You can already copy the values above into your identity provider.',
      ),
    ).toBeNull();
    fireEvent.change(screen.getByLabelText('Identity provider metadata'), {
      target: { value: '<xml />' },
    });
    fireEvent.change(screen.getByLabelText('Identity provider certificate'), {
      target: { value: 'cert' },
    });
    await waitFor(() => expect(findButton('Save')?.disabled).toBe(false));
    click(findButton('Save'));

    await waitFor(() =>
      expect(ssoProviderApiMock.update).toHaveBeenCalledWith({
        id: 'provider-1',
        request: { config: { idpMetadata: '<xml />', idpCertificate: 'cert' } },
      }),
    );
    expect(platformApiMock.update).not.toHaveBeenCalled();
  });

  it('shows the server error when saving the SAML connection fails', async () => {
    ssoProviderApiMock.create.mockRejectedValue(
      new Error('Verify a domain before you turn on single sign-on.'),
    );
    setDomains([verifiedDomain]);
    await mountSetupPage();

    fireEvent.change(screen.getByLabelText('Identity provider metadata'), {
      target: { value: '<xml />' },
    });
    fireEvent.change(screen.getByLabelText('Identity provider certificate'), {
      target: { value: 'cert' },
    });
    await waitFor(() => expect(findButton('Save')?.disabled).toBe(false));
    click(findButton('Save'));

    expect(
      await screen.findByText(
        'Verify a domain before you turn on single sign-on.',
      ),
    ).toBeDefined();
  });

  it('says no one is affected when removing a setup that is already off', async () => {
    setDomains([verifiedDomain]);
    setProviders([{ ...enabledProvider, status: 'DISABLED' }]);
    await mountSetupPage();

    click(findButton('Delete'));

    expect(
      within(screen.getByRole('dialog')).getByText(
        'Single sign-on is already off, so no one has to change how they sign in.',
      ),
    ).toBeDefined();
  });

  it('offers Delete on the SAML step only, and deletes the setup after confirming', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      id: 'platform-1',
      federatedAuthProviders: { saml: samlConfig },
    });
    await mountSetupPage();

    expect(
      screen
        .getByRole('button', { name: '2 SAML 2.0' })
        .getAttribute('aria-current'),
    ).toBe('step');
    expect(screen.getByText('Delete SAML setup')).toBeDefined();
    click(findButton('1Domain'));
    expect(screen.queryByText('Delete SAML setup')).toBeNull();
    click(findButton('2SAML 2.0'));
    click(findButton('Delete'));
    expect(ssoProviderApiMock.remove).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Delete SAML setup?')).toBeDefined();
    expect(within(dialog).getByText('samlWhoLosesSso')).toBeDefined();
    expect(findButton('Delete', dialog)?.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Type delete to confirm'), {
      target: { value: 'Delete' },
    });
    expect(findButton('Delete', dialog)?.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Type delete to confirm'), {
      target: { value: 'delete' },
    });
    click(findButton('Delete', dialog));

    await waitFor(() =>
      expect(ssoProviderApiMock.remove).toHaveBeenCalledWith({
        id: 'provider-1',
      }),
    );
    expect(platformApiMock.update).not.toHaveBeenCalled();
    expect(await screen.findByText('authentication page')).toBeDefined();
  });

  it('clears the typed confirmation when the Delete dialog is cancelled', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
    });
    await mountSetupPage();

    click(findButton('Delete'));
    typeToConfirm(screen.getByRole('dialog'), 'delete');
    click(findButton('Cancel', screen.getByRole('dialog')));
    click(findButton('Delete'));

    expect(findButton('Delete', screen.getByRole('dialog'))?.disabled).toBe(
      true,
    );
  });

  it('blocks removing single sign-on when it is the only working sign-in method', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
      emailAuthEnabled: false,
    });
    await mountSetupPage();

    click(findButton('Delete'));
    const dialog = screen.getByRole('dialog');

    expect(
      within(dialog).queryByLabelText('Type delete to confirm'),
    ).toBeNull();
    expect(findButton('Delete', dialog)?.disabled).toBe(true);
  });

  it('shows no Delete when single sign-on is not set up', async () => {
    setDomains([verifiedDomain]);
    await mountSetupPage();

    expect(findButton('Delete')).toBeUndefined();
    expect(screen.queryByText('Delete SAML setup')).toBeNull();
  });

  it('shows the domain read-only on the first step', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
    });
    await mountSetupPage();

    expect(screen.getByText('acme.com')).toBeDefined();
    expect(screen.queryByDisplayValue('acme.com')).toBeNull();
    expect(findButton('Next')).toBeDefined();
  });

  it('names the domain being verified in the walkthrough', async () => {
    setDomains([pendingDomain]);
    await mountSetupPage();

    expect(screen.getByText('Verify acme.com')).toBeDefined();
    expect(screen.getByDisplayValue('_activepieces.acme.com')).toBeDefined();
  });

  it('verifies a domain inside the walkthrough when there is none yet', async () => {
    await mountSetupPage();

    fireEvent.change(screen.getByLabelText('Domain'), {
      target: { value: 'acme.com' },
    });
    await waitFor(() => expect(findButton('Add domain')?.disabled).toBe(false));
    click(findButton('Add domain'));

    await waitFor(() =>
      expect(emailDomainApiMock.add).toHaveBeenCalledWith({
        domain: 'acme.com',
      }),
    );
  });

  it('keeps the SAML step locked until the domain is verified', async () => {
    setDomains([pendingDomain]);
    await mountSetupPage();

    expect(findButton('Next')?.disabled).toBe(true);
    expect(findButton('Verify DNS')?.disabled).toBe(false);
    expect(findButton('2SAML 2.0')?.disabled).toBe(true);
  });

  it('opens the SAML step while the domain is pending when SAML is already connected', async () => {
    setDomains([pendingDomain]);
    setPlatform({
      federatedAuthProviders: { saml: {} },
    });
    await mountSetupPage();

    expect(findButton('2SAML 2.0')?.disabled).toBe(false);
    click(findButton('Next'));
    expect(
      screen
        .getByRole('button', { name: '2 SAML 2.0' })
        .getAttribute('aria-current'),
    ).toBe('step');
    expect(findButton('Save')?.disabled).toBe(true);
  });

  it('moves between steps from the step labels', async () => {
    setDomains([verifiedDomain]);
    await mountSetupPage();

    click(findButton('1Domain'));
    expect(
      screen
        .getByRole('button', { name: '1 Domain' })
        .getAttribute('aria-current'),
    ).toBe('step');
    click(findButton('2SAML 2.0'));
    expect(
      screen
        .getByRole('button', { name: '2 SAML 2.0' })
        .getAttribute('aria-current'),
    ).toBe('step');
  });

  it('shows the values to copy into the identity provider', async () => {
    setDomains([verifiedDomain]);
    await mountSetupPage();

    expect(screen.getByDisplayValue('https://cloud.test/acs')).toBeDefined();
    expect(screen.getByDisplayValue('Activepieces')).toBeDefined();
  });

  it('says a cleared SAML field is required', async () => {
    setDomains([verifiedDomain]);
    await mountSetupPage();

    const metadata = screen.getByLabelText('Identity provider metadata');
    fireEvent.change(metadata, { target: { value: 'x' } });
    fireEvent.change(metadata, { target: { value: '' } });

    const error = await screen.findByText('required');
    await waitFor(() =>
      expect(metadata.getAttribute('aria-invalid')).toBe('true'),
    );
    expect(metadata.getAttribute('aria-describedby')).toContain(error.id);
  });

  it('shows an error instead of an empty domain step when the domains fail to load', async () => {
    emailDomainApiMock.list.mockRejectedValue(new Error('Request failed'));
    await mountSetupPage();

    expect(screen.getByText("Couldn't load domains")).toBeDefined();
    expect(screen.queryByLabelText('Domain')).toBeNull();
  });

  it('keeps the typed SAML values when a later refresh of the domains fails', async () => {
    setDomains([verifiedDomain]);
    const client = await mountSetupPage();
    fireEvent.change(screen.getByLabelText('Identity provider metadata'), {
      target: { value: '<xml />' },
    });

    emailDomainApiMock.list.mockRejectedValue(new Error('Request failed'));
    await act(async () => {
      await client.refetchQueries({ queryKey: ['email-domains'] });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(client.getQueryState(['email-domains'])?.status).toBe('error');
    expect(screen.queryByText("Couldn't load domains")).toBeNull();
    expect(
      screen.getByLabelText<HTMLTextAreaElement>('Identity provider metadata')
        .value,
    ).toBe('<xml />');
  });

  it('says the SAML values are saved instead of looking empty', async () => {
    setDomains([verifiedDomain]);
    setPlatform({
      federatedAuthProviders: { saml: samlConfig },
    });
    await mountSetupPage();

    expect(
      screen.getByText(
        'To change the identity provider, paste both values again.',
      ),
    ).toBeDefined();

    expect(
      screen
        .getByLabelText('Identity provider metadata')
        .getAttribute('placeholder'),
    ).toBe('Saved. Paste new metadata to replace it.');
    expect(
      screen
        .getByLabelText('Identity provider certificate')
        .getAttribute('placeholder'),
    ).toBe('Saved. Paste a new certificate to replace it.');
  });
});

async function submitWhenValid(dialog: HTMLElement) {
  await waitFor(() =>
    expect(findButton('Add domain', dialog)?.disabled).toBe(false),
  );
  click(findButton('Add domain', dialog));
}

function typeToConfirm(dialog: HTMLElement, text: string) {
  fireEvent.change(within(dialog).getByLabelText(`Type ${text} to confirm`), {
    target: { value: text },
  });
}

function mockEmailDomainApi() {
  emailDomainApiMock.list.mockImplementation(async () => domainState.current);
  emailDomainApiMock.add.mockResolvedValue(pendingDomain);
  emailDomainApiMock.verify.mockResolvedValue(pendingDomain);
  emailDomainApiMock.remove.mockResolvedValue(undefined);
}

function mockSsoProviderApi() {
  ssoProviderApiMock.list.mockImplementation(async () => {
    if (providerState.current !== null) {
      return providerState.current;
    }
    const federatedAuthProviders = platformState.current
      .federatedAuthProviders as { saml?: unknown } | undefined;
    return federatedAuthProviders?.saml ? [enabledProvider] : [];
  });
  ssoProviderApiMock.create.mockResolvedValue(enabledProvider);
  ssoProviderApiMock.update.mockResolvedValue(enabledProvider);
  ssoProviderApiMock.remove.mockResolvedValue(undefined);
}

function setProviders(providers: unknown[] | null) {
  providerState.current = providers;
}

function samlSwitch() {
  return screen.getByRole('switch', { name: 'Single sign-on' });
}

function setDomains(domains: unknown[]) {
  domainState.current = domains;
}

function setPlatform(overrides: Record<string, unknown>) {
  platformState.current = {
    id: 'platform-1',
    plan: { ssoEnabled: true, multipleEmailDomainsEnabled: false },
    federatedAuthProviders: {},
    googleAuthEnabled: false,
    emailAuthEnabled: true,
    allowedAuthDomains: [],
    ...overrides,
  };
}

async function mount({ settle = true }: { settle?: boolean } = {}) {
  const client = newQueryClient();
  render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <SSOPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  if (settle) {
    await waitFor(() => expect(client.isFetching()).toBe(0));
  }
  return client;
}

async function mountSetupPage() {
  const client = newQueryClient();
  render(
    <MemoryRouter initialEntries={['/settings/org/sign-in/saml']}>
      <QueryClientProvider client={client}>
        <Routes>
          <Route
            path="/settings/org/sign-in"
            element={<div>authentication page</div>}
          />
          <Route
            path="/settings/org/sign-in/saml"
            element={<SamlSetupPage />}
          />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
  return client;
}

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function click(element: Element | null | undefined) {
  if (!element) {
    throw new Error('element not found');
  }
  fireEvent.click(element);
}

function menuItem(text: string) {
  return screen
    .getAllByRole('menuitem')
    .find((item) => item.textContent === text);
}

function findLastButton(text: string) {
  return Array.from(document.body.querySelectorAll('button'))
    .filter((button) => button.textContent === text)
    .at(-1);
}

function findButton(text: string, scope: ParentNode = document.body) {
  return Array.from(scope.querySelectorAll('button')).find(
    (button) => button.textContent === text,
  );
}
