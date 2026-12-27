import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { joggAiAuth } from '../../..';
import { JoggAiError, joggAiClient } from '../../common/client';
import { joggAiOutputSchemas } from '../../common/output-schemas';

export const aiCreateProduct = createAction({
  auth: joggAiAuth,
  name: 'ai_create_product',
  displayName: 'Create Product',
  description:
    'Creates a JoggAI product from a page URL, or from a name and at least 3 media files.',
  audience: 'ai',
  classification: 'WRITE',
  outputSchema: joggAiOutputSchemas.aiProduct,
  aiMetadata: {
    description:
      'Creates a product on JoggAI. This piece has no step that renders a product video, so finish that in JoggAI. Either give a product page url (JoggAI analyses it; analysis can fail for some sites) or a name plus at least 3 image or video URLs in media_urls, with optional description and target audience. media_urls must be hosted by JoggAI: use the asset URL returned by Upload Media, or a URL from JoggAI results such as an avatar cover_url. External URLs are rejected with error 10400. Files ending in .mp4, .mov, .webm, .m4v or .avi are sent as videos, everything else as images. Returns the product_id for Update Product. JoggAI has no API to delete products. Not idempotent: every call creates a new product.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Product URL',
      description: 'Public product page URL to analyse.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    target_audience: Property.ShortText({
      displayName: 'Target Audience',
      required: false,
    }),
    media_urls: Property.Array({
      displayName: 'Media URLs',
      description:
        'JoggAI-hosted URLs from Upload Media. Min. 3 without a Product URL.',
      required: false,
    }),
  },
  async run(context) {
    const { url, name, description, target_audience, media_urls } =
      context.propsValue;
    const media = toMedia({ value: media_urls });
    if (!url?.trim()) {
      if (!name?.trim()) {
        throw new Error(
          'Provide a Product URL, or a Name with at least 3 Media URLs.'
        );
      }
      if (media.length < MIN_MEDIA) {
        throw new Error(
          `Without a Product URL, JoggAI needs at least ${MIN_MEDIA} media URLs; ${media.length} given.`
        );
      }
    }
    const product_id = await joggAiClient
      .requestId({
        key: 'product_id',
        apiKey: context.auth.secret_text,
        method: HttpMethod.POST,
        path: '/v2/product',
        op: 'create product',
        ...(url?.trim() ? { timeoutMs: joggAiClient.crawlTimeoutMs } : {}),
        body: {
          ...joggAiClient.compact({ url, name, description, target_audience }),
          ...(media.length > 0 ? { media } : {}),
        },
      })
      .catch((error: unknown) => {
        if (
          error instanceof JoggAiError &&
          error.code === 10400 &&
          error.message.includes('media.url')
        ) {
          throw new JoggAiError({
            message: `${error.message.replace(/\.$/, '')}. JoggAI only accepts media it hosts: upload the files with Upload Media first and pass the returned asset URLs.`,
            code: error.code,
            status: error.status,
            responseBody: error.responseBody,
          });
        }
        throw error;
      });
    return { product_id };
  },
});

function toMedia({ value }: { value: unknown }): ProductMedia[] {
  const items: unknown[] = Array.isArray(value) ? value.flat(Infinity) : [];
  return items.flatMap((item, index) => {
    const text = mediaUrlOf(item);
    if (text === undefined) {
      throw new Error(`Media URL ${index + 1} must be a URL text.`);
    }
    if (!text) {
      return [];
    }
    let parsed: URL;
    try {
      parsed = new URL(text);
    } catch {
      throw new Error(`Media URL ${index + 1} is not a valid URL.`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(
        `Media URL ${index + 1} must start with http:// or https://.`
      );
    }
    const fileName = decodeName(
      parsed.pathname.split('/').filter(Boolean).pop() ?? `media-${index + 1}`
    );
    const given = joggAiClient.isRecord(item) ? item : {};
    const givenName = joggAiClient.firstFilledText([given['name']]);
    const isVideo = VIDEO_EXTENSIONS.some((extension) =>
      [fileName, givenName ?? ''].some((name) => name.toLowerCase().endsWith(extension))
    );
    const givenType = String(given['type'] ?? '').trim().toLowerCase().split('/')[0];
    const type = givenType ? MEDIA_TYPES.get(givenType) : isVideo ? 2 : 1;
    if (type === undefined) {
      throw new Error(`Media URL ${index + 1} has a type other than image or video.`);
    }
    const description = joggAiClient.firstFilledText([given['description']]);
    return [
      {
        type,
        name: givenName ?? fileName,
        url: text,
        ...(description === undefined ? {} : { description }),
      },
    ];
  });
}

function mediaUrlOf(item: unknown): string | undefined {
  if (item === null || item === undefined) {
    return '';
  }
  if (joggAiClient.isRecord(item)) {
    return joggAiClient.firstFilledText([item['url'], item['asset_id']]);
  }
  return typeof item === 'string' ? item.trim() : undefined;
}

function decodeName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

const MIN_MEDIA = 3;
const MEDIA_TYPES = new Map([
  ['1', 1],
  ['image', 1],
  ['2', 2],
  ['video', 2],
]);
const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm', '.m4v', '.avi'];

type ProductMedia = { type: number; name: string; url: string; description?: string };
