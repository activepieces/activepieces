import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { klaviyoAuth } from '../common/auth';
import { klaviyoApi } from '../common/client';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

export const trackEvent = createAction({
  auth: klaviyoAuth,
  name: 'track_event',
  classification: 'WRITE',
  displayName: 'Track Event',
  description: 'Record an event (such as "Placed Order") for a profile. The profile is created if it does not exist. Events can trigger Klaviyo flows unless Backfill is Yes. Klaviyo accepts events for reserved test domains such as example.com but never records them.',
  audience: 'both',
  aiMetadata: {
    description: 'Records a custom event (metric) for a person in Klaviyo, identified by email, phone number, external ID or profile ID; the profile is created if none matches. Events can start Klaviyo flows that send messages unless backfill is "yes". Klaviyo processes it asynchronously, so it appears in List Events after a short delay. Klaviyo accepts events for reserved test domains such as example.com but never records them. Not idempotent unless the same Unique ID is reused, which Klaviyo dedupes per profile and metric.',
    idempotent: false,
  },
  outputSchema: klaviyoOutputSchemas.trackEvent,
  propertyGroups: [
    { key: 'event', display: 'section', label: 'Event', icon: 'tag', props: ['event_info', 'metric_name', 'backfill'] },
    { key: 'person', display: 'section', label: 'Person', icon: 'user', props: ['person_info', 'email', 'phone_number', 'external_id', 'profile_id'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'sliders', props: ['properties', 'value', 'value_currency', 'unique_id', 'time'] },
  ],
  props: {
    event_info: Property.MarkDown({
      value: 'Events can start Klaviyo flows unless Backfill is Yes. Events for test domains such as example.com are accepted but never recorded.',
      variant: MarkdownVariant.INFO,
    }),
    metric_name: Property.ShortText({
      displayName: 'Event Name',
      description: 'A new metric is created the first time a name is used.',
      placeholder: 'Placed Order',
      required: true,
    }),
    person_info: Property.MarkDown({
      value: 'Provide at least one identifier. The profile is created if it does not exist.',
      variant: MarkdownVariant.INFO,
    }),
    email: Property.ShortText({ displayName: 'Email', placeholder: 'jane@example.com', required: false, width: 'half' }),
    phone_number: Property.ShortText({ displayName: 'Phone Number', description: 'E.164 format, with country code.', placeholder: '+15005550006', required: false, width: 'half' }),
    external_id: Property.ShortText({ displayName: 'External ID', description: 'Your own ID for this person, from another system.', required: false }),
    profile_id: Property.ShortText({ displayName: 'Profile ID', description: 'Find it with Find Profile by Email/Phone.', required: false }),
    properties: Property.Object({
      displayName: 'Event Properties',
      description: 'Details such as order ID and items, up to 400 keys.',
      required: false,
    }),
    value: Property.Number({ displayName: 'Value', description: 'A number such as an order total.', required: false, width: 'half' }),
    value_currency: Property.ShortText({ displayName: 'Value Currency', description: 'ISO 4217 currency code.', placeholder: 'USD', required: false, width: 'half' }),
    unique_id: Property.ShortText({
      displayName: 'Unique ID',
      description: 'Klaviyo ignores a repeat with the same ID, so retries are safe.',
      required: false,
    }),
    time: Property.ShortText({
      displayName: 'Time',
      description: 'ISO 8601 with timezone. Empty: now.',
      placeholder: '2026-01-15T10:00:00Z',
      required: false,
    }),
    backfill: klaviyoInputs.yesNoProp({
      displayName: 'Backfill',
      description: 'Yes records the event without starting flows. Empty: No.',
    }),
  },
  async run({ auth, propsValue }) {
    const metricName = klaviyoInputs.requireText({ value: propsValue.metric_name, label: 'Event Name' });
    const profileId = klaviyoInputs.optionalText(propsValue.profile_id);
    const profileAttributes: Record<string, string> = {};
    for (const field of IDENTIFIERS) {
      const text = klaviyoInputs.optionalText(propsValue[field]);
      if (text !== undefined) {
        profileAttributes[field] = text;
      }
    }
    if (profileId === undefined && Object.keys(profileAttributes).length === 0) {
      throw new Error('Provide at least one of Email, Phone Number, External ID or Profile ID.');
    }
    const time = klaviyoInputs.isoDateTime({ value: propsValue.time, label: 'Time' });
    const uniqueId = klaviyoInputs.optionalText(propsValue.unique_id);
    const valueCurrency = klaviyoInputs.optionalText(propsValue.value_currency);
    const backfill = klaviyoInputs.yesNo({ value: propsValue.backfill, label: 'Backfill' });
    const rawValue = propsValue.value;
    if (rawValue !== undefined && rawValue !== null && !Number.isFinite(Number(rawValue))) {
      throw new Error('Value must be a number.');
    }
    const attributes: Record<string, unknown> = {
      properties: klaviyoInputs.objectValue({ value: propsValue.properties, label: 'Event Properties' }) ?? {},
      metric: { data: { type: 'metric', attributes: { name: metricName } } },
      profile: {
        data: {
          type: 'profile',
          ...(profileId === undefined ? {} : { id: profileId }),
          attributes: profileAttributes,
        },
      },
    };
    if (time !== undefined) {
      attributes['time'] = time;
    }
    if (rawValue !== undefined && rawValue !== null) {
      attributes['value'] = Number(rawValue);
    }
    if (valueCurrency !== undefined) {
      attributes['value_currency'] = valueCurrency;
    }
    if (uniqueId !== undefined) {
      attributes['unique_id'] = uniqueId;
    }
    if (backfill === true) {
      attributes['backfill'] = true;
    }
    await klaviyoApi.send({
      auth,
      method: HttpMethod.POST,
      path: '/events',
      body: { data: { type: 'event', attributes } },
    });
    return { accepted: true, metric_name: metricName, unique_id: uniqueId ?? null };
  },
});

const IDENTIFIERS: ('email' | 'phone_number' | 'external_id')[] = ['email', 'phone_number', 'external_id'];
