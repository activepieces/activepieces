import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';

export const transcribeUrlAction = createAction({
  auth: castmagicAuth,
  name: 'transcribe_url',
  displayName: 'Transcribe URL',
  description: 'Transcribe a media file from a link, without saving it as a recording',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Starts transcribing a media file at a public URL without creating a recording in any space. Returns at once with a Transcription ID and status "queued"; transcription usually takes up to 15 minutes, then Get URL Transcription returns the text. To keep the media in Castmagic and generate content from it, use Import Media from URL instead. Each call starts a new transcription.',
    idempotent: false,
  },
  props: {
    url: Property.ShortText({
      displayName: 'Media URL',
      description: 'A public link to the audio or video file to transcribe.',
      required: true,
    }),
    languageCode: castmagicProps.language({
      description: 'The language spoken. Leave empty to detect it; only choose one when you are sure, a wrong choice gives a poor transcript.',
    }),
    boostedWords: Property.Array({
      displayName: 'Boosted Words',
      description: 'Names and unusual words to listen for, so they are spelled right.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const languageCode = castmagicApi.text(propsValue.languageCode);
    const boostedWords = castmagicApi.strings(propsValue.boostedWords);
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/transcripts',
      body: {
        url: propsValue.url.trim(),
        ...(languageCode === undefined ? {} : { language_code: languageCode }),
        ...(boostedWords.length === 0 ? {} : { boosted_words: boostedWords }),
      },
    });
    const transcript = castmagicApi.isRecord(body) ? body : {};
    return { id: transcript['id'] ?? null, status: transcript['status'] ?? null };
  },
});
