import { createAction, Property } from '@activepieces/pieces-framework';
import { vadooAiAuth } from '../auth';
import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { generateAiCaptionsSchema } from '../schemas';
import { isEmpty } from '@activepieces/pieces-framework';
import { vadooCommon } from '../common';

export const generateAiCaptions = createAction({
  auth: vadooAiAuth,
  name: 'generate_ai_captions',
  classification: 'WRITE',
  displayName: 'Generate AI Captions',
  description: 'Add AI captions to a video from its link.',
  audience: 'both',
  aiMetadata: {
    description:
      'Adds AI-generated captions to an existing video on Vadoo and waits (polls up to ~5 minutes) for processing to finish, returning the completed captioned video URL. Requires the source video URL; optional theme and language control caption styling and language. Each call starts a new captioning job, so it is not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'video',
      display: 'section',
      label: 'Video',
      icon: 'file',
      props: ['wait_notice', 'url', 'language'],
    },
    {
      key: 'captions',
      display: 'section',
      label: 'Captions',
      icon: 'type',
      props: ['theme'],
    },
  ],
  props: {
    wait_notice: vadooCommon.waitNotice({ item: 'video' }),
    url: Property.ShortText({
      displayName: 'Video URL',
      description: 'Public link to a video, up to 600 MB or 10 minutes.',
      placeholder: 'https://example.com/video.mp4',
      required: true,
    }),
    language: vadooCommon.languageDropdown({
      description: 'Language spoken in the video. Empty: English.',
      width: 'full',
    }),
    theme: vadooCommon.themeDropdown({ width: 'full' }),
  },
  async run(context) {
    await propsValidation.validateZod(
      context.propsValue,
      generateAiCaptionsSchema
    );

    const { url, theme, language } = context.propsValue;

    const requestBody: Record<string, unknown> = {
      url: url,
    };

    if (theme) requestBody['theme'] = theme;
    if (language) requestBody['language'] = language;

    const response = await httpClient.sendRequest<{ vid: string | number }>({
      method: HttpMethod.POST,
      url: 'https://viralapi.vadoo.tv/api/add_captions',
      headers: {
        'X-API-KEY': context.auth.secret_text,
        'Content-Type': 'application/json',
      },
      body: requestBody,
    });

    if (isEmpty(response.body) || isEmpty(response.body.vid)) {
      throw new Error('Failed to generate captions.');
    }

    return vadooCommon.waitForResult({
      apiKey: context.auth.secret_text,
      path: 'get_video_url',
      id: response.body.vid,
      label: 'Captioned video',
    });
  },
});
