import {
  createAction,
  DynamicPropsValue,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { telegramCommons } from '../common';
import { sendTelegramMedia } from '../common/media';
import { telegramBotAuth } from '../..';
import { sendMediaActionOutputSchema } from '../output-schemas';

export const telegramSendMediaAction = createAction({
  auth: telegramBotAuth,
  name: 'send_media',
  classification: 'WRITE',
  description: 'Send a photo, video, sticker or GIF to a chat.',
  audience: 'human',
  aiMetadata: { description: 'Sends a single photo, video, sticker, or animated GIF to a Telegram chat, supplied either as an uploaded file or a previously uploaded Telegram file_id. Use when delivering one rich-media item with an optional caption; for multiple items in one album use Send Media Group. Not idempotent: each call posts a new message.', idempotent: false },
  displayName: 'Send Media',
  propertyGroups: [
    { key: 'send_to', display: 'section', label: 'Send to', icon: 'send', props: ['instructions', 'chat_id'] },
    { key: 'media_card', display: 'section', label: 'Media', icon: 'file', props: ['media_type', 'file_info', 'media'] },
    { key: 'caption', display: 'section', label: 'Caption', icon: 'text', props: ['format', 'message', 'instructions_format'] },
  ],
  props: {
    instructions: telegramCommons.form.chatIdInstructions(),
    chat_id: telegramCommons.form.chatIdProp(),
    media_type: Property.StaticDropdown({
      displayName: 'Media Type',
      required: true,
      display: 'cards',
      options: {
        disabled: false,
        placeholder: 'Select media type',
        options: [
          { label: 'Image', value: 'photo' },
          { label: 'Video', value: 'video' },
          { label: 'Sticker', value: 'sticker' },
          { label: 'GIF', value: 'animation' },
        ],
      },
    }),
    file_info: Property.MarkDown({
      value: 'Upload a file or enter a file ID. If both are set, the upload is sent. When Media Type is mapped, the file field shown here is used for every type.',
      variant: MarkdownVariant.INFO,
    }),
    media: Property.DynamicProperties({
      auth: telegramBotAuth,
      displayName: 'File',
      required: false,
      refreshers: ['media_type'],
      async props({ media_type }) {
        const propsBuilders: Record<string, () => DynamicPropsValue> = {
          photo: () => ({
            photo: Property.File({
              displayName: 'Image',
              description: 'Upload an image, or use Image ID instead.',
              required: false,
            }),
            photoId: Property.ShortText({
              displayName: 'Image ID',
              description: 'file_id of an image already on Telegram.',
              required: false,
            }),
          }),
          video: () => ({
            video: Property.File({
              displayName: 'Video',
              description: 'Upload a video, or use Video ID instead.',
              required: false,
            }),
            videoId: Property.ShortText({
              displayName: 'Video ID',
              description: 'file_id of a video already on Telegram.',
              required: false,
            }),
          }),
          sticker: () => ({
            sticker: Property.File({
              displayName: 'Sticker',
              description: 'Upload a WEBP, TGS or WEBM sticker, or use Sticker ID.',
              required: false,
            }),
            emoji: Property.ShortText({
              displayName: 'Emoji',
              description: 'Emoji for an uploaded sticker.',
              required: false,
            }),
            stickerId: Property.ShortText({
              displayName: 'Sticker ID',
              description: 'file_id of a sticker already on Telegram.',
              required: false,
            }),
          }),
          animation: () => ({
            animation: Property.File({
              displayName: 'GIF',
              description: 'Upload a GIF or silent MP4, or use GIF ID instead.',
              required: false,
            }),
            animationId: Property.ShortText({
              displayName: 'GIF ID',
              description: 'file_id of a GIF already on Telegram.',
              required: false,
            }),
            duration: Property.Number({
              displayName: 'Duration',
              description: 'Length in seconds.',
              required: false,
            }),
          }),
        };
        const builder = propsBuilders[media_type as unknown as string];
        if (!builder) {
          return {};
        }
        return builder();
      },
    }),
    format: telegramCommons.form.parseModeProp(),
    message: Property.LongText({
      displayName: 'Caption',
      description: 'Up to 1024 characters. Not shown on stickers.',
      required: false,
    }),
    instructions_format: telegramCommons.form.formatLinkInstructions(),
    message_thread_id: telegramCommons.form.messageThreadIdProp(),
    disable_notification: telegramCommons.form.disableNotificationProp(),
    protect_content: telegramCommons.form.protectContentProp(),
    reply_markup: telegramCommons.form.replyMarkupProp(),
  },
  outputSchema: sendMediaActionOutputSchema,
  async run(ctx) {
    return await sendTelegramMedia({ auth: ctx.auth, propsValue: ctx.propsValue });
  },
});
