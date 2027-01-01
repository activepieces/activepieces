/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-to-have-text-content -- @testing-library/jest-dom is not a dependency of packages/web */
/* eslint-disable jest-dom/prefer-to-have-attribute -- @testing-library/jest-dom is not a dependency of packages/web */
import {
  AI_PIECE_NAME,
  BrowserController,
  BrowserProvider,
  BrowserSessionEndReason,
  BrowserSessionState,
  FlowRunBrowserResponse,
} from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getFlowRunBrowser = vi.hoisted(() => vi.fn());
const answerFlowRunGate = vi.hoisted(() => vi.fn());
const builderState = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}));

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));
vi.mock('@/features/browser/api/browser-api', () => ({
  browserApi: { getFlowRunBrowser, answerFlowRunGate },
}));
vi.mock('@/hooks/platform-hooks', () => ({
  platformHooks: {
    useCurrentPlatform: () => ({
      platform: { id: 'platform-1', plan: { agentsEnabled: true } },
    }),
  },
}));
vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: { useFlag: () => ({ data: 'cloud' }) },
}));
vi.mock('@/features/browser/components/browser-panel-body', () => ({
  BrowserPanelBody: () => <div>browser-body</div>,
}));
vi.mock('@/app/builder/builder-hooks', () => ({
  useBuilderStateContext: (
    selector: (state: Record<string, unknown>) => unknown,
  ) => selector(builderState.current),
}));
vi.mock('@/app/builder/test-step/agent-test-step', () => ({
  isRunAgent: (step: { settings?: { actionName?: string } } | null) =>
    step?.settings?.actionName === 'run_agent',
}));

import { BuilderBrowserPanel } from '@/app/builder/browser-panel/builder-browser-panel';

const runningStatus = (controller: BrowserController) => ({
  state: BrowserSessionState.RUNNING as const,
  provider: BrowserProvider.ANCHOR,
  controller,
  handedBack: false,
  readOnlyPreview: false,
  idleDeadline: null,
  maxDeadline: '2030-01-01T00:00:00.000Z',
});

const stepWith = (useBrowser: boolean) => ({
  name: 'step_1',
  type: 'PIECE',
  settings: {
    pieceName: AI_PIECE_NAME,
    actionName: 'run_agent',
    input: { useBrowser },
  },
});

function setBuilderState({ useBrowser }: { useBrowser: boolean }) {
  builderState.current = {
    flowVersion: {
      trigger: {
        name: 'trigger',
        type: 'EMPTY',
        settings: {},
        nextAction: stepWith(useBrowser),
      },
    },
    run: null,
    activeTestRunId: 'run-1',
    stepTestListeners: {},
  };
}

function renderPanel() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <BuilderBrowserPanel />
    </QueryClientProvider>,
  );
}

function response(
  overrides: Partial<NonNullable<FlowRunBrowserResponse>>,
): FlowRunBrowserResponse {
  return {
    conversationId: 'conv-1',
    status: runningStatus(BrowserController.AGENT),
    gate: null,
    ...overrides,
  };
}

beforeEach(() => {
  getFlowRunBrowser.mockReset();
  answerFlowRunGate.mockReset();
  answerFlowRunGate.mockResolvedValue(undefined);
  setBuilderState({ useBrowser: true });
});

describe('BuilderBrowserPanel', () => {
  it('does not fetch when no Run Agent step uses the browser', async () => {
    setBuilderState({ useBrowser: false });

    const { container } = renderPanel();
    await Promise.resolve();

    expect(getFlowRunBrowser).not.toHaveBeenCalled();
    expect(container.textContent).toBe('');
  });

  it('renders nothing when the run has no browser', async () => {
    getFlowRunBrowser.mockResolvedValue(null);

    const { container } = renderPanel();
    await waitFor(() => expect(getFlowRunBrowser).toHaveBeenCalled());

    expect(container.textContent).toBe('');
  });

  it('renders nothing once the session ended', async () => {
    getFlowRunBrowser.mockResolvedValue(
      response({
        status: {
          state: BrowserSessionState.ENDED,
          reason: BrowserSessionEndReason.CLOSED_BY_USER,
          endedAt: '2030-01-01T00:00:00.000Z',
        },
      }),
    );

    const { container } = renderPanel();
    await waitFor(() => expect(getFlowRunBrowser).toHaveBeenCalled());

    expect(container.textContent).toBe('');
  });

  it('shows the approval description and answers the gate', async () => {
    getFlowRunBrowser.mockResolvedValue(
      response({
        gate: {
          gateId: 'gate-1',
          toolName: 'browser_request_approval',
          displayName: 'Approve',
          toolInput: { description: 'Submit the order form' },
        },
      }),
    );

    renderPanel();

    await screen.findByText('Submit the order form');
    fireEvent.click(screen.getByText('Approve'));
    await waitFor(() =>
      expect(answerFlowRunGate).toHaveBeenCalledWith({
        flowRunId: 'run-1',
        gateId: 'gate-1',
        approved: true,
      }),
    );

    fireEvent.click(screen.getByText('Decline'));
    await waitFor(() =>
      expect(answerFlowRunGate).toHaveBeenCalledWith({
        flowRunId: 'run-1',
        gateId: 'gate-1',
        approved: false,
      }),
    );
  });

  it('says so when answering the gate fails', async () => {
    answerFlowRunGate.mockRejectedValue(new Error('gate gone'));
    getFlowRunBrowser.mockResolvedValue(
      response({
        gate: {
          gateId: 'gate-1',
          toolName: 'browser_request_approval',
          displayName: 'Approve',
          toolInput: { description: 'Submit the order form' },
        },
      }),
    );

    renderPanel();

    await screen.findByText('Submit the order form');
    fireEvent.click(screen.getByText('Approve'));

    const message = await screen.findByText('Something went wrong');
    expect(message.textContent).toBe('Something went wrong');
  });

  it('disables Take over while the tester already holds the browser', async () => {
    getFlowRunBrowser.mockResolvedValue(
      response({
        status: runningStatus(BrowserController.USER),
        gate: {
          gateId: 'gate-2',
          toolName: 'browser_request_user',
          displayName: 'Help',
          toolInput: { reason: 'Solve the captcha' },
        },
      }),
    );

    renderPanel();

    const takeOver = await screen.findByRole('button', { name: 'Take over' });
    expect(takeOver.getAttribute('disabled')).not.toBe(null);
  });

  it('enables Take over while the agent holds the browser', async () => {
    getFlowRunBrowser.mockResolvedValue(
      response({
        gate: {
          gateId: 'gate-2',
          toolName: 'browser_request_user',
          displayName: 'Help',
          toolInput: { reason: 'Solve the captcha' },
        },
      }),
    );

    renderPanel();

    const takeOver = await screen.findByRole('button', { name: 'Take over' });
    expect(takeOver.getAttribute('disabled')).toBe(null);
  });
});
