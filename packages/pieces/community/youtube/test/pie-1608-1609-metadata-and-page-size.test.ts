import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { youtubeUpdateVideoMetadataAction } from '../src/lib/actions/update-video-metadata';
import { youtubeListPlaylistVideosAction } from '../src/lib/actions/list-playlist-videos';

type Captured = { method: string; url: string; queryParams?: Record<string, string>; body?: unknown };

function mockYoutube(getBody: unknown): Captured[] {
  const requests: Captured[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (req) => {
    requests.push({ method: req.method, url: req.url, queryParams: req.queryParams, body: req.body });
    return { status: 200, headers: {}, body: req.method === HttpMethod.GET ? getBody : { ok: true } };
  });
  return requests;
}

function runAction({ action, propsValue }: { action: { run: (...args: never[]) => unknown }; propsValue: Record<string, unknown> }) {
  const context = { ...createMockActionContext({ propsValue }), auth: { access_token: 'token' } };
  return Reflect.apply(action.run, action, [context]);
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

    await runAction({ action: youtubeUpdateVideoMetadataAction, propsValue: { videoId: 'vid1', title: 'New title' } });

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

    await runAction({ action: youtubeUpdateVideoMetadataAction, propsValue: { videoId: 'vid1', description: 'x' } });

    const put = requests.find((r) => r.method === HttpMethod.PUT);
    expect(put?.body).not.toHaveProperty('snippet.defaultAudioLanguage');
  });
});

describe('PIE-1609 List Playlist Videos defaults to 50 per page', () => {
  it('sends maxResults=50 when Max Results is empty', async () => {
    const requests = mockYoutube({ items: [] });

    await runAction({ action: youtubeListPlaylistVideosAction, propsValue: { playlistId: 'PL1' } });

    expect(requests[0].queryParams?.['maxResults']).toBe('50');
  });

  it('keeps an explicit Max Results', async () => {
    const requests = mockYoutube({ items: [] });

    await runAction({ action: youtubeListPlaylistVideosAction, propsValue: { playlistId: 'PL1', maxResults: 7 } });

    expect(requests[0].queryParams?.['maxResults']).toBe('7');
  });
});
