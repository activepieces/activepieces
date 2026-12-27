// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { AIProviderName } from '@activepieces/core-utils';
import { AgentBrowserApproval, ModelChoice } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const pendingSaves: { onSuccess?: () => void }[] = [];

globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('sonner', () => ({ toast: vi.fn() }));
vi.mock('@/app/routes/chat-with-ai/ai-chat-box', () => ({
  AIChatBox: () => <div data-testid="chat" />,
}));
vi.mock('@/app/builder/step-settings/agent-settings/agent-tools', () => ({
  AgentTools: () => <div data-testid="tools" />,
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: true }) },
}));
vi.mock('@/hooks/authorization-hooks', () => ({
  useAuthorization: () => ({ checkAccess: () => true }),
}));
vi.mock('@/features/agents', () => ({
  ModelPicker: ({ onChange }: { onChange: (value: ModelChoice) => void }) => (
    <>
      <button
        data-testid="model"
        onClick={() =>
          onChange({
            type: 'model',
            provider: AIProviderName.OPENAI,
            providerConfigId: 'key-1',
            modelId: 'gpt-5',
          })
        }
      />
      <button
        data-testid="tier"
        onClick={() => onChange({ type: 'tier', tierId: 'tier-1' })}
      />
    </>
  ),
  useKnowledgeBaseEmbeddingSource: () => ({ data: undefined }),
  AgentStructuredOutput: () => <div data-testid="structured" />,
  KnowledgeBaseSection: () => <div data-testid="knowledge" />,
  useAgentsAvailable: () => true,
}));
vi.mock('@/features/agents/hooks/agents-hooks', () => ({
  agentsMutations: {
    useUpdateAgent: () => ({
      isPending: false,
      mutate: (_request: unknown, options?: { onSuccess?: () => void }) => {
        pendingSaves.push({ onSuccess: options?.onSuccess });
      },
    }),
  },
  agentsQueries: { useAgent: () => ({ data: undefined, isLoading: false }) },
}));

import { AgentConfigurePanel } from '@/app/routes/agents/id/configure-panel';

const showSaved: { current: (sites: string[], startUrl: string) => void } = {
  current: () => undefined,
};

function Screen({ onExit }: { onExit: () => void }) {
  const [agent, setAgent] = useState(
    agentWithBrowser({ sites: [], startUrl: null }),
  );
  showSaved.current = (sites, startUrl) =>
    setAgent(agentWithBrowser({ sites, startUrl }));
  return <AgentConfigurePanel agent={agent} onExit={onExit} />;
}

const renderScreen = ({ onExit }: { onExit: () => void }) => {
  const router = createMemoryRouter(
    [{ path: '/', element: <Screen onExit={onExit} /> }],
    { initialEntries: ['/'] },
  );
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

beforeEach(() => {
  pendingSaves.length = 0;
});

describe('saving browser settings the schema normalizes', () => {
  it('leaves the form clean after saving a mixed-case site and a padded start page', async () => {
    const onExit = vi.fn();
    renderScreen({ onExit });
    await settle();

    fireEvent.change(screen.getByPlaceholderText('portal.example.com'), {
      target: { value: ' Portal.Example.com ' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('https://portal.example.com/login'),
      { target: { value: ' https://portal.example.com/login ' } },
    );
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await settle();
    expect(pendingSaves).toHaveLength(1);

    pendingSaves[0]?.onSuccess?.();
    await settle();
    expect(screen.queryByText('Unsaved')).toBeNull();

    act(() =>
      showSaved.current(
        ['portal.example.com'],
        'https://portal.example.com/login',
      ),
    );
    await settle();
    expect(screen.queryByText('Changed in chat — reload')).toBeNull();

    screen
      .getByLabelText('Close')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await settle();
    expect(screen.queryByText('Leave without saving?')).toBeNull();
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('keeps a site typed while the save was in flight', async () => {
    renderScreen({ onExit: vi.fn() });
    await settle();
    const sites = screen.getByPlaceholderText('portal.example.com');

    fireEvent.change(sites, { target: { value: 'Portal.Example.com' } });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await settle();
    fireEvent.change(sites, {
      target: { value: 'Portal.Example.com\npartner.io' },
    });
    await settle();
    pendingSaves[0]?.onSuccess?.();
    await settle();

    expect(screen.getByText('Unsaved')).toBeTruthy();
    expect(
      screen.getByPlaceholderText<HTMLTextAreaElement>('portal.example.com')
        .value,
    ).toBe('Portal.Example.com\npartner.io');
  });
});

function agentWithBrowser({
  sites,
  startUrl,
}: {
  sites: string[];
  startUrl: string | null;
}): never {
  const agent = {
    id: 'agent_1',
    displayName: 'Inbox agent',
    description: null,
    icon: 'bot',
    color: 'PURPLE',
    projectId: 'proj_1',
    visibility: 'PROJECT',
    sharedWithUserIds: [],
    published: null,
    draft: {
      instructions: 'Sort the inbox.',
      provider: null,
      providerConfigId: null,
      modelName: null,
      modelTierId: null,
      maxSteps: 10,
      tools: [],
      structuredOutput: [],
      browser: {
        enabled: true,
        allowedSites: sites,
        approval: AgentBrowserApproval.BEFORE_SUBMIT,
        handOff: { allowed: true, waitMinutes: 10 },
        startUrl,
        idleTimeoutMinutes: null,
        maxDurationMinutes: null,
      },
    },
  };
  return agent as never;
}
