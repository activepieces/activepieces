import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const reframeVideoAction = createAction({
  auth: reapAuth,
  name: 'reframe_video',
  displayName: 'Reframe Video',
  description: 'Turn a landscape video into a portrait or square one that follows the speaker',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts a Reap reframe project that crops a landscape video to portrait or square while tracking the speaker, from a video link such as YouTube or from an Upload ID, never both. The part to reframe must be 3 seconds to 10 minutes; portrait sources are refused. Returns at once with the project ID: wait for the Project Finished trigger or check Get Project Status. Each call starts a new project and uses credits.',
    idempotent: false,
  },
  props: {
    sourceUrl: reapProps.sourceUrl({ displayName: 'Video Link', description: 'The link of the video, for example a YouTube link.' }),
    uploadId: reapProps.uploadId(),
    orientation: Property.StaticDropdown({
      displayName: 'Shape',
      description: 'Leave empty for portrait.',
      required: false,
      options: {
        options: [
          { label: 'Portrait (9:16)', value: 'portrait' },
          { label: 'Square (1:1)', value: 'square' },
        ],
      },
    }),
    genre: reapProps.genre(),
    exportResolution: reapProps.resolution({ description: 'Leave empty for 1080p. Above 1080p needs the Studio plan.' }),
    selectedStart: reapProps.selectedStart(),
    selectedEnd: reapProps.selectedEnd(),
    disableAutoSplit: Property.Checkbox({
      displayName: 'Keep As One Video',
      description: 'Stop Reap from splitting the result into several segments.',
      required: false,
      advanced: true,
    }),
  },
  async run({ auth, propsValue }) {
    const project = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/create-reframe',
      body: {
        ...reapApi.source({ sourceUrl: propsValue.sourceUrl, uploadId: propsValue.uploadId, linkName: 'Video Link' }),
        orientation: propsValue.orientation ?? undefined,
        genre: propsValue.genre ?? undefined,
        exportResolution: propsValue.exportResolution ?? undefined,
        selectedStart: propsValue.selectedStart ?? undefined,
        selectedEnd: propsValue.selectedEnd ?? undefined,
        disableAutoSplit: propsValue.disableAutoSplit ?? undefined,
      },
    });
    return reapApi.project(project);
  },
});
