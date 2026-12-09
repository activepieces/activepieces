import { createAction, Property } from '@activepieces/pieces-framework';
import { enchargeAuth } from '../auth';
import { enchargeApi } from '../common/client';

export const recordEventAction = createAction({
  auth: enchargeAuth,
  name: 'record_event',
  displayName: 'Record Event',
  description: 'Record something a person did, to start flows or build segments in Encharge',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Records one named event for a person, for example Signed Up or Purchased, which Encharge can use to start flows and build segments. The person is found by email or user ID and is created when new; person fields can be set in the same call. It needs the Write Key in the connection. Each call records a new event, so a retry duplicates it. To only change a person, use Create or Update Person.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Event Name',
      description: 'What happened, for example Signed Up or Purchased. Use the same spelling every time.',
      required: true,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      description: 'The email address of the person who did it. Fill in Email, User ID, or both.',
      required: false,
    }),
    userId: Property.ShortText({
      displayName: 'User ID',
      description: 'Your own ID for the person, for example their ID in your app or shop.',
      required: false,
    }),
    properties: Property.Object({
      displayName: 'Event Properties',
      description: 'Details of the event, as names and values, for example plan = Premium. Write dates as 2026-12-08T10:00:00Z.',
      required: false,
    }),
    personFields: Property.Object({
      displayName: 'Person Fields',
      description: 'Fields to set on the person at the same time, by field name, for example firstName = Jane.',
      advanced: true,
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const name = enchargeApi.text(propsValue.name);
    const email = enchargeApi.text(propsValue.email);
    const userId = enchargeApi.text(propsValue.userId);
    if (name === undefined) {
      throw new Error('Event Name is required.');
    }
    if (email === undefined && userId === undefined) {
      throw new Error('Fill in an Email or a User ID, so Encharge knows who did it.');
    }
    const properties = enchargeApi.isRecord(propsValue.properties) ? propsValue.properties : {};
    await enchargeApi.recordEvent({
      writeKey: enchargeApi.text(auth.props.writeKey),
      body: {
        name,
        user: {
          ...enchargeApi.filled(propsValue.personFields),
          ...(email === undefined ? {} : { email }),
          ...(userId === undefined ? {} : { userId }),
        },
        ...(Object.keys(properties).length > 0 ? { properties } : {}),
      },
    });
    return { recorded: true, event_name: name, email: email ?? null, user_id: userId ?? null };
  },
});
