import {
  BrowserSessionStatus,
  BrowserViewerMode,
  ChatBrowserConnection,
  ConnectBrowserProviderRequest,
  FlowRunBrowserResponse,
  GetBrowserConnectionResponse,
  MintBrowserViewerResponse,
  UpdateBrowserConnectionSettingsRequest,
} from '@activepieces/shared';

import { api } from '@/lib/api';

function connectionPath({ scope }: { scope: BrowserConnectionScopeKind }) {
  return scope === 'platform'
    ? '/v1/agents/platform-browser-connection'
    : '/v1/agents/browser-connection';
}

function sessionPath({ conversationId }: { conversationId: string }) {
  return `/v1/agents/conversations/${conversationId}/browser-session`;
}

export const browserApi = {
  getConnection({ scope }: { scope: BrowserConnectionScopeKind }) {
    return api.get<GetBrowserConnectionResponse>(connectionPath({ scope }));
  },
  connect({
    scope,
    request,
    force,
  }: {
    scope: BrowserConnectionScopeKind;
    request: ConnectBrowserProviderRequest;
    force: boolean;
  }) {
    return api.post<ChatBrowserConnection>(
      connectionPath({ scope }),
      request,
      force ? { force: true } : undefined,
    );
  },
  updateSettings({
    scope,
    request,
  }: {
    scope: BrowserConnectionScopeKind;
    request: UpdateBrowserConnectionSettingsRequest;
  }) {
    return api.post<ChatBrowserConnection>(
      `${connectionPath({ scope })}/settings`,
      request,
    );
  },
  disconnect({
    scope,
    force,
  }: {
    scope: BrowserConnectionScopeKind;
    force: boolean;
  }) {
    return api.delete<void>(
      connectionPath({ scope }),
      force ? { force: 'true' } : undefined,
    );
  },
  getSession({ conversationId }: { conversationId: string }) {
    return api.get<BrowserSessionStatus>(sessionPath({ conversationId }));
  },
  getFlowRunBrowser({ flowRunId }: { flowRunId: string }) {
    return api.get<FlowRunBrowserResponse>(
      `/v1/agents/flow-runs/${flowRunId}/browser`,
    );
  },
  answerFlowRunGate({
    flowRunId,
    gateId,
    approved,
  }: {
    flowRunId: string;
    gateId: string;
    approved: boolean;
  }) {
    return api.post<void>(
      `/v1/agents/flow-runs/${flowRunId}/browser/gates/${encodeURIComponent(
        gateId,
      )}`,
      { approved },
    );
  },
  closeSession({ conversationId }: { conversationId: string }) {
    return api.delete<void>(sessionPath({ conversationId }));
  },
  mintViewer({
    conversationId,
    mode,
  }: {
    conversationId: string;
    mode: BrowserViewerMode;
  }) {
    return api.post<MintBrowserViewerResponse>(
      `${sessionPath({ conversationId })}/viewer`,
      { mode },
    );
  },
};

export type BrowserConnectionScopeKind = 'user' | 'platform';
