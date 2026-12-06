import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { socialkitAuth } from '../auth';
import { socialkitCommon } from '../common';

export const getYoutubeComments = createAction({
  auth: socialkitAuth,
  name: 'get_youtube_comments',
  classification: 'SEARCH',
  displayName: 'Get YouTube Comments',
  description:
    "Get a video's comments, newest or top first.",
  audience: 'both',
  aiMetadata: { description: 'Fetches comments for a YouTube video given its watch URL, optionally capped by a limit (default 10, max 100) and ordered newest-first or by top engagement. Use to read audience reactions or feed comment text into analysis. Read-only and idempotent, though results may shift as new comments are posted.', idempotent: true },
  props: {
    url: Property.ShortText({
      displayName: 'YouTube Video URL',
      description: "The video's watch URL; copy it from your browser's address bar.",
      placeholder: 'https://www.youtube.com/watch?v=VIDEO_ID',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Max Comments',
      description: 'How many comments to fetch, up to 100 (1 credit per 50).',
      required: false,
      defaultValue: 10,
      advanced: true,
    }),
    sortBy: Property.StaticDropdown({
      displayName: 'Sort By',
      description: 'Top puts the most-engaged comments first.',
      required: false,
      options: {
        options: [
          { label: 'Newest', value: 'new' },
          { label: 'Top', value: 'top' },
        ],
      },
      defaultValue: 'new',
      advanced: true,
    }),
  },
  async run(context) {
    const { url, limit, sortBy } = context.propsValue;
    const accessKey = context.auth;

    const queryParams: Record<string, string> = {
      url: url,
    };

    if (limit) {
      queryParams['limit'] = limit.toString();
    }
    if (sortBy) {
      queryParams['sortBy'] = sortBy;
    }

    const response = await httpClient.sendRequest<{
      success: boolean;
      data: unknown;
    }>({
      method: HttpMethod.GET,
      url: `${socialkitCommon.baseUrl}/youtube/comments`,
      headers: {
        'x-access-key': accessKey.secret_text,
      },
      queryParams: queryParams,
    });

    return response.body.data;
  },
});
