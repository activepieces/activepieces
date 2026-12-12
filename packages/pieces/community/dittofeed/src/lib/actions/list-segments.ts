import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient, MAX_LIST_ITEMS } from '../common/client';

function toSegment({ item }: { item: unknown }) {
  const read = (key: string): unknown => (item && typeof item === 'object' ? Reflect.get(item, key) : undefined);
  const definition = read('definition');
  const node = definition && typeof definition === 'object' ? Reflect.get(definition, 'entryNode') : undefined;
  const nodeType: unknown = node && typeof node === 'object' ? Reflect.get(node, 'type') : undefined;
  return {
    id: read('id') ?? null,
    name: read('name') ?? null,
    type: typeof nodeType === 'string' ? nodeType : null,
    status: read('status') ?? null,
    definitionUpdatedAt: read('definitionUpdatedAt') ?? null,
    updatedAt: read('updatedAt') ?? null,
  };
}

export const listSegmentsAction = createAction({
  name: 'list_segments',
  auth: dittofeedAuth,
  displayName: 'List Segments',
  description: 'List the segments in your Dittofeed workspace. Needs an Admin API Key.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: { description: 'Lists the segments in the Dittofeed workspace with their id, name, entry node type (e.g. Manual for manual segments), status and update times. Use to find a segment id before adding users to a manual segment. Read-only and idempotent. Requires the Admin API Key on the connection. Returns at most 500 segments.', idempotent: true },
  props: {},
  outputSchema: {
    fields: [
      {
        key: 'segments',
        label: 'Segments',
        listItems: [
          { key: 'id', label: 'Segment ID' },
          { key: 'name', label: 'Name' },
          { key: 'type', label: 'Entry Node Type' },
          { key: 'status', label: 'Status' },
          { key: 'definitionUpdatedAt', label: 'Definition Updated At', format: 'number' },
          { key: 'updatedAt', label: 'Updated At', format: 'number' },
        ],
      },
      { key: 'count', label: 'Count', format: 'number' },
      { key: 'truncated', label: 'Truncated', format: 'boolean' },
    ],
  },
  async run(context) {
    const body = await dittofeedClient.adminRequest<unknown>({ auth: context.auth.props, method: HttpMethod.GET, path: 'segments', operation: 'list segments' });
    const all = dittofeedClient.pickArray({ body, keys: ['segments', 'items'] });
    const segments = all.slice(0, MAX_LIST_ITEMS).map((item) => toSegment({ item }));
    return { segments, count: segments.length, truncated: all.length > MAX_LIST_ITEMS };
  },
});
