import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitValues } from '../common/values';

type EventScope = 'custom' | 'workspace';

export function formatEventType(scope: EventScope, eventName: string): string {
  const trimmed = eventName.trim();
  if (/^[cw]:/.test(trimmed)) {
    return trimmed;
  }
  const prefix = scope === 'workspace' ? 'w:' : 'c:';
  return `${prefix}${trimmed}`;
}

function parseOccurredAt(value: unknown): string | number | undefined {
  const raw = emailitValues.optionalText(value);
  if (raw === undefined) {
    return undefined;
  }
  if (/^\d+$/.test(raw)) {
    return Number(raw);
  }
  return emailitValues.dateTime(raw);
}

export const trackEventAction = createAction({
  auth: emailitAuth,
  name: 'track_event',
  displayName: 'Track Custom Event',
  description:
    'Send a custom (c:<name>) or workspace-defined (w:<name>) event to Emailit to trigger automations, update segments, or fire webhooks.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Records a custom (c:<name>) or workspace-defined (w:<name>) event in Emailit via POST /v2/events, attributed to an email address, contact ID, or anonymous ID. Use this to trigger Emailit automations, update segments, or emit webhooks. Works with Full Access or Events API keys. Not idempotent: each call records a new event.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.trackedEvent,
  propertyGroups: [
    { key: 'event', display: 'section', label: 'Event', icon: 'sliders', props: ['event_scope', 'event_name', 'properties', 'occurred_at'] },
    { key: 'attribution', display: 'section', label: 'Attribution', icon: 'user', props: ['email', 'contact_id', 'anonymous_id', 'context'] },
  ],
  props: {
    event_scope: Property.StaticDropdown<EventScope, true>({
      displayName: 'Event Scope',
      description:
        'Custom events (c:) accept any JSON object up to 32 KB. Workspace events (w:) are validated against schemas defined in your workspace.',
      required: true,
      defaultValue: 'custom',
      options: {
        disabled: false,
        options: [
          { label: 'Custom Event (c:)', value: 'custom' },
          { label: 'Workspace Event (w:)', value: 'workspace' },
        ],
      },
    }),
    event_name: Property.ShortText({
      displayName: 'Event Name',
      description:
        'Event name, e.g. "order.completed" or "trial.started" (the c: or w: prefix is added automatically if omitted).',
      placeholder: 'order.completed',
      required: true,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description:
        'Optional email address to attribute the event to (automatically linked to the matching contact if one exists).',
      placeholder: 'ada@example.com',
      required: false,
    }),
    contact_id: Property.ShortText({
      displayName: 'Contact ID',
      description: 'Optional Emailit Contact ID (con_...) to attribute the event to.',
      placeholder: 'con_2xFh3Ka9LmP2nR6tVwB8cDqY5sZ',
      required: false,
    }),
    anonymous_id: Property.ShortText({
      displayName: 'Anonymous ID',
      description: 'Optional visitor or device identifier for anonymous event attribution.',
      required: false,
    }),
    properties: Property.Json({
      displayName: 'Event Properties',
      description: 'JSON object containing event payload properties.',
      required: false,
    }),
    occurred_at: Property.ShortText({
      displayName: 'Occurred At',
      description:
        'Optional ISO 8601 timestamp or Unix millisecond timestamp of when the event occurred (defaults to now).',
      placeholder: '2026-10-01T12:00:00Z',
      required: false,
    }),
    context: Property.Json({
      displayName: 'Context',
      description:
        'Optional JSON context object (for example page URL, UTM campaign, or source metadata).',
      advanced: true,
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const rawName = emailitValues.requiredText({
      value: propsValue.event_name,
      label: 'Event Name',
    });

    const body = emailitValues.compact({
      type: formatEventType(propsValue.event_scope, rawName),
      properties: emailitValues.objectInput({ value: propsValue.properties, label: 'Event Properties' }),
      email: emailitValues.optionalText(propsValue.email),
      contact_id: emailitValues.optionalText(propsValue.contact_id),
      anonymous_id: emailitValues.optionalText(propsValue.anonymous_id),
      occurred_at: parseOccurredAt(propsValue.occurred_at),
      context: emailitValues.objectInput({ value: propsValue.context, label: 'Context' }),
    });

    return emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/events',
      body,
      redactBody: true,
    });
  },
});
