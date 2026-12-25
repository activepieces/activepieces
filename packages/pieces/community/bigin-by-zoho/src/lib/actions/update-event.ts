import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, InputPropertyMap, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { isRecordId, loadRecordForEdit, recordToUpdateDropdown, relatedRecordDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { activityProps } from '../common/activity-props';
import { moduleFields } from '../common/module-fields';
import { biginApiService, isObject } from '../common/request';
import { formatDateOnly, formatDateTime } from '../common/helpers';

export const updateEvent = createAction({
  auth: biginAuth,
  name: 'updateEvent',
  classification: 'WRITE',
  displayName: 'Update Event',
  description: 'Updates an event in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckRaw,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Event to Update', icon: 'calendar', props: ['eventId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'type', props: ['emptyFieldsInfo', 'eventFields', 'owner', 'tag'] },
    { key: 'repeat', display: 'section', label: 'Repeat and Reminders', icon: 'sliders', props: ['enableRecurring', 'recurringInfo', 'enableReminder', 'reminderInfo'] },
    { key: 'related', display: 'section', label: 'Related Record', icon: 'file', props: ['relatedModule', 'relatedTo'] },
  ],
  aiMetadata: { description: 'Updates an existing calendar event in Bigin CRM, identified by selecting the event; its current fields are prepopulated and any you set are overwritten (title, start/end time, all-day, venue, participants, owner, tags), with optional recurrence and reminder settings. Use to modify an event that already exists. Idempotent: re-sending the same field values leaves the record in the same state.', idempotent: true },
  props: {
    eventId: recordToUpdateDropdown({
      displayName: 'Event',
      description: 'Pick one to load its fields below. If you switch, the old values stay',
      module: 'Events',
      fields: 'Owner,Event_Title,Start_DateTime,End_DateTime,Description,Recurring_Activity,Participants,Related_To,Tag,Remind_At,$related_module,All_day,Venue',
      toLabel: (event) => `${event['Event_Title']} - ${event['Start_DateTime']}`,
      emptyMessage: 'No events found',
    }),
    emptyFieldsInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    eventFields: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Event Fields',
      refreshers: ['auth', 'eventId'],
      required: false,
      props: async ({ eventId, auth }): Promise<InputPropertyMap> => {
        if (!eventId || !auth) return {};
        const event = await loadRecordForEdit({ auth, module: 'Events', selected: eventId });
        const { access_token, data } = auth;
        const response = await biginApiService.fetchModuleFields(
          access_token,
          data['api_domain'],
          'Events'
        );
        const participants = event['Participants'];

        return {
          ...moduleFields.build({
            response,
            record: event,
            skip: ['Owner', 'Related_To', '$related_module', 'Recurring_Activity', 'Remind_At', 'Participants'],
          }),
          Participants: Property.Array({
            displayName: 'Participants',
            description: 'People to invite, one per row',
            required: false,
            defaultValue: Array.isArray(participants) ? participants : [],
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
        };
      },
    }),

    enableRecurring: Property.Checkbox({
      displayName: 'Make Event Recurring',
      description: 'Turns this event into a repeating series',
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

    owner: usersDropdown(),

    relatedModule: Property.Dropdown({
      auth: biginAuth,
      displayName: 'Related Record Type',
      required: false,
      refreshers: ['auth'],
      options: async () => ({
        options: [
          { label: 'Contacts', value: 'Contacts' },
          { label: 'Pipelines', value: 'Pipelines' },
          { label: 'Companies', value: 'Companies' },
        ],
      }),
    }),
    relatedTo: relatedRecordDropdown(),

    tag: tagsDropdown({ module: 'Events', description: 'Pick every tag the record should keep' }),
  },

  async run({ auth, propsValue }) {
    const { access_token, data } = auth;
        const api_domain = data['api_domain'];

    const eventId = JSON.parse(propsValue.eventId as string).id;

    const eventData: any = {
      id: eventId,
    };

    const eventFields = propsValue.eventFields as Record<string, any> | undefined;

    if (propsValue.owner) {
      eventData.Owner = { id: propsValue.owner };
    }

    if (eventFields && typeof eventFields === 'object') {
      for (const [apiName, value] of Object.entries(eventFields)) {
        if (
          value === undefined ||
          value === null ||
          (typeof value === 'string' && value.trim() === '') ||
          (Array.isArray(value) && value.length === 0)
        ) {
          continue;
        }
        if (apiName === 'Participants') {
          eventData.Participants = (value as any[]).map((p: any) => ({
            type: p.type,
            participant: p.participant,
          }));
          continue;
        }
        if (apiName === 'Start_DateTime' || apiName === 'End_DateTime') {
          eventData[apiName] = formatDateTime(value);
          continue;
        }
        if (apiName === 'All_day') {
          eventData.All_day = value;
          continue;
        }
        (eventData as any)[apiName] = value;
      }
    }

    if (propsValue.enableRecurring) {
      const rruleParts: string[] = [];
      const recurringInfo: Record<string, unknown> = propsValue.recurringInfo ?? {};

      if (recurringInfo['freq']) {
        rruleParts.push(`FREQ=${recurringInfo['freq']}`);
      }

      if (recurringInfo['interval']) {
        rruleParts.push(`INTERVAL=${recurringInfo['interval']}`);
      }

      if (recurringInfo['count']) {
        rruleParts.push(`COUNT=${recurringInfo['count']}`);
      }

      if (recurringInfo['byday']) {
        rruleParts.push(`BYDAY=${recurringInfo['byday']}`);
      }

      if (recurringInfo['bymonthday']) {
        rruleParts.push(`BYMONTHDAY=${recurringInfo['bymonthday']}`);
      }

      if (recurringInfo['bysetpos']) {
        rruleParts.push(`BYSETPOS=${recurringInfo['bysetpos']}`);
      }

      if (recurringInfo['until']) {
        rruleParts.push(`UNTIL=${formatDateOnly(String(recurringInfo['until']))}`);
      }

      if (rruleParts.length > 0) {
        eventData.Recurring_Activity = {
          RRULE: rruleParts.join(';') + ';',
        };
      }
    }

    const reminderList = propsValue.reminderInfo?.['reminderList'];
    if (propsValue.enableReminder && Array.isArray(reminderList) && reminderList.length > 0) {
      eventData.Remind_At = reminderList.filter(isObject).map((reminder) => ({
        unit: reminder['unit'],
        period: reminder['period'],
      }));
    }

    if (eventFields?.['venue']) {
      eventData.Venue = eventFields['venue'];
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

    if (
      propsValue.tag &&
      Array.isArray(propsValue.tag) &&
      propsValue.tag.length > 0
    ) {
      eventData.Tag = propsValue.tag.map((tagName) => ({ name: tagName }));
    }

    if (Object.keys(eventData).length === 0) {
      throw new Error('No fields to update. Please modify at least one field.');
    }

    const payload = { data: [eventData] };

    
      const response = await biginApiService.updateEvent(
        access_token,
        api_domain,
        payload
      );
      assertWriteSucceeded(response.data?.[0]);
      return response.data[0];
    
  },
});
