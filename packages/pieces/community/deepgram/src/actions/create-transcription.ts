import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { deepgramAudio } from '../common/audio';
import { deepgramAuth } from '../common/auth';
import { deepgramClient } from '../common/client';
import { LANG_OPTIONS } from '../common/constants';
import { deepgramProps } from '../common/props';
import { createTranscriptionCallbackOutputSchema } from '../output-schemas';

export const createTranscriptionCallbackAction = createAction({
  auth: deepgramAuth,
  name: 'create_transcription_callback',
  classification: 'WRITE',
  displayName: 'Create Transcription (Callback)',
  description:
    'Starts a transcription and has Deepgram send the result to a callback URL. To receive it in another flow, use the Catch Webhook URL of the Webhook piece.',
  audience: 'human',
  aiMetadata: {
    description:
      'Submits an audio file to Deepgram for asynchronous speech-to-text: the action returns only a request ID immediately, and the finished transcript is delivered later to the callback URL you provide. Pick this for long audio or when a webhook endpoint will consume the result; it does not return the transcript itself. Each run submits a new billed transcription job, so it is not idempotent. Agents should use deepgram_transcribe_audio.',
    idempotent: false,
  },
  outputSchema: createTranscriptionCallbackOutputSchema,
  props: {
    audioFile: Property.File({
      displayName: 'Audio File',
      description: 'The audio or video file to transcribe.',
      required: false,
    }),
    audioUrl: Property.ShortText({
      displayName: 'Audio URL',
      description:
        'A public link to the audio or video file. Deepgram downloads it.',
      placeholder: 'https://example.com/call.mp3',
      required: false,
    }),
    audioInfo: Property.MarkDown({
      value: 'Give an audio URL or a file, not both.',
      variant: MarkdownVariant.INFO,
    }),
    model: deepgramProps.sttModel({
      description:
        'Empty: nova (Nova-1: English, Spanish, Hindi). Pick nova-3 for other languages.',
    }),
    language: Property.StaticDropdown({
      displayName: 'Language',
      required: false,
      description:
        'Empty: en. The default nova model supports only en, es and hi-Latn.',
      options: {
        disabled: false,
        options: LANG_OPTIONS,
      },
    }),
    callbackInfo: Property.MarkDown({
      value:
        'This step returns a request ID. Deepgram sends the transcript to the callback URL when it is ready.',
      variant: MarkdownVariant.INFO,
    }),
    callbackUrl: Property.ShortText({
      displayName: 'Callback URL',
      description:
        'Must use port 80, 443, 8080 or 8443. user:password@ in the URL is hidden in the output.',
      placeholder: 'https://example.com/deepgram-callback',
      required: true,
    }),
    callbackMethod: Property.StaticDropdown({
      displayName: 'Callback Method',
      description: 'How Deepgram sends the result. Defaults to POST.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'POST', value: 'POST' },
          { label: 'PUT', value: 'PUT' },
        ],
      },
    }),
    smartFormat: Property.Checkbox({
      displayName: 'Smart Format',
      description:
        'Add punctuation, capitals and readable numbers, dates and currency.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
    diarize: Property.Checkbox({
      displayName: 'Identify Speakers',
      description: 'Label who speaks when.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
    paragraphs: Property.Checkbox({
      displayName: 'Paragraphs',
      description: 'Also return the transcript split into paragraphs.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
    utterances: Property.Checkbox({
      displayName: 'Utterances',
      description:
        'Also return the transcript as timed sentences or speaker turns.',
      width: 'half',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'audio',
      display: 'section',
      label: 'Audio',
      icon: 'file',
      props: ['audioUrl', 'audioFile', 'audioInfo'],
    },
    {
      key: 'model',
      display: 'section',
      label: 'Model and Language',
      icon: 'type',
      props: ['model', 'language'],
    },
    {
      key: 'callback',
      display: 'section',
      label: 'Callback',
      icon: 'send',
      props: ['callbackInfo', 'callbackUrl', 'callbackMethod'],
    },
    {
      key: 'formatting',
      display: 'section',
      label: 'Formatting',
      icon: 'text',
      props: ['smartFormat', 'diarize', 'paragraphs', 'utterances'],
    },
  ],
  async run(context) {
    const props = context.propsValue;
    const model = props.model || 'nova';
    const language = props.language || 'en';
    const callbackUrl = deepgramAudio.checkCallbackUrl(props.callbackUrl);
    const callbackMethod = props.callbackMethod ?? undefined;
    if (
      callbackMethod &&
      callbackMethod !== 'POST' &&
      callbackMethod !== 'PUT'
    ) {
      throw new Error('Callback Method must be POST or PUT.');
    }
    const source = deepgramAudio.resolveSource({
      audioUrl: props.audioUrl,
      audioFile: props.audioFile,
      fallbackContentType: 'audio/wav',
    });
    const body = await deepgramAudio.listen({
      apiKey: context.auth.secret_text,
      source,
      query: {
        model,
        callback: callbackUrl,
        callback_method: callbackMethod?.toLowerCase(),
        language,
        smart_format: props.smartFormat === true ? 'true' : undefined,
        diarize_model: props.diarize === true ? 'latest' : undefined,
        paragraphs: props.paragraphs === true ? 'true' : undefined,
        utterances: props.utterances === true ? 'true' : undefined,
      },
      operation: 'start the transcription',
    });
    return {
      requestId: body.request_id ?? body.metadata?.request_id ?? null,
      callbackUrl: deepgramClient.maskUrlCredentials(callbackUrl),
      status: 'submitted',
    };
  },
});
