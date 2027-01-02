import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

export const listOutputsAction = createAction({
  auth: castmagicAuth,
  name: 'list_outputs',
  displayName: 'List Outputs',
  description: 'Get the AI-written content of a recording, such as its overview, titles or your prompt results',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the content Castmagic generated for one recording, one row per output with its type, status and markdown text, optionally only outputs of one type. To generate something new use Run Prompt on Recording. Safe to repeat.',
    idempotent: true,
  },
  props: {
    spaceId: castmagicProps.space({ description: 'Only narrows the Recording list below. Leave empty to list recordings of every space.' }),
    recordingId: castmagicProps.recording({ description: 'The recording whose outputs to list.' }),
    type: Property.ShortText({
      displayName: 'Output Type',
      description:
        'Only return outputs of this type, for example episode_overview. Leave empty for all. Run the step once without it to see the Type of each output.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/recordings/${encodeURIComponent(String(propsValue.recordingId).trim())}/outputs`,
      query: { type: castmagicApi.text(propsValue.type) },
    });
    const result = castmagicApi.isRecord(body) ? body : {};
    return castmagicApi.records(result['outputs']).map((value) => ({
      ...castmagicRows.output({ value, recordingId: result['recording_id'] }),
      recording_title: result['recording_title'] ?? null,
    }));
  },
});
