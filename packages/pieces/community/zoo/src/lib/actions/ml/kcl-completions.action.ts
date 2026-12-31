import { createAction, Property } from '@activepieces/pieces-framework';
import { zooAuth } from '../../auth'
import { httpClient, HttpMethod } from '@activepieces/pieces-common';

export const kclCompletionsAction = createAction({
  name: 'kcl_completions',
  classification: 'READ',
  displayName: 'KCL Code Completions',
  description: 'Get code completions for KCL (KittyCAD Language)',
  audience: 'both',
  aiMetadata: { description: 'Generate KCL (Zoo KittyCAD Language) code completions from a prompt using Zoo\'s ML model. Pick when authoring or extending KCL scripts for CAD geometry. Output varies between calls (non-deterministic) and is tunable via temperature, max tokens, and stop sequences.', idempotent: false },
  auth: zooAuth,
  // category: 'Machine Learning (ML)',
  propertyGroups: [
    { key: 'completion', display: 'section', label: 'Completion', icon: 'code', props: ['prompt', 'stop'] },
  ],
  props: {
    prompt: Property.LongText({
      displayName: 'Prompt',
      required: true,
      description: 'KCL code to continue.',
    }),
    temperature: Property.Number({
      displayName: 'Temperature',
      advanced: true,
      required: false,
      description: '0 gives steady results, 1 gives varied ones.',
    }),
    maxTokens: Property.Number({
      displayName: 'Max Tokens',
      advanced: true,
      required: false,
      description: 'Longest completion to generate, in tokens.',
    }),
    stop: Property.Array({
      displayName: 'Stop Sequences',
      required: false,
      description: 'Up to 4 texts that end the completion when they appear.',
    }),
  },
  async run({ auth, propsValue }) {
    const response = await httpClient.sendRequest({
      method: HttpMethod.POST,
      url: 'https://api.zoo.dev/ml/kcl/completions',
      headers: {
        Authorization: `Bearer ${auth.secret_text}`,
      },
      body: {
        prompt: propsValue.prompt,
        temperature: propsValue.temperature,
        max_tokens: propsValue.maxTokens,
        stop: propsValue.stop,
      },
    });
    return response.body;
  },
});
