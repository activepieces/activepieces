import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { happyScribeAuth } from '../auth';
import { happyScribeApi } from '../common/client';

export const uploadFileAction = createAction({
  auth: happyScribeAuth,
  name: 'upload_file',
  displayName: 'Upload File',
  description: 'Send an audio or video file to HappyScribe and get the link to transcribe it from',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Uploads one audio or video file to HappyScribe storage and returns Media URL, a short-lived link. Nothing is transcribed yet: pass Media URL to Create Transcription or Create Order right away. Not needed when the media already has a public link (a direct file link, YouTube or Vimeo). Each call uploads the file again.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'File',
      description: 'The audio or video file to transcribe, from an earlier step or a link to one.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const file = propsValue.file;
    if (file.data.length === 0) {
      throw new Error('The file is empty, so there is nothing to upload to HappyScribe.');
    }
    const extension = happyScribeApi.text(file.extension);
    const filename = /\.[A-Za-z0-9]+$/.test(file.filename) || extension === undefined ? file.filename : `${file.filename}.${extension}`;
    const reserved = await happyScribeApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/uploads/new',
      query: { filename },
    });
    const signedUrl = happyScribeApi.text(happyScribeApi.isRecord(reserved) ? happyScribeApi.field({ item: reserved, key: 'signed_url' }) : undefined);
    if (signedUrl === undefined) {
      throw new Error('HappyScribe did not return a place to upload the file to.');
    }
    await happyScribeApi.putBytes({ url: signedUrl, data: file.data });
    return { media_url: signedUrl, filename, size_bytes: file.data.length };
  },
});
