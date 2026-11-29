import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { socialkitAuth } from '../auth';
import { socialkitCommon } from '../common';

export const getYoutubeSummary = createAction({
  auth: socialkitAuth,
  name: 'get_youtube_summary',
  classification: 'READ',
  displayName: 'Get YouTube Summary',
  description: 'Get an AI-written summary of a YouTube video.',
  audience: 'both',
  aiMetadata: { description: 'Returns an AI-generated summary of a YouTube video given its watch URL. Use when you want the gist of a video without processing the raw transcript yourself. The summary is derived server-side from the video; the call is read-only and idempotent for a given URL.', idempotent: true },
  props: {
    url: Property.ShortText({
      displayName: 'YouTube Video URL',
      description: "The video's watch URL; copy it from your browser's address bar.",
      placeholder: 'https://www.youtube.com/watch?v=VIDEO_ID',
      required: true,
    }),
  },
  async run(context) {
    const { url } = context.propsValue;
    const accessKey = context.auth;

    const response = await httpClient.sendRequest<{
        success: boolean;
        data: unknown;
    }>({
      method: HttpMethod.GET,
      url: `${socialkitCommon.baseUrl}/youtube/summarize`,
      headers: {
        'x-access-key': accessKey.secret_text,
      },
      queryParams: {
        url: url,
      },
    });

    return response.body.data;
  },
});
