import { propsValidation } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { runwareAuth, runwareCommon } from '../common';

export const generateVideoFromText = createAction({
  auth: runwareAuth,
  name: 'generateVideoFromText',
  classification: 'READ',
  displayName: 'Generate Video from Text',
  description: 'Create video clips from a text prompt.',
  audience: 'both',
  aiMetadata: { description: 'Generates one or more videos from a text prompt using Runware (text-to-video). Choose this for producing video clips rather than still images; requires a positive prompt and a model AIR identifier, with optional duration, fps, and output format (MP4, WEBM, or MOV). Not idempotent: each call runs a fresh generation and output varies between runs.', idempotent: false },
  propertyGroups: [
    { key: 'prompt', display: 'section', label: 'What to Create', icon: 'text', props: ['positivePrompt', 'negativePrompt'] },
    { key: 'length', display: 'section', label: 'Model and Length', icon: 'sliders', props: ['model', 'duration', 'fps'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'file', props: ['outputFormat', 'outputQuality', 'numberResults'] },
  ],
  props: runwareCommon.generateVideoFromTextProperties,
  async run({ auth: apiKey, propsValue }) {
    await propsValidation.validateZod(
      propsValue,
      runwareCommon.generateVideoFromTextSchema
    );
    const { outputFormat, ...restProps } = propsValue;
    return await runwareCommon.generateVideoFromText({
      apiKey,
      ...restProps,
      ...(outputFormat
        ? { outputFormat: outputFormat as 'MP4' | 'WEBM' | 'MOV' }
        : {}),
    });
  },
});
