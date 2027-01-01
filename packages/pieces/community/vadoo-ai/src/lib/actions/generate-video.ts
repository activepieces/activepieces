import { createAction, Property } from '@activepieces/pieces-framework';
import { vadooAiAuth } from '../auth';
import {
  httpClient,
  HttpMethod,
  propsValidation,
} from '@activepieces/pieces-common';
import { generateVideoSchema } from '../schemas';
import { isEmpty } from '@activepieces/pieces-framework';
import { vadooCommon } from '../common';

export const generateVideo = createAction({
  auth: vadooAiAuth,
  name: 'generate_video',
  classification: 'WRITE',
  displayName: 'Generate Video',
  description: 'Create an AI video from a topic, your own script or a blog post.',
  audience: 'both',
  aiMetadata: {
    description:
      'Generates an AI video on Vadoo from a topic or custom script and waits (polls up to ~5 minutes) for it to finish, returning the completed video URL. Supports two content modes: pick a topic from the account list (or set topic to "Custom" and supply a prompt for a custom script), or pass a blog URL for blog-to-video. Optional voice, theme, language, duration, aspect ratio, captions, and background music control the output. Each call starts a new generation job, so it is not idempotent.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'content',
      display: 'section',
      label: 'Content',
      icon: 'text',
      props: ['topic', 'prompt', 'use_ai', 'url'],
    },
    {
      key: 'video',
      display: 'section',
      label: 'Video',
      icon: 'sliders',
      props: [
        'wait_notice',
        'duration',
        'aspect_ratio',
        'style',
        'theme',
        'custom_instruction',
      ],
    },
    {
      key: 'audio',
      display: 'section',
      label: 'Voice and Music',
      icon: 'user',
      props: [
        'include_voiceover',
        'voice',
        'language',
        'bg_music',
        'bg_music_volume',
      ],
    },
  ],
  props: {
    topic: vadooCommon.topicDropdown(),
    prompt: Property.LongText({
      displayName: 'Custom Prompt',
      description: 'Story details. Required when Topic is Custom.',
      placeholder: 'e.g. A lighthouse keeper finds a message in a bottle',
      required: false,
    }),
    use_ai: Property.StaticDropdown({
      displayName: 'Use AI to Modify Script',
      description:
        'With Topic set to Custom, No uses your prompt as the exact script. Script limit: 1,000 characters for 30-60 seconds, more for longer videos.',
      required: false,
      defaultValue: '1',
      options: {
        options: [
          { label: 'Yes', value: '1' },
          { label: 'No', value: '0' },
        ],
      },
    }),
    url: Property.ShortText({
      displayName: 'Blog URL',
      description: 'Turns this article into a video.',
      placeholder: 'https://example.com/blog/my-post',
      required: false,
    }),
    wait_notice: vadooCommon.waitNotice({
      item: 'video',
      extra: 'Longer videos are more likely to pass this limit.',
    }),
    duration: Property.StaticDropdown({
      displayName: 'Duration',
      width: 'half',
      required: false,
      defaultValue: '30-60',
      options: {
        options: [
          { label: '30-60 seconds', value: '30-60' },
          { label: '60-90 seconds', value: '60-90' },
          { label: '90-120 seconds', value: '90-120' },
          { label: '5 minutes', value: '5 min' },
          { label: '10 minutes', value: '10 min' },
        ],
      },
    }),
    aspect_ratio: Property.StaticDropdown({
      displayName: 'Aspect Ratio',
      width: 'half',
      required: false,
      defaultValue: '9:16',
      options: {
        options: [
          { label: '9:16 (Portrait)', value: '9:16' },
          { label: '1:1 (Square)', value: '1:1' },
          { label: '16:9 (Landscape)', value: '16:9' },
        ],
      },
    }),
    style: Property.ShortText({
      displayName: 'Image Style',
      description: 'Look of the images, such as anime, cinematic or photographic.',
      required: false,
      defaultValue: 'None',
    }),
    theme: vadooCommon.themeDropdown({ width: 'full' }),
    custom_instruction: Property.LongText({
      displayName: 'Custom Instructions',
      description: 'Guides the visuals, such as characters and backgrounds.',
      placeholder:
        'e.g. Main character is a red-haired sailor, stormy sea background',
      required: false,
    }),
    include_voiceover: Property.StaticDropdown({
      displayName: 'Include Voiceover',
      required: false,
      defaultValue: '1',
      options: {
        options: [
          { label: 'Yes', value: '1' },
          { label: 'No', value: '0' },
        ],
      },
    }),
    voice: vadooCommon.voiceDropdown({
      displayName: 'Voice',
      description: 'Empty: Onyx.',
      width: 'half',
    }),
    language: vadooCommon.languageDropdown({
      description: 'Empty: English.',
      width: 'half',
    }),
    bg_music: vadooCommon.musicDropdown({ width: 'half' }),
    bg_music_volume: Property.Number({
      displayName: 'Music Volume',
      description: '1 to 100. Empty: 100.',
      width: 'half',
      required: false,
    }),
    size: Property.ShortText({
      displayName: 'Caption Size',
      description: 'Copy the value from the caption settings in Vadoo.',
      advanced: true,
      required: false,
    }),
    ypos: Property.ShortText({
      displayName: 'Caption Position',
      description: 'Copy the value from the caption settings in Vadoo.',
      advanced: true,
      required: false,
    }),
  },
  async run(context) {
    await propsValidation.validateZod(context.propsValue, generateVideoSchema);

    const {
      topic,
      prompt,
      voice,
      theme,
      style,
      language,
      duration,
      aspect_ratio,
      custom_instruction,
      use_ai,
      include_voiceover,
      size,
      ypos,
      url,
      bg_music,
      bg_music_volume,
    } = context.propsValue;

    if (topic === 'Custom' && !prompt) {
      throw new Error(
        "Custom prompt is required when topic is set to 'Custom'"
      );
    }

    const requestBody: Record<string, unknown> = {};

    if (topic) requestBody['topic'] = topic;
    if (prompt) requestBody['prompt'] = prompt;
    if (voice) requestBody['voice'] = voice;
    if (theme) requestBody['theme'] = theme;
    if (style) requestBody['style'] = style;
    if (language) requestBody['language'] = language;
    if (duration) requestBody['duration'] = duration;
    if (aspect_ratio) requestBody['aspect_ratio'] = aspect_ratio;
    if (custom_instruction) {
      requestBody['custom_instruction'] = custom_instruction;
      requestBody['custom_instructions'] = custom_instruction;
    }
    if (use_ai) requestBody['use_ai'] = use_ai;
    if (include_voiceover) requestBody['include_voiceover'] = include_voiceover;
    if (size) requestBody['size'] = size;
    if (ypos) requestBody['ypos'] = ypos;
    if (url) requestBody['url'] = url;
    if (bg_music) requestBody['bg_music'] = bg_music;
    if (bg_music_volume)
      requestBody['bg_music_volume'] = bg_music_volume.toString();

    const response = await httpClient.sendRequest<{ vid: string | number }>({
      method: HttpMethod.POST,
      url: 'https://viralapi.vadoo.tv/api/generate_video',
      headers: {
        'X-API-KEY': context.auth.secret_text,
        'Content-Type': 'application/json',
      },
      body: requestBody,
    });

    if (isEmpty(response.body) || isEmpty(response.body.vid)) {
      throw new Error('Failed to generate video.');
    }

    return vadooCommon.waitForResult({
      apiKey: context.auth.secret_text,
      path: 'get_video_url',
      id: response.body.vid,
      label: 'Video',
    });
  },
});
