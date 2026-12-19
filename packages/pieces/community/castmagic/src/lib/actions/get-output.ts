import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicRows } from '../common/rows';

export const getOutputAction = createAction({
  auth: castmagicAuth,
  name: 'get_output',
  displayName: 'Get Output',
  description: 'Get one piece of generated content by its ID, with its status and text',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one generated output by ID: its status (queued, retrying, completed, failed or canceled) and, once completed, its text. Use after Run Prompt on Recording when it did not wait, or with the Output ID of the Output Completed trigger. Needs the Team plan or higher. Safe to repeat.',
    idempotent: true,
  },
  props: {
    outputId: Property.ShortText({
      displayName: 'Output ID',
      description: 'Map the Output ID from a Run Prompt on Recording step or from the Output Completed trigger.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/outputs/${encodeURIComponent(propsValue.outputId.trim())}`,
    });
    return castmagicRows.output({ value: castmagicRows.unwrap({ body, key: 'output' }) });
  },
});
