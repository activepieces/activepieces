import { createAction, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeInput } from '../common/input';
import { bettermodeOps } from '../common/operations';
import { bettermodeSchemas } from '../common/schemas';

export const uploadFileAction = createAction({
  name: 'upload_file',
  classification: 'WRITE',
  auth: bettermodeAuth,
  displayName: 'Upload File',
  description: 'Upload a file to Bettermode so a post can carry it as an attachment',
  audience: 'both',
  aiMetadata: {
    description:
      'Uploads a file (PDF, ZIP, document and so on) to the community and returns its File ID and URL. Give the File ID to the attachments of Create Post to attach the file to a post. For a picture shown inside the post, use Upload Image instead. Each call stores a new copy, so retries duplicate.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'File',
      description: 'The file, or a link to one.',
      required: true,
    }),
    fileName: Property.ShortText({
      displayName: 'File Name',
      description: 'The name members see, with its extension. Leave empty to keep the name of the file.',
      placeholder: 'report.pdf',
      required: false,
    }),
  },
  outputSchema: bettermodeSchemas.file,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const { filename, data } = context.propsValue.file;
    return bettermodeOps.uploadFile({
      auth: context.auth.props,
      file: { filename: bettermodeInput.optionalText(context.propsValue.fileName) ?? filename, data },
    });
  },
});
