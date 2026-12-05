import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { e2eApi, E2eSession } from './api';
import { test as base } from './index';

export const test = base.extend<{ webSearchCapability: WebSearchCapability }>({
  webSearchCapability: async ({ request, session }, use) => {
    const searxngUrl = process.env.E2E_SEARXNG_URL;
    expect(searxngUrl, 'Set E2E_SEARXNG_URL to a SearXNG the app may reach, such as the fake in benchmark/docker-compose.searxng.yml').toBeTruthy();
    expect(await readWebSearch({ request, session }), 'The platform already has a Web Search capability; the spec needs one with none so it can remove what it saves').toBeUndefined();

    await use({ searxngUrl: searxngUrl ?? '', read: () => readWebSearch({ request, session }) });

    const saved = await readWebSearch({ request, session });
    if (saved) {
      await e2eApi.callApiStatus({ request, session, method: 'DELETE', path: `${AI_TOOLS_PATH}/${saved.id}` });
    }
    expect(await readWebSearch({ request, session }), 'The teardown did not remove the Web Search capability').toBeUndefined();
  },
});

export { expect } from '@playwright/test';

async function readWebSearch({ request, session }: { request: APIRequestContext; session: E2eSession }): Promise<AiToolConfig | undefined> {
  const configs = await e2eApi.callApi<AiToolConfig[]>({ request, session, method: 'GET', path: AI_TOOLS_PATH });
  return configs.find((config) => config.capability === 'WEB_SEARCH');
}

export const AI_TOOLS_PATH = '/api/v1/ai-tools';

export type AiToolConfig = {
  id: string;
  capability: string;
  provider: string;
  config: Record<string, unknown> | null;
  enabled: boolean;
  hasApiKey: boolean;
};

type WebSearchCapability = { searxngUrl: string; read: () => Promise<AiToolConfig | undefined> };
