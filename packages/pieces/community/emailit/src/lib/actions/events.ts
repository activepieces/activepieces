import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

function parseEventBatch(value: unknown): Record<string, unknown>[] {
  const parsed = typeof value === 'string'
    ? (() => {
        try {
          return JSON.parse(value);
        } catch {
          throw new Error('Events must be valid JSON representing an array of event objects.');
        }
      })()
    : value;
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Events must be a non-empty JSON array of event objects.');
  }
  if (parsed.length > 100) {
    throw new Error(`A batch accepts at most 100 events (got ${parsed.length}).`);
  }
  const records = parsed.map((item, idx) => {
    if (!emailitClient.isRecord(item) || typeof item['type'] !== 'string' || item['type'].trim() === '') {
      throw new Error(`Event at index ${idx} must be an object with a non-empty string "type" (e.g. "c:order.completed").`);
    }
    return item;
  });
  return records;
}

export const trackEventsBatchAction = createAction({
  auth: emailitAuth,
  name: 'track_events_batch',
  displayName: 'Track Custom Events (Batch)',
  description: 'Send up to 100 custom (c:) or workspace (w:) events in a single atomic batch request.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Sends a JSON array of 1 to 100 custom (c:<name>) or workspace (w:<name>) events to Emailit via POST /v2/events/batch. All-or-nothing validation: if any event is invalid, none are recorded. Works with Full Access or Events API keys. Not idempotent.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.trackedEventBatch,
  propertyGroups: [
    { key: 'events', display: 'section', label: 'Events Batch', icon: 'sliders', props: ['events'] },
  ],
  props: {
    events: Property.Json({
      displayName: 'Events JSON Array',
      description:
        'JSON array of 1 to 100 event objects, each with "type" (c:<name> or w:<name>) and optional email, contact_id, anonymous_id, properties, occurred_at, and context.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const events = parseEventBatch(propsValue.events);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/events/batch',
      body: { events },
      redactBody: true,
    });
    const recorded = emailitClient.isRecord(body) && Array.isArray(body['data']) ? body['data'] : [];
    return { events: recorded, count: recorded.length };
  },
});

export const listEventsAction = createAction({
  auth: emailitAuth,
  name: 'list_events',
  displayName: 'List Events',
  description: 'List recent system, workspace, or custom events recorded in your Emailit workspace.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of events recorded in your Emailit workspace via GET /v2/events, optionally filtered by comma-separated event types, scope (system, workspace, custom), and include_data flag. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.eventList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['type', 'scope', 'include_data', 'limit', 'page'] },
  ],
  props: {
    type: Property.ShortText({
      displayName: 'Event Type(s)',
      description: 'Optional comma-separated event types, e.g. email.bounced, c:order.completed.',
      required: false,
    }),
    scope: Property.StaticDropdown<'any' | 'system' | 'workspace' | 'custom'>({
      displayName: 'Event Scope',
      required: false,
      defaultValue: 'any',
      options: {
        disabled: false,
        options: [
          { label: 'Any', value: 'any' },
          { label: 'System events', value: 'system' },
          { label: 'Workspace events (w:)', value: 'workspace' },
          { label: 'Custom events (c:)', value: 'custom' },
        ],
      },
    }),
    include_data: Property.Checkbox({
      displayName: 'Include Event Payload Data',
      required: false,
      defaultValue: true,
    }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/events',
      query: {
        type: emailitValues.optionalText(propsValue.type),
        scope: propsValue.scope && propsValue.scope !== 'any' ? propsValue.scope : undefined,
        include_data: propsValue.include_data === false ? false : true,
        limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});
