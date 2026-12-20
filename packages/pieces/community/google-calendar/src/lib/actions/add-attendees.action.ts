import { createAction, Property } from '@activepieces/pieces-framework';
import { calendar as googleCalendar, calendar_v3 } from '@googleapis/calendar';
import { googleCalendarCommon, googleCalendarAuth, createGoogleClient } from '../common';
import { eventOutputSchema } from '../output-schemas';

export const addAttendeesToEventAction = createAction({
  auth: googleCalendarAuth,
  name: 'google-calendar-add-attendees',
  classification: 'WRITE',
  displayName: 'Add Attendees to Event',
  description: 'Adds guests to an existing event.',
  audience: 'both',
  aiMetadata: { description: 'Adds one or more guests (by email) to an existing Google Calendar event, identified by calendar and event ID, preserving the current attendee list. Use to invite people to an event that already exists rather than recreating it. Sends the invitation email to all guests unless Send Notifications says otherwise. Not idempotent: re-running appends the same emails again, producing duplicate attendee entries.', idempotent: false },
  propertyGroups: [
    {
      key: 'event',
      display: 'section',
      label: 'Event',
      icon: 'calendar',
      props: ['calendar_id', 'eventId'],
    },
    {
      key: 'guests',
      display: 'section',
      label: 'Guests',
      icon: 'users',
      props: ['attendees', 'send_notifications'],
    },
  ],
  props: {
    calendar_id: googleCalendarCommon.calendarDropdown('writer'),
    eventId: Property.ShortText({
      displayName: 'Event ID',
      description: 'Paste the ID from the event URL or a previous step.',
      required: true,
    }),
    attendees: Property.Array({
      displayName: 'Attendees',
      description: 'One guest email per item.',
      required: true,
    }),
    send_notifications: Property.StaticDropdown({
      displayName: 'Send Notifications',
      description: 'Who gets an email invitation for the added guests. Leave as All guests so people outside Google Calendar hear about the meeting.',
      defaultValue: 'all',
      options: {
        options: [
          { label: 'All guests', value: 'all' },
          { label: 'External guests only', value: 'externalOnly' },
          { label: 'No one', value: 'none' },
        ],
      },
      required: false,
    }),
  },
  outputSchema: eventOutputSchema,
  async run(context) {
    const { calendar_id, eventId, send_notifications } = context.propsValue;
    const attendeesInput = (context.propsValue.attendees ?? []).filter((email): email is string => typeof email === 'string' && email.trim().length > 0).map((email) => email.trim());

    const authClient = await createGoogleClient(context.auth);
    const calendar = googleCalendar({ version: 'v3', auth: authClient });

    const currentEvent = await calendar.events.get({
      calendarId: calendar_id,
      eventId: eventId,
    });
    const currentAttendees = currentEvent.data.attendees ?? [];

    const attendeeFormattedList: calendar_v3.Schema$EventAttendee[] = [];
    attendeeFormattedList.push(...currentAttendees);
    attendeeFormattedList.push(...attendeesInput.map((email) => ({ email })));

    const response = await calendar.events.update({
      calendarId: calendar_id!,
      eventId,
      sendUpdates: send_notifications ?? 'all',
      requestBody: {
        ...currentEvent.data,
        attendees: attendeeFormattedList,
      },
    });

    return response.data;
  },
});
