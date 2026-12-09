import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { reapAuth } from '../auth';
import { reapApi } from '../common/client';

export const uploadVideoAction = createAction({
  auth: reapAuth,
  name: 'upload_video',
  displayName: 'Upload Video',
  description: 'Send a video file to Reap, to use in a Create Clips, Add Captions, Reframe, Dub or Transcribe step',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Uploads one .mp4 or .mov video file to Reap and returns its Upload ID, which Create Clips, Add Captions, Reframe Video, Dub Video and Transcribe Video take as their video. Use it for a file; a YouTube link needs no upload. Each call stores a new copy, so a retry duplicates the upload.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'Video File',
      description: 'An .mp4 or .mov video, or a link to one. For a very large video, give Reap a link in the next step instead of uploading it here.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const filename = propsValue.file.filename;
    const contentType = CONTENT_TYPES[filename.slice(filename.lastIndexOf('.')).toLowerCase()];
    if (contentType === undefined) {
      throw new Error(`Reap accepts only .mp4 and .mov videos, and "${filename}" is neither.`);
    }
    const upload = await reapApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/get-upload-url',
      body: { filename },
    });
    const uploadUrl = reapApi.text(upload['uploadUrl']);
    if (uploadUrl === undefined) {
      throw new Error('Reap did not return a link to upload the video to.');
    }
    await reapApi.putFile({ uploadUrl, data: propsValue.file.data, contentType });
    const { id, ...rest } = reapApi.row({ value: upload, fields: ['id', 'fileName', 'fileType', 'status', 'createdAt'] });
    return { upload_id: id, ...rest };
  },
});

const CONTENT_TYPES: Record<string, string | undefined> = { '.mp4': 'video/mp4', '.mov': 'video/quicktime' };
