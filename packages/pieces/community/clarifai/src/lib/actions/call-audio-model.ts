import { clarifaiAuth } from '../auth';
import { Property, createAction } from '@activepieces/pieces-framework';
import {
  CommonClarifaiProps,
  callClarifaiModel,
  cleanMultiOutputResponse,
  fileToInput,
} from '../common';

export const audioToTextModelPredictAction = createAction({
  auth: clarifaiAuth,
  name: 'audio_text_model',
  classification: 'READ',
  description: 'Transcribe an audio file with a Clarifai model.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs an audio file through a Clarifai audio-to-text model and returns the transcribed text. Use to transcribe speech or audio; supply the model URL and the file as a URL or base64 bytes. Read-only inference, safe to repeat.',
    idempotent: true,
  },
  displayName: 'Audio to Text',
  props: {
    modelUrl: CommonClarifaiProps.modelUrl,
    file: Property.File({
      description: 'The audio to transcribe, as a URL or file.',
      displayName: 'Audio',
      placeholder: 'https://example.com/recording.mp3',
      required: true,
    }),
  },
  async run(ctx) {
    const { auth } = ctx;
    const { modelUrl, file } = ctx.propsValue;

    const input = fileToInput(file);

    const outputs = await callClarifaiModel({
      auth: auth.secret_text,
      modelUrl,
      input,
    });
    return cleanMultiOutputResponse(outputs);
  },
});
