import { isObject } from '@activepieces/core-utils';

import { queryClient } from '@/app/query-client';
import { eventDestinationsCollection } from '@/app/routes/platform/infra/event-destinations/lib/event-destinations-collection';
import { PendingGate } from '@/features/chat/lib/chat-api';
import { platformApiPages } from '@/features/chat/lib/platform-api-pages';
import { pieceCacheUtils } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';

import { platformWriteOutcome } from './platform-write-outcome';

const WRITE_TOOL = 'ap_platform_write';
const MAX_TRACKED = 50;
const ALWAYS_REFRESHED = ['flags', 'platform', 'platform-configuration'];
const PAGE_KEYS: Record<string, string[]> = {
  '/platform/billing': [
    'platform-billing-subscription',
    'platform-billing-plans',
  ],
  '/platform/users': ['users', 'platform-invitations'],
  '/platform/users/roles': [
    'project-roles',
    'project-role',
    'users-with-project-roles',
    'personal-projects-summary',
  ],
  '/platform/sso': ['sso-providers', 'email-domains'],
  '/platform/ai': [
    'ai-provider-configs',
    'ai-provider-config-models',
    'ai-providers',
    'ai-model-options',
  ],
  '/platform/ai/tiers': ['platform-model-tiers', 'ai-model-options'],
  '/platform/ai/capabilities': ['ai-tool-configs'],
  '/platform/pieces': [
    'pieces-registry',
    'piece-sets',
    'oauth-apps',
    'oauth2-apps-configured',
  ],
  '/platform/projects': ['worker-groups-v2'],
  '/platform/configurations': ['ai-provider-configs', 'ai-model-options'],
  '/platform/connections/global': ['globalConnections'],
  '/platform/connections': ['platform-app-connections'],
  '/platform/api-keys': ['api-keys'],
  '/platform/embedding': ['signing-keys', 'embed-subdomain'],
  '/platform/audit-log': ['audit-logs'],
  '/platform/secret-managers': ['secret-managers'],
  '/platform/workers': ['worker-machines', 'worker-groups-v2'],
  '/platform/mcp': ['platform-mcp-server'],
};
const PROJECT_PATH =
  /^\/api\/v1\/(projects|personal-projects|piece-sets\/[^/]+\/projects)(\/|$)/;
const DESTINATION_PATH = /^\/api\/v1\/event-destinations(\/|$)/;

const tracked = new Map<string, unknown>();

function track(id: string, input: unknown): void {
  tracked.set(id, input);
  if (tracked.size > MAX_TRACKED) {
    tracked.delete(tracked.keys().next().value as string);
  }
}

function onPendingGate(gate: PendingGate): void {
  if (gate.toolName === WRITE_TOOL) track(gate.gateId, gate.toolInput);
}

function onChunks(chunks: readonly unknown[]): void {
  for (const chunk of chunks) {
    if (!isObject(chunk) || typeof chunk.toolCallId !== 'string') continue;
    const { toolCallId } = chunk;
    if (chunk.type === 'tool-input-available') {
      if (chunk.toolName === WRITE_TOOL) track(toolCallId, chunk.input);
      continue;
    }
    if (!tracked.has(toolCallId)) continue;
    if (chunk.type === 'tool-output-available') {
      const input = tracked.get(toolCallId);
      tracked.delete(toolCallId);
      const outcome = platformWriteOutcome.of({
        type: 'dynamic-tool',
        toolName: WRITE_TOOL,
        toolCallId,
        state: 'output-available',
        input,
        output: chunk.output,
      });
      if (outcome?.kind === 'done') refresh(input);
    } else if (
      chunk.type === 'tool-output-error' ||
      chunk.type === 'tool-output-denied'
    ) {
      tracked.delete(toolCallId);
    }
  }
}

function refresh(input: unknown): void {
  const path = isObject(input) ? input['path'] : undefined;
  const page = platformApiPages.of(path);
  const roots = new Set([
    ...ALWAYS_REFRESHED,
    ...(page === null ? [] : PAGE_KEYS[page] ?? []),
  ]);
  void queryClient.invalidateQueries({
    predicate: (query) => {
      const [root] = query.queryKey;
      return typeof root === 'string' && roots.has(root);
    },
  });
  if (typeof path !== 'string') return;
  if (page === '/platform/pieces') {
    void pieceCacheUtils.invalidatePieceCaches(queryClient);
  }
  if (PROJECT_PATH.test(path)) {
    void queryClient.invalidateQueries({
      queryKey: ['projects-for-platforms'],
    });
    projectCollectionUtils.refetchProjects().catch(() => undefined);
  }
  if (DESTINATION_PATH.test(path)) {
    eventDestinationsCollection.utils.refetch().catch(() => undefined);
  }
}

export const platformWriteRefresh = { onChunks, onPendingGate };
