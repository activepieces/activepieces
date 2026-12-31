import { createAction, Property } from '@activepieces/pieces-framework';
import { vadooAiAuth } from '../auth';
import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { generatePodcastSchema } from '../schemas';
import { isEmpty } from '@activepieces/pieces-framework';
import { vadooCommon } from '../common';

export const generatePodcast = createAction({
  auth: vadooAiAuth,
  name: 'generate_podcast',
  classification: 'WRITE',
  displayName: 'Generate Podcast',
  description: 'Create a two-speaker podcast video from a link or your own text.',
  audience: 'both',
  aiMetadata: {
    description:
      'Generates a two-speaker podcast-style video on Vadoo from source content and waits (polls up to ~5 minutes) for it to finish, returning the completed video URL. The content source is selectable: either a website/PDF URL or custom text, and the matching field is required for the chosen source. Requires host and guest names; optional voices, theme, language, duration, and tone shape the output. Each call starts a new generation job, so it is not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'file',
      props: ['content_source', 'url', 'text'],
    },
    {
      key: 'speakers',
      display: 'section',
      label: 'Speakers',
      icon: 'users',
      props: ['name1', 'voice1', 'name2', 'voice2'],
    },
    {
      key: 'podcast',
      display: 'section',
      label: 'Podcast',
      icon: 'sliders',
      props: ['wait_notice', 'duration', 'language', 'tone', 'theme'],
    },
  ],
  props: {
    content_source: Property.StaticDropdown({
      displayName: 'Content Source',
      required: true,
      display: 'cards',
      options: {
        options: [
          {
            label: 'Web or PDF',
            value: 'url',
            description: 'From a link',
            icon: 'file',
          },
          {
            label: 'Custom Text',
            value: 'text',
            description: 'Paste it in',
            icon: 'text',
          },
        ],
      },
    }),
    url: Property.ShortText({
      displayName: 'Web or PDF URL',
      description: 'Required when Content Source is Web or PDF.',
      placeholder: 'https://example.com/article',
      required: false,
    }),
    text: Property.LongText({
      displayName: 'Custom Text',
      description: 'Required when Content Source is Custom Text.',
      placeholder: 'Paste an article, notes or a transcript',
      required: false,
    }),
    name1: Property.ShortText({
      displayName: 'Host Name',
      placeholder: 'e.g. Maya',
      width: 'half',
      required: true,
    }),
    voice1: vadooCommon.voiceDropdown({
      displayName: 'Host Voice',
      description: 'Empty: Onyx.',
      width: 'half',
    }),
    name2: Property.ShortText({
      displayName: 'Guest Name',
      placeholder: 'e.g. Sam',
      width: 'half',
      required: true,
    }),
    voice2: vadooCommon.voiceDropdown({
      displayName: 'Guest Voice',
      description: 'Empty: Alloy.',
      width: 'half',
    }),
    wait_notice: vadooCommon.waitNotice({ item: 'podcast' }),
    duration: Property.StaticDropdown({
      displayName: 'Duration',
      description: 'Longer podcasts use more Vadoo credits.',
      width: 'half',
      required: false,
      defaultValue: '1-2',
      options: {
        options: [
          { label: '1-2 minutes', value: '1-2' },
          { label: '3-5 minutes', value: '3-5' },
        ],
      },
    }),
    language: vadooCommon.languageDropdown({
      description: 'Empty: English.',
      width: 'half',
    }),
    tone: Property.ShortText({
      displayName: 'Tone',
      description: 'Such as Friendly, Professional or Funny.',
      width: 'half',
      required: false,
      defaultValue: 'Friendly',
    }),
    theme: vadooCommon.themeDropdown({ width: 'half' }),
  },
  async run(context) {
    await propsValidation.validateZod(
      context.propsValue,
      generatePodcastSchema
    );

    const {
      content_source,
      url,
      text,
      name1,
      voice1,
      name2,
      voice2,
      theme,
      language,
      duration,
      tone,
    } = context.propsValue;

    if (content_source === 'url' && !url) {
      throw new Error(
        'Web or PDF URL is required when Content Source is Web or PDF.'
      );
    }
    if (content_source === 'text' && !text) {
      throw new Error(
        'Custom Text is required when Content Source is Custom Text.'
      );
    }

    const requestBody: Record<string, unknown> = {
      name1: name1,
      name2: name2,
    };

    if (url && content_source === 'url') requestBody['url'] = url;
    if (text && content_source === 'text') requestBody['text'] = text;
    if (voice1) requestBody['voice1'] = voice1;
    if (voice2) requestBody['voice2'] = voice2;
    if (theme) requestBody['theme'] = theme;
    if (language) requestBody['language'] = language;
    if (duration) requestBody['duration'] = duration;
    if (tone) requestBody['tone'] = tone;

    const response = await httpClient.sendRequest<{ vid: string | number }>({
      method: HttpMethod.POST,
      url: 'https://viralapi.vadoo.tv/api/generate_podcast',
      headers: {
        'X-API-KEY': context.auth.secret_text,
        'Content-Type': 'application/json',
      },
      body: requestBody,
    });

    if (isEmpty(response.body) || isEmpty(response.body.vid)) {
      throw new Error('Failed to generate podcast.');
    }

    return vadooCommon.waitForResult({
      apiKey: context.auth.secret_text,
      path: 'get_video_url',
      id: response.body.vid,
      label: 'Podcast',
    });
  },
});
