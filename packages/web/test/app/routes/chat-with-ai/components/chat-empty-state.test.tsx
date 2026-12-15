/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup, jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute, jest-dom/prefer-to-have-text-content, jest-dom/prefer-enabled-disabled -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ChatEmptyState,
  SetupRequiredState,
} from '@/app/routes/chat-with-ai/components/chat-empty-state';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';

import { trackTestRoutes } from '../../../../features/chat/lib/test-routes';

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
  piecesHooks: { usePieces: () => ({ pieces: [], isLoading: false }) },
}));

const role = vi.hoisted(() => ({ admin: true }));

vi.mock('@/hooks/authorization-hooks', () => ({
  useIsPlatformAdmin: () => role.admin,
}));

vi.mock('@/app/routes/chat-with-ai/components/onboarding-welcome', () => ({
  OnboardingWelcome: () => <p>Onboarding</p>,
}));

trackTestRoutes();

describe('ChatEmptyState', () => {
  afterEach(cleanup);

  it('picks the narrow or wide state with the chat container query, without measuring', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    renderEmptyState({ onboarding: true });
    vi.unstubAllGlobals();

    /* eslint-disable testing-library/no-node-access -- the layout class sits on the state wrapper */
    expect(
      screen
        .getByText('Hi Maya, what can I help with?')
        .closest('[data-empty-state="narrow"]')?.className,
    ).toContain('@chat-md/chat:hidden');
    expect(
      screen.getByText('Onboarding').closest('[data-empty-state="wide"]')
        ?.className,
    ).toContain('@chat-md/chat:block');
    /* eslint-enable testing-library/no-node-access */
  });
});

describe('ChatEmptyState suggestions', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    role.admin = true;
  });

  it('suggests admin questions on a platform admin page for an admin', () => {
    renderEmptyState({ onboarding: false, path: '/platform/users' });

    expect(screen.getByText('What can an operator do?')).toBeTruthy();
    expect(screen.queryByText('Build me a flow for new leads')).toBeNull();
  });

  it('keeps the general suggestions on a project page', () => {
    renderEmptyState({ onboarding: false, path: '/projects/p1/automations' });

    expect(screen.getByText('Build me a flow for new leads')).toBeTruthy();
    expect(screen.queryByText('What can an operator do?')).toBeNull();
  });

  it('suggests questions about the page the user is on', () => {
    renderEmptyState({ onboarding: false, path: '/projects/p1/connections' });

    expect(screen.getByText('Which connections need attention?')).toBeTruthy();
    expect(screen.getByText('Fix my broken connections')).toBeTruthy();
  });

  it('offers to explain a page it has no questions for', () => {
    renderEmptyState({ onboarding: false, path: '/projects/p1/variables' });

    expect(screen.getByText('What can I do on this page?')).toBeTruthy();
  });
});

function renderEmptyState({
  onboarding,
  path = '/',
}: {
  onboarding: boolean;
  path?: string;
}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ChatEmptyState
        incognito={false}
        hasInput={false}
        onboarding={onboarding}
        showFlowCards={false}
        onSend={vi.fn()}
        onFill={vi.fn()}
      />
    </MemoryRouter>,
  );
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
