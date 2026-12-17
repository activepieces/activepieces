import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { e2eApi, E2eSession } from './api';
import { test as base } from './index';

export const test = base.extend<{ webSearchCapability: WebSearchCapability, falImageDefault: void }>({
  falImageDefault: async ({ request, session }, use) => {
    expect(await readImageRows({ request, session }), 'The platform already has Images rows; the spec needs none so it can remove what it saves').toEqual([]);
    const status = await e2eApi.callApiStatus({ request, session, method: 'POST', path: AI_TOOLS_PATH, data: { capability: 'IMAGE_GENERATION', provider: 'fal', auth: { apiKey: 'e2e-fal-key' } } });
    expect(status, 'Saving the fal.ai key failed').toBe(200);

    await use();

    for (const saved of await readImageRows({ request, session })) {
      await e2eApi.callApiStatus({ request, session, method: 'DELETE', path: `${AI_TOOLS_PATH}/${saved.id}` });
    }
  },
  webSearchCapability: async ({ request, session }, use) => {
    const searxngUrl = process.env.E2E_SEARXNG_URL;
    expect(searxngUrl, 'Set E2E_SEARXNG_URL to a SearXNG the app may reach, such as the fake in benchmark/docker-compose.searxng.yml').toBeTruthy();
    expect(await readWebSearchRows({ request, session }), 'The platform already has Web Search rows; the spec needs none so it can remove what it saves').toEqual([]);
    const litellmUrl = process.env.E2E_LITELLM_URL;
    expect(litellmUrl, 'Set E2E_LITELLM_URL to a LiteLLM the app may reach: the Defaults section shows only once the platform has an AI key').toBeTruthy();
    const key = await e2eApi.callApi<{ id: string }>({
      request,
      session,
      method: 'POST',
      path: '/api/v1/ai-providers',
      data: { displayName: e2eApi.uniqueName('defaults key'), provider: 'litellm', config: { apiKeyHeader: 'Authorization', baseUrl: `${litellmUrl}/big/v1`, models: [] }, auth: { apiKey: 'sk-e2e' } },
    });

    await use({ searxngUrl: searxngUrl ?? '', read: () => readWebSearch({ request, session }) });

    await e2eApi.deleteAiProvider({ request, session, providerId: key.id });

    for (const saved of await readWebSearchRows({ request, session })) {
      await e2eApi.callApiStatus({ request, session, method: 'DELETE', path: `${AI_TOOLS_PATH}/${saved.id}` });
    }
    expect(await readWebSearchRows({ request, session }), 'The teardown did not remove the Web Search rows').toEqual([]);
  },
});

export { expect } from '@playwright/test';

async function readWebSearch({ request, session }: { request: APIRequestContext; session: E2eSession }): Promise<AiToolConfig | undefined> {
  const configs = await e2eApi.callApi<AiToolConfig[]>({ request, session, method: 'GET', path: AI_TOOLS_PATH });
  return configs.find((config) => config.capability === 'WEB_SEARCH');
}

async function readImageRows({ request, session }: { request: APIRequestContext; session: E2eSession }): Promise<AiToolConfig[]> {
  const configs = await e2eApi.callApi<AiToolConfig[]>({ request, session, method: 'GET', path: `${AI_TOOLS_PATH}?include=saved` });
  return configs.filter((config) => config.capability === 'IMAGE_GENERATION');
}

async function readWebSearchRows({ request, session }: { request: APIRequestContext; session: E2eSession }): Promise<AiToolConfig[]> {
  const configs = await e2eApi.callApi<AiToolConfig[]>({ request, session, method: 'GET', path: `${AI_TOOLS_PATH}?include=saved` });
  return configs.filter((config) => config.capability === 'WEB_SEARCH');
}

export const AI_TOOLS_PATH = '/api/v1/ai-tools';

export type AiToolConfig = {
  id: string;
  capability: string;
  provider: string;
  config: Record<string, unknown> | null;
  enabled: boolean;
  isDefault: boolean;
  hasApiKey: boolean;
};

type WebSearchCapability = { searxngUrl: string; read: () => Promise<AiToolConfig | undefined> };
