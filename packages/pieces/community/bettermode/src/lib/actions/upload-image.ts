import { createAction, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeOps } from '../common/operations';
import { bettermodeSchemas } from '../common/schemas';

export const uploadImageAction = createAction({
  name: 'upload_image',
  classification: 'WRITE',
  auth: bettermodeAuth,
  displayName: 'Upload Image',
  description: 'Upload an image to Bettermode so a post can show it as its own image',
  audience: 'both',
  aiMetadata: {
    description:
      'Uploads a JPG, PNG, GIF or WebP image to the community and returns its Image ID, URL and Image HTML. Put the Image HTML in the content of Create Post, Update Post or Create Reply so Bettermode hosts the image instead of linking to another site. Each call stores a new copy, so retries duplicate.',
    idempotent: false,
  },
  props: {
    image: Property.File({
      displayName: 'Image',
      description: 'A JPG, PNG, GIF or WebP file, or a link to one.',
      required: true,
    }),
  },
  outputSchema: bettermodeSchemas.image,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const { filename, data } = context.propsValue.image;
    return bettermodeOps.uploadImage({ auth: context.auth.props, file: { filename, data } });
  },
});
