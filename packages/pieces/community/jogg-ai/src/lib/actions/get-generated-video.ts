import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';

export const getGeneratedVideo = createAction({
  name: 'getGeneratedVideo',
  classification: 'READ',
  displayName: 'Get Generated Video',
  description: "Gets a video's status and download link.",
  audience: 'both',
  aiMetadata: {
    description:
      'Retrieves the current status and details of a JoggAI video project by its project_id. Use to poll an in-progress avatar/template video generation job for completion or to fetch the finished video URL. Idempotent: a read-only lookup with no side effects.',
    idempotent: true,
  },
  auth: joggAiAuth,
  props: {
    project_id: Property.ShortText({
      displayName: 'Project ID',
      description: 'The project ID returned when you started the video.',
      placeholder: 'fa6228c0f52c4f3986e88f7ffa5d2864',
      required: true,
    }),
  },

  async run({ auth, propsValue }) {
    const { project_id } = propsValue;

    await propsValidation.validateZod(propsValue, {
      project_id: z.string().check(z.minLength(1, 'Project ID cannot be empty')),
    });

    const response = await httpClient.sendRequest({
      method: HttpMethod.GET,
      url: 'https://api.jogg.ai/v1/project',
      headers: {
        'x-api-key': auth.secret_text,
      },
      queryParams: {
        project_id,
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
