import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';
import { reapProps } from '../common/props';

export const dubVideoAction = createAction({
  auth: reapAuth,
  name: 'dub_video',
  displayName: 'Dub Video',
  description: 'Replace the voice in a video with an AI voice in another language',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts a Reap dubbing project that speaks an uploaded video of 3 seconds to 10 minutes in another language. It takes only an Upload ID from Upload Video, not a link. Returns at once with the project ID: wait for the Project Finished trigger or check Get Project Status, then read Get Project Clips for the dubbed video. Each call starts a new project and uses AI credits.',
    idempotent: false,
  },
  props: {
    uploadId: Property.ShortText({
      displayName: 'Upload ID',
      description: 'Add an Upload Video step before this one and map its Upload ID here. Dubbing does not take a link.',
      required: true,
    }),
    sourceLanguage: reapProps.dubbingLanguage({
      displayName: 'Spoken Language',
      description: 'The language spoken in the video.',
      key: 'sourceLanguages',
    }),
    targetLanguage: reapProps.dubbingLanguage({
      displayName: 'Dub Into',
      description: 'The language of the new voice.',
      key: 'targetLanguages',
    }),
  },
  async run({ auth, propsValue }) {
    const project = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/create-dubbing',
      body: {
        uploadId: propsValue.uploadId,
        sourceLanguage: reapApi.text(propsValue.sourceLanguage),
        targetLanguage: reapApi.text(propsValue.targetLanguage),
      },
    });
    return reapApi.project(project);
  },
});
