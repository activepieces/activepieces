import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

export const uploadRecordingAction = createAction({
  auth: castmagicAuth,
  name: 'upload_recording',
  displayName: 'Upload Recording',
  description: 'Upload an audio or video file to Castmagic as a new recording, and start its transcript',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Uploads one audio or video file (aac, m4a, mp3, mp4, mpeg or wav) to a space as a new recording and starts its transcription. Returns the recording with Transcript Status "queued"; the Transcript Completed trigger fires when it is ready. For a YouTube, TikTok, Spotify or Drive link use Import Media from URL instead. Each call creates a new recording, so a retry duplicates it. Fails when the plan has reached its storage limit.',
    idempotent: false,
  },
  props: {
    file: Property.File({
      displayName: 'File',
      description: 'The audio or video file, or a link to one. Supported formats: aac, m4a, mp3, mp4, mpeg and wav.',
      required: true,
    }),
    spaceId: castmagicProps.space({ description: 'The space that gets the recording. Leave empty for your default space.' }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'A title for the recording. Leave empty to use the file name.',
      required: false,
    }),
    language: castmagicProps.language({
      description: 'The language spoken in the recording. Leave empty to let Castmagic decide.',
    }),
    speakersExpected: Property.Number({
      displayName: 'Expected Speakers',
      description: 'How many people speak in the recording. A hint that helps Castmagic tell the voices apart.',
      advanced: true,
      required: false,
    }),
    contextPrompt: Property.LongText({
      displayName: 'Context',
      description: 'A few words about the recording, such as the show, the guests and unusual names, to guide the transcript and the generated content.',
      advanced: true,
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const apiKey = auth.secret_text;
    const file = propsValue.file;
    const extension = (/\.([A-Za-z0-9]+)$/.exec(file.filename)?.[1] ?? file.extension ?? '').toLowerCase();
    const contentType = CONTENT_TYPES[extension];
    if (contentType === undefined) {
      throw new Error(
        `Castmagic cannot take ${extension === '' ? 'a file without an extension' : `a .${extension} file`}. Supported formats: aac, m4a, mp3, mp4, mpeg and wav. Convert the file first, or use Import Media from URL for a link.`
      );
    }
    if (file.data.length === 0) {
      throw new Error('The file is empty, so there is nothing to upload to Castmagic.');
    }
    const spaceId = castmagicApi.text(propsValue.spaceId);
    const title = castmagicApi.text(propsValue.title);
    const language = castmagicApi.text(propsValue.language);
    const contextPrompt = castmagicApi.text(propsValue.contextPrompt);
    const shared = { ...(spaceId === undefined ? {} : { space_id: spaceId }), ...(title === undefined ? {} : { title }) };
    const reserved = await castmagicApi.call({
      apiKey,
      method: HttpMethod.POST,
      path: '/uploads',
      body: { filename: file.filename, content_type: contentType, content_size: file.data.length, ...shared },
    });
    const upload = castmagicApi.isRecord(reserved) ? reserved : {};
    const objectId = castmagicApi.text(upload['object_id']);
    const uploadUrl = castmagicApi.text(upload['upload_url']);
    if (objectId === undefined || uploadUrl === undefined) {
      throw new Error('Castmagic did not return a place to upload the file to.');
    }
    await castmagicApi.putBytes({ url: uploadUrl, contentType, data: file.data });
    const created = await castmagicApi
      .call({
        apiKey,
        method: HttpMethod.POST,
        path: '/recordings',
        body: {
          object_id: objectId,
          ...shared,
          ...(language === undefined ? {} : { language }),
          ...(typeof propsValue.speakersExpected === 'number' ? { speakers_expected: Math.floor(propsValue.speakersExpected) } : {}),
          ...(contextPrompt === undefined ? {} : { context_prompt: contextPrompt }),
        },
      })
      .catch((error: unknown) => {
        throw new Error(
          `The file was uploaded, but Castmagic did not make a recording from it. ${error instanceof Error ? error.message : ''}`.trim()
        );
      });
    return castmagicRows.recording(castmagicRows.unwrap({ body: created, key: 'recording' }));
  },
});

const CONTENT_TYPES: Record<string, string | undefined> = {
  aac: 'audio/aac',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  mpeg: 'video/mpeg',
  mpg: 'video/mpeg',
  wav: 'audio/wav',
};
