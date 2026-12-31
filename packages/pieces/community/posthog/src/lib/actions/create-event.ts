import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { posthogAuth } from '../auth';
import { captureEvent } from '../common/capture';
import { posthogClient } from '../common/client';
import { posthogOutputSchemas } from '../common/output-schemas';

export const posthogCreateEvent = createAction({
  auth: posthogAuth,
  name: 'create_event',
  classification: 'WRITE',
  displayName: 'Capture Event',
  description: 'Capture a custom event in PostHog',
  audience: 'both',
  aiMetadata: {
    description: 'Sends a custom analytics event to PostHog for a user identified by distinct_id (the same ID your app uses, e.g. user ID or email), with optional event properties (keys starting with $set update the person). Returns the event uuid and timestamp. Ingestion is asynchronous: the event shows up in queries after a few seconds. Each call records a new event unless you pass the same uuid and timestamp again, which PostHog deduplicates.',
    idempotent: false,
  },
  outputSchema: posthogOutputSchemas.captured,
  propertyGroups: [
    {
      key: 'event',
      display: 'section',
      label: 'Event',
      icon: 'tag',
      props: ['event', 'distinct_id', 'properties', 'event_info'],
    },
  ],
  props: {
    event: Property.ShortText({
      displayName: 'Event Name',
      description: 'The name of the action the person took.',
      placeholder: 'signed_up',
      width: 'half',
      required: true,
    }),
    distinct_id: Property.ShortText({
      displayName: 'Distinct ID',
      description: "The person's ID in your app, such as a user ID or email.",
      placeholder: 'user_123',
      width: 'half',
      required: true,
    }),
    properties: Property.Object({
      displayName: 'Properties',
      description: 'Extra details saved on the event, as key/value pairs.',
      required: false,
    }),
    event_info: Property.MarkDown({
      value: 'PostHog shows new events after a few seconds.',
      variant: MarkdownVariant.INFO,
    }),
    timestamp: Property.DateTime({
      displayName: 'Timestamp',
      description: 'When it happened. Empty: now.',
      placeholder: '2026-10-18T12:00:00Z',
      advanced: true,
      required: false,
    }),
    uuid: Property.ShortText({
      displayName: 'Event UUID',
      description: 'Empty: a new one. Resend the same UUID and timestamp to store it once.',
      placeholder: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
      advanced: true,
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return captureEvent({
      auth: auth.props,
      event: posthogClient.requiredText({ value: propsValue.event, label: 'Event Name' }),
      distinctId: posthogClient.requiredText({ value: propsValue.distinct_id, label: 'Distinct ID' }),
      properties: posthogClient.plainObject({ value: propsValue.properties, label: 'Properties' }),
      timestamp: posthogClient.isoTimestamp({ value: propsValue.timestamp, label: 'Timestamp' }),
      uuid: posthogClient.uuid({ value: propsValue.uuid, label: 'Event UUID' }),
    });
  },
});
