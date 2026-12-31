import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { isRecordId, relatedRecordDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { activityProps } from '../common/activity-props';
import { biginApiService, isObject } from '../common/request';
import { formatDateOnly, formatDateTime, shouldSendRecurrenceCount } from '../common/helpers';

export const createEvent = createAction({
  auth: biginAuth,
  name: 'createEvent',
  classification: 'WRITE',
  displayName: 'Create Event',
  description: 'Creates an event in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckRaw,
  propertyGroups: [
    { key: 'event', display: 'section', label: 'Event', icon: 'calendar', props: ['eventTitle', 'startDateTime', 'endDateTime', 'allDay', 'venue', 'owner'] },
    { key: 'repeat', display: 'section', label: 'Repeat and Reminders', icon: 'sliders', props: ['enableRecurring', 'recurringInfo', 'enableReminder', 'reminderInfo'] },
    { key: 'people', display: 'section', label: 'Participants', icon: 'users', props: ['participants'] },
    { key: 'related', display: 'section', label: 'Related Record', icon: 'file', props: ['relatedModule', 'relatedTo'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'type', props: ['description', 'tag'] },
  ],
  aiMetadata: { description: 'Creates a calendar event in Bigin CRM with a title, start and end date/time (end must be after start), plus optional all-day flag, venue, participants, description, and tags. Supports optional recurrence (daily/weekly/monthly/yearly RRULE) and reminders, and can be linked to a related Contact, Pipeline, or Company record. Use to schedule a meeting or appointment. Not idempotent: each call creates a new event.', idempotent: false },
  props: {
    eventTitle: Property.ShortText({
      displayName: 'Event Title',
      placeholder: 'Project kickoff',
      required: true,
    }),
    owner: usersDropdown(),
    startDateTime: Property.DateTime({
      displayName: 'Start Date & Time',
      required: true,
    }),
    endDateTime: Property.DateTime({
      displayName: 'End Date & Time',
      description: 'Must be after the start',
      required: true,
    }),
    allDay: Property.Checkbox({
      displayName: 'All Day Event',
      description: 'Turn on for an event with no set hours',
      required: false,
    }),
    enableRecurring: Property.Checkbox({
      displayName: 'Make Event Recurring',
      description: 'Creates a series instead of a single event',
      required: false,
    }),
    recurringInfo: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Recurring Info',
      refreshers: ['enableRecurring'],
      required: false,
      props: async ({ enableRecurring }): Promise<InputPropertyMap> =>
        enableRecurring ? activityProps.recurrence({ kind: 'event' }) : {},
    }),
    enableReminder: Property.Checkbox({
      displayName: 'Enable Reminder',
      required: false,
    }),
    reminderInfo: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Reminder Information',
      refreshers: ['enableReminder'],
      required: false,
      props: async ({ enableReminder }): Promise<InputPropertyMap> =>
        enableReminder ? activityProps.eventReminders() : {},
    }),
    venue: Property.ShortText({
      displayName: 'Venue',
      placeholder: 'Meeting room 2',
      required: false,
    }),
    relatedModule: activityProps.relatedModule({ includeContacts: true, defaultValue: 'Contacts' }),
    relatedTo: relatedRecordDropdown(),
    participants: Property.Array({
      displayName: 'Participants',
      description: 'People to invite, one per row',
      required: false,
      properties: {
        type: Property.StaticDropdown({
          displayName: 'Participant Type',
          required: true,
          options: {
            options: [
              { label: 'User', value: 'user' },
              { label: 'Email', value: 'email' },
              { label: 'Contact', value: 'contact' },
            ],
          },
        }),
        participant: Property.ShortText({
          displayName: 'Email or ID',
          description: 'An email address, or the ID of the user or contact',
          required: true,
        }),
      },
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    tag: tagsDropdown({ module: 'Events' }),
  },
  async run({ auth, propsValue }) {
    const { access_token, data } = auth;
    const api_domain = data['api_domain'];
    const startDate = new Date(propsValue.startDateTime);
    const endDate = new Date(propsValue.endDateTime);

    if (endDate <= startDate) {
      throw new Error('End date/time must be after start date/time');
    }

    const eventData: any = {
      Event_Title: propsValue.eventTitle,
      Start_DateTime: formatDateTime(propsValue.startDateTime),
      End_DateTime: formatDateTime(propsValue.endDateTime),
    };

    if (propsValue.owner) {
      eventData.Owner = { id: propsValue.owner };
    }

    if (propsValue.allDay) {
      eventData.All_day = propsValue.allDay;
    }

    if (propsValue.enableRecurring && propsValue.recurringInfo) {
      const recurringInfo = propsValue.recurringInfo as any;
      const rruleParts: string[] = [];

      const allowedFreq = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
      if (!allowedFreq.includes(recurringInfo.freq)) {
        throw new Error('Invalid recurrence frequency. Allowed values: DAILY, WEEKLY, MONTHLY, YEARLY');
      }
      rruleParts.push(`FREQ=${recurringInfo.freq}`);
      
      if (!['', null, undefined].includes(recurringInfo.interval)) {
        const interval = Number(recurringInfo.interval);
        if (Number.isNaN(interval) || interval < 1 || interval > 99) {
          throw new Error('Interval must be a number between 1 and 99');
        }
        rruleParts.push(`INTERVAL=${recurringInfo.interval}`);
      }

      if (!['', null, undefined].includes(recurringInfo.count)) {
        const count = Number(recurringInfo.count);
        if (Number.isNaN(count) || count < 1 || count > 99) {
          throw new Error('Count must be a number between 1 and 99');
        }
        if (shouldSendRecurrenceCount({ count, until: recurringInfo.until })) {
          rruleParts.push(`COUNT=${recurringInfo.count}`);
        }
      }

      if (recurringInfo.byday) {
        rruleParts.push(`BYDAY=${recurringInfo.byday}`);
      }

      if (!['', null, undefined].includes(recurringInfo.bymonthday)) {
        const bymonthday = Number(recurringInfo.bymonthday);
        if (Number.isNaN(bymonthday) || bymonthday < 1 || bymonthday > 31) {
          throw new Error('BYMONTHDAY must be a number between 1 and 31');
        }
        rruleParts.push(`BYMONTHDAY=${recurringInfo.bymonthday}`);
      }

      if (recurringInfo.bysetpos) {
        const allowedSetPos = ['1', '2', '3', '4', '-1'];
        if (!allowedSetPos.includes(String(recurringInfo.bysetpos))) {
          throw new Error('BYSETPOS must be one of 1, 2, 3, 4, -1');
        }
        rruleParts.push(`BYSETPOS=${recurringInfo.bysetpos}`);
      }

      if (recurringInfo.until) {
        const until = formatDateOnly(recurringInfo.until);
        rruleParts.push(`UNTIL=${until}`);
      }

      eventData.Recurring_Activity = {
        RRULE: rruleParts.join(';') + ';',
      };
    }

    const reminderList = propsValue.reminderInfo?.['reminderList'];
    if (propsValue.enableReminder && Array.isArray(reminderList) && reminderList.length > 0) {
      eventData.Remind_At = reminderList.filter(isObject).map((reminder) => ({
        unit: reminder['unit'],
        period: reminder['period'],
      }));
    }

    if (propsValue.venue) {
      eventData.Venue = propsValue.venue;
    }

    if (isRecordId(propsValue.relatedTo) && propsValue.relatedModule) {
      const relatedModuleMap = {
        Contacts: 'Contacts',
        Pipelines: 'Deals',
        Companies: 'Accounts',
      };

      const relatedModule =
        relatedModuleMap[
          propsValue.relatedModule as keyof typeof relatedModuleMap
        ];

      eventData.Related_To = { id: propsValue.relatedTo };
      eventData.$related_module = relatedModule;
    }

    if (propsValue.participants && Array.isArray(propsValue.participants)) {
      eventData.Participants = propsValue.participants.map(
        (participant: any) => ({
          type: participant.type,
          participant: participant.participant,
        })
      );
    }

    if (propsValue.description) {
      eventData.Description = propsValue.description;
    }

    if (
      propsValue.tag &&
      Array.isArray(propsValue.tag) &&
      propsValue.tag.length > 0
    ) {
      eventData.Tag = propsValue.tag.map((tagName) => ({ name: tagName }));
    }

    const payload = { data: [eventData] };

    
      const response = await biginApiService.createEvent(
        access_token,
        api_domain,
        payload
      );
      assertWriteSucceeded(response.data?.[0]);
      return response.data[0];
    
  },
});