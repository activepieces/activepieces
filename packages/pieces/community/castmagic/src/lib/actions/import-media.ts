import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

export const importMediaAction = createAction({
  auth: castmagicAuth,
  name: 'import_media',
  displayName: 'Import Media from URL',
  description: 'Bring a video or audio link into Castmagic as a new recording',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts importing media from a public link (YouTube, TikTok, Spotify, Google Drive or a direct media file) into a space as a new recording, which Castmagic then transcribes. Returns at once with an Import ID and status "queued"; use Get Import to learn the Recording ID, or the Transcript Completed trigger. Each call starts a new import, so a retry duplicates the recording.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Media URL',
      description: 'A public link to the video or audio: YouTube, TikTok, Spotify, Google Drive, or a direct link to a media file.',
      required: true,
    }),
    spaceId: castmagicProps.space({ description: 'The space that gets the recording. Leave empty for your default space.' }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'A title for the recording. Leave empty to use the title of the source.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const spaceId = castmagicApi.text(propsValue.spaceId);
    const title = castmagicApi.text(propsValue.title);
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/imports',
      body: {
        url: propsValue.url.trim(),
        ...(spaceId === undefined ? {} : { space_id: spaceId }),
        ...(title === undefined ? {} : { title }),
      },
    });
    return castmagicRows.importJob(body);
  },
});
