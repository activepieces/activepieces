import {
  MarkdownVariant,
  Property,
  createAction,
} from '@activepieces/pieces-framework';
import { deepgramAuth } from '../common/auth';
import { deepgramProps } from '../common/props';
import { deepgramSpeech } from '../common/speech';
import { textToSpeechOutputSchema } from '../output-schemas';

export const textToSpeechAction = createAction({
  auth: deepgramAuth,
  name: 'text_to_speech',
  classification: 'READ',
  displayName: 'Text to Speech',
  description: 'Converts text (up to 2,000 characters) to an audio file.',
  audience: 'human',
  aiMetadata: {
    description:
      'Synthesizes speech from text using a Deepgram Aura voice and saves the result as an audio file in a chosen encoding (mp3 by default). Pick this only for generating spoken audio from text, the inverse of the transcription actions. Each run produces a newly generated, billed audio file, so it is not idempotent. For agents: use Generate Speech.',
    idempotent: false,
  },
  outputSchema: textToSpeechOutputSchema,
  props: {
    text: Property.LongText({
      displayName: 'Text',
      description:
        'Up to 2,000 characters. Split longer text into several steps.',
      required: true,
    }),
    model: deepgramProps.ttsVoice({
      description: 'Empty: aura-asteria-en. Aura-2 voices sound more natural.',
    }),
    encoding: Property.StaticDropdown({
      displayName: 'Output Format',
      description: 'The audio file type to create.',
      required: false,
      defaultValue: 'mp3',
      options: {
        disabled: false,
        options: [
          { label: 'MP3', value: 'mp3' },
          { label: 'Linear PCM 16-bit', value: 'linear16' },
          { label: 'FLAC', value: 'flac' },
          { label: 'μ-law', value: 'mulaw' },
          { label: 'A-law', value: 'alaw' },
          { label: 'Opus', value: 'opus' },
          { label: 'AAC', value: 'aac' },
        ],
      },
    }),
    outputInfo: Property.MarkDown({
      value:
        'Container, Sample Rate and Bit Rate depend on the format. Leave them empty for defaults.',
      variant: MarkdownVariant.INFO,
    }),
    container: Property.StaticDropdown({
      displayName: 'Container',
      description:
        'Only for Linear PCM, μ-law and A-law. Empty: WAV, which adds a file header.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'WAV', value: 'wav' },
          { label: 'Raw Audio', value: 'none' },
        ],
      },
    }),
    sampleRate: Property.Number({
      displayName: 'Sample Rate',
      description:
        'In hertz. linear16 and flac: 8000-48000; mulaw and alaw: 8000 or 16000.',
      required: false,
    }),
    bitRate: Property.Number({
      displayName: 'Bit Rate',
      description:
        'In bits per second. mp3: 32000 or 48000; opus: 4000-650000; aac: 4000-192000.',
      required: false,
    }),
    speed: Property.Number({
      displayName: 'Speed',
      description:
        'From 0.5 to 1.5, where 1 is normal. Not every voice supports it.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'text',
      display: 'section',
      label: 'Text',
      icon: 'text',
      props: ['text'],
    },
    {
      key: 'voice',
      display: 'section',
      label: 'Voice',
      icon: 'user',
      props: ['model', 'speed'],
    },
    {
      key: 'output',
      display: 'section',
      label: 'Output',
      icon: 'file',
      props: ['encoding', 'outputInfo', 'container', 'sampleRate', 'bitRate'],
    },
  ],
  async run(context) {
    const { text, model, encoding, container, sampleRate, bitRate, speed } =
      context.propsValue;
    return deepgramSpeech.synthesize({
      apiKey: context.auth.secret_text,
      text,
      model: model?.trim() || 'aura-asteria-en',
      encoding,
      container,
      sampleRate,
      bitRate,
      speed,
      writeFile: ({ fileName, data }) =>
        context.files.write({ fileName, data }),
    });
  },
});
