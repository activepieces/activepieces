// @vitest-environment jsdom
import {
  ActionPreviewEvent,
  agentGateIds,
  BuildPlanEvent,
} from '@activepieces/shared';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';

import { chatApi } from '@/features/chat/lib/chat-api';
import {
  BuildState,
  chatBuildUtils,
  createChatStore,
} from '@/features/chat/lib/chat-store';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/features/chat/lib/chat-api', () => ({
  chatApi: { approveToolCall: vi.fn() },
}));

function event(override: Partial<BuildPlanEvent>): BuildPlanEvent {
  return {
    buildId: 'build_1',
    phase: 'building',
    flowName: 'Lead triage',
    steps: [{ id: 'trigger', label: 'Trigger', status: 'pending' }],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...override,
  };
}

describe('chatBuildUtils.mergeBuildPlan', () => {
  it('inserts a new build', () => {
    const merged = chatBuildUtils.mergeBuildPlan({
      builds: {},
      event: event({}),
    });
    expect(merged['build_1'].phase).toBe('building');
  });

  it('ignores stale events with an older updatedAt', () => {
    const builds: Record<string, BuildState> = {
      build_1: {
        ...event({ phase: 'done' }),
        updatedAt: '2026-01-01T00:05:00.000Z',
      },
    };
    const merged = chatBuildUtils.mergeBuildPlan({
      builds,
      event: event({
        phase: 'building',
        updatedAt: '2026-01-01T00:01:00.000Z',
      }),
    });
    expect(merged).toBe(builds);
    expect(merged['build_1'].phase).toBe('done');
  });

  it('applies newer events', () => {
    const builds: Record<string, BuildState> = {
      build_1: event({}),
    };
    const merged = chatBuildUtils.mergeBuildPlan({
      builds,
      event: event({
        phase: 'done',
        flowId: 'flow_42',
        updatedAt: '2026-01-01T00:05:00.000Z',
      }),
    });
    expect(merged['build_1'].phase).toBe('done');
    expect(merged['build_1'].flowId).toBe('flow_42');
  });
});

describe('chat store build state', () => {
  it('resetInteractions keeps builds (they are conversation-scoped, not per-turn)', () => {
    const store = createChatStore();
    store.setState({ builds: { build_1: event({}) } });
    store.getState().resetInteractions();
    expect(store.getState().builds).toEqual({ build_1: event({}) });
  });

  it('resetBuilds clears builds', () => {
    const store = createChatStore();
    store.setState({ builds: { build_1: event({}) } });
    store.getState().resetBuilds();
    expect(store.getState().builds).toEqual({});
  });
});

describe('task panel auto-open', () => {
  it('stays off for the rest of the conversation once the user closes the panel', () => {
    const store = createChatStore();
    store.getState().setConversationId('conv_1');
    store.getState().closeTaskPanel();

    store.getState().resetInteractions();
    store.getState().setConversationId('conv_1');

    expect(store.getState().taskPanelAutoOpen).toBe(false);
  });

  it('comes back for a different conversation', () => {
    const store = createChatStore();
    store.getState().setConversationId('conv_1');
    store.getState().closeTaskPanel();

    store.getState().setConversationId('conv_2');

    expect(store.getState().taskPanelAutoOpen).toBe(true);
  });
});

describe('approving an action', () => {
  it('keeps its card as the running step until the receipt comes', () => {
    vi.mocked(chatApi.approveToolCall).mockResolvedValueOnce(
      undefined as never,
    );
    const preview = {
      toolCallId: 'gate_1',
      actionDisplayName: 'Send email',
      pieceName: 'email',
      input: {},
      isBatch: false,
    } as unknown as ActionPreviewEvent;
    const store = createChatStore();
    store.setState({ toolCallMeta: { gate_1: { actionPreview: preview } } });
    store.getState().approveGate('gate_1');
    expect(store.getState().toolCallMeta['gate_1']).toEqual({
      approvedPreview: preview,
    });
  });
});

describe('gate decision failing', () => {
  const preview = {
    toolCallId: 'gate_1',
    actionDisplayName: 'Send email',
    pieceName: 'gmail',
    input: {},
  } as ActionPreviewEvent;

  function storeWithGate() {
    const store = createChatStore();
    store.getState().setConversationId('conv_1');
    store.setState({ toolCallMeta: { gate_1: { actionPreview: preview } } });
    return store;
  }

  async function fail(run: () => void) {
    vi.mocked(chatApi.approveToolCall).mockRejectedValueOnce(new Error('x'));
    run();
    await vi.waitFor(() => expect(chatApi.approveToolCall).toHaveBeenCalled());
    await Promise.resolve();
    await Promise.resolve();
  }

  it('brings the approval card back', async () => {
    const store = storeWithGate();
    await fail(() => store.getState().approveGate('gate_1'));
    expect(store.getState().toolCallMeta['gate_1']?.actionPreview).toBe(
      preview,
    );
    expect(store.getState().dismissedGateIds['gate_1']).toBeUndefined();
  });

  it('brings back a later card on the same tool call by its own gate id', async () => {
    const store = createChatStore();
    store.getState().setConversationId('conv_1');
    const secondGate = agentGateIds.cardGateId({
      toolCallId: 'gate_1',
      index: 1,
    });
    const secondPreview = { ...preview, gateId: secondGate };
    store.setState({
      toolCallMeta: { gate_1: { actionPreview: secondPreview } },
    });
    await fail(() => store.getState().approveGate(secondGate));
    expect(store.getState().toolCallMeta['gate_1']?.actionPreview).toBe(
      secondPreview,
    );
    expect(store.getState().dismissedGateIds[secondGate]).toBeUndefined();
  });

  it('keeps a receipt that arrived first, with no error toast', async () => {
    vi.mocked(toast.error).mockClear();
    const store = storeWithGate();
    vi.mocked(chatApi.approveToolCall).mockImplementationOnce(async () => {
      store.setState({
        toolCallMeta: {
          gate_1: { actionReceipt: { status: 'success' } as never },
        },
      });
      throw new Error('x');
    });
    store.getState().approveGate('gate_1');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().toolCallMeta['gate_1']?.actionPreview).toBe(
      undefined,
    );
    expect(
      store.getState().toolCallMeta['gate_1']?.actionReceipt,
    ).toBeDefined();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('does not restore after the conversation changed', async () => {
    const store = storeWithGate();
    vi.mocked(chatApi.approveToolCall).mockImplementationOnce(async () => {
      store.getState().setConversationId('conv_2');
      throw new Error('x');
    });
    store.getState().approveGate('gate_1');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().toolCallMeta['gate_1']).toBeUndefined();
  });

  it('does not restore after the interactions were reset mid-request', async () => {
    const store = storeWithGate();
    vi.mocked(chatApi.approveToolCall).mockImplementationOnce(async () => {
      store.getState().resetInteractions();
      throw new Error('x');
    });
    store.getState().approveGate('gate_1');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().toolCallMeta['gate_1']).toBeUndefined();
  });

  it('does not restore a card the user answered by typing', async () => {
    const store = storeWithGate();
    await fail(() =>
      store.getState().rejectGate('gate_1', { restoreOnFailure: false }),
    );
    expect(store.getState().toolCallMeta['gate_1']).toBeUndefined();
  });
});
