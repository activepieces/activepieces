import { Property, createAction } from '@activepieces/pieces-framework';
import { clarifaiAuth } from '../auth';
import {
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';

export const clarifaiAskLLM = createAction({
  name: 'ask-llm',
  classification: 'READ',
  displayName: 'Ask LLM',
  description:
    'Send a prompt to a large language model hosted on Clarifai.',
  audience: 'both',
  aiMetadata: {
    description:
      'Sends a text prompt to a Clarifai-hosted LLM (e.g. GPT-4) and returns the generated text completion. Use to generate or transform text via Clarifai rather than calling the provider directly; supply the Clarifai model id (looked up by name) and the prompt. Generative and non-deterministic, so repeated calls may return different text.',
    idempotent: false,
  },
  auth: clarifaiAuth,
  props: {
    models: Property.Dropdown({
      auth: clarifaiAuth,
      displayName: 'Model',
      description:
        'Not listed? Enter the model ID from its clarifai.com page.',
      refreshers: ['auth'],
      required: true,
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
          url: 'https://api.clarifai.com/v2/models?sort_by_star_count=true&use_cases=llm&filter_by_user_id=true&additional_fields=stars&per_page=24&page=1',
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
      defaultValue: 'GPT-4',
    }),
    prompt: Property.LongText({
      displayName: 'Prompt',
      description: 'What you want the model to answer or write.',
      placeholder: 'Summarize this text in three bullet points: …',
      required: true,
    }),
  },
  async run(context) {
    const mId = context.propsValue.models;

    const findModel: HttpRequest = {
      method: HttpMethod.GET,
      url: 'https://api.clarifai.com/v2/models',
      queryParams: { name: mId, use_cases: 'llm' },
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
          data: {
            text: {
              raw: string;
            };
          };
        }[];
      }>(sendPrompt);
      return { result: response.body.outputs[0].data.text.raw };
    } catch (error) {
      throw new Error(`Couldn't send prompt to model ${mId}\n${error}`);
    }
  },
});
