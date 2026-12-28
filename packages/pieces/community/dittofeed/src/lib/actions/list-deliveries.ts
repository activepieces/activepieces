import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient, MAX_LIMIT } from '../common/client';

function toDelivery({ item }: { item: unknown }) {
  const read = (key: string): unknown => (item && typeof item === 'object' ? Reflect.get(item, key) : undefined);
  return {
    userId: read('userId') ?? null,
    status: read('status') ?? null,
    originId: read('originId') ?? null,
    originType: read('originType') ?? null,
    templateId: read('templateId') ?? null,
    journeyId: read('journeyId') ?? null,
    broadcastId: read('broadcastId') ?? null,
    sentAt: read('sentAt') ?? null,
    updatedAt: read('updatedAt') ?? null,
    variant: read('variant') ?? null,
  };
}

export const listDeliveriesAction = createAction({
  name: 'list_deliveries',
  auth: dittofeedAuth,
  displayName: 'List Deliveries',
  description: 'List recent message deliveries, optionally for one user. Needs an Admin API Key.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: { description: 'Lists recent Dittofeed message deliveries (emails, SMS, push, webhooks sent by journeys or broadcasts) with user, status, template and send time, newest first. Optionally filter by userId. Use to check whether a user received a message. Returns at most 100 deliveries per call; pass the returned cursor to get the next page. Read-only and idempotent. Requires the Admin API Key on the connection.', idempotent: true },
  props: {
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Only return deliveries for this user.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: `How many deliveries to return (1 to ${MAX_LIMIT}, default 25).`,
      required: false,
    }),
    cursor: Property.ShortText({
      displayName: 'Cursor',
      description: 'The cursor from a previous call, to get the next page.',
      required: false,
    }),
  },
  outputSchema: {
    fields: [
      {
        key: 'deliveries',
        label: 'Deliveries',
        listItems: [
          { key: 'userId', label: 'User ID' },
          { key: 'status', label: 'Status' },
          { key: 'originId', label: 'Origin ID' },
          { key: 'originType', label: 'Origin Type' },
          { key: 'templateId', label: 'Template ID' },
          { key: 'journeyId', label: 'Journey ID' },
          { key: 'broadcastId', label: 'Broadcast ID' },
          { key: 'sentAt', label: 'Sent At' },
          { key: 'updatedAt', label: 'Updated At' },
          { key: 'variant', label: 'Variant' },
        ],
      },
      { key: 'count', label: 'Count', format: 'number' },
      { key: 'nextCursor', label: 'Next Cursor' },
    ],
  },
  async run(context) {
    const limit = dittofeedClient.resolveLimit(context.propsValue);
    const body = await dittofeedClient.adminRequest<unknown>({
      auth: context.auth.props,
      method: HttpMethod.GET,
      path: 'deliveries',
      operation: 'list deliveries',
      query: {
        userId: context.propsValue.userId?.trim(),
        limit: String(limit),
        cursor: context.propsValue.cursor?.trim(),
      },
    });
    const deliveries = dittofeedClient.pickArray({ body, keys: ['items', 'deliveries'] }).slice(0, limit).map((item) => toDelivery({ item }));
    const cursor: unknown = body && typeof body === 'object' ? Reflect.get(body, 'cursor') : undefined;
    return { deliveries, count: deliveries.length, nextCursor: typeof cursor === 'string' && cursor.length > 0 ? cursor : null };
  },
});
