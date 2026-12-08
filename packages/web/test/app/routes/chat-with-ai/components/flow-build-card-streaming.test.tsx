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

const planned: BuildPlanEvent = {
  buildId: 'build_1',
  flowName: 'Morning Slack ping',
  tagline: 'Never forget the morning check-in',
  phase: 'detecting',
  steps: [
    { id: 'trigger', label: 'Every morning at 9', status: 'pending' },
    { id: 'compose', label: 'Write the message', status: 'pending' },
    { id: 'send', label: 'Send it on Slack', status: 'pending' },
  ],
  updatedAt: '2026-12-08T10:00:00.000Z',
};

function Seed({ build }: { build: BuildPlanEvent }) {
  const store = useChatStoreApi();
  React.useState(() => store.setState({ builds: { [build.buildId]: build } }));
  return null;
}

describe('FlowBuildCard while streaming', () => {
  it('shows the card with its planned rows as soon as the plan is set, before the first flow is built', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ChatStoreProvider>
          <Seed build={planned} />
          <FlowBuildCard buildId="build_1" isStreaming chatBusy />
        </ChatStoreProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Never forget the morning check-in')).toBeTruthy();
    expect(screen.getByText('New flow · step 1 of 3')).toBeTruthy();
    expect(screen.getByText('Every morning at 9')).toBeTruthy();
    expect(screen.getByText('Send it on Slack')).toBeTruthy();
    expect(screen.queryByText('Stopped')).toBeNull();
  });
});
