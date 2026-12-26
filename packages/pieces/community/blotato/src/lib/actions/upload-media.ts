import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { blotatoAuth } from '../common/auth';
import { blotatoApiCall, requireHttpsUrl } from '../common/client';

export const uploadMedia = createAction({
  auth: blotatoAuth,
  name: 'upload_media',
  classification: 'WRITE',
  displayName: 'Upload Media from URL',
  description:
    'Upload an image or video from a public URL to Blotato and return a hosted media URL for posts.',
  audience: 'both',
  aiMetadata: {
    description:
      'Imports an image or video from a publicly reachable HTTPS URL into Blotato media storage and returns a Blotato media URL ready to pass into Create Post. Not idempotent.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Media URL',
      description:
        'A direct public HTTPS image or video URL that opens without signing in.',
      required: true,
    }),
  },
  async run(context) {
    const sourceUrl = requireHttpsUrl(
      context.propsValue.url,
      'Enter a valid public HTTPS media URL.',
    );

    const response = await blotatoApiCall<{ url?: string }>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/media',
      body: { url: sourceUrl },
    });

    const mediaUrl = response.body?.url;
    if (!mediaUrl) {
      throw new Error('Blotato did not return a media URL.');
    }

    return {
      id: mediaUrl,
      url: mediaUrl,
    };
  },
});
