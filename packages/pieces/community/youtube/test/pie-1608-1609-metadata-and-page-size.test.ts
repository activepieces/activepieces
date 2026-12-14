import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { youtubeUpdateVideoMetadataAction } from '../src/lib/actions/update-video-metadata';
import { youtubeListPlaylistVideosAction } from '../src/lib/actions/list-playlist-videos';

type Captured = { method: string; url: string; queryParams?: Record<string, string>; body?: unknown };

function mockYoutube(getBody: unknown): Captured[] {
  const requests: Captured[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation((async (req: Captured) => {
    requests.push(req);
    return { status: 200, headers: {}, body: req.method === HttpMethod.GET ? getBody : { ok: true } };
  }) as never);
  return requests;
}

function context(propsValue: Record<string, unknown>) {
  return {
    ...createMockActionContext({ propsValue: propsValue as never }),
    auth: { access_token: 'token' },
  } as never;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1608 Update Video Metadata keeps the audio language', () => {
  it('sends the current defaultAudioLanguage back when the snippet changes', async () => {
    const requests = mockYoutube({
      items: [
        {
          id: 'vid1',
          etag: 'etag-1',
          snippet: { title: 'Old', categoryId: '22', defaultLanguage: 'ar', defaultAudioLanguage: 'ar' },
          status: { privacyStatus: 'public' },
        },
      ],
    });

    await youtubeUpdateVideoMetadataAction.run(context({ videoId: 'vid1', title: 'New title' }));

    const put = requests.find((r) => r.method === HttpMethod.PUT);
    expect(put?.queryParams?.['part']).toBe('snippet');
    expect(put?.body).toMatchObject({
      snippet: { title: 'New title', categoryId: '22', defaultLanguage: 'ar', defaultAudioLanguage: 'ar' },
    });
  });

  it('omits defaultAudioLanguage when the video has none', async () => {
    const requests = mockYoutube({
      items: [{ id: 'vid1', snippet: { title: 'Old', categoryId: '22' } }],
    });

    await youtubeUpdateVideoMetadataAction.run(context({ videoId: 'vid1', description: 'x' }));

    const put = requests.find((r) => r.method === HttpMethod.PUT);
    expect((put?.body as { snippet: object }).snippet).not.toHaveProperty('defaultAudioLanguage');
  });
});

describe('PIE-1609 List Playlist Videos defaults to 50 per page', () => {
  it('sends maxResults=50 when Max Results is empty', async () => {
    const requests = mockYoutube({ items: [] });

    await youtubeListPlaylistVideosAction.run(context({ playlistId: 'PL1' }));

    expect(requests[0].queryParams?.['maxResults']).toBe('50');
  });

  it('keeps an explicit Max Results', async () => {
    const requests = mockYoutube({ items: [] });

    await youtubeListPlaylistVideosAction.run(context({ playlistId: 'PL1', maxResults: 7 }));

    expect(requests[0].queryParams?.['maxResults']).toBe('7');
  });
});
