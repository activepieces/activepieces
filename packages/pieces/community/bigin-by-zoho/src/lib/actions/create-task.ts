import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, InputPropertyMap, Property } from '@activepieces/pieces-framework';
import { isRecordId, relatedRecordDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { activityProps } from '../common/activity-props';
import { biginApiService } from '../common/request';
import { formatDateOnly, formatDateTime, shouldSendRecurrenceCount } from '../common/helpers';

export const createTask = createAction({
  auth: biginAuth,
  name: 'createTask',
  classification: 'WRITE',
  displayName: 'Create Task',
  description: 'Creates a task in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckRaw,
  propertyGroups: [
    { key: 'task', display: 'section', label: 'Task', icon: 'text', props: ['subject', 'dueDate', 'priority', 'status', 'owner'] },
    { key: 'repeat', display: 'section', label: 'Repeat and Reminders', icon: 'sliders', props: ['enableRecurring', 'recurringInfo', 'enableReminder', 'reminderInfo'] },
    { key: 'related', display: 'section', label: 'Related Record', icon: 'file', props: ['relatedModule', 'relatedTo'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'type', props: ['description', 'tag'] },
  ],
  aiMetadata: { description: 'Creates a new task in Bigin CRM with a subject plus optional due date, owner, priority, status, description, and tags. Supports optional recurrence (daily/weekly/monthly/yearly RRULE) and reminders, and can be linked to a related Contact, Pipeline, or Company record. Use to schedule follow-up work. Not idempotent: each call creates a new task.', idempotent: false },
  props: {
    subject: Property.ShortText({
      displayName: 'Subject',
      placeholder: 'Send the proposal',
      required: true,
    }),
    owner: usersDropdown(),
    dueDate: Property.DateTime({
      displayName: 'Due Date',
      description: 'Only the date is used',
      required: false,
    }),
    enableRecurring: Property.Checkbox({
      displayName: 'Make Task Recurring',
      description: 'Creates a series instead of a single task. Needs a Due Date',
      required: false,
    }),
    recurringInfo: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Recurring Info',
      refreshers: ['enableRecurring'],
      required: false,
      props: async ({ enableRecurring }): Promise<InputPropertyMap> =>
        enableRecurring ? activityProps.recurrence({ kind: 'task' }) : {},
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
        enableReminder ? activityProps.taskReminder() : {},
    }),
    relatedModule: activityProps.relatedModule({ includeContacts: true, defaultValue: 'Contacts' }),
    relatedTo: relatedRecordDropdown(),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    priority: Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      options: {
        options: [
          { label: 'Highest', value: 'Highest' },
          { label: 'High', value: 'High' },
          { label: 'Normal', value: 'Normal' },
          { label: 'Low', value: 'Low' },
          { label: 'Lowest', value: 'Lowest' },
        ],
      },
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      required: false,
      options: {
        options: [
          { label: 'Not Started', value: 'Not Started' },
          { label: 'In Progress', value: 'In Progress' },
          { label: 'Waiting for input', value: 'Waiting on someone else' },
          { label: 'Deferred', value: 'Deferred' },
          { label: 'Completed', value: 'Completed' },
        ],
      },
    }),
    tag: tagsDropdown({ module: 'Tasks' }),
  },
  async run({ auth, propsValue }) {
    const { access_token, data } = auth;
    const api_domain = data['api_domain'];

    const taskData: any = {
      Subject: propsValue.subject,
    };

    if (propsValue.owner) {
      taskData.Owner = { id: propsValue.owner };
    }

    if (propsValue.dueDate) {
      taskData.Due_Date = formatDateOnly(propsValue.dueDate);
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

      taskData.Recurring_Activity = {
        RRULE: rruleParts.join(';') + ';',
      };
    }

    if (propsValue.enableReminder && propsValue.reminderInfo) {
      const reminderInfo = propsValue.reminderInfo as any;

      const reminderAction = reminderInfo.reminderAction || 'EMAIL';
      let alarmValue = `ACTION=${reminderAction}`;

      const reminderTime = reminderInfo.reminderTime || '09:00';

      if (
        propsValue.recurringInfo &&
        reminderInfo.reminderType === 'days_before'
      ) {
        const daysBefore = reminderInfo.reminderDaysBefore || 1;
        alarmValue += `;TRIGGER=P${daysBefore}D;TRIGGER_TIME=${reminderTime}`;
      } else if (
        propsValue.recurringInfo &&
        reminderInfo.reminderType === 'weeks_before'
      ) {
        const weeksBefore = reminderInfo.reminderWeeksBefore || 1;
        alarmValue += `;TRIGGER=P${weeksBefore}W;TRIGGER_TIME=${reminderTime}`;
      } else if (reminderInfo.reminderDateTime) {
        alarmValue += `;TRIGGER=DATE-TIME:${formatDateTime(reminderInfo.reminderDateTime)}`;
      } else {
        throw new Error('Pick When to Remind and fill in its date, or turn the reminder off');
      }

      taskData.Remind_At = {
        ALARM: alarmValue,
      };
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
        ] || 'Contacts';
      taskData.Related_To = { id: propsValue.relatedTo };
      taskData.$related_module = relatedModule;
    }

    if (propsValue.description) {
      taskData.Description = propsValue.description;
    }

    if (propsValue.priority) {
      taskData.Priority = propsValue.priority;
    }

    if (propsValue.status) {
      taskData.Status = propsValue.status;
    }

    if (
      propsValue.tag &&
      Array.isArray(propsValue.tag) &&
      propsValue.tag.length > 0
    ) {
      taskData.Tag = propsValue.tag.map((tagName) => ({ name: tagName }));
    }

    const payload = { data: [taskData] };

    
      const response = await biginApiService.createTask(
        access_token,
        api_domain,
        payload
      );

      assertWriteSucceeded(response.data?.[0]);
      return response.data[0];
    
  },
});