/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { BuildPlanEvent } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { expect, it, vi } from 'vitest';

import { FlowBuildCard } from '@/app/routes/chat-with-ai/components/flow-build-card';
import {
  ChatStoreProvider,
  useChatStoreApi,
} from '@/features/chat/lib/chat-store-context';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => values?.[name] ?? ''),
}));

const FLOW_A = 'flowAaaaaaaaaaaaaaaaa';
const FLOW_B = 'flowBbbbbbbbbbbbbbbbb';

function Seed({ build }: { build: BuildPlanEvent }) {
  const store = useChatStoreApi();
  React.useState(() => store.setState({ builds: { [build.buildId]: build } }));
  return null;
}

function renderCard(build: BuildPlanEvent) {
  const queryClient = new QueryClient();
  for (const id of [FLOW_A, FLOW_B]) {
    queryClient.setQueryData(['chat-card-flow', id], {
      flow: {
        id,
        status: 'DISABLED',
        version: {
          displayName: id,
          trigger: { name: 'trigger', type: 'EMPTY', settings: {} },
        },
      },
      isGone: false,
    });
  }
  render(
    <QueryClientProvider client={queryClient}>
      <ChatStoreProvider>
        <Seed build={build} />
        <FlowBuildCard buildId={build.buildId} onSendPrompt={vi.fn()} />
      </ChatStoreProvider>
    </QueryClientProvider>,
  );
}

it('keeps builder links and Turn on for an older saved build that keeps the flow id in the row id', () => {
  renderCard({
    buildId: 'build_old',
    flowName: 'Sales',
    phase: 'done',
    flowId: FLOW_B,
    projectId: 'project_1',
    updatedAt: '2026-12-01T10:00:00.000Z',
    steps: [
      { id: FLOW_A, label: 'Digest', status: 'done' },
      { id: FLOW_B, label: 'Deals', status: 'done' },
    ],
  });

  expect(screen.getAllByText('Open in builder')).toHaveLength(2);
  expect(screen.getAllByText('Turn on')).toHaveLength(2);
});

it('links a stopped row to the flow it already created, without Turn on', () => {
  renderCard({
    buildId: 'build_stopped',
    flowName: 'Sales',
    phase: 'failed',
    projectId: 'project_1',
    updatedAt: '2026-12-08T10:00:00.000Z',
    steps: [
      {
        id: 'digest',
        flowName: 'Digest',
        flowId: FLOW_A,
        label: 'Digest',
        status: 'in_progress',
      },
    ],
  });

  expect(screen.getAllByText('Open in builder')).toHaveLength(1);
  expect(screen.queryByText('Turn on')).toBeNull();
});
