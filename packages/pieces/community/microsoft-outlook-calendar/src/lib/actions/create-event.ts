import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { outlookCalendarAuth } from '../auth';
import { outlookCalendarClient } from '../common/client';
import { outlookCalendarProps } from '../common/props';
import dayjs from 'dayjs';

import type { Event } from '../common/types';
import { outlookCalendarCreatedEventOutputSchema } from '../output-schemas';

export const createEventAction = createAction({
  auth: outlookCalendarAuth,
  name: 'create_event',
  outputSchema: outlookCalendarCreatedEventOutputSchema,
  classification: 'WRITE',
  description: 'Add an event to one of your Outlook calendars.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new calendar event in a specified Microsoft Outlook calendar with a title, start time, and optional end time (defaults to 30 minutes after start), timezone, and location. Use to schedule a meeting or appointment. Not idempotent: each call adds a new event, so repeated calls create duplicates.', idempotent: false },
  displayName: 'Create Event',
  propertyGroups: [
    {
      key: 'event',
      display: 'section',
      label: 'Event',
      icon: 'text',
      props: ['calendarId', 'title', 'location'],
    },
    {
      key: 'when',
      display: 'section',
      label: 'When',
      icon: 'calendar',
      props: ['whenInfo', 'start', 'end', 'timezone'],
    },
  ],
  props: {
    calendarId: outlookCalendarProps.calendarId({ required: true }),
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Team sync',
      required: true,
    }),
    location: Property.ShortText({
      displayName: 'Location',
      placeholder: 'Conference Room A',
      required: false,
    }),
    whenInfo: Property.MarkDown({
      variant: MarkdownVariant.INFO,
      value:
        'Enter times without an offset; they are read in the time zone below. Leave End empty for a 30-minute event.',
    }),
    start: Property.DateTime({
      displayName: 'Start',
      placeholder: '2026-01-15 09:00',
      required: true,
      width: 'half',
    }),
    end: Property.DateTime({
      displayName: 'End',
      placeholder: '2026-01-15 09:30',
      required: false,
      width: 'half',
    }),
    timezone: outlookCalendarProps.timezone({ required: true }),
  },
  async run({ propsValue, auth }) {
    const startDateTime = dayjs(propsValue.start).format('YYYY-MM-DDTHH:mm:ss');
    const endTime = propsValue.end
      ? propsValue.end
      : dayjs(startDateTime).add(30, 'm');
    const endDateTime = dayjs(endTime).format('YYYY-MM-DDTHH:mm:ss');

    const response: Event = await outlookCalendarClient
      .create({ auth })
      .api(`/me/calendars/${propsValue.calendarId}/events`)
      .post({
        subject: propsValue.title,
        body: {},
        start: {
          dateTime: startDateTime,
          timeZone: propsValue.timezone,
        },
        end: {
          dateTime: endDateTime,
          timeZone: propsValue.timezone,
        },
        location: {
          displayName: propsValue.location,
        },
      });
    return response;
  },
});
