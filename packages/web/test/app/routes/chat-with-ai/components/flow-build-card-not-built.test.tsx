/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { BuildPlanEvent } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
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

const solution = (phase: BuildPlanEvent['phase']): BuildPlanEvent => ({
  buildId: 'build_1',
  flowName: 'Sales',
  phase,
  steps: [
    {
      id: 'f1',
      flowId: 'f1',
      label: 'Morning digest flow',
      status: phase === 'failed' ? 'failed' : 'done',
    },
    {
      id: 'deals',
      label: 'Deals to Slack',
      status: 'pending',
      flowName: 'Post new deals to Slack',
    },
  ],
  updatedAt: '2026-12-08T10:00:00.000Z',
});

function Seed({ build }: { build: BuildPlanEvent }) {
  const store = useChatStoreApi();
  React.useState(() => store.setState({ builds: { [build.buildId]: build } }));
  return null;
}

function renderCard(build: BuildPlanEvent, isStreaming: boolean) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ChatStoreProvider>
        <Seed build={build} />
        <FlowBuildCard buildId="build_1" isStreaming={isStreaming} />
      </ChatStoreProvider>
    </QueryClientProvider>,
  );
}

describe('planned flow rows with no flow', () => {
  it('say Not built, as a pending row, when the build failed', () => {
    renderCard(solution('failed'), false);

    expect(screen.getByText('Not built')).toBeTruthy();
    expect(screen.getByText('Pending')).toBeTruthy();
  });

  it('say Not built when the chat was stopped', () => {
    renderCard(solution('building'), false);

    expect(screen.getByText('Not built')).toBeTruthy();
  });

  it('stay plain pending rows while the build is still running', () => {
    renderCard(solution('building'), true);

    expect(screen.queryByText('Not built')).toBeNull();
  });
});
