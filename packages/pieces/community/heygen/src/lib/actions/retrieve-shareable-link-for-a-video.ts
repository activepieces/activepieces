import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { heygenApiCall } from '../common/client';
import { heygenAuth } from '../common/auth';

export const retrieveSharableVideoUrlAction = createAction({
  auth: heygenAuth,
  name: 'retrieve_sharable_video_url',
  classification: 'WRITE',
  displayName: 'Retrieve Sharable Video URL',
  description: 'Gets the page link of a video.',
  audience: 'both',
  aiMetadata: {
    description: "Returns the link to a video's page in the HeyGen app, given the video ID. It does not turn on sharing, and the link may need a HeyGen sign-in. For a public link, use video_share_page_url from the New Avatar Video Event (Success) trigger.",
    idempotent: true,
  },
  props: {
    warning: Property.MarkDown({
      value:
        "HeyGen can no longer make an existing video public. This step returns the video's page in the HeyGen app. For a public link, turn on Enable Public Sharing when you create the video and use video_share_page_url from the New Avatar Video Event (Success) trigger.",
      variant: MarkdownVariant.WARNING,
    }),
    videoId: Property.ShortText({
      displayName: 'Video ID',
      description: 'From Create Video from Template or List Videos.',
      required: true,
    }),
  },
  async run({ propsValue, auth }) {
    const { videoId } = propsValue;

    const response = await heygenApiCall<{ data: { video_page_url?: string | null } }>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      resourceUri: `/videos/${encodeURIComponent(videoId)}`,
      apiVersion: 'v3',
    });

    if (!response.data.video_page_url) {
      throw new Error(
        'HeyGen returned no page link for this video. Check that it has finished rendering.',
      );
    }

    return { data: response.data.video_page_url };
  },
});
