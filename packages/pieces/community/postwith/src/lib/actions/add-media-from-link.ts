import { createAction, Property } from '@activepieces/pieces-framework';
import { postwithAuth } from '../common/auth';
import { addMediaFromLink } from '../common/client';

export const addMediaFromLinkAction = createAction({
  auth: postwithAuth,
  name: 'add_media_from_link',
  displayName: 'Add Media from Link',
  description: 'Adds a photo or video from a public https link to your media in Postwith.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Copies one photo or video from a public https link into Postwith and returns its mediaId, which Create Post takes. Create Post can also take links directly.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Link',
      description: 'A public https link straight to the file: a photo (JPEG, PNG or WebP, up to 20 MB) or an MP4 video (up to 50 MB).',
      required: true,
    }),
  },
  async run(context) {
    return addMediaFromLink(context.auth.secret_text, context.propsValue.url);
  },
});
