import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';

export const updateProductInfo = createAction({
  name: 'updateProductInfo',
  classification: 'WRITE',
  displayName: 'Update Product Info',
  description: "Updates a product's details or media.",
  audience: 'both',
  aiMetadata: {
    description:
      'Updates an existing JoggAI product identified by its product_id, overwriting any supplied fields (name, description, target audience, media); supplied media replaces the product’s existing media rather than appending. Use to modify a product you already created; requires the product_id and at least one field to change. Idempotent: re-sending the same fields leaves the product in the same state.',
    idempotent: true,
  },
  auth: joggAiAuth,
  propertyGroups: [
    {
      key: 'product',
      display: 'section',
      label: 'Product',
      icon: 'tag',
      props: ['product_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changes_info', 'name', 'target_audience', 'description', 'media'],
    },
  ],
  props: {
    product_id: Property.ShortText({
      displayName: 'Product ID',
      description: 'The product ID returned by Create Product.',
      placeholder: 'NTQ0MTkzNjg',
      required: true,
    }),
    changes_info: Property.MarkDown({
      value:
        'Fields left empty keep their current value. Media you add replaces all existing media.',
      variant: MarkdownVariant.INFO,
    }),
    name: Property.ShortText({
      displayName: 'Product Name',
      required: false,
      width: 'half',
    }),
    target_audience: Property.ShortText({
      displayName: 'Target Audience',
      required: false,
      width: 'half',
    }),
    description: Property.LongText({
      displayName: 'Product Description',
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
          placeholder: 'https://example.com/mug.jpg',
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
    const { product_id, name, description, target_audience, media } =
      propsValue;

    const hasUpdates = !!(
      name ||
      description ||
      target_audience ||
      media?.length
    );
    if (!hasUpdates) {
      throw new Error(
        'Fill in at least one field to change.'
      );
    }

    await propsValidation.validateZod(propsValue, {
      product_id: z.string().check(z.minLength(1, 'Product ID is required')),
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
      product_id: string;
      name?: string;
      description?: string;
      target_audience?: string;
      media?: Array<{
        type: number;
        name: string;
        url: string;
        description?: string;
      }>;
    } = {
      product_id,
    };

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
      requestBody.media = media as Array<{
        type: number;
        name: string;
        url: string;
        description?: string;
      }>;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.PUT,
      url: 'https://api.jogg.ai/v1/product',
      headers: {
        'x-api-key': auth.secret_text,
        'Content-Type': 'application/json',
      },
      body: requestBody,
    });

    if (response.body.code !== 0) {
      const errorMessages: Record<number, string> = {
        10104: 'Record not found',
        10105: 'Invalid API key',
        18020: 'Insufficient credit',
        18025: 'No permission to call APIs',
        40000: 'Parameter error',
        50000: 'System error',
      };

      const message =
        errorMessages[response.body.code] || `API Error: ${response.body.msg}`;
      throw new Error(message);
    }

    return response.body;
  },
});
