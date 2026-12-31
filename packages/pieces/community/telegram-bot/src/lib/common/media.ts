import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import FormData from 'form-data';
import { telegramCommons } from '.';
import { telegramBotAuth } from '../..';

export async function sendTelegramMedia({ auth, propsValue }: SendTelegramMediaParams) {
  const mediaType = propsValue.media_type;
  if (!mediaType) {
    throw new Error('media_type is required');
  }
  const method = SEND_METHODS[mediaType];
  if (!method) {
    throw new Error('Unknown media type method (' + mediaType + ')');
  }
  const media = propsValue.media ?? {};
  const source = findMediaSource({ mediaType, media });
  if (!source) {
    throw new Error('No media defined. Provide either a file or an id.');
  }

  const parseMode = telegramCommons.resolveParseMode(propsValue.format);
  const duration =
    mediaType === 'animation' && typeof media['duration'] === 'number'
      ? media['duration']
      : undefined;
  const request = {
    method: HttpMethod.POST,
    url: telegramCommons.getApiUrl(auth, method),
    redactBodyInErrors: true,
  };

  if (source.kind === 'reference') {
    return await httpClient.sendRequest<never>({
      ...request,
      body: {
        [mediaType]: source.value,
        chat_id: propsValue.chat_id,
        caption: propsValue.message ?? undefined,
        message_thread_id: propsValue.message_thread_id ?? undefined,
        parse_mode: parseMode,
        disable_notification: propsValue.disable_notification ?? false,
        protect_content: propsValue.protect_content ?? false,
        reply_markup: propsValue.reply_markup ?? undefined,
        duration,
      },
    });
  }

  const form = new FormData();
  form.append(mediaType, source.file.data, source.file.filename);
  form.append('chat_id', propsValue.chat_id);
  if (propsValue.message) {
    form.append('caption', propsValue.message);
  }
  if (propsValue.message_thread_id) {
    form.append('message_thread_id', propsValue.message_thread_id);
  }
  if (parseMode) {
    form.append('parse_mode', parseMode);
  }
  if (propsValue.disable_notification) {
    form.append('disable_notification', 'true');
  }
  if (propsValue.protect_content) {
    form.append('protect_content', 'true');
  }
  if (propsValue.reply_markup) {
    form.append('reply_markup', JSON.stringify(propsValue.reply_markup));
  }
  const emoji = media['emoji'];
  if (mediaType === 'sticker' && typeof emoji === 'string' && emoji !== '') {
    form.append('emoji', emoji);
  }
  if (duration !== undefined) {
    form.append('duration', String(duration));
  }
  return await httpClient.sendRequest<never>({
    ...request,
    headers: form.getHeaders(),
    body: form,
  });
}

function findMediaSource({
  mediaType,
  media,
}: {
  mediaType: string;
  media: Record<string, unknown>;
}): MediaSource | undefined {
  const otherTypes = Object.keys(SEND_METHODS).filter((type) => type !== mediaType);
  for (const type of [mediaType, ...otherTypes]) {
    const source = readFields({ file: media[type], id: media[`${type}Id`] });
    if (source) {
      return source;
    }
  }
  return undefined;
}

function readFields({ file, id }: { file: unknown; id: unknown }): MediaSource | undefined {
  if (isMediaFile(file)) {
    return { kind: 'upload', file };
  }
  if (id !== undefined && id !== null && id !== '') {
    return { kind: 'reference', value: id };
  }
  const text = typeof file === 'string' ? file.trim() : '';
  if (text === '') {
    return undefined;
  }
  const dataUrl = parseBase64DataUrl(text);
  if (!dataUrl) {
    return { kind: 'reference', value: text };
  }
  return dataUrl.data.length > 0 ? { kind: 'upload', file: dataUrl } : undefined;
}

function isMediaFile(value: unknown): value is MediaFile {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    Boolean(value.data) &&
    'filename' in value &&
    Boolean(value.filename)
  );
}

function parseBase64DataUrl(text: string): MediaFile | undefined {
  const comma = text.indexOf(',');
  const header = text.slice(0, Math.max(comma, 0)).toLowerCase();
  if (!header.startsWith('data:') || !header.endsWith(';base64')) {
    return undefined;
  }
  const mimeType = header.slice('data:'.length).split(';')[0];
  return {
    filename: `unknown.${EXTENSIONS[mimeType] ?? 'bin'}`,
    data: Buffer.from(text.slice(comma + 1), 'base64'),
  };
}

const SEND_METHODS: Partial<Record<string, string>> = {
  photo: 'sendPhoto',
  video: 'sendVideo',
  sticker: 'sendSticker',
  animation: 'sendAnimation',
};

const EXTENSIONS: Partial<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'application/x-tgsticker': 'tgs',
};

type MediaFile = {
  data: Buffer;
  filename: string;
};

type MediaSource =
  | { kind: 'upload'; file: MediaFile }
  | { kind: 'reference'; value: unknown };

type SendTelegramMediaParams = {
  auth: AppConnectionValueForAuthProperty<typeof telegramBotAuth>;
  propsValue: {
    chat_id: string;
    media_type: string;
    media?: Record<string, unknown>;
    format?: string;
    message?: string;
    message_thread_id?: string;
    disable_notification?: boolean;
    protect_content?: boolean;
    reply_markup?: unknown;
  };
};
