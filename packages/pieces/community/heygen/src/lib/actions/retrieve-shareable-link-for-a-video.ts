import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { heygenAuth } from '../common/auth';

export const retrieveSharableVideoUrlAction = createAction({
  auth: heygenAuth,
  name: 'retrieve_sharable_video_url',
  classification: 'WRITE',
  displayName: 'Retrieve Sharable Video URL',
  description: 'No longer works: HeyGen retired public links for existing videos.',
  audience: 'both',
  aiMetadata: {
    description: 'Do not call: this action always fails. HeyGen retired the request that made an existing video public and has no replacement. For a public link, create the video with Create Video from Template with Enable Public Sharing on, then read video_share_page_url from the New Avatar Video Event (Success) trigger.',
    idempotent: true,
  },
  props: {
    warning: Property.MarkDown({
      value:
        'This step no longer works. HeyGen retired the request that made an existing video public, so every run fails. For a public link, turn on Enable Public Sharing in Create Video from Template and use video_share_page_url from the New Avatar Video Event (Success) trigger.',
      variant: MarkdownVariant.WARNING,
    }),
    videoId: Property.ShortText({
      displayName: 'Video ID',
      description: 'From Create Video from Template or List Videos.',
      required: true,
    }),
  },
  async run() {
    throw new Error(
      'HeyGen retired the request that made an existing video public, so this step can no longer return a public link. To get one, turn on Enable Public Sharing in Create Video from Template, then use video_share_page_url from the New Avatar Video Event (Success) trigger.',
    );
  },
});
