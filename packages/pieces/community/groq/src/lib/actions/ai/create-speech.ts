import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { groqAuth } from '../../auth';
import { groqAiProps } from '../../common/ai-props';
import { groqClient } from '../../common/client';
import { groqCreateSpeechOutputSchema } from '../../output-schemas';

export const createSpeechAction = createAction({
  auth: groqAuth,
  name: 'groq_create_speech',
  outputSchema: groqCreateSpeechOutputSchema,
  displayName: 'Create Speech',
  description: 'Turn text into spoken audio.',
  audience: 'ai',
  classification: 'READ',
  aiMetadata: {
    description:
      'Generates spoken audio from up to 200 characters of text with a Groq text-to-speech model and returns it as a WAV file, the only format these models support. English uses "canopylabs/orpheus-v1-english" (voices such as troy, austin, hannah; bracketed directions like [cheerful] change the delivery); Arabic uses "canopylabs/orpheus-arabic-saudi". The model terms must be accepted once in the Groq console.',
    idempotent: false,
  },
  props: {
    modelId: groqAiProps.modelId({
      required: true,
      description: 'Text-to-speech model ID: "canopylabs/orpheus-v1-english" or "canopylabs/orpheus-arabic-saudi".',
    }),
    input: Property.LongText({
      displayName: 'Text',
      description: 'The text to speak, up to 200 characters.',
      required: true,
    }),
    voice: Property.ShortText({
      displayName: 'Voice',
      description: 'Voice name for the model, e.g. "troy", "austin" or "hannah" for English.',
      required: true,
    }),
    responseFormat: Property.StaticDropdown({
      displayName: 'Audio Format',
      description: "The audio is always WAV, the only format Groq's voice models support.",
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'WAV', value: 'wav' },
        ],
      },
    }),
    sampleRate: Property.Number({
      displayName: 'Sample Rate',
      description: "No effect: the audio keeps the voice model's own sample rate.",
      required: false,
    }),
    speed: Property.Number({
      displayName: 'Speed',
      description: "No effect: Groq's voice models always speak at normal speed.",
      required: false,
    }),
  },
  async run({ auth, propsValue, files }) {
    const format = propsValue.responseFormat ?? 'wav';
    const audio = await groqClient.requestBuffer({
      auth,
      method: HttpMethod.POST,
      path: '/audio/speech',
      body: {
        model: propsValue.modelId,
        input: propsValue.input,
        voice: propsValue.voice,
        response_format: format,
      },
    });
    const fileName = `speech.${format}`;
    const file = await files.write({ fileName, data: audio });
    return { file, fileName, format, size: audio.length };
  },
});
