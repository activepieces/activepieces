import { createAction, Property } from '@activepieces/pieces-framework';
import { getTelegramFile } from '../common/get-file';
import { telegramBotAuth } from '../..';
import { telegramGetFileActionOutputSchema } from '../output-schemas';

export const telegramGetFile = createAction({
  auth: telegramBotAuth,
  name: 'telegram_get_file',
  classification: 'READ',
  displayName: 'Get File',
  description: 'Resolve a Telegram file_id to its metadata and, optionally, a link to the downloaded file.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Resolves a Telegram file_id (from a message the bot received) to its file metadata (size and Telegram file path), and optionally downloads the file when download is enabled: file is a link to a stored copy that other file fields accept, and file_content_base64 is the content. Use to retrieve a file attached to an incoming message. Read-only and safe to retry.',
    idempotent: true,
  },
  outputSchema: telegramGetFileActionOutputSchema,
  props: {
    file_id: Property.ShortText({
      displayName: 'File ID',
      description: 'File identifier to get information about (from a received message).',
      required: true,
    }),
    download: Property.Checkbox({
      displayName: 'Download File',
      description: 'If enabled, the file is downloaded and returned as a link and as base64. Telegram caps this at 20 MB.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(ctx) {
    return await getTelegramFile({
      auth: ctx.auth,
      fileId: ctx.propsValue.file_id,
      download: ctx.propsValue.download,
      files: ctx.files,
    });
  },
});
