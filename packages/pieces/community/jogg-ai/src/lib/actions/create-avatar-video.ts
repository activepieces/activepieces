import {
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import * as z from 'zod/mini'
import { joggAiAuth } from '../..';
import { joggAiClient } from '../common/client';
import { joggAiDropdowns } from '../common/dropdowns';
import { joggAiOutputSchemas } from '../common/output-schemas';

export const createAvatarVideo = createAction({
  name: 'createAvatarVideo',
  classification: 'WRITE',
  displayName: 'Create Avatar Video',
  description: 'Creates an avatar video using JoggAI API',
  audience: 'human',
  outputSchema: joggAiOutputSchemas.createAvatarVideo,
  aiMetadata: {
    description:
      'Starts generation of a talking-avatar video on JoggAI from a chosen avatar and voice, with the speech sourced either from a typed script OR from an audio URL (exactly one is required, never both). Use to turn a script or voiceover into a narrated avatar video; the call kicks off an async job whose output is polled via Get Generated Video or received through the video-generation triggers. Not idempotent: each call queues and is billed for a new video.',
    idempotent: false,
  },
  auth: joggAiAuth,
  props: {
    screen_style: Property.StaticDropdown({
      displayName: 'Screen Style',
      description: 'Background style',
      required: true,
      options: {
        options: [
          { label: 'With background', value: 1 },
          { label: 'Green screen', value: 2 },
          { label: 'WebM', value: 3 },
        ],
      },
    }),
    avatar_id: Property.Dropdown({
      auth: joggAiAuth,
      displayName: 'Avatar',
      description: 'Select an avatar to use',
      required: true,
      refreshers: ['avatar_type'],
      async options({ auth, avatar_type }) {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Jogg AI account first',
            options: [],
          };
        }

        return joggAiDropdowns.avatars({ apiKey: auth.secret_text, isCustom: String(avatar_type) === '1' });
      },
    }),
    avatar_type: Property.StaticDropdown({
      displayName: 'Avatar Type',
      description: 'Source type of the avatar',
      required: true,
      options: {
        options: [
          { label: 'Jogg avatar', value: 0 },
          { label: 'Your avatar', value: 1 },
        ],
      },
    }),
    voice_id: Property.Dropdown({
      auth: joggAiAuth,
      displayName: 'Voice',
      description: 'Not listed? Use a dynamic value with the voice ID.',
      required: true,
      refreshers: [],
      async options({ auth }) {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Jogg AI account first',
            options: [],
          };
        }

        return joggAiDropdowns.voices({ apiKey: auth.secret_text });
      },
    }),
    script: Property.LongText({
      displayName: 'Script',
      description:
        'Script content for the avatar to speak. Must provide either script or audio_url',
      required: false,
    }),
    audio_url: Property.ShortText({
      displayName: 'Audio URL',
      description: 'URL for audio. Must provide either script or audio_url',
      required: false,
    }),
    aspect_ratio: Property.StaticDropdown({
      displayName: 'Aspect Ratio',
      description: 'Aspect ratio of the output video',
      required: false,
      defaultValue: 0,
      options: {
        options: [
          { label: '9:16 (Portrait)', value: 0 },
          { label: '16:9 (Landscape)', value: 1 },
          { label: '1:1 (Square)', value: 2 },
        ],
      },
    }),
    caption: Property.Checkbox({
      displayName: 'Caption',
      description: 'Enable subtitles',
      required: false,
      defaultValue: true,
    }),
    video_name: Property.ShortText({
      displayName: 'Video Name',
      description: 'Name of the generated video',
      required: false,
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
        'You must provide either a script or audio_url, but not both.'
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
      avatar_id: joggAiClient.toIntegerId({ value: avatar_id, label: 'Avatar' }),
      avatar_type,
      voice_id,
    };

    if (script) {
      requestBody.script = script;
    }
    if (audio_url) {
      requestBody.audio_url = audio_url;
    }

    if (String(aspect_ratio ?? '') !== '') {
      requestBody.aspect_ratio = aspect_ratio;
    }
    if (caption !== undefined) {
      requestBody.caption = caption;
    }
    if (video_name) {
      requestBody.video_name = video_name;
    }

    return joggAiClient.requestEnvelope({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/create_video_from_talking_avatar',
      op: 'create avatar video',
      body: requestBody,
    });
  },
});
