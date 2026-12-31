import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  InputPropertyMap,
  StaticPropsValue,
} from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { createRaindropAction } from '../src/lib/actions/create-raindrop';
import { findRaindropsAction } from '../src/lib/actions/find-raindrops';
import { updateRaindropAction } from '../src/lib/actions/update-raindrop';
import { raindropAuth } from '../src/lib/auth';
import { raindropUtils } from '../src/lib/common/utils';

const auth: AppConnectionValueForAuthProperty<typeof raindropAuth> = {
  type: AppConnectionType.OAUTH2,
  access_token: 'test-token',
  client_id: 'client',
  client_secret: 'secret',
  token_type: 'Bearer',
  refresh_token: 'refresh',
  scope: '',
  redirect_url: 'https://example.com/redirect',
  authorization_method: undefined,
  claimed_at: 0,
  expires_in: 3600,
  token_url: 'https://raindrop.io/oauth/access_token',
  data: {},
  props: {},
};

const bookmark = { _id: 1, title: 'Article', tags: ['ai', 'to read'] };

afterEach(() => {
  vi.restoreAllMocks();
});

function context<Props extends InputPropertyMap>({
  propsValue,
}: {
  propsValue: StaticPropsValue<Props>;
}) {
  return { ...createMockActionContext<Props>({ propsValue }), auth };
}

function mockResponse({ body }: { body: unknown }) {
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockResolvedValue({ status: 200, headers: {}, body });
}

function updateProps({ tags }: { tags: unknown[] | undefined }) {
  return {
    raindrop_id: '1',
    changes_info: undefined,
    title: undefined,
    excerpt: undefined,
    note: undefined,
    collection_id: undefined,
    tags,
    important: false,
  };
}

describe('tags sent to Raindrop', () => {
  it.each([
    { tags: ['ai', '', '  ', null, 'to read'], sent: ['ai', 'to read'] },
    { tags: ['ai', 2026], sent: ['ai', 2026] },
  ])('update drops blank rows from $tags', async ({ tags, sent }) => {
    const request = mockResponse({ body: { item: bookmark } });
    await updateRaindropAction.run(context({ propsValue: updateProps({ tags }) }));
    expect(request.mock.calls[0][0]).toMatchObject({
      method: HttpMethod.PUT,
      url: 'https://api.raindrop.io/rest/v1/raindrop/1',
      body: { tags: sent, important: false },
    });
  });

  it.each([{ tags: undefined }, { tags: [] }, { tags: [''] }])(
    'update leaves the current tags alone for $tags',
    async ({ tags }) => {
      const request = mockResponse({ body: { item: bookmark } });
      await updateRaindropAction.run(context({ propsValue: updateProps({ tags }) }));
      expect(request.mock.calls[0][0].body).toEqual({ important: false });
    }
  );

  it('create drops blank rows', async () => {
    const request = mockResponse({ body: { item: bookmark } });
    await createRaindropAction.run(
      context({
        propsValue: {
          link: 'https://example.com',
          title: undefined,
          excerpt: undefined,
          note: undefined,
          collection_id: undefined,
          tags: ['ai', ''],
          important: false,
        },
      })
    );
    expect(request.mock.calls[0][0].body).toEqual({
      link: 'https://example.com',
      pleaseParse: {},
      tags: ['ai'],
    });
  });
});

describe('bookmark output', () => {
  it('keeps the tags text and adds the tags as a list', () => {
    expect(raindropUtils.flattenRaindrop({ raindrop: bookmark })).toMatchObject({
      tags: 'ai, to read',
      tag_list: ['ai', 'to read'],
    });
  });

  it('gives an empty list when Raindrop returns no tags', () => {
    expect(raindropUtils.flattenRaindrop({ raindrop: { _id: 1 } })).toMatchObject({
      tags: null,
      tag_list: [],
    });
  });
});

describe('find bookmarks page size', () => {
  it.each([
    { limit: undefined, perpage: '25' },
    { limit: 0, perpage: '25' },
    { limit: -5, perpage: '25' },
    { limit: 1, perpage: '1' },
    { limit: 50, perpage: '50' },
    { limit: 200, perpage: '50' },
  ])('asks for $perpage when Max Results is $limit', async ({ limit, perpage }) => {
    const request = mockResponse({ body: { items: [bookmark] } });
    await findRaindropsAction.run(
      context({ propsValue: { collection_id: undefined, search: undefined, limit } })
    );
    expect(request.mock.calls[0][0].queryParams).toMatchObject({ perpage });
  });
});
