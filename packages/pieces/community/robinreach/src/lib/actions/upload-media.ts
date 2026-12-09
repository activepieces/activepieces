import { createAction, Property } from '@activepieces/pieces-framework';
import { robinreachAuth } from '../auth';
import { robinreachApi } from '../common/client';
import { robinreachProps } from '../common/props';

export const uploadMediaAction = createAction({
  auth: robinreachAuth,
  name: 'upload_media',
  displayName: 'Upload Media',
  description: 'Add an image, video or PDF to the media library, to use in a post',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Uploads one image, video or PDF to the media library of a brand and returns its URL. Give that URL to Media URLs of Create Post. Each call stores a new copy, so a retry duplicates the file. Fails when the plan has reached its media limit.',
    idempotent: false,
  },
  props: {
    brandId: robinreachProps.brand({ description: 'The brand whose media library gets the file. Leave empty for the default brand of the API key.' }),
    file: Property.File({ displayName: 'File', description: 'The file, or a link to one.', required: true }),
    name: Property.ShortText({
      displayName: 'Name',
      description: 'The name shown in the media library. Leave empty to use the file name.',
      required: false,
    }),
    folderName: Property.ShortText({
      displayName: 'Folder',
      description: "The folder to put it in, created if it does not exist. Leave empty for the brand's first folder.",
      required: false,
    }),
    tags: Property.Array({ displayName: 'Tags', required: false }),
  },
  async run({ auth, propsValue }) {
    const tags = robinreachApi.strings(propsValue.tags);
    const body = await robinreachApi.upload({
      apiKey: auth.secret_text,
      brandId: robinreachApi.text(propsValue.brandId),
      file: { filename: propsValue.file.filename, data: propsValue.file.data },
      fields: {
        name: robinreachApi.text(propsValue.name),
        folder_name: robinreachApi.text(propsValue.folderName),
        tags: tags.length > 0 ? tags.join(',') : undefined,
      },
    });
    const media = robinreachApi.isRecord(body) ? body : {};
    return { ...media, tags: robinreachApi.strings(media['tags']).join(', ') };
  },
});
