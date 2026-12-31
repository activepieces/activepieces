import { InputPropertyMap, Property } from '@activepieces/pieces-framework';

export const activityProps = {
  recurrence,
  eventReminders,
  taskReminder,
  relatedModule,
};

function recurrence({ kind }: { kind: 'event' | 'task' }): InputPropertyMap {
  return {
    freq: Property.StaticDropdown({
      displayName: 'Frequency',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Daily', value: 'DAILY' },
          { label: 'Weekly', value: 'WEEKLY' },
          { label: 'Monthly', value: 'MONTHLY' },
          { label: 'Yearly', value: 'YEARLY' },
        ],
      },
    }),
    interval: Property.Number({
      displayName: 'Repeat Every',
      description: 'Gap between repeats, 1 to 99. With Weekly, 2 means every two weeks',
      required: true,
      defaultValue: 1,
    }),
    count: Property.Number({
      displayName: 'Occurrences',
      description: `How many ${kind === 'event' ? 'events' : 'tasks'} to create, 1 to 99. Keep 1 to go by Repeat Until`,
      required: true,
      defaultValue: 1,
    }),
    byday: Property.StaticDropdown({
      displayName: 'Weekday',
      description: 'Day of the week it repeats on',
      required: false,
      options: {
        options: [
          { label: 'Sunday', value: 'SU' },
          { label: 'Monday', value: 'MO' },
          { label: 'Tuesday', value: 'TU' },
          { label: 'Wednesday', value: 'WE' },
          { label: 'Thursday', value: 'TH' },
          { label: 'Friday', value: 'FR' },
          { label: 'Saturday', value: 'SA' },
        ],
      },
    }),
    bymonthday: Property.Number({
      displayName: 'Day of the Month',
      description: 'From 1 to 31, for monthly and yearly repeats',
      required: false,
    }),
    bysetpos: Property.StaticDropdown({
      displayName: 'Week of the Month',
      description: 'For monthly and yearly repeats',
      required: false,
      options: {
        options: [
          { label: 'First Week', value: '1' },
          { label: 'Second Week', value: '2' },
          { label: 'Third Week', value: '3' },
          { label: 'Fourth Week', value: '4' },
          { label: 'Last Week', value: '-1' },
        ],
      },
    }),
    until: Property.ShortText({
      displayName: 'Repeat Until',
      description: 'Last date it can repeat, as YYYY-MM-DD',
      placeholder: '2026-12-31',
      required: false,
    }),
  };
}

function eventReminders(): InputPropertyMap {
  return {
    reminderList: Property.Array({
      displayName: 'Reminders',
      description: 'Add one row per reminder',
      required: false,
      properties: {
        unit: Property.Number({
          displayName: 'Amount',
          description: 'How long before the event starts',
          required: true,
        }),
        period: Property.StaticDropdown({
          displayName: 'Unit',
          required: true,
          options: {
            options: [
              { label: 'Minutes', value: 'minutes' },
              { label: 'Hours', value: 'hours' },
              { label: 'Days', value: 'days' },
              { label: 'Weeks', value: 'weeks' },
            ],
          },
        }),
      },
    }),
  };
}

function taskReminder(): InputPropertyMap {
  return {
    reminderAction: Property.StaticDropdown({
      displayName: 'Remind By',
      description: 'Email is used if left empty',
      required: false,
      options: {
        options: [
          { label: 'Email', value: 'EMAIL' },
          { label: 'Popup', value: 'POPUP' },
          { label: 'Email and Popup', value: 'EMAILANDPOPUP' },
        ],
      },
    }),
    reminderType: Property.StaticDropdown({
      displayName: 'When to Remind',
      description: 'Days or weeks before only works on repeating tasks',
      required: false,
      options: {
        options: [
          { label: 'Specific Date & Time', value: 'datetime' },
          { label: 'Days Before', value: 'days_before' },
          { label: 'Weeks Before', value: 'weeks_before' },
        ],
      },
    }),
    reminderDateTime: Property.DateTime({
      displayName: 'Reminder Date & Time',
      description: 'Used with Specific Date & Time',
      required: false,
    }),
    reminderDaysBefore: Property.Number({
      displayName: 'Days Before',
      description: 'Used when you remind days before',
      required: false,
      defaultValue: 1,
    }),
    reminderWeeksBefore: Property.Number({
      displayName: 'Weeks Before',
      description: 'Used when you remind weeks before',
      required: false,
      defaultValue: 1,
    }),
    reminderTime: Property.ShortText({
      displayName: 'Reminder Time',
      description: '24-hour time for repeating tasks. 09:00 if left empty',
      placeholder: '09:00',
      required: false,
    }),
  };
}

function relatedModule({ includeContacts, defaultValue }: { includeContacts: boolean; defaultValue: string }) {
  return Property.StaticDropdown({
    displayName: 'Related Record Type',
    required: false,
    defaultValue,
    options: {
      options: [
        ...(includeContacts ? [{ label: 'Contacts', value: 'Contacts' }] : []),
        { label: 'Pipelines', value: 'Pipelines' },
        { label: 'Companies', value: 'Companies' },
      ],
    },
  });
}
