import {
  createAction,
  DropdownState,
  Property,
} from '@activepieces/pieces-framework';
import { vadooAiAuth } from '../auth';
import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { generateAiImageSchema } from '../schemas';
import { isEmpty } from '@activepieces/pieces-framework';
import { vadooCommon } from '../common';

export const generateAiImage = createAction({
  auth: vadooAiAuth,
  name: 'generate_ai_image',
  classification: 'WRITE',
  displayName: 'Generate AI Image',
  description: 'Create an image of one of your Vadoo characters from a prompt.',
  audience: 'both',
  aiMetadata: {
    description:
      'Generates an AI image for an existing Vadoo character from a text prompt and waits (polls up to ~5 minutes) for it to finish, returning the completed image URL. Requires the character ID (selected from the account character list), an aspect ratio, and a prompt. Each call starts a new generation job, so it is not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'character',
      display: 'section',
      label: 'Subject',
      icon: 'user',
      props: ['id'],
    },
    {
      key: 'image',
      display: 'section',
      label: 'Image',
      icon: 'text',
      props: ['wait_notice', 'prompt', 'ratio'],
    },
  ],
  props: {
    id: Property.Dropdown({
      auth: vadooAiAuth,
      displayName: 'Character',
      description: 'Characters saved in your Vadoo account.',
      required: true,
      refreshers: [],
      options: async ({ auth }): Promise<DropdownState<string>> => {
        if (!auth) {
          return {
            disabled: true,
            options: [],
            placeholder: 'Please connect your account first',
          };
        }

        const failed = {
          disabled: true,
          options: [],
          placeholder: 'Failed to load characters. Check your connection.',
        };

        try {
          const body = await vadooCommon.fetchList({
            apiKey: auth.secret_text,
            path: 'get_all_characters',
          });
          if (!Array.isArray(body)) {
            return failed;
          }
          const characters = body.filter(isCharacter);
          if (characters.length === 0) {
            return {
              disabled: false,
              options: [],
              placeholder: 'No characters found. Create one in Vadoo first.',
            };
          }
          return {
            disabled: false,
            options: characters.map((character) => ({
              label: `${character.name} (ID: ${character.id})`,
              value: String(character.id),
            })),
          };
        } catch (error) {
          return failed;
        }
      },
    }),
    wait_notice: vadooCommon.waitNotice({ item: 'image' }),
    prompt: Property.LongText({
      displayName: 'Image Prompt',
      description: 'Describe the scene and the pose.',
      placeholder: 'e.g. Sitting in a sunny cafe, smiling at the camera',
      required: true,
    }),
    ratio: Property.StaticDropdown({
      displayName: 'Aspect Ratio',
      required: true,
      options: {
        options: [
          { label: '9:16 (Portrait)', value: '9:16' },
          { label: '1:1 (Square)', value: '1:1' },
          { label: '16:9 (Landscape)', value: '16:9' },
          { label: '3:4 (Portrait)', value: '3:4' },
          { label: '4:3 (Landscape)', value: '4:3' },
        ],
      },
    }),
  },
  async run(context) {
    await propsValidation.validateZod(
      context.propsValue,
      generateAiImageSchema
    );

    const { id, ratio, prompt } = context.propsValue;

    const requestBody: Record<string, unknown> = {
      id: parseInt(id, 10),
      ratio: ratio,
      prompt: prompt,
    };

    const response = await httpClient.sendRequest<{ id: string | number }>({
      method: HttpMethod.POST,
      url: 'https://viralapi.vadoo.tv/api/generate_character_image',
      headers: {
        'X-API-KEY': context.auth.secret_text,
        'Content-Type': 'application/json',
      },
      body: requestBody,
    });

    if (isEmpty(response.body) || isEmpty(response.body.id)) {
      throw new Error('Failed to generate image.');
    }

    return vadooCommon.waitForResult({
      apiKey: context.auth.secret_text,
      path: 'get_character_image',
      id: response.body.id,
      label: 'Image',
    });
  },
});

function isCharacter(
  value: unknown
): value is { id: string | number; name?: unknown } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    (typeof value.id === 'string' || typeof value.id === 'number')
  );
}
