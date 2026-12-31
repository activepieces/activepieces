import {
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';
import { joggAiClient } from '../common/client';
import { joggAiDropdowns } from '../common/dropdowns';
import { joggAiOutputSchemas } from '../common/output-schemas';

export const createVideoFromTemplate = createAction({
  name: 'createVideoFromTemplate',
  classification: 'WRITE',
  displayName: 'Create Video from Template',
  description: 'Starts a video from a JoggAI template and fills in its variables.',
  audience: 'human',
  outputSchema: joggAiOutputSchemas.createVideoFromTemplate,
  aiMetadata: {
    description:
      'Starts generation of a JoggAI video from a template, choosing the template from either the common library or the user’s own templates, and filling in template variables (text/script content or image/video URLs) plus optional avatar, voice, captions, and music. Use to render a video off a predefined template rather than building one from scratch; the call queues an async job whose output is polled via Get Generated Video. Not idempotent: each call queues and is billed for a new video.',
    idempotent: false,
  },
  auth: joggAiAuth,
  propertyGroups: [
    {
      key: 'template',
      display: 'section',
      label: 'Template',
      icon: 'file',
      props: ['template_type', 'template_id', 'variables'],
    },
    {
      key: 'speech',
      display: 'section',
      label: 'Speech',
      icon: 'text',
      props: ['lang', 'voice_id', 'caption'],
    },
    {
      key: 'avatar',
      display: 'section',
      label: 'Avatar',
      icon: 'user',
      props: ['avatar_info', 'avatar_type', 'avatar_id'],
    },
  ],
  props: {
    template_type: Property.StaticDropdown({
      displayName: 'Template Source',
      display: 'cards',
      required: true,
      options: {
        options: [
          { label: 'Template Library', value: 'common' },
          { label: 'My Templates', value: 'user' },
        ],
      },
    }),
    template_id: Property.Dropdown({
      auth: joggAiAuth,
      displayName: 'Template',
      description: 'The template the video is built from.',
      required: true,
      refreshers: ['template_type'],
      async options({ auth, template_type }) {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your JoggAI account first',
            options: [],
          };
        }

        return joggAiDropdowns.templates({ apiKey: auth.secret_text, isCustom: template_type === 'user' });
      },
    }),
    variables: Property.Array({
      displayName: 'Variables',
      description: 'Values for the placeholders in the template.',
      required: false,
      properties: {
        type: Property.StaticDropdown({
          displayName: 'Type',
          required: true,
          options: {
            options: [
              { label: 'Text', value: 'text' },
              { label: 'Image', value: 'image' },
              { label: 'Video', value: 'video' },
              { label: 'Script', value: 'script' },
            ],
          },
        }),
        name: Property.ShortText({
          displayName: 'Name',
          description: 'Variable name as it appears in the template.',
          required: true,
        }),
        content: Property.LongText({
          displayName: 'Content',
          description: 'For text and script variables.',
          required: false,
        }),
        url: Property.ShortText({
          displayName: 'URL',
          description: 'For image and video variables.',
          placeholder: 'https://example.com/image.png',
          required: false,
        }),
      },
    }),
    lang: Property.ShortText({
      displayName: 'Language',
      description: 'Voiceover language as a lowercase name.',
      placeholder: 'spanish',
      required: true,
      defaultValue: 'english',
      width: 'half',
    }),
    voice_id: Property.ShortText({
      displayName: 'Voice ID',
      description: "Leave empty to use the template's voice.",
      required: false,
      width: 'half',
    }),
    caption: Property.Checkbox({
      displayName: 'Captions',
      required: false,
      defaultValue: true,
    }),
    avatar_info: Property.MarkDown({
      value: "Leave the avatar empty to keep the template's own.",
      variant: MarkdownVariant.INFO,
    }),
    avatar_type: Property.StaticDropdown({
      displayName: 'Avatar Source',
      required: false,
      options: {
        options: [
          { label: 'JoggAI Avatars', value: 0 },
          { label: 'My Avatars', value: 1 },
        ],
      },
    }),
    avatar_id: Property.Dropdown({
      auth: joggAiAuth,
      displayName: 'Avatar',
      required: false,
      refreshers: ['avatar_type'],
      async options({ auth, avatar_type }) {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your JoggAI account first',
            options: [],
          };
        }

        return joggAiDropdowns.avatars({ apiKey: auth.secret_text, isCustom: String(avatar_type) === '1' });
      },
    }),
    music_id: Property.Number({
      displayName: 'Music ID',
      description: "Background music ID. Leave empty to use the template's music.",
      required: false,
      advanced: true,
    }),
    video_name: Property.ShortText({
      displayName: 'Video Name',
      description: 'Name of the video in your JoggAI projects.',
      placeholder: 'Spring launch promo',
      required: false,
      advanced: true,
    }),
  },

  async run({ auth, propsValue }) {
    const {
      template_type,
      template_id,
      lang,
      variables,
      avatar_type,
      avatar_id,
      voice_id,
      caption,
      music_id,
      video_name,
    } = propsValue;

    const templateId = joggAiClient.toIntegerId({ value: template_id, label: 'Template ID' });
    await propsValidation.validateZod({ ...propsValue, template_id: templateId }, {
      template_id: z.number().check(z.minimum(1, 'Template ID is required')),
      lang: z.string().check(z.minLength(1, 'Language cannot be empty')),
      video_name: z.optional(z.string().check(z.minLength(1, 'Video name cannot be empty'))),
      variables: z.optional(z.array(z.object({
            type: z.enum(['text', 'image', 'video', 'script']),
            name: z.string().check(z.minLength(1, 'Variable name is required')),
            content: z.optional(z.string()),
            url: z.optional(z.string().check(z.url('URL must be valid'))),
          }))),
    });

    const processedVariables =
      variables && variables.length > 0
        ? joggAiClient.records(variables).map((item) => ({
            type: String(item['type'] ?? ''),
            name: String(item['name'] ?? ''),
            content: typeof item['content'] === 'string' ? item['content'] : undefined,
            url: typeof item['url'] === 'string' ? item['url'] : undefined,
          })).map((variable) => {
            const properties: { content?: string; url?: string } = {};

            if (variable.type === 'text' || variable.type === 'script') {
              if (!variable.content) {
                throw new Error(
                  `Content is required for ${variable.type} variables`
                );
              }
              properties.content = variable.content;
            } else if (variable.type === 'image' || variable.type === 'video') {
              if (!variable.url) {
                throw new Error(
                  `URL is required for ${variable.type} variables`
                );
              }
              properties.url = variable.url;
            }

            return {
              type: variable.type,
              name: variable.name,
              properties,
            };
          })
        : [];

    const requestBody: {
      template_id: number;
      lang: string;
      template_type: string;
      variables: Array<{
        type: string;
        name: string;
        properties: { content?: string; url?: string };
      }>;
      avatar_id?: number;
      avatar_type?: number;
      voice_id?: string;
      caption?: boolean;
      music_id?: number;
      video_name?: string;
    } = {
      template_id: templateId,
      lang,
      template_type,
      variables: processedVariables,
    };

    if (avatar_id) {
      requestBody.avatar_id = joggAiClient.toIntegerId({ value: avatar_id, label: 'Avatar' });
    }
    if (String(avatar_type ?? '') !== '') {
      requestBody.avatar_type = avatar_type;
    }
    if (voice_id) {
      requestBody.voice_id = voice_id;
    }
    if (caption !== undefined) {
      requestBody.caption = caption;
    }
    if (music_id !== undefined) {
      requestBody.music_id = music_id;
    }
    if (video_name) {
      requestBody.video_name = video_name;
    }

    return joggAiClient.requestEnvelope({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/create_video_with_template',
      op: 'create template video',
      body: requestBody,
    });
  },
});
