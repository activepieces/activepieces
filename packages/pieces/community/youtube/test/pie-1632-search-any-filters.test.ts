import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { youtubeSearchAction } from '../src/lib/actions/search';
import { youtubeSearchYoutubeAction } from '../src/lib/actions/search-youtube';

function mockSearch(): HttpRequest[] {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    requests.push(request);
    return { status: 200, headers: {}, body: { items: [] } };
  });
  return requests;
}

function search({ action = youtubeSearchAction, propsValue }: SearchParams) {
  const context = {
    ...createMockActionContext({ propsValue }),
    auth: { access_token: 'token' },
  };
  return Reflect.apply(action.run, action, [context]);
}

const videoOnlyFilters = [
  'videoCaption',
  'videoDefinition',
  'videoDimension',
  'videoDuration',
  'videoEmbeddable',
  'videoLicense',
  'videoPaidProductPlacement',
  'videoSyndicated',
  'videoType',
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1632 Search treats "Any" as an empty filter', () => {
  it.each(videoOnlyFilters)('runs with Type Any when %s is Any', async (filter) => {
    const requests = mockSearch();

    await search({ propsValue: { query: 'cooking', type: 'any', [filter]: 'any' } });

    expect(requests).toHaveLength(1);
    expect(requests[0].queryParams).toEqual({
      part: 'snippet',
      type: 'video,channel,playlist',
      q: 'cooking',
    });
  });

  it.each(['forMine', 'forContentOwner'])(
    'runs with %s when every video-only filter is Any',
    async (ownership) => {
      const requests = mockSearch();
      const anyFilters = Object.fromEntries(videoOnlyFilters.map((filter) => [filter, 'any']));

      await search({
        propsValue: {
          type: 'video',
          [ownership]: true,
          onBehalfOfContentOwner: 'owner1',
          ...anyFilters,
        },
      });

      expect(requests[0].queryParams).toEqual({
        part: 'snippet',
        type: 'video',
        [ownership]: 'true',
        onBehalfOfContentOwner: 'owner1',
      });
    }
  );

  it('runs for the agent action Search YouTube', async () => {
    const requests = mockSearch();

    await search({ action: youtubeSearchYoutubeAction, propsValue: { videoDuration: 'any' } });

    expect(requests).toHaveLength(1);
  });

  it('does not send Channel Type when it is Any', async () => {
    const requests = mockSearch();

    await search({ propsValue: { channelType: 'any' } });

    expect(requests[0].queryParams).not.toHaveProperty('channelType');
  });

  it('still sends a real filter value', async () => {
    const requests = mockSearch();

    await search({ propsValue: { type: 'video', videoDuration: 'short', channelType: 'show' } });

    expect(requests[0].queryParams).toMatchObject({ videoDuration: 'short', channelType: 'show' });
  });

  it('still refuses a real video-only filter when Type is not Video', async () => {
    const requests = mockSearch();

    await expect(search({ propsValue: { videoDuration: 'short' } })).rejects.toThrow(
      'Video-only filters require Type to be set to "Video".'
    );
    expect(requests).toHaveLength(0);
  });

  it('still refuses a real video-only filter together with For Mine', async () => {
    const requests = mockSearch();

    await expect(
      search({ propsValue: { type: 'video', forMine: true, videoDuration: 'short' } })
    ).rejects.toThrow(/cannot be combined/);
    expect(requests).toHaveLength(0);
  });
});

type SearchParams = {
  action?: typeof youtubeSearchAction | typeof youtubeSearchYoutubeAction;
  propsValue: Record<string, unknown>;
};
