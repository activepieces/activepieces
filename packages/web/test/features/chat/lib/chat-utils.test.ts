import {
  AgentHistoryMessage,
  PersistedAgentMessage,
  PersistedAgentPartType,
  PersistedAgentRole,
  mcpToolNameUtils,
} from '@activepieces/shared';
import { describe, expect, it, vi } from 'vitest';

import { AnyToolPart } from '@/features/chat/lib/chat-types';
import { chatUtils } from '@/features/chat/lib/chat-utils';

vi.mock('i18next', () => ({
  t: (key: string, vars?: Record<string, string>) =>
    key.replace(/\{(\w+)\}/g, (_m, name) => vars?.[name] ?? ''),
}));

function buildPlanMessage(
  data: Record<string, unknown>,
  buildId = 'build_1',
): PersistedAgentMessage {
  return {
    role: PersistedAgentRole.ASSISTANT,
    parts: [{ type: PersistedAgentPartType.BUILD_PLAN, buildId, data }],
  };
}

function legacyBuildPlanMessage(
  input: Record<string, unknown>,
  buildId = 'build_1',
): AgentHistoryMessage {
  return {
    role: 'assistant',
    content: '',
    toolCalls: [
      {
        toolCallId: `tc_${input.phase}`,
        title: 'ap_set_build_plan',
        status: 'completed',
        input,
        output: JSON.stringify({ ok: true, buildId }),
      },
    ],
  };
}

describe('chatUtils.extractFilesFromHistory', () => {
  it('groups produced file parts by toolCallId', () => {
    const data: PersistedAgentMessage[] = [
      {
        role: PersistedAgentRole.ASSISTANT,
        parts: [
          {
            type: PersistedAgentPartType.FILE,
            toolCallId: 'call_code',
            fileId: 'file_1',
            url: 'https://example.com/file_1',
            mediaType: 'image/png',
            fileName: 'small.png',
            byteSize: 10,
            timestamp: '2026-01-01T00:00:00.000Z',
          },
          {
            type: PersistedAgentPartType.FILE,
            toolCallId: 'call_code',
            fileId: 'file_2',
            url: 'https://example.com/file_2',
            mediaType: 'text/csv',
            fileName: 'data.csv',
            byteSize: 20,
            timestamp: '2026-01-01T00:00:01.000Z',
          },
        ],
      },
    ];
    const files = chatUtils.extractFilesFromHistory(data);
    expect(files['call_code']).toHaveLength(2);
    expect(files['call_code'][0]).toMatchObject({
      fileId: 'file_1',
      fileName: 'small.png',
    });
    expect(files['call_code'][1]).toMatchObject({
      fileId: 'file_2',
      mediaType: 'text/csv',
    });
  });

  it('returns an empty record when there are no file parts', () => {
    expect(
      chatUtils.extractFilesFromHistory([
        {
          role: PersistedAgentRole.ASSISTANT,
          parts: [{ type: PersistedAgentPartType.TEXT, text: 'hi' }],
        },
      ]),
    ).toEqual({});
  });
});

