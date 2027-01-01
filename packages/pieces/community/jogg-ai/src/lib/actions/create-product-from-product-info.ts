import {
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';
import { joggAiClient } from '../common/client';
import { joggAiOutputSchemas } from '../common/output-schemas';

export const createProductFromProductInfo = createAction({
  name: 'createProductFromProductInfo',
  classification: 'WRITE',
  displayName: 'Create Product from Product Info',
  description: 'Creates a product from a page URL, your own details, or both.',
  audience: 'human',
  outputSchema: joggAiOutputSchemas.productEnvelope,
  aiMetadata: {
    description:
      'Creates a JoggAI product from supplied details (name, description, target audience, and media items) and/or a product URL. Use when you already hold the product info to pass directly; at least one of a URL or some product info must be provided, otherwise the call is rejected. Not idempotent: each call creates a new product record.',
    idempotent: false,
  },
  auth: joggAiAuth,
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'type',
      props: ['source_info', 'url'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'tag',
      props: ['name', 'target_audience', 'description', 'media'],
    },
  ],
  props: {
    source_info: Property.MarkDown({
      value: 'Fill in a product page URL, the details below, or both.',
      variant: MarkdownVariant.INFO,
    }),
    url: Property.ShortText({
      displayName: 'Product URL',
      description: 'JoggAI reads the product details from this page.',
      placeholder: 'https://example.com/products/blue-mug',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Product Name',
      placeholder: 'Blue Ceramic Mug',
      required: false,
      width: 'half',
    }),
    target_audience: Property.ShortText({
      displayName: 'Target Audience',
      placeholder: 'Home cooks',
      required: false,
      width: 'half',
    }),
    description: Property.LongText({
      displayName: 'Product Description',
      description: 'What the product is and why people buy it.',
      required: false,
    }),
    media: Property.Array({
      displayName: 'Media',
      description: 'Images or videos of the product.',
      properties: {
        type: Property.StaticDropdown({
          displayName: 'Type',
          required: true,
          options: {
            options: [
              { label: 'Image', value: 1 },
              { label: 'Video', value: 2 },
            ],
          },
        }),
        name: Property.ShortText({
          displayName: 'Name',
          description: 'File name of the image or video.',
          required: true,
        }),
        url: Property.ShortText({
          displayName: 'URL',
          description: 'Use the asset URL that Upload Media returns.',
          placeholder: 'https://res-intl.jogg.ai/mug.jpg',
          required: true,
        }),
        description: Property.LongText({
          displayName: 'Description',
          required: false,
        }),
      },
      required: false,
    }),
  },

  async run({ auth, propsValue }) {
    const { url, name, description, target_audience, media } = propsValue;

    const hasUrl = !!url;
    const hasProductInfo = !!(
      name ||
      description ||
      target_audience ||
      media?.length
    );

    if (!hasUrl && !hasProductInfo) {
      throw new Error(
        'Fill in a product URL or at least one product detail.'
      );
    }

    await propsValidation.validateZod(propsValue, {
      url: z.optional(z.string().check(z.url('URL must be a valid URL'))),
      name: z.optional(z.string().check(z.minLength(1, 'Product name cannot be empty'))),
      description: z.optional(z.string().check(z.minLength(1, 'Product description cannot be empty'))),
      target_audience: z.optional(z.string().check(z.minLength(1, 'Target audience cannot be empty'))),
      media: z.optional(z.array(z.object({
            type: z.number().check(z.minimum(1), z.maximum(2)),
            name: z.string().check(z.minLength(1, 'Media name is required')),
            url: z.string().check(z.url('Media URL must be a valid URL')),
            description: z.optional(z.string()),
          }))),
    });

    const requestBody: {
      url?: string;
      name?: string;
      description?: string;
      target_audience?: string;
      media?: Array<{
        type: number;
        name: string;
        url: string;
        description?: string;
      }>;
    } = {};

    if (url) {
      requestBody.url = url;
    }
    if (name) {
      requestBody.name = name;
    }
    if (description) {
      requestBody.description = description;
    }
    if (target_audience) {
      requestBody.target_audience = target_audience;
    }
    if (media && media.length > 0) {
      requestBody.media = joggAiClient.records(media).map((item) => ({
        type: Number(item['type']),
        name: String(item['name'] ?? ''),
        url: String(item['url'] ?? ''),
        ...(typeof item['description'] === 'string' ? { description: item['description'] } : {}),
      }));
    }

    return joggAiClient.requestEnvelope({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/product',
      op: 'create product',
      ...(url ? { timeoutMs: joggAiClient.crawlTimeoutMs } : {}),
      body: requestBody,
    });
  },
});
