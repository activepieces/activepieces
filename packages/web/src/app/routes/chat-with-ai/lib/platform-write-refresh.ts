import { isObject } from '@activepieces/core-utils';

import { queryClient } from '@/app/query-client';
import { eventDestinationsCollection } from '@/app/routes/platform/infra/event-destinations/lib/event-destinations-collection';
import { PendingGate } from '@/features/chat/lib/chat-api';
import {
  PLATFORM_TOOLS,
  platformApiPages,
} from '@/features/chat/lib/platform-api-pages';
import { pieceCacheUtils } from '@/features/pieces';
import { projectCollectionUtils } from '@/features/projects';

import { platformWriteOutcome } from './platform-write-outcome';

const MAX_TRACKED = 50;
const ALWAYS_REFRESHED = ['flags', 'platform', 'platform-configuration'];
const AI_KEYS = [
  'ai-provider-configs',
  'ai-provider-config-models',
  'ai-providers',
  'ai-model-options',
  'platform-model-tiers',
  'ai-tool-configs',
];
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
  '/platform/ai': AI_KEYS,
  '/platform/ai/tiers': AI_KEYS,
  '/platform/ai/capabilities': AI_KEYS,
  '/platform/pieces': [
    'pieces-registry',
    'piece-sets',
    'oauth-apps',
    'oauth2-apps-configured',
  ],
  '/platform/projects': ['worker-groups-v2'],
  '/platform/configurations': AI_KEYS,
  '/platform/connections/global': [
    'globalConnections',
    'platform-app-connections',
  ],
  '/platform/connections': ['platform-app-connections'],
  '/platform/api-keys': ['api-keys'],
  '/platform/embedding': ['signing-keys', 'embed-subdomain'],
  '/platform/audit-log': ['audit-logs'],
  '/platform/secret-managers': ['secret-managers'],
  '/platform/workers': ['worker-machines', 'worker-groups-v2'],
  '/platform/mcp': ['platform-mcp-server'],
};
const PROJECT_PATH =
  /^\/api\/v1\/(projects|personal-projects|piece-sets\/[^/]+)(\/|$)/;
const DESTINATION_PATH = /^\/api\/v1\/event-destinations(\/|$)/;

const tracked = new Map<string, unknown>();

function track(id: string, input: unknown): void {
  tracked.set(id, input);
  const oldest = tracked.keys().next();
  if (tracked.size > MAX_TRACKED && !oldest.done) {
    tracked.delete(oldest.value);
  }
}

function onPendingGate(gate: PendingGate): void {
  if (gate.toolName === PLATFORM_TOOLS.write)
    track(gate.gateId, gate.toolInput);
}

function onChunks(chunks: readonly unknown[]): void {
  for (const chunk of chunks) {
    if (!isObject(chunk) || typeof chunk.toolCallId !== 'string') continue;
    const { toolCallId } = chunk;
    if (chunk.type === 'tool-input-available') {
      if (chunk.toolName === PLATFORM_TOOLS.write)
        track(toolCallId, chunk.input);
      continue;
    }
    if (!tracked.has(toolCallId)) continue;
    if (chunk.type === 'tool-output-available') {
      const input = tracked.get(toolCallId);
      tracked.delete(toolCallId);
      if (platformWriteOutcome.succeeded(chunk.output)) refresh(input);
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
  queryClient
    .invalidateQueries({
      predicate: (query) => {
        const [root] = query.queryKey;
        return typeof root === 'string' && roots.has(root);
      },
    })
    .catch(() => undefined);
  if (typeof path !== 'string') return;
  if (page === '/platform/pieces') {
    pieceCacheUtils.invalidatePieceCaches(queryClient).catch(() => undefined);
  }
  if (PROJECT_PATH.test(path)) {
    queryClient
      .invalidateQueries({
        queryKey: ['projects-for-platforms'],
      })
      .catch(() => undefined);
    queryClient
      .invalidateQueries({ queryKey: ['platform-projects'] })
      .catch(() => undefined);
    projectCollectionUtils.refetchProjects().catch(() => undefined);
  }
  if (DESTINATION_PATH.test(path)) {
    eventDestinationsCollection.utils.refetch().catch(() => undefined);
  }
}

export const platformWriteRefresh = { onChunks, onPendingGate };