describe('chatUtils — files the user attached', () => {
  const data: PersistedAgentMessage[] = [
    {
      role: PersistedAgentRole.USER,
      parts: [
        { type: PersistedAgentPartType.TEXT, text: 'see this' },
        {
          type: PersistedAgentPartType.FILE,
          toolCallId: '',
          fileId: 'file_1',
          url: 'https://example.com/file_1',
          mediaType: 'image/png',
          fileName: 'shot.png',
          byteSize: 10,
          timestamp: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
  ];

  it('keeps them as file parts on the user message', () => {
    const [message] = chatUtils.mapHistoryToUIMessages(data);
    expect(message.parts[1]).toEqual({
      type: 'file',
      mediaType: 'image/png',
      url: 'https://example.com/file_1',
      filename: 'shot.png',
    });
  });

  it('keeps the blob URL of a message that is still on screen', () => {
    const parts = [
      {
        type: 'file' as const,
        mediaType: 'image/png',
        url: 'blob:a',
        filename: 'a.png',
      },
    ];
    expect(
      chatUtils.unusedObjectUrls({
        tracked: new Set(['blob:a', 'blob:b']),
        keep: parts,
      }),
    ).toEqual(['blob:b']);
  });

  it('does not treat them as files produced by a tool', () => {
    expect(chatUtils.extractFilesFromHistory(data)).toEqual({});
  });
});

describe('chatUtils.extractBuildsFromHistory', () => {
  it('keeps the last build-plan part per buildId', () => {
    const data = [
      buildPlanMessage({
        phase: 'detecting',
        flowName: 'Lead triage',
        steps: [{ id: 'trigger', label: 'Trigger', status: 'pending' }],
        updatedAt: '2026-01-01T00:00:00.000Z',
      }),
      buildPlanMessage({
        phase: 'done',
        flowName: 'Lead triage',
        tagline: 'Say goodbye to copy-pasting leads',
        iconName: 'users',
        flowId: 'flow_42',
        steps: [{ id: 'trigger', label: 'Trigger', status: 'done' }],
        updatedAt: '2026-01-01T00:05:00.000Z',
      }),
    ];

    const builds = chatUtils.extractBuildsFromHistory(data);

    expect(Object.keys(builds)).toEqual(['build_1']);
    expect(builds['build_1'].phase).toBe('done');
    expect(builds['build_1'].flowId).toBe('flow_42');
    expect(builds['build_1'].tagline).toBe('Say goodbye to copy-pasting leads');
    expect(builds['build_1'].steps[0].status).toBe('done');
  });

  it('keeps the flow of each row after a reload', () => {
    const builds = chatUtils.extractBuildsFromHistory([
      buildPlanMessage({
        phase: 'done',
        steps: [
          { id: 'f1', label: 'Deals to Slack', status: 'done', flowId: 'f1' },
          { id: 'f2', label: 'Weekly recap', status: 'done', flowId: 'f2' },
        ],
        updatedAt: '2026-01-01T00:05:00.000Z',
      }),
    ]);

    expect(builds['build_1'].steps.map((step) => step.flowId)).toEqual([
      'f1',
      'f2',
    ]);
  });

  it('ignores malformed build-plan parts', () => {
    const builds = chatUtils.extractBuildsFromHistory([
      buildPlanMessage({ phase: 'nope', steps: 'not-an-array' }),
    ]);
    expect(builds).toEqual({});
  });

  it('returns an empty map for legacy history without build plans', () => {
    expect(
      chatUtils.extractBuildsFromHistory([
        { role: 'assistant', content: 'hello' },
      ]),
    ).toEqual({});
  });

  it('reconstructs a build from legacy history, keeping the furthest phase even when replayed out of order', () => {
    const builds = chatUtils.extractBuildsFromHistory([
      legacyBuildPlanMessage({
        phase: 'detecting',
        steps: [{ id: 'trigger', label: 'Trigger', status: 'pending' }],
      }),
      legacyBuildPlanMessage({
        phase: 'done',
        flowId: 'flow_42',
        flowName: 'Lead triage',
        steps: [{ id: 'trigger', label: 'Trigger', status: 'done' }],
      }),
      // The persisted model history replays earlier phases after 'done'; the
      // furthest phase must still win so the card shows the finished plan.
      legacyBuildPlanMessage({
        phase: 'building',
        steps: [{ id: 'trigger', label: 'Trigger', status: 'in_progress' }],
      }),
    ]);

    expect(Object.keys(builds)).toEqual(['build_1']);
    expect(builds['build_1'].phase).toBe('done');
    expect(builds['build_1'].flowId).toBe('flow_42');
    expect(builds['build_1'].steps[0].status).toBe('done');
  });
});

describe('chatUtils.mapHistoryToUIMessages — build-plan', () => {
  it('maps a build-plan part to an ap_set_build_plan tool part carrying the buildId', () => {
    const [message] = chatUtils.mapHistoryToUIMessages([
      buildPlanMessage({
        phase: 'building',
        flowName: 'X',
        steps: [{ id: 'a', label: 'A', status: 'pending' }],
      }),
    ]);

    const part = message.parts[0];
    expect(part.type).toBe('dynamic-tool');
    if (part.type !== 'dynamic-tool') throw new Error('expected dynamic-tool');
    expect(part.toolName).toBe('ap_set_build_plan');
    expect(part.state).toBe('output-available');
    expect(JSON.parse(String(part.output))).toMatchObject({
      buildId: 'build_1',
    });
    expect(part.input).toMatchObject({ phase: 'building' });
  });
});

function toolPart(
  toolName: string,
  input: Record<string, unknown>,
): AnyToolPart {
  return {
    type: 'dynamic-tool',
    toolCallId: 'tc_1',
    toolName,
    state: 'output-available',
    input,
    output: JSON.stringify({ success: true }),
  };
}

describe('chatUtils — tool pill active/done labels', () => {
  it('names a configured piece tool by its app and action, not its generated id', () => {
    const part = toolPart(
      mcpToolNameUtils.createPieceToolName(
        '@activepieces/piece-google-calendar',
        'google_calendar_get_events',
      ),
      { instruction: 'this week' },
    );

    expect(chatUtils.formatToolActionName({ part })).toBe(
      'Google Calendar Get Events',
    );
    expect(chatUtils.formatToolDoneTitle({ part })).toBe(
      'Google Calendar Get Events',
    );
  });

  it('names admin reads and guides by the page they touch', () => {
    const read = toolPart('ap_platform_read', { path: '/api/v1/api-keys' });
    expect(chatUtils.formatToolActionName({ part: read })).toBe(
      'Checking the API Keys page',
    );
    expect(chatUtils.formatToolDoneTitle({ part: read })).toBe(
      'Checked the API Keys page',
    );
    const guide = toolPart('ap_platform_guide', {
      page: 'admin-guide/guides/permissions',
    });
    expect(chatUtils.formatToolDoneTitle({ part: guide })).toBe(
      'Checked the Users guide',
    );
  });

  it('keeps an action that does not repeat its app', () => {
    const part = toolPart(
      mcpToolNameUtils.createPieceToolName(
        '@activepieces/piece-slack',
        'send_channel_message',
      ),
      {},
    );

    expect(chatUtils.formatToolActionName({ part })).toBe(
      'Slack Send Channel Message',
    );
  });

  it('leaves a name that was never generated alone', () => {
    expect(
      chatUtils.formatToolActionName({ part: toolPart('ap_web_search', {}) }),
    ).toBe('Searching the web');
    expect(
      chatUtils.formatToolDoneTitle({ part: toolPart('some_helper', {}) }),
    ).toBe('Some Helper');
  });

  it('names internal tools in sentence case, past tense when done', () => {
    expect(
      chatUtils.formatToolDoneTitle({ part: toolPart('ap_run_action', {}) }),
    ).toBe('Ran action');
    expect(
      chatUtils.formatToolDoneTitle({
        part: toolPart('ap_search_actions', {}),
      }),
    ).toBe('Search actions');
  });

  it('labels an unresolved lazy call with a neutral title', () => {
    expect(
      chatUtils.formatToolActionName({ part: toolPart('ap_lazy_tool', {}) }),
    ).toBe('Working on it');
  });

  it('uses the model-authored activeTitle (-ing) and doneTitle (-ed) when provided', () => {
    const part = toolPart('ap_generate_image', {
      activeTitle: 'Designing your Instagram post',
      doneTitle: 'Designed your Instagram post',
      caption: 'Neon launch banner for the spring sale',
      prompt: 'a neon banner',
      style: 'graphic_text',
    });

    expect(chatUtils.formatToolActionName({ part })).toBe(
      'Designing your Instagram post',
    );
    expect(chatUtils.formatToolDoneTitle({ part })).toBe(
      'Designed your Instagram post',
    );
  });

  it('never leaks the bare title into the active label — falls back to the -ing form', () => {
    const part = toolPart('ap_research_pieces', {
      title: 'Search integrations',
    });

    // Regression: previously the active pill showed the bare "Search integrations".
    expect(chatUtils.formatToolActionName({ part })).toBe(
      'Searching integrations',
    );
    expect(chatUtils.formatToolDoneTitle({ part })).toBe(
      'Searched integrations',
    );
  });

  it('falls back to a generic image label when the model omits the titles', () => {
    const part = toolPart('ap_generate_image', {
      caption: 'A friendly mascot',
    });

    expect(chatUtils.formatToolActionName({ part })).toBe('Generating image');
    expect(chatUtils.formatToolDoneTitle({ part })).toBe('Generated image');
    expect(chatUtils.formatToolActionName({ part })).not.toContain('mascot');
  });
});

describe('chatUtils — browser step labels', () => {
  it('shows the hostname of the opened URL', () => {
    const part = toolPart('browser_navigate', {
      url: 'https://app.example.com/login?x=1',
    });

    expect(chatUtils.formatToolLabel({ part })).toBe(
      'Opening — app.example.com',
    );
  });

  it('shows the targeted element', () => {
    const part = toolPart('browser_click', { element: 'Submit button' });

    expect(chatUtils.formatToolLabel({ part })).toBe(
      'Clicking — Submit button',
    );
  });

  it('uses the generic label for an unknown browser tool', () => {
    const part = toolPart('browser_future_thing', {});

    expect(chatUtils.formatToolActionName({ part })).toBe('Using the browser');
    expect(chatUtils.formatToolDoneTitle({ part })).toBe('Used the browser');
  });
});

describe('chatUtils.displayTitle', () => {
  it('labels a chat without a usable title as New chat', () => {
    expect(chatUtils.displayTitle(null)).toBe('New chat');
    expect(chatUtils.displayTitle('**')).toBe('New chat');
    expect(chatUtils.displayTitle('**Leads** sync')).toBe('Leads sync');
  });
});
