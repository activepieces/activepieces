import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicProps } from '../common/props';
import { castmagicRows } from '../common/rows';

export const findRecordingsAction = createAction({
  auth: castmagicAuth,
  name: 'find_recordings',
  displayName: 'Find Recordings',
  description: 'List recordings, newest first, optionally by space or by words in the title',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists recordings newest first, optionally only those of one space or whose title matches the search text, up to Maximum Results (1,000 at most). Matches titles only; to search inside transcripts and generated content use Search. Safe to repeat.',
    idempotent: true,
  },
  props: {
    spaceId: castmagicProps.space({ description: 'Leave empty for the recordings of every space you belong to.' }),
    query: Property.ShortText({
      displayName: 'Title Contains',
      description: 'Words to look for in recording titles. Leave empty for every recording.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Maximum Results',
      description: 'How many recordings to return at most, up to 1,000.',
      required: false,
      defaultValue: 25,
    }),
  },
  async run({ auth, propsValue }) {
    const limit = Math.min(Math.max(Math.floor(propsValue.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const rows: Record<string, unknown>[] = [];
    let cursor: string | undefined = undefined;
    do {
      const body: unknown = await castmagicApi.call({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: '/recordings',
        query: {
          space_id: castmagicApi.text(propsValue.spaceId),
          query: castmagicApi.text(propsValue.query),
          limit: String(Math.min(limit - rows.length, PAGE_SIZE)),
          cursor,
        },
      });
      const page = castmagicApi.isRecord(body) ? body : {};
      rows.push(...castmagicApi.records(page['recordings']).map(castmagicRows.recording));
      cursor = castmagicApi.text(page['next_cursor']);
    } while (cursor !== undefined && rows.length < limit);
    return rows.slice(0, limit);
  },
});

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 1000;
const PAGE_SIZE = 100;
