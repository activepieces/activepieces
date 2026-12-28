import { afterEach, describe, expect, it, vi } from 'vitest';
import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { youtubeListCommentsAction } from '../src/lib/actions/list-comments';
import { youtubeListCommentThreadsAction } from '../src/lib/actions/list-comment-threads';

function mockCommentThreads(): HttpRequest[] {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    requests.push(request);
    return { status: 200, headers: {}, body: { items: [] } };
  });
  return requests;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  ['List Comments', youtubeListCommentsAction],
  ['List Comment Threads', youtubeListCommentThreadsAction],
])('PIE-1634 %s can return comments held for review', (_name, action) => {
  function listComments(propsValue: Record<string, unknown>) {
    const context = {
      ...createMockActionContext({ propsValue: { videoId: 'vid1', ...propsValue } }),
      auth: { access_token: 'token' },
    };
    return Reflect.apply(action.run, action, [context]);
  }

  it('offers Published and Held For Review, with no default', () => {
    expect(action.props).toHaveProperty('moderationStatus.required', false);
    expect(action.props).not.toHaveProperty('moderationStatus.defaultValue', expect.anything());
    expect(action.props).toHaveProperty('moderationStatus.options.options', [
      { label: 'Published', value: 'published' },
      { label: 'Held For Review', value: 'heldForReview' },
    ]);
  });

  it.each(['heldForReview', 'published'])('sends moderationStatus=%s', async (moderationStatus) => {
    const requests = mockCommentThreads();

    await listComments({ moderationStatus, order: 'time' });

    expect(requests[0].queryParams).toEqual({
      part: 'snippet,replies',
      videoId: 'vid1',
      maxResults: '20',
      order: 'time',
      moderationStatus,
    });
  });

  it('sends the same request as before when the input is empty', async () => {
    const requests = mockCommentThreads();

    await listComments({ order: 'relevance' });

    expect(requests[0].queryParams).toEqual({
      part: 'snippet,replies',
      videoId: 'vid1',
      maxResults: '20',
      order: 'relevance',
    });
  });

  it('refuses Held For Review with Relevance, which YouTube answers with published comments', async () => {
    const requests = mockCommentThreads();

    await expect(
      listComments({ moderationStatus: 'heldForReview', order: 'relevance' })
    ).rejects.toThrow(/Relevance/);
    expect(requests).toHaveLength(0);
  });
});
