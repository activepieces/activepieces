import { Property, createAction } from '@activepieces/pieces-framework';
import { clarifaiAuth } from '../auth';
import {
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';

export const clarifaiGenerateIGM = createAction({
  name: 'generate-igm',
  classification: 'READ',
  displayName: 'Create Image',
  description: 'Create an image from a text prompt with a Clarifai model.',
  audience: 'both',
  aiMetadata: {
    description:
      'Generates an image from a text prompt using a Clarifai text-to-image model (e.g. DALL-E mini) and returns it as a written file. Use when an agent needs to create a picture from a description; supply the Clarifai model id (looked up by name) and the prompt. Generative, so each call produces a new image.',
    idempotent: false,
  },
  auth: clarifaiAuth,
  props: {
    models: Property.Dropdown({
      displayName: 'Model',
      description:
        'Not listed? Enter the model ID from its clarifai.com page.',
      refreshers: ['auth'],
      required: true,
      auth: clarifaiAuth,
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Connect your Clarifai account first',
          };
        }
        const request: HttpRequest = {
          method: HttpMethod.GET,
          url: 'https://api.clarifai.com/v2/models?sort_by_star_count=true&model_type_id=text-to-image&filter_by_user_id=true&additional_fields=stars&per_page=24&page=1',
          headers: {
            Authorization: 'Key ' + auth.secret_text,
          },
        };
        try {
          const response = await httpClient.sendRequest<{
            models: {
              id: string;
              name: string;
            }[];
          }>(request);

          return {
            options: response.body.models.map((model) => {
              return {
                label: model.name,
                value: model.id,
              };
            }),
            disabled: false,
          };
        } catch (error) {
          return {
            options: [],
            disabled: true,
            placeholder: "Couldn't load models. Check your connection.",
          };
        }
      },
      defaultValue: 'general-image-generator-dalle-mini',
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'Describe the image you want.',
      placeholder: 'A lighthouse on a cliff at sunset, watercolor',
      required: true,
    }),
  },
  run: async (context) => {
    const mId = context.propsValue.models;

    const findModel: HttpRequest = {
      method: HttpMethod.GET,
      url: 'https://api.clarifai.com/v2/models',
      queryParams: { name: mId, model_type_id: 'text-to-image' },
      headers: {
        Authorization: 'Key ' + context.auth.secret_text,
      },
    };
    let models: {
      id: string;
      name: string;
      model_version: {
        id: string;
        app_id: string;
        user_id: string;
      };
    }[] = [];
    try {
      const response = await httpClient.sendRequest<{
        models: {
          id: string;
          name: string;
          model_version: {
            id: string;
            app_id: string;
            user_id: string;
          };
        }[];
      }>(findModel);
      models = response.body.models ?? [];
    } catch (error) {
      throw new Error(`Couldn't find model ${mId}\n${error}`);
    }
    const model = models.find((m) => m.id === mId) ?? models[0];
    if (!model) {
      throw new Error(`Couldn't find a Clarifai model with ID ${mId}.`);
    }
    const prompt = context.propsValue.prompt;
    const sendPrompt: HttpRequest = {
      method: HttpMethod.POST,
      url: `https://api.clarifai.com/v2/users/${model.model_version.user_id}/apps/${model.model_version.app_id}/models/${model.id}/versions/${model.model_version.id}/outputs`,
      headers: {
        Authorization: 'Key ' + context.auth.secret_text,
      },
      body: {
        inputs: [
          {
            data: {
              text: {
                raw: prompt,
              },
            },
          },
        ],
      },
    };

    try {
      const response = await httpClient.sendRequest<{
        outputs: {
          id: string;
          data: {
            image: {
              base64: string;
              image_info: {
                format: string;
              };
            };
          };
        }[];
      }>(sendPrompt);
      return {
        result: await context.files.write({
          fileName:
            response.body.outputs[0].id +
            '.' +
            response.body.outputs[0].data.image.image_info.format,
          data: Buffer.from(
            response.body.outputs[0].data.image.base64,
            'base64'
          ),
        }),
      };
    } catch (error) {
      throw new Error(`Couldn't send prompt to model ${mId}\n${error}`);
    }
  },
});
