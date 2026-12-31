import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { postizAuth } from '../common/auth';
import { fetchPosts, postizApiCall, postizPath, PostizAuth, PUBLISHING_MS, requireText } from '../common';

export const changePostStatus = createAction({
  auth: postizAuth,
  name: 'change_post_status',
  classification: 'WRITE',
  displayName: 'Change Post Status',
  description: 'Moves a post to draft or back to the publishing queue.',
  audience: 'both',
  aiMetadata: {
    description:
      'Moves a Postiz post between draft and scheduled. "schedule" queues it to publish at its stored date (a draft whose date has passed is published right away); "draft" stops it from publishing. The date is not changed. Published or unknown posts are refused, except that "draft" stops a repeating post from going out again. Needs a post ID from List Posts or a create action, for a post dated within the last year or next two years. Scheduling a post that already waits in the queue changes nothing; scheduling one that is overdue by more than 40 minutes starts publishing again. A repeating post moved to draft and back is queued again and may wait for its next date.',
    idempotent: false,
  },
  outputSchema: {
    fields: [
      { key: 'id', label: 'Post ID' },
      { key: 'state', label: 'State' },
    ],
  },
  props: {
    post_id: Property.ShortText({
      displayName: 'Post ID',
      description: 'ID of the post, from List Posts or a create action.',
      required: true,
    }),
    status: Property.StaticDropdown<string>({
      displayName: 'Status',
      description: 'Draft stops publishing. Scheduled publishes at the stored date. A draft whose date has passed is published right away, except that a repeating post may wait for its next date.',
      required: true,
      options: {
        options: [
          { label: 'Draft', value: 'draft' },
          { label: 'Scheduled', value: 'schedule' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const postId = requireText({ value: propsValue.post_id, label: 'Post ID' });
    const status = toStatus({ value: propsValue.status });
    const post = await findPost({ auth, postId });
    if (post === undefined) {
      throw new Error(`Post "${postId}" was not found among posts dated from one year ago to two years ahead, so its status was not changed.`);
    }
    if (post.state === 'PUBLISHED' && !(post.repeats && status === 'draft')) {
      throw new Error(`Post "${postId}" is already published, so its status cannot be changed.`);
    }
    if (post.state === 'QUEUE' && status === 'schedule' && post.firstDate > Date.now() - PUBLISHING_MS) {
      return { id: postId, state: post.state };
    }
    const response = await postizApiCall<{ id?: string; state?: string }>({
      auth,
      method: HttpMethod.PUT,
      path: postizPath({ segments: ['posts', postId, 'status'] }),
      body: { status },
    });
    return {
      id: response.body?.id ?? postId,
      state: response.body?.state ?? null,
    };
  },
});

function toStatus({ value }: { value: unknown }): 'draft' | 'schedule' {
  if (value === 'draft' || value === 'schedule') {
    return value;
  }
  throw new Error('Status must be "draft" or "schedule".');
}

async function findPost({ auth, postId }: { auth: PostizAuth; postId: string }): Promise<{ state: string | null; repeats: boolean; firstDate: number } | undefined> {
  const now = Date.now();
  const posts = await fetchPosts({
    auth,
    startDate: new Date(now - LOOKUP_PAST_MS).toISOString(),
    endDate: new Date(now + LOOKUP_FUTURE_MS).toISOString(),
  });
  const matches = posts.filter((post) => post.id === postId);
  return matches.length === 0
    ? undefined
    : {
        state: matches[0].state ?? null,
        repeats: matches.length > 1,
        firstDate: Math.min(...matches.map((post) => new Date(post.publishDate ?? 0).getTime())),
      };
}

const LOOKUP_PAST_MS = 365 * 24 * 60 * 60 * 1000;
const LOOKUP_FUTURE_MS = 2 * 365 * 24 * 60 * 60 * 1000;
