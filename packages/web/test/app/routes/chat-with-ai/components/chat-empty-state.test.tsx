/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute, jest-dom/prefer-to-have-text-content, jest-dom/prefer-enabled-disabled -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ChatEmptyState,
  SetupRequiredState,
} from '@/app/routes/chat-with-ai/components/chat-empty-state';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace('{name}', values?.name ?? ''),
}));

vi.mock('@/features/chat/lib/use-personalization', () => ({
  usePersonalization: () => ({ useCases: [], isResolving: false }),
}));

vi.mock('@/hooks/user-hooks', () => ({
  userHooks: { useCurrentUser: () => ({ data: { firstName: 'Maya' } }) },
}));

vi.mock('@/features/pieces/hooks/pieces-hooks', () => ({
  piecesHooks: {
    usePieceSummariesByNames: () => ({ summaries: [], isLoading: false }),
  },
}));

vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { plan: { manageTemplatesEnabled: false } },
    }),
  },
}));

const templates = vi.hoisted(() => ({
  list: vi.fn(),
}));

vi.mock('@/features/templates/api/templates-api', () => ({
  templatesApi: { list: templates.list },
}));

const role = vi.hoisted(() => ({ admin: true, canWriteFlows: true }));

vi.mock('@/hooks/authorization-hooks', () => ({
  useIsPlatformAdmin: () => role.admin,
  useAuthorization: () => ({ checkAccess: () => role.canWriteFlows }),
}));

vi.mock('@/app/routes/chat-with-ai/components/onboarding-welcome', () => ({
  OnboardingWelcome: () => <p>Onboarding</p>,
}));

describe('ChatEmptyState', () => {
  beforeEach(() => {
    templates.list.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
    role.admin = true;
    role.canWriteFlows = true;
  });

  it('shows onboarding on wide chats and the starting points on narrow ones', async () => {
    renderEmptyState({ onboarding: true });

    /* eslint-disable testing-library/no-node-access -- the layout class sits on the state wrapper */
    expect(
      (await screen.findByText('Hi Maya, what can I help with?')).closest(
        '[data-empty-state="narrow"]',
      )?.className,
    ).toContain('@chat-md/chat:hidden');
    expect(
      screen.getByText('Onboarding').closest('[data-empty-state="wide"]')
        ?.className,
    ).toContain('@chat-md/chat:block');
    /* eslint-enable testing-library/no-node-access */
  });

  it('offers three real templates as starting points and fills a build prompt', async () => {
    templates.list.mockResolvedValue({
      data: [
        'Invoices to Sheets',
        'Leads to Slack',
        'Daily digest',
        'Extra',
      ].map((name) => ({ name, summary: `${name} summary`, pieces: [] })),
    });
    const { onFill } = renderEmptyState({ onboarding: false });

    fireEvent.click(await screen.findByText('Leads to Slack'));

    expect(screen.queryByText('Extra')).toBeNull();
    expect(onFill).toHaveBeenCalledWith(
      'Build this flow for me: Leads to Slack. {summary}',
    );
  });

  it('suggests admin questions on a platform admin page for an admin', async () => {
    renderEmptyState({ onboarding: false, path: '/platform/users' });

    expect(await screen.findByText('What can an operator do?')).toBeTruthy();
    expect(screen.queryByText('Build me a flow for new leads')).toBeNull();
  });

  it('offers viewers questions they can ask, never a build, and sends them', async () => {
    role.canWriteFlows = false;
    templates.list.mockClear();
    templates.list.mockResolvedValue({
      data: [{ name: 'Leads to Slack', summary: 's', pieces: [] }],
    });
    const { onFill, onSend } = renderEmptyState({
      onboarding: false,
      path: '/projects/p1/flows',
    });

    fireEvent.click(await screen.findByText('Why did my last run fail?'));

    expect(onSend).toHaveBeenCalledWith('Why did my last run fail?');
    expect(onFill).not.toHaveBeenCalled();
    expect(screen.queryByText('Leads to Slack')).toBeNull();
    expect(screen.queryByText('Build me a flow for new leads')).toBeNull();
    expect(templates.list).not.toHaveBeenCalled();
  });

  it('falls back to general suggestions when there are no templates', async () => {
    renderEmptyState({ onboarding: false, path: '/projects/p1/flows' });

    expect(
      await screen.findByText('Build me a flow for new leads'),
    ).toBeTruthy();
    expect(screen.queryByText('What can an operator do?')).toBeNull();
  });
});

function renderEmptyState({
  onboarding,
  path = '/',
}: {
  onboarding: boolean;
  path?: string;
}) {
  const onFill = vi.fn();
  const onSend = vi.fn();
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <ChatEmptyState
          incognito={false}
          onboarding={onboarding}
          onSend={onSend}
          onFill={onFill}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onFill, onSend };
}

describe('SetupRequiredState', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lets an admin open AI providers beside the chat', () => {
    role.admin = true;
    const openBeside = vi
      .spyOn(chatPanelUtils, 'openBeside')
      .mockReturnValue(true);
    render(<SetupRequiredState />);

    expect(
      screen.getByText('Connect an AI provider to start chatting.'),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Connect an AI provider' }),
    );

    expect(openBeside).toHaveBeenCalledWith({
      route: '/platform/ai',
      push: true,
      name: 'AI providers',
    });
  });

  it('tells a member to ask an admin, with no setup button', () => {
    role.admin = false;
    render(<SetupRequiredState />);

    expect(
      screen.getByText('Ask an admin to connect an AI provider.'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'Connect an AI provider' }),
    ).toBeNull();
  });
});
