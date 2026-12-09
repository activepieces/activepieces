import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { redditAuth } from '../auth';
import { redditApi } from '../common/client';
import { retrieveRedditPostOutputSchema } from '../output-schemas';

export const retrieveRedditPost = createAction({
  auth: redditAuth,
  name: 'retrieveRedditPost',
  outputSchema: retrieveRedditPostOutputSchema,
  classification: 'SEARCH',
  displayName: 'Get Subreddit Posts',
  description: 'Get posts from a subreddit, sorted the way you choose.',
  audience: 'human',
  aiMetadata: { description: 'Lists posts from a given subreddit, choosing the listing via a category (hot, new, top, rising, or controversial). Use it to read or monitor a subreddit\'s feed rather than to look up one known post. Requires the subreddit name; an optional size caps how many posts are returned (max 100). Read-only and idempotent.', idempotent: true },
  props: {
    subreddit: Property.ShortText({
      displayName: 'Subreddit',
      description: 'The subreddit name. The r/ prefix is optional.',
      placeholder: 'AskReddit',
      required: true,
    }),
    post_category: Property.StaticDropdown({
      displayName: 'Sort By',
      description: 'Which feed to read. Top and Controversial cover the past day.',
      required: true,
      defaultValue: 'hot',
      options: {
        options: [
          { label: 'Hot', value: 'hot' },
          { label: 'New', value: 'new' },
          { label: 'Top', value: 'top' },
          { label: 'Rising', value: 'rising' },
          { label: 'Controversial', value: 'controversial' },
        ],
      },
    }),
    size: Property.Number({
      displayName: 'Number of Posts',
      description: 'How many posts to return, up to 100.',
      required: false,
      defaultValue: 10,
    }),
  },
  async run(context) {
    return redditApi.request<unknown>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: `/r/${redditApi.cleanSubreddit({ value: context.propsValue.subreddit })}/${context.propsValue.post_category}`,
      query: { limit: context.propsValue.size || 10 },
    });
  },
});
