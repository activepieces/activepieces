import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';

export const createAvatarVideo = createAction({
  name: 'createAvatarVideo',
  classification: 'WRITE',
  displayName: 'Create Avatar Video',
  description: 'Starts a talking-avatar video from a script or an audio file.',
  audience: 'both',
  aiMetadata: {
    description:
      'Starts generation of a talking-avatar video on JoggAI from a chosen avatar and voice, with the speech sourced either from a typed script OR from an audio URL (exactly one is required, never both). Use to turn a script or voiceover into a narrated avatar video; the call kicks off an async job whose output is polled via Get Generated Video or received through the video-generation triggers. Not idempotent: each call queues and is billed for a new video.',
    idempotent: false,
  },
  auth: joggAiAuth,
  propertyGroups: [
    {
      key: 'avatar',
      display: 'section',
      label: 'Avatar',
      icon: 'user',
      props: ['avatar_type', 'avatar_id'],
    },
    {
      key: 'speech',
      display: 'section',
      label: 'Speech',
      icon: 'text',
      props: ['voice_id', 'speech_info', 'script', 'audio_url'],
    },
    {
      key: 'video',
      display: 'section',
      label: 'Video',
      icon: 'sliders',
      props: ['screen_style', 'aspect_ratio', 'caption'],
    },
  ],
  props: {
    avatar_type: Property.StaticDropdown({
      displayName: 'Avatar Source',
      display: 'cards',
      required: true,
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
      description: 'The avatar who presents the video.',
      required: true,
      refreshers: ['avatar_type'],
      async options({ auth, avatar_type }) {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your JoggAI account first',
            options: [],
          };
        }

        try {
          let url = 'https://api.jogg.ai/v1/avatars';
          if (avatar_type === 1) {
            url = 'https://api.jogg.ai/v1/avatars/custom';
          }

          const response = await httpClient.sendRequest({
            method: HttpMethod.GET,
            url,
            headers: {
              'x-api-key': auth.secret_text,
            },
          });

          if (response.body.code !== 0) {
            return {
              options: [],
              placeholder: `Error loading avatars: ${response.body.msg}`,
            };
          }

          const avatars = response.body.data?.avatars || [];
          return {
            options: avatars.map(
              (avatar: {
                avatar_id: number;
                name: string;
                status?: number;
              }) => ({
                label: `${avatar.name}${avatarStatusSuffix(avatar.status)}`,
                value: avatar.avatar_id,
              })
            ),
          };
        } catch (error) {
          console.error('Failed to fetch avatars', error);
          return {
            options: [],
            placeholder: 'Unable to load avatars',
          };
        }
      },
    }),
    voice_id: Property.Dropdown({
      auth: joggAiAuth,
      displayName: 'Voice',
      description: 'The voice that reads the script.',
      required: true,
      refreshers: [],
      async options({ auth }) {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your JoggAI account first',
            options: [],
          };
        }

        try {
          let response;
          try {
            response = await httpClient.sendRequest({
              method: HttpMethod.GET,
              url: 'https://api.jogg.ai/v1/voices/custom',
              headers: {
                'x-api-key': auth.secret_text,
              },
            });
          } catch {
            response = await httpClient.sendRequest({
              method: HttpMethod.GET,
              url: 'https://api.jogg.ai/v1/voices',
              headers: {
                'x-api-key': auth.secret_text,
              },
            });
          }

          if (response.body.code !== 0) {
            return {
              options: [],
              placeholder: `Error loading voices: ${response.body.msg}`,
            };
          }

          const voices = response.body.data?.voices || [];
          return {
            options: voices.map(
              (voice: {
                name: string;
                voice_id: string;
                language?: string;
                gender?: string;
                age?: string;
              }) => ({
                label: voice.language
                  ? `${voice.name} (${voice.language}, ${voice.gender}, ${voice.age})`
                  : voice.name,
                value: voice.voice_id,
              })
            ),
          };
        } catch (error) {
          console.error('Failed to fetch voices', error);
          return {
            options: [],
            placeholder: 'Unable to load voices',
          };
        }
      },
    }),
    speech_info: Property.MarkDown({
      value: 'Fill in either Script or Audio URL, not both.',
      variant: MarkdownVariant.INFO,
    }),
    script: Property.LongText({
      displayName: 'Script',
      description: 'What the avatar says.',
      placeholder: 'Hi! Here is what is new this month...',
      required: false,
    }),
    audio_url: Property.ShortText({
      displayName: 'Audio URL',
      description: 'Link to a voice recording the avatar lip-syncs to.',
      placeholder: 'https://example.com/voiceover.mp3',
      required: false,
    }),
    screen_style: Property.StaticDropdown({
      displayName: 'Screen Style',
      description: 'How the area behind the avatar looks.',
      display: 'cards',
      required: true,
      options: {
        options: [
          { label: 'With Background', value: 1 },
          { label: 'Green Screen', value: 2 },
          { label: 'WebM', value: 3 },
        ],
      },
    }),
    aspect_ratio: Property.StaticDropdown({
      displayName: 'Aspect Ratio',
      required: false,
      defaultValue: 0,
      options: {
        options: [
          { label: 'Portrait (9:16)', value: 0 },
          { label: 'Landscape (16:9)', value: 1 },
          { label: 'Square (1:1)', value: 2 },
        ],
      },
    }),
    caption: Property.Checkbox({
      displayName: 'Captions',
      required: false,
      defaultValue: true,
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
      screen_style,
      avatar_id,
      avatar_type,
      voice_id,
      script,
      audio_url,
      aspect_ratio,
      caption,
      video_name,
    } = propsValue;

    await propsValidation.validateZod(propsValue, {
      audio_url: z.optional(z.string().check(z.url('Audio URL must be a valid URL'))),
      script: z.optional(z.string().check(z.minLength(1, 'Script cannot be empty'))),
      video_name: z.optional(z.string().check(z.minLength(1, 'Video name cannot be empty'))),
    });

    const hasScript = !!script;
    const hasAudioUrl = !!audio_url;

    if ((hasScript && hasAudioUrl) || (!hasScript && !hasAudioUrl)) {
      throw new Error(
        'Fill in either Script or Audio URL, not both.'
      );
    }

    const requestBody: {
      screen_style: number;
      avatar_id: number;
      avatar_type: number;
      voice_id: string;
      script?: string;
      audio_url?: string;
      aspect_ratio?: number;
      caption?: boolean;
      video_name?: string;
    } = {
      screen_style,
      avatar_id,
      avatar_type,
      voice_id,
    };

    if (script) {
      requestBody.script = script;
    }
    if (audio_url) {
      requestBody.audio_url = audio_url;
    }

    if (aspect_ratio !== undefined) {
      requestBody.aspect_ratio = aspect_ratio;
    }
    if (caption !== undefined) {
      requestBody.caption = caption;
    }
    if (video_name) {
      requestBody.video_name = video_name;
    }

    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://api.jogg.ai/v1/create_video_from_talking_avatar',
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

function avatarStatusSuffix(status: number | undefined): string {
  if (status === 1) return ' (Ready)';
  if (status === 0) return ' (Processing)';
  if (status === 2) return ' (Failed)';
  return '';
}
