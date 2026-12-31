import { HttpMethod } from '@activepieces/pieces-common';
import { callClickUpApi } from './index';
import { clickUpRateLimit } from './rate-limit';

async function list({
  taskId,
  accessToken,
  includeReplies,
}: {
  taskId: string;
  accessToken: string;
  includeReplies: boolean;
}): Promise<CommentsPage> {
  const firstPage = await fetchPage({ taskId, accessToken, cursor: undefined });
  const commentsById = new Map(
    (firstPage.comments ?? []).map((comment) => [comment.id, comment])
  );

  let currentPage = firstPage.comments ?? [];
  let pagesFetched = 1;
  while (currentPage.length >= COMMENTS_PER_PAGE && pagesFetched < MAX_PAGES) {
    const lastOnPage = currentPage[currentPage.length - 1];
    const nextPage = await fetchPage({
      taskId,
      accessToken,
      cursor: { start: String(lastOnPage.date), start_id: lastOnPage.id },
    });
    pagesFetched += 1;
    currentPage = nextPage.comments ?? [];
    const unseen = currentPage.filter(({ id }) => !commentsById.has(id));
    if (unseen.length === 0) {
      break;
    }
    unseen.forEach((comment) => commentsById.set(comment.id, comment));
  }

  const comments = [...commentsById.values()];
  return {
    ...firstPage,
    comments: includeReplies
      ? await addReplies({ comments, accessToken })
      : comments,
  };
}

async function addReplies({
  comments,
  accessToken,
}: {
  comments: ClickUpComment[];
  accessToken: string;
}): Promise<CommentWithReplies[]> {
  const threads = comments.filter(hasReplies);
  const loaded = new Map<string, Replies>();
  for (
    let start = 0;
    start < Math.min(threads.length, MAX_THREADS);
    start += REPLY_BATCH_SIZE
  ) {
    const batch = threads.slice(start, start + REPLY_BATCH_SIZE);
    const results = await Promise.all(
      batch.map(({ id }) => fetchReplies({ commentId: id, accessToken }))
    );
    batch.forEach(({ id }, index) => loaded.set(id, results[index].replies));
    if (results.some(({ isRateLimited }) => isRateLimited)) {
      break;
    }
  }
  return comments.map((comment) => ({
    ...comment,
    ...(hasReplies(comment)
      ? loaded.get(comment.id) ?? NOT_LOADED
      : { replies: [] }),
  }));
}

async function fetchReplies({
  commentId,
  accessToken,
}: {
  commentId: string;
  accessToken: string;
}): Promise<{ replies: Replies; isRateLimited: boolean }> {
  try {
    const { body } = await clickUpRateLimit.retry({
      request: () =>
        callClickUpApi<CommentsPage>(
          HttpMethod.GET,
          `comment/${commentId}/reply`,
          accessToken,
          undefined
        ),
    });
    return { replies: { replies: body.comments ?? [] }, isRateLimited: false };
  } catch (error) {
    return {
      replies: {
        replies: [],
        replies_error: error instanceof Error ? error.message : String(error),
      },
      isRateLimited: clickUpRateLimit.isRateLimited(error),
    };
  }
}

function hasReplies({ reply_count }: ClickUpComment): boolean {
  return Number(reply_count ?? 0) > 0;
}

async function fetchPage({
  taskId,
  accessToken,
  cursor,
}: {
  taskId: string;
  accessToken: string;
  cursor: Record<string, string> | undefined;
}): Promise<CommentsPage> {
  const response = await clickUpRateLimit.retry({
    request: () =>
      callClickUpApi<CommentsPage>(
        HttpMethod.GET,
        `task/${taskId}/comment`,
        accessToken,
        undefined,
        cursor
      ),
  });
  return response.body;
}

const COMMENTS_PER_PAGE = 25;
const MAX_PAGES = 40;
const REPLY_BATCH_SIZE = 3;
const MAX_THREADS = 300;
const NOT_LOADED: Replies = {
  replies: [],
  replies_error:
    'Not loaded: ClickUp rate limit reached, or more than 300 comments have replies.',
};

export const taskComments = { list };

type ClickUpComment = {
  id: string;
  date: string | number;
  reply_count?: number | string;
  [key: string]: unknown;
};

type Replies = {
  replies: ClickUpComment[];
  replies_error?: string;
};

type CommentWithReplies = ClickUpComment & Replies;

type CommentsPage = {
  comments?: ClickUpComment[];
  [key: string]: unknown;
};
