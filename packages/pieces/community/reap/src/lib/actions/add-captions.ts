import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const addCaptionsAction = createAction({
  auth: reapAuth,
  name: 'add_captions',
  displayName: 'Add Captions',
  description: 'Burn styled captions into a short video',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts a Reap captions project that adds styled captions to one video of 3 seconds to 15 minutes, from a direct video link or from an Upload ID, never both. Returns at once with the project ID while Reap works: wait for the Project Finished trigger or check Get Project Status, then read Get Project Clips for the captioned file. Each call starts a new project and uses credits.',
    idempotent: false,
  },
  props: {
    sourceUrl: reapProps.sourceUrl({ displayName: 'Video Link', description: 'A direct link to the video file.' }),
    uploadId: reapProps.uploadId(),
    captionsPreset: reapProps.captionsPreset({ description: "The look of the captions. Leave empty for Reap's default style." }),
    language: reapProps.language(),
    enableEmojis: Property.Checkbox({ displayName: 'Add Emojis', description: 'Add fitting emojis to the captions.', required: false }),
    enableHighlights: Property.Checkbox({ displayName: 'Highlight Keywords', description: 'Highlight the important words in the captions.', required: false }),
    resolution: reapProps.resolution({ description: 'Only used with a Video Link. Leave empty for 1080p.' }),
    translationLanguage: reapProps.translationLanguage({ description: 'Translate the captions into this language. Leave empty to keep the spoken language.' }),
    transcriptionScript: reapProps.transcriptionScript(),
    selectedStart: reapProps.selectedStart(),
    selectedEnd: reapProps.selectedEnd(),
  },
  async run({ auth, propsValue }) {
    const project = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/create-captions',
      body: {
        ...reapApi.source({ sourceUrl: propsValue.sourceUrl, uploadId: propsValue.uploadId, linkName: 'Video Link' }),
        captionsPreset: reapApi.text(propsValue.captionsPreset),
        language: reapApi.text(propsValue.language),
        translationLanguage: reapApi.text(propsValue.translationLanguage),
        transcriptionScript: propsValue.transcriptionScript ?? undefined,
        enableEmojis: propsValue.enableEmojis ?? undefined,
        enableHighlights: propsValue.enableHighlights ?? undefined,
        resolution: propsValue.resolution ?? undefined,
        selectedStart: propsValue.selectedStart ?? undefined,
        selectedEnd: propsValue.selectedEnd ?? undefined,
      },
    });
    return reapApi.project(project);
  },
});
