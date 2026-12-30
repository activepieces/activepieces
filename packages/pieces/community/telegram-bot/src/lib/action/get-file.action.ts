import { createAction, Property } from '@activepieces/pieces-framework';
import { getTelegramFile } from '../common/get-file';
import { telegramBotAuth } from '../..';
import { getFileActionOutputSchema } from '../output-schemas';

export const telegramGetFileAction = createAction({
  auth: telegramBotAuth,
  name: 'get_file',
  classification: 'READ',
  description: 'Get file details and, optionally, its content.',
  audience: 'human',
  aiMetadata: { description: 'Resolves a Telegram file_id to its file metadata, and optionally downloads the file when download is enabled, returning a link to a stored copy (usable in any file field) and the content as base64. Use to retrieve files attached to messages the bot received. Idempotent: read/download with no side effects.', idempotent: true },
  displayName: 'Get File',
  props: {
    file_id: Property.ShortText({
      displayName: 'File ID',
      description: 'The file_id of a photo, document or audio in a message.',
      placeholder: 'message.document.file_id from the trigger',
      required: true,
    }),
    download: Property.Checkbox({
      displayName: 'Download File',
      description:
        'Also return the file as a link for other file fields, and its content as base64. Telegram caps this at 20 MB.',
      required: false,
      defaultValue: false,
    }),
  },
  outputSchema: getFileActionOutputSchema,
  async run(ctx) {
    return await getTelegramFile({
      auth: ctx.auth,
      fileId: ctx.propsValue.file_id,
      download: ctx.propsValue.download,
      files: ctx.files,
    });
  },
});
