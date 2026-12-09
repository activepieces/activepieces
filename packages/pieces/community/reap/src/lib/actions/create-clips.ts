import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const createClipsAction = createAction({
  auth: reapAuth,
  name: 'create_clips',
  displayName: 'Create Clips',
  description: 'Turn a long video into short clips, picked by AI',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts a Reap clipping project that cuts a long video (1 minute to 3 hours) into short clips, from a YouTube link or from an Upload ID, never both. Returns at once with the project ID while Reap works for several minutes: wait for the Project Finished trigger or check Get Project Status, then read Get Project Clips. Each call starts a new project and uses credits, so do not retry blindly.',
    idempotent: false,
  },
  props: {
    sourceUrl: reapProps.sourceUrl({ displayName: 'YouTube Link', description: 'The link of the YouTube video to cut into clips.' }),
    uploadId: reapProps.uploadId(),
    exportOrientation: Property.StaticDropdown({
      displayName: 'Shape',
      description: 'Portrait and square crop the video around the speaker. Leave empty for landscape, which keeps the original framing.',
      required: false,
      options: {
        options: [
          { label: 'Portrait (9:16), for TikTok, Reels and Shorts', value: 'portrait' },
          { label: 'Square (1:1)', value: 'square' },
          { label: 'Landscape (16:9)', value: 'landscape' },
        ],
      },
    }),
    exportResolution: reapProps.resolution({ description: 'Leave empty for 1080p. Above 1080p needs the Studio plan.' }),
    captionsPreset: reapProps.captionsPreset({ description: 'The look of the captions on the clips. Leave empty for clips without captions.' }),
    genre: reapProps.genre(),
    clipDurations: Property.StaticMultiSelectDropdown({
      displayName: 'Clip Lengths',
      description: 'How long the clips may be. Leave empty and Reap chooses.',
      required: false,
      options: {
        options: [
          { label: 'Under 30 seconds', value: '0-30' },
          { label: '30 to 60 seconds', value: '30-60' },
          { label: '60 to 90 seconds', value: '60-90' },
          { label: '90 seconds to 3 minutes', value: '90-180' },
          { label: '3 to 5 minutes', value: '180-300' },
        ],
      },
    }),
    topics: Property.Array({
      displayName: 'Topics',
      description: 'Subjects Reap should look for, for example "pricing" or "customer stories". Leave empty and Reap picks the most engaging moments.',
      required: false,
    }),
    prompt: Property.LongText({
      displayName: 'Instructions',
      description:
        'Tell Reap in your own words which clips you want, for example "5 clips under 30 seconds with the funniest moments, skip the intro". Up to 1000 characters.',
      required: false,
    }),
    language: reapProps.language(),
    translationLanguage: reapProps.translationLanguage({ description: 'Translate the captions into this language. Leave empty to keep the spoken language.' }),
    enableEmojis: Property.Checkbox({ displayName: 'Add Emojis', description: 'Add emojis to the captions.', required: false, advanced: true }),
    enableHighlights: Property.Checkbox({
      displayName: 'Highlight Keywords',
      description: 'Highlight the important words in the captions.',
      required: false,
      advanced: true,
    }),
    selectedStart: reapProps.selectedStart(),
    selectedEnd: reapProps.selectedEnd(),
  },
  async run({ auth, propsValue }) {
    const video = reapApi.source({ sourceUrl: propsValue.sourceUrl, uploadId: propsValue.uploadId, linkName: 'YouTube Link' });
    const prompt = reapApi.text(propsValue.prompt);
    if (prompt !== undefined && prompt.length > MAX_PROMPT_LENGTH) {
      throw new Error(`Instructions is ${prompt.length} characters long, and Reap accepts at most ${MAX_PROMPT_LENGTH}. Shorten it.`);
    }
    const clipDurations = reapApi.strings(propsValue.clipDurations).map((range) => range.split('-').map(Number));
    const topics = reapApi.strings(propsValue.topics);
    const project = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/create-clips',
      body: {
        ...video,
        exportOrientation: propsValue.exportOrientation ?? undefined,
        exportResolution: propsValue.exportResolution ?? undefined,
        captionsPreset: reapApi.text(propsValue.captionsPreset) ?? null,
        genre: propsValue.genre ?? undefined,
        clipDurations: clipDurations.length > 0 ? clipDurations : undefined,
        topics: topics.length > 0 ? topics : undefined,
        prompt,
        language: reapApi.text(propsValue.language),
        translationLanguage: reapApi.text(propsValue.translationLanguage),
        enableEmojis: propsValue.enableEmojis ?? undefined,
        enableHighlights: propsValue.enableHighlights ?? undefined,
        selectedStart: propsValue.selectedStart ?? undefined,
        selectedEnd: propsValue.selectedEnd ?? undefined,
      },
    });
    return reapApi.project(project);
  },
});

const MAX_PROMPT_LENGTH = 1000;
