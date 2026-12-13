import { HttpMethod } from '@activepieces/pieces-common';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { heartbeatAuth } from '../auth';
import { heartbeatApi } from '../common/client';
import { heartbeatProps } from '../common/props';
import { heartbeatOutputSchemas } from '../common/output-schemas';
import { heartbeatEvents } from '../common/events';

export const createEventAction = createAction({
  auth: heartbeatAuth,
  name: 'heartbeat_create_event',
  classification: 'WRITE',
  displayName: 'Create Event',
  description: 'Creates a community event and invites members, groups or outside guests.',
  audience: 'both',
  aiMetadata: {
    description: 'Creates a community event with a start time, duration in minutes and location (a new Heartbeat voice channel, Zoom if the community has the Zoom integration, or custom text), inviting members or guests by email and groups by ID. Emails that are not members get an external invite. Always pass invitees: with none, Heartbeat limited the event to the Administrator group in testing (the API docs say it is open to everyone). Invitees are notified. Not idempotent: each call creates another event.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'details', display: 'section', label: 'Event', icon: 'calendar', props: ['name', 'description'] },
    { key: 'when', display: 'section', label: 'When', icon: 'calendar', props: ['startTime', 'durationMinutes'] },
    { key: 'where', display: 'section', label: 'Where', icon: 'location', props: ['location', 'customLocation'] },
    { key: 'invitees', display: 'section', label: 'Invitees', icon: 'users', props: ['inviteesNote', 'invitedEmails', 'invitedGroupIds'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name', required: true }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    startTime: Property.DateTime({ displayName: 'Start Time', required: true, width: 'half' }),
    durationMinutes: Property.Number({ displayName: 'Duration', description: 'In minutes, up to 7 days.', required: true, width: 'half' }),
    location: Property.StaticDropdown({
      displayName: 'Location',
      description: 'Zoom needs the Zoom integration in your Heartbeat settings.',
      required: true,
      defaultValue: 'HEARTBEAT',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Heartbeat', value: 'HEARTBEAT', description: 'Voice room', icon: 'users' },
          { label: 'Zoom', value: 'ZOOM', description: 'Zoom call', icon: 'send' },
          { label: 'Custom', value: 'CUSTOM', description: 'Your own', icon: 'location' },
        ],
      },
    }),
    customLocation: Property.ShortText({ displayName: 'Custom Location', description: 'Only used when Location is Custom.', placeholder: 'Room 4, or https://meet.example.com/abc', required: false }),
    inviteesNote: Property.MarkDown({ value: 'With no invitees, Heartbeat may limit the event to admins.', variant: MarkdownVariant.WARNING }),
    invitedEmails: heartbeatProps.emails({ displayName: 'Invited Emails', description: 'Non-members get an email invitation.', required: false }),
    invitedGroupIds: heartbeatProps.ids({ displayName: 'Invited Group IDs', description: 'See List Groups for IDs.', required: false }),
  },
  outputSchema: heartbeatOutputSchemas.createdEvent,
  async run({ auth, propsValue }) {
    const startTime = heartbeatApi.isoDate({ value: propsValue.startTime, label: 'Start Time' });
    if (startTime === undefined) {
      throw new Error('Start Time is required.');
    }
    const duration = Number(propsValue.durationMinutes);
    if (!Number.isInteger(duration) || duration < 1 || duration > MAX_DURATION_MINUTES) {
      throw new Error(`Duration must be a whole number of minutes between 1 and ${MAX_DURATION_MINUTES}.`);
    }
    const location = resolveLocation({ location: propsValue.location, customLocation: propsValue.customLocation });
    const created = await heartbeatApi.request<unknown>({
      token: auth.secret_text,
      method: HttpMethod.PUT,
      path: '/events',
      operation: 'create event',
      body: {
        name: heartbeatApi.requiredText({ value: propsValue.name, label: 'Name' }),
        description: heartbeatApi.optionalText(propsValue.description) ?? '',
        startTime,
        duration,
        location,
        invitedUsers: heartbeatApi.listOrUndefined(heartbeatApi.emailList({ value: propsValue.invitedEmails, label: 'Invited Emails' })),
        invitedGroups: heartbeatApi.listOrUndefined(heartbeatApi.uuidList({ value: propsValue.invitedGroupIds, label: 'Invited Group IDs' })),
      },
    });
    const vendorEvent = heartbeatApi.isRecord(created) && heartbeatApi.isRecord(created['event']) ? created['event'] : {};
    const eventId = vendorEvent['id'];
    if (typeof eventId !== 'string') {
      throw new Error('Heartbeat created the event but did not return its ID. Use List Events to find it.');
    }
    const lookup = await heartbeatApi.afterWrite({
      what: 'the new event',
      load: () => heartbeatEvents.getEvent({ token: auth.secret_text, eventId }),
    });
    return { ...(lookup.value ?? vendorEvent), location: vendorEvent['location'] ?? null, lookupError: lookup.lookupError };
  },
});

function resolveLocation({ location, customLocation }: { location: unknown; customLocation: unknown }): string {
  if (location === 'HEARTBEAT' || location === 'ZOOM') {
    return location;
  }
  if (location === 'CUSTOM') {
    const text = heartbeatApi.optionalText(customLocation)?.trim();
    if (text === undefined) {
      throw new Error('Custom Location is required when Location is Custom.');
    }
    return text;
  }
  throw new Error('Location must be HEARTBEAT, ZOOM or CUSTOM.');
}

const MAX_DURATION_MINUTES = 10_080;
