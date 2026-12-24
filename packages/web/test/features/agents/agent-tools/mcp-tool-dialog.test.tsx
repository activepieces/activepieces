/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-unnecessary-act */
import {
  AgentMcpTool,
  AgentTool,
  AgentToolType,
  McpAuthType,
  McpProtocol,
  ValidateAgentMcpToolResponse,
} from '@activepieces/shared';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/agents/hooks/agent-hooks', () => ({
  agentMutations: {
    useValidateMcpTool: ({
      onSuccess,
    }: {
      onSuccess: (data: ValidateAgentMcpToolResponse) => void;
    }) => ({ mutate: () => onSuccess({ toolNames: ['search'] }) }),
  },
}));

vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getProjectId: () => 'project-1' },
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

import { AgentMcpDialog } from '@/features/agents/agent-tools/mcp-tool-dialog';
import { useMcpToolDialogStore } from '@/features/agents/agent-tools/stores/mcp-tools';

let container: HTMLDivElement;
let root: Root;

async function clickButton(label: string) {
  const button = Array.from(document.body.querySelectorAll('button')).find(
    (element) => element.textContent === label,
  );
  expect(button).toBeDefined();
  await act(async () => {
    button!.click();
  });
}

describe('AgentMcpDialog', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useMcpToolDialogStore.getState().closeMcpDialog();
  });

  it('keeps header names whose redacted values are blank so the server can restore them', async () => {
    const saved: AgentMcpTool = {
      type: AgentToolType.MCP,
      toolName: 'remote',
      serverUrl: 'https://mcp.example.com',
      protocol: McpProtocol.STREAMABLE_HTTP,
      auth: {
        type: McpAuthType.HEADERS,
        headers: { 'X-Team': '', Authorization: '' },
      },
    };
    const onToolsUpdate = vi.fn<(tools: AgentTool[]) => void>();
    useMcpToolDialogStore.getState().setShowAddMcpDialog(true, saved);

    await act(async () => {
      root.render(
        <AgentMcpDialog tools={[saved]} onToolsUpdate={onToolsUpdate} />,
      );
    });
    await clickButton('Validate Server');
    await clickButton('Update Server');

    expect(onToolsUpdate).toHaveBeenCalledWith([saved]);
  });
});
