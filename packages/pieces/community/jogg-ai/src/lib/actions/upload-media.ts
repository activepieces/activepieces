import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';

export const uploadMedia = createAction({
  name: 'uploadMedia',
  classification: 'WRITE',
  displayName: 'Upload Media',
  description:
    'Gets a signed link; PUT your file to it to upload, then use the asset ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Requests a signed upload URL from JoggAI for a given filename (must include a file extension and no special characters); the caller then PUTs the actual file bytes to the returned sign_url. Use as the first step to get media into JoggAI before referencing it in product or video actions. Not idempotent: each call mints a new signed upload target.',
    idempotent: false,
  },
  auth: joggAiAuth,
  props: {
    filename: Property.ShortText({
      displayName: 'File Name',
      description: 'Include the extension. Avoid special characters.',
      placeholder: 'product-photo.jpg',
      required: true,
    }),
  },

  async run({ auth, propsValue }) {
    const { filename } = propsValue;

    await propsValidation.validateZod(propsValue, {
      filename: z.string().check(z.minLength(1, 'Filename cannot be empty'), z.regex(/^[^/\\:*?"<>|]+\.[a-zA-Z0-9]+$/, 'Filename must include a file extension and contain no special characters')),
    });

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://api.jogg.ai/v1/upload/asset',
      headers: {
        'x-api-key': auth.secret_text,
        'Content-Type': 'application/json',
      },
      body: {
        filename,
      },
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
