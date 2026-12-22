import { Locator, Request } from '@playwright/test';
import { BasePage } from './base';

export class TemplateGalleryPage extends BasePage {
  url = '/chat';

  async visit(): Promise<void> {
    await this.page.emulateMedia({ reducedMotion: 'reduce' });
    await super.visit();
  }

  async enableChat(): Promise<void> {
    await this.page.route(
      (url) => /\/v1\/platforms\/[^/]+$/.test(url.pathname),
      async (route) => {
        if (route.request().method() !== 'GET') {
          await route.fallback();
          return;
        }
        const response = await route.fetch();
        const platform = await response.json();
        await route.fulfill({ response, json: { ...platform, plan: { ...platform.plan, chatEnabled: true } } });
      },
    );
    await this.page.route(
      (url) => url.pathname.includes('/v1/ai-providers/model-options'),
      (route) => route.fulfill({ json: MODEL_OPTIONS }),
    );
    await this.page.route(
      (url) => url.pathname.includes(CONVERSATIONS_PATH),
      (route) => {
        const { pathname } = new URL(route.request().url());
        if (!pathname.endsWith(CONVERSATIONS_PATH)) {
          return route.fulfill({ json: { data: [] } });
        }
        return route.request().method() === 'POST'
          ? route.fulfill({ json: CONVERSATION })
          : route.fulfill({ json: { data: [], next: null, previous: null } });
      },
    );
  }

  async fakeTemplates(templates: FakeTemplate[]): Promise<void> {
    await this.page.route(
      (url) => url.pathname.endsWith('/v1/templates'),
      (route) => route.fulfill({ json: { data: templates.map(toTemplate), next: null, previous: null } }),
    );
  }

  waitForChatMessage(): Promise<Request> {
    return this.page.waitForRequest(
      (request) => request.method() === 'POST' && request.url().endsWith(`${CONVERSATIONS_PATH}/${CONVERSATION.id}/messages`),
    );
  }

  homeLink(): Locator {
    return this.page.getByRole('link', { name: 'Home', exact: true });
  }

  composer(): Locator {
    return this.page.getByTestId('chat-composer');
  }

  peek(): Locator {
    return this.page.getByTestId('template-gallery-peek');
  }

  card(name: string): Locator {
    return this.page.getByTestId('template-art-card').filter({ hasText: name });
  }

  cards(): Locator {
    return this.page.getByTestId('template-art-card');
  }

  noMatches(search: string): Locator {
    return this.page.getByTestId('template-gallery-empty').filter({ hasText: `"${search}"` });
  }

  async browseAll(): Promise<void> {
    await this.page.getByRole('button', { name: 'Browse all' }).click();
    await this.page.getByRole('button', { name: 'Back to chat' }).waitFor();
  }

  async backToChat(): Promise<void> {
    await this.page.getByRole('button', { name: 'Back to chat' }).click();
    await this.page.getByRole('button', { name: 'Browse all' }).waitFor();
  }

  async search(text: string): Promise<void> {
    await this.page.getByTestId('template-gallery-search').fill(text);
  }

  async pickCategory(name: string): Promise<void> {
    await this.page.getByRole('button', { name, exact: true }).click();
  }

  async askChatAbout(name: string): Promise<void> {
    await this.page.getByRole('button', { name: `Ask chat about ${name}` }).click();
  }

  async askChatToBuildIt(): Promise<void> {
    await this.page.getByRole('button', { name: 'Ask chat to build it' }).click();
  }
}

function toTemplate({ name, summary, category }: FakeTemplate) {
  return {
    id: `e2e-${name.toLowerCase().replaceAll(' ', '-')}`,
    created: FAKE_DATE,
    updated: FAKE_DATE,
    name,
    summary,
    description: summary,
    type: 'OFFICIAL',
    tags: [],
    blogUrl: null,
    metadata: null,
    author: 'E2E',
    categories: [category],
    pieces: [],
    platformId: null,
    flows: [],
    tables: [],
    status: 'PUBLISHED',
  };
}

const FAKE_DATE = '2026-01-01T00:00:00.000Z';
const CONVERSATIONS_PATH = '/v1/agents/conversations';
const CONVERSATION = { id: 'e2eTemplateGalleryChat', created: FAKE_DATE, updated: FAKE_DATE, title: null };
const MODEL_OPTIONS = {
  tiers: [],
  credits: null,
  keys: [{ providerConfigId: 'e2e-provider', provider: 'openai', name: 'E2E', models: [] }],
  defaultChoice: null,
  movedTiers: {},
  specificModelsHidden: false,
};

export type FakeTemplate = { name: string; summary: string; category: string };
