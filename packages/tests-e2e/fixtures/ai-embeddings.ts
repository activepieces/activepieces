import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { AI_TOOLS_PATH, AiToolConfig } from './ai-capabilities';
import { e2eApi, E2eSession } from './api';
import { test as base } from './index';

export const test = base.extend<{ embeddings: Embeddings }>({
  embeddings: async ({ request, session, cleanup }, use) => {
    const litellmUrl = process.env.E2E_LITELLM_URL;
    expect(litellmUrl, 'Set E2E_LITELLM_URL to a LiteLLM the app may reach, such as the fake in benchmark/docker-compose.litellm.yml').toBeTruthy();
    expect(await readEmbeddings({ request, session }), 'The platform already has an Embeddings capability; the spec needs none so it can remove what it saves').toBeUndefined();
    expect(await listAiKeys({ request, session }), 'The platform already has AI keys; the spec needs none, so it knows which sources the Embeddings card offers').toEqual([]);

    const providerIds: string[] = [];
    const fileIds: string[] = [];
    await use({
      proxyUrl: (proxy) => `${litellmUrl}/${proxy}/v1`,
      read: () => readEmbeddings({ request, session }),
      trackProvider: (id) => providerIds.push(id),
      trackFile: (id) => fileIds.push(id),
      seedAgent: async () => {
        const agent = await e2eApi.callApi<{ id: string }>({
          request,
          session,
          method: 'POST',
          path: '/api/v1/agents',
          data: {
            projectId: session.projectId,
            displayName: e2eApi.uniqueName('embeddings agent'),
            description: null,
            icon: 'bot',
            color: 'BLUE',
            folderId: null,
            draft: { instructions: 'Answer from the knowledge base.', provider: null, providerConfigId: null, modelName: null, modelTierId: null },
          },
        }).catch(explainAgentsRefusal);
        cleanup.track({ resource: 'agents', id: agent.id });
        return agent;
      },
      search: ({ fileIds: searched, vector, searchSession = session }) => searchFiles({ request, session: searchSession, fileIds: searched, vector }),
      listFiles: () => e2eApi.callApi<KnowledgeBaseFileItem[]>({ request, session, method: 'GET', path: '/api/v1/knowledge-base/files', params: { projectId: session.projectId } }),
    });

    const saved = await readEmbeddings({ request, session });
    if (saved) {
      await e2eApi.callApiStatus({ request, session, method: 'DELETE', path: `${AI_TOOLS_PATH}/${saved.id}` });
    }
    for (const fileId of fileIds) {
      await e2eApi.callApiStatus({ request, session, method: 'DELETE', path: `/api/v1/knowledge-base/files/${fileId}?projectId=${session.projectId}` });
    }
    for (const providerId of providerIds) {
      await e2eApi.deleteAiProvider({ request, session, providerId });
    }
    expect(await readEmbeddings({ request, session }), 'The teardown did not remove the Embeddings capability').toBeUndefined();
    expect(await listAiKeys({ request, session }), 'The teardown did not remove the AI keys').toEqual([]);
  },
});

export { expect } from '@playwright/test';

async function readEmbeddings({ request, session }: { request: APIRequestContext; session: E2eSession }): Promise<AiToolConfig | undefined> {
  const configs = await e2eApi.callApi<AiToolConfig[]>({ request, session, method: 'GET', path: AI_TOOLS_PATH });
  return configs.find((config) => config.capability === 'EMBEDDINGS');
}

async function listAiKeys({ request, session }: { request: APIRequestContext; session: E2eSession }): Promise<string[]> {
  const keys = await e2eApi.callApi<{ id: string }[]>({ request, session, method: 'GET', path: '/api/v1/ai-providers/configs' });
  return keys.map((key) => key.id);
}

async function searchFiles({ request, session, fileIds, vector }: { request: APIRequestContext; session: E2eSession; fileIds: string[]; vector: number[] }): Promise<string[]> {
  const rows = await e2eApi.callApi<{ content: string }[]>({
    request,
    session,
    method: 'POST',
    path: '/api/v1/knowledge-base/files/search',
    data: { projectId: session.projectId, knowledgeBaseFileIds: fileIds, queryEmbedding: vector, limit: 5, similarityThreshold: SEARCH_THRESHOLD },
  });
  return rows.map((row) => row.content);
}

function explainAgentsRefusal(error: unknown): never {
  if (!(error instanceof Error) || !error.message.includes(' failed with 402:')) {
    throw error;
  }
  throw new Error(`${error.message}\nThe plan of E2E_LICENSE_KEY has no agents, and the knowledge base upload lives on the Agents page. Use a license with agents enabled.`);
}

function storedVector({ alternate }: { alternate: boolean }): number[] {
  const value = 1 / Math.sqrt(STORED_DIMENSIONS);
  return Array.from({ length: STORED_DIMENSIONS }, (_, index) => (alternate && index % 2 === 1 ? -value : value));
}

const STORED_DIMENSIONS = 768;
const SEARCH_THRESHOLD = 0.99;

export const LITELLM_VECTORS = {
  big: storedVector({ alternate: false }),
  alt: storedVector({ alternate: true }),
};

export type KnowledgeBaseFileItem = { id: string; displayName: string; updating: boolean };

export type Embeddings = {
  proxyUrl: (proxy: 'big' | 'alt' | 'small') => string;
  read: () => Promise<AiToolConfig | undefined>;
  trackProvider: (id: string) => void;
  trackFile: (id: string) => void;
  seedAgent: () => Promise<{ id: string }>;
  search: (params: { fileIds: string[]; vector: number[]; searchSession?: E2eSession }) => Promise<string[]>;
  listFiles: () => Promise<KnowledgeBaseFileItem[]>;
};
