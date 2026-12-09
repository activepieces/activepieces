import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';

export const searchAction = createAction({
  auth: castmagicAuth,
  name: 'search',
  displayName: 'Search',
  description: 'Search for words across transcripts, recording titles and generated content',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Full-text search across transcripts, recording titles and generated content, returning one row per match with its kind, recording, speaker, position and a snippet. Use it to find which recordings mention something; to answer a question from known recordings use Ask About Recordings. Safe to repeat.',
    idempotent: true,
  },
  props: {
    query: Property.ShortText({ displayName: 'Search For', description: 'The words to search for.', required: true }),
    category: Property.StaticDropdown({
      displayName: 'Search In',
      description: 'Where to look.',
      required: false,
      defaultValue: 'all',
      options: {
        options: [
          { label: 'Everything', value: 'all' },
          { label: 'Transcripts', value: 'transcripts' },
          { label: 'Recording titles', value: 'recordings' },
          { label: 'Generated content', value: 'content' },
        ],
      },
    }),
    spaceId: castmagicProps.space({ description: 'Leave empty to search every space you belong to.' }),
    limit: Property.Number({
      displayName: 'Maximum Results',
      description: 'How many matches to return for each of transcripts, recordings and content. 5 when empty, 25 at most.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/search',
      query: {
        query: propsValue.query,
        category: castmagicApi.text(propsValue.category),
        space_id: castmagicApi.text(propsValue.spaceId),
        limit: typeof propsValue.limit === 'number' ? String(Math.min(Math.max(Math.floor(propsValue.limit), 1), MAX_LIMIT)) : undefined,
      },
    });
    return castmagicApi.records(castmagicApi.isRecord(body) ? body['results'] : undefined).map((result) => ({
      kind: result['kind'] ?? null,
      recording_id: result['recording_id'] ?? null,
      recording_title: result['recording_title'] ?? null,
      space: result['space'] ?? null,
      speaker: result['speaker'] ?? null,
      start_ms: result['start_ms'] ?? null,
      output_type: result['output_type'] ?? null,
      snippet: result['snippet'] ?? null,
    }));
  },
});

const MAX_LIMIT = 25;
