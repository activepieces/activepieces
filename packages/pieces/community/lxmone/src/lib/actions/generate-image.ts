import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lxmoneAuth } from '../common/auth';
import {
  isRecord,
  lxmoneClient,
  readFiniteNumber,
  readNonEmptyString,
  resolveApiKey,
} from '../common/client';
import { IMAGE_SIZES, LIVE_IMAGE_MODELS } from '../common/models';

export interface GeneratedImageItem {
  url: string | null;
  b64Json: string | null;
  revisedPrompt: string | null;
}

export const generateImageAction = createAction({
  auth: lxmoneAuth,
  name: 'generate_image',
  displayName: 'Generate Image',
  description:
    'Generate images with a single-attempt billable request on lxmone.xyz.',
  audience: 'both',
  errorHandlingOptions: {
    retryOnFailure: { defaultValue: false },
    continueOnFailure: { defaultValue: false },
  },
  aiMetadata: {
    description:
      'Submits a single-attempt billable POST /v1/images/generations request to lxmone.xyz using a live image model (seedream-5.5, gpt-image-2.6, or nano-banana-3). Never blindly retries failed billable requests.',
    idempotent: false,
  },
  props: {
    model: Property.StaticDropdown({
      displayName: 'Model',
      description: 'Live image generation model on lxmone.xyz.',
      required: true,
      defaultValue: 'seedream-5.5',
      options: {
        options: LIVE_IMAGE_MODELS.map((m) => ({
          label: m.label,
          value: m.value,
        })),
      },
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'Text description of the image to generate.',
      required: true,
    }),
    size: Property.StaticDropdown({
      displayName: 'Size',
      description: 'Optional output image dimensions.',
      required: false,
      defaultValue: '1024x1024',
      options: {
        options: IMAGE_SIZES.map((s) => ({
          label: s.label,
          value: s.value,
        })),
      },
    }),
    n: Property.Number({
      displayName: 'Number of Images',
      description: 'Number of images to generate (1-4).',
      required: false,
      defaultValue: 1,
    }),
    responseFormat: Property.StaticDropdown({
      displayName: 'Response Format',
      description: 'Return image URLs or base64-encoded JSON.',
      required: false,
      defaultValue: 'url',
      options: {
        options: [
          { label: 'URL', value: 'url' },
          { label: 'Base64 JSON', value: 'b64_json' },
        ],
      },
    }),
    idempotencyKey: Property.ShortText({
      displayName: 'Idempotency Key',
      description:
        'Optional unique key sent via the Idempotency-Key header to help prevent duplicate billing.',
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const prompt = propsValue.prompt.trim();
    if (prompt.length === 0) {
      throw new Error('Prompt must not be empty.');
    }

    const count = propsValue.n ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 4) {
      throw new Error('Number of Images must be an integer between 1 and 4.');
    }

    const payload: Record<string, unknown> = {
      model: propsValue.model,
      prompt,
      n: count,
    };

    if (propsValue.size) {
      payload['size'] = propsValue.size;
    }

    if (propsValue.responseFormat) {
      payload['response_format'] = propsValue.responseFormat;
    }

    const apiKey = resolveApiKey(auth);
    const response = await lxmoneClient.request<unknown>({
      apiKey,
      method: HttpMethod.POST,
      path: '/v1/images/generations',
      body: payload,
      idempotencyKey: propsValue.idempotencyKey,
      timeoutMs: 120_000,
    });

    const record = isRecord(response.body) ? response.body : {};
    const rawItems = Array.isArray(record['data']) ? record['data'] : [];
    const images: GeneratedImageItem[] = rawItems
      .filter(isRecord)
      .map((item) => ({
        url: readNonEmptyString(item['url']),
        b64Json: readNonEmptyString(item['b64_json']),
        revisedPrompt: readNonEmptyString(item['revised_prompt']),
      }));

    return {
      model: propsValue.model,
      created: readFiniteNumber(record['created']),
      images,
      imageUrl: images[0]?.url ?? null,
      raw: response.body,
    };
  },
});
