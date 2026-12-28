/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { BuildPlanEvent } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FlowBuildCard } from '@/app/routes/chat-with-ai/components/flow-build-card';
import {
  ChatStoreProvider,
  useChatStoreApi,
} from '@/features/chat/lib/chat-store-context';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => values?.[name] ?? ''),
}));

const planned: BuildPlanEvent = {
  buildId: 'build_1',
  flowName: 'Lead triage',
  phase: 'detecting',
  steps: [
    { id: 's1', label: 'When a lead comes in', status: 'pending' },
    { id: 's2', label: 'Post it to Slack', status: 'pending' },
  ],
  updatedAt: '2026-12-08T10:00:00.000Z',
};

function Seed({ build }: { build: BuildPlanEvent }) {
  const store = useChatStoreApi();
  React.useState(() => store.setState({ builds: { [build.buildId]: build } }));
  return null;
}

describe('FlowBuildCard', () => {
  it('keeps the planned steps and says Stopped when the chat stops before the first flow is built', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ChatStoreProvider>
          <Seed build={planned} />
          <FlowBuildCard buildId="build_1" isStreaming={false} />
        </ChatStoreProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Stopped')).toBeTruthy();
    expect(screen.getByText('Post it to Slack')).toBeTruthy();
  });

  it('turns on the flow of its own card, by name', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['chat-card-flow', 'flow_1'], {
      flow: {
        id: 'flow_1',
        status: 'DISABLED',
        version: {
          displayName: 'Lead triage',
          trigger: { name: 'trigger', type: 'EMPTY', settings: {} },
        },
      },
      isGone: false,
    });
    const onSendPrompt = vi.fn();
    const done: BuildPlanEvent = {
      ...planned,
      phase: 'done',
      flowId: 'flow_1',
      projectId: 'project_1',
      steps: planned.steps.map((step, index) => ({
        ...step,
        id: `flow_1:${index}`,
        status: 'done',
      })),
    };
    render(
      <QueryClientProvider client={queryClient}>
        <ChatStoreProvider>
          <Seed build={done} />
          <FlowBuildCard buildId="build_1" onSendPrompt={onSendPrompt} />
        </ChatStoreProvider>
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getAllByText('Turn on')[0]);

    expect(onSendPrompt).toHaveBeenCalledWith(
      'Turn on the "Lead triage" flow so it runs live',
    );
  });
});
