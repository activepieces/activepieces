import { describe, it, expect, vi, beforeEach } from 'vitest';

const search = vi.fn();

vi.mock('@notionhq/client', () => ({
  Client: vi.fn().mockImplementation(function () {
    return { search };
  }),
}));

import { updatedPageTrigger } from '../src/lib/triggers/updated-page';
import { notionApi } from '../src/lib/common/api';
import { notionClient } from '../src/lib/common/client';
import { AppConnectionType } from '@activepieces/pieces-framework';

const customAuth = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: { accessToken: 'tok' },
} as const;

type SearchArgs = {
  filter: Record<string, unknown>;
  start_cursor?: string;
};

function page(id: string, lastEdited: string) {
  return {
    object: 'page',
    id,
    last_edited_time: lastEdited,
    created_time: '2026-01-01T00:00:00.000Z',
    properties: {
      Name: { type: 'title', title: [{ plain_text: id }] },
    },
  };
}

function notionSearch(pages: ReturnType<typeof page>[]) {
  search.mockImplementation(async ({ filter }: SearchArgs) => {
    if (!('property' in filter) || !('value' in filter)) {
      throw new Error(
        'body failed validation: body.filter.property should be defined'
      );
    }
    return { results: pages, has_more: false, next_cursor: null };
  });
}

function makeContext() {
  const data = new Map<string, unknown>();
  return {
    auth: { access_token: 'tok' },
    propsValue: {},
    store: {
      get: async (key: string) => data.get(key) ?? null,
      put: async (key: string, value: unknown) => {
        data.set(key, value);
        return value;
      },
      delete: async (key: string) => {
        data.delete(key);
      },
    },
  };
}

describe('Notion Updated Page once the flow is on', () => {
  beforeEach(() => {
    search.mockReset();
  });

  it('runs for a page edited after turn-on', async () => {
    const ctx = makeContext();
    notionSearch([page('pt_page_a', '2026-12-09T09:00:00.000Z')]);
    await Reflect.apply(updatedPageTrigger.onEnable, undefined, [ctx]);

    notionSearch([
      page('pt_page_b', '2026-12-09T09:10:00.000Z'),
      page('pt_page_a', '2026-12-09T09:00:00.000Z'),
    ]);
    const items = await Reflect.apply(updatedPageTrigger.run, undefined, [ctx]);

    expect(items.map((p: { id: string }) => p.id)).toEqual(['pt_page_b']);
  });

  it('sends only the object filter to search', async () => {
    const ctx = makeContext();
    notionSearch([page('pt_page_a', '2026-12-09T09:00:00.000Z')]);
    await Reflect.apply(updatedPageTrigger.onEnable, undefined, [ctx]);
    await Reflect.apply(updatedPageTrigger.run, undefined, [ctx]).catch(
      () => undefined
    );

    for (const [args] of search.mock.calls) {
      expect(args.filter).toEqual({ property: 'object', value: 'page' });
    }
  });

  it('reads past the first 100 results until it reaches the checkpoint', async () => {
    const edited = Array.from({ length: 150 }, (_, i) =>
      page(
        `pt_page_${i}`,
        new Date(Date.UTC(2026, 11, 9, 10, 0, 150 - i)).toISOString()
      )
    );
    const older = page('pt_page_old', '2026-12-09T09:00:00.000Z');
    search.mockImplementation(async ({ start_cursor }: SearchArgs) =>
      start_cursor === 'c2'
        ? {
            results: [...edited.slice(100), older],
            has_more: true,
            next_cursor: 'c3',
          }
        : { results: edited.slice(0, 100), has_more: true, next_cursor: 'c2' }
    );

    const pages = await notionApi.listPages({
      client: notionClient.create({ auth: customAuth }),
      editedAfter: new Date('2026-12-09T09:30:00.000Z'),
    });

    expect(pages).toHaveLength(150);
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('page dropdown still makes one search request', async () => {
    notionSearch([page('pt_page_a', '2026-12-09T09:00:00.000Z')]);
    search.mockResolvedValueOnce({
      results: [page('pt_page_a', '2026-12-09T09:00:00.000Z')],
      has_more: true,
      next_cursor: 'c2',
    });

    const pages = await notionApi.listPages({
      client: notionClient.create({ auth: customAuth }),
    });

    expect(pages).toHaveLength(1);
    expect(search).toHaveBeenCalledTimes(1);
  });
});
