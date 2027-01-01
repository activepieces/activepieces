import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, InputPropertyMap, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { isRecordId, loadRecordForEdit, recordToUpdateDropdown, relatedRecordDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { activityProps } from '../common/activity-props';
import { moduleFields } from '../common/module-fields';
import { biginApiService } from '../common/request';
import { formatDateOnly, formatDateTime, shouldSendRecurrenceCount } from '../common/helpers';
import { recordChanges } from '../common/record-changes';

export const updateTask = createAction({
  auth: biginAuth,
  name: 'updateTask',
  classification: 'WRITE',
  displayName: 'Update Task',
  description: 'Updates a task in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckRaw,
  propertyGroups: [
    { key: 'record', display: 'section', label: 'Task to Update', icon: 'text', props: ['taskId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'type', props: ['emptyFieldsInfo', 'taskDetails', 'owner', 'tag'] },
    { key: 'repeat', display: 'section', label: 'Repeat and Reminders', icon: 'sliders', props: ['enableRecurring', 'recurringInfo', 'enableReminder', 'reminderInfo'] },
    { key: 'related', display: 'section', label: 'Related Record', icon: 'file', props: ['relatedModule', 'relatedTo'] },
  ],
  aiMetadata: { description: 'Updates an existing task in Bigin CRM, identified by selecting the task; its current fields are prepopulated and any you set are overwritten (subject, owner, due date, priority, status, description, tags), with optional recurrence and reminder settings and a related Contact/Pipeline/Company link. Use to modify a task that already exists. Idempotent: re-sending the same field values leaves the record in the same state.', idempotent: true },
  props: {
    taskId: recordToUpdateDropdown({
      displayName: 'Task',
      description: 'Pick one to load its fields below. If you switch, the old values stay and are sent',
      module: 'Tasks',
      fields: 'Subject,Status,Owner,Due_Date,Description,Priority,Related_To,Tags,Remind_At,Recurring_Activity,$related_module',
      toLabel: (task) => String(task['Subject'] ?? ''),
      emptyMessage: 'No tasks found',
    }),
    emptyFieldsInfo: Property.MarkDown({
      value: 'Only the fields you change are sent. Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    owner: usersDropdown(),
    taskDetails: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Task Details',
      description: 'These fields will be prepopulated with task data',
      refreshers: ['taskId', 'auth'],
      required: true,
      props: async ({ taskId, auth }): Promise<InputPropertyMap> => {
        if (!taskId || !auth) return {};
        const task = await loadRecordForEdit({ auth, module: 'Tasks', selected: taskId });
        const { access_token, data } = auth;
        const response = await biginApiService.fetchModuleFields(
          access_token,
          data['api_domain'],
          'Tasks'
        );

        return moduleFields.build({ response, record: task, skip: SKIPPED_TASK_FIELDS });
      },
    }),
    enableRecurring: Property.Checkbox({
      displayName: 'Make Task Recurring',
      description: 'Turns this task into a repeating series. Needs a Due Date',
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
    relatedModule: Property.Dropdown({
      displayName: 'Related Record Type',
      required: false,
      refreshers: ['auth'],
      defaultValue: 'Contacts',
      auth: biginAuth,
      options: async () => ({
        options: [
          { label: 'Contacts', value: 'Contacts' },
          { label: 'Pipelines', value: 'Pipelines' },
          { label: 'Companies', value: 'Companies' },
        ],
      }),
    }),
    relatedTo: relatedRecordDropdown(),
    tag: tagsDropdown({ module: 'Tasks', description: 'Pick every tag the record should keep' }),
  },
  async run({ auth, propsValue }) {
    const { access_token, data } = auth;
    const api_domain = data['api_domain'];

    const snapshot = recordChanges.parseSelection(propsValue.taskId);
    const changes = recordChanges.pick({
      selected: propsValue.taskId,
      values: propsValue.taskDetails,
      skip: SKIPPED_TASK_FIELDS,
    });
    const details = Object.fromEntries(
      Object.entries(changes).map(([apiName, value]) => [apiName, apiName === 'Due_Date' ? formatDateOnly(String(value)) : value])
    );

    const taskData: Record<string, unknown> = {
      ...details,
      id: snapshot.id,
    };

    if (propsValue.owner) {
      taskData['Owner'] = { id: propsValue.owner };
    }

    if (propsValue.enableRecurring && propsValue.recurringInfo) {
      const formDueDate = propsValue.taskDetails?.['Due_Date'];
      const dueDate = hasValue(formDueDate) ? formDueDate : snapshot['Due_Date'];
      if (!hasValue(dueDate)) {
        throw new Error('Set a Due Date to make this task repeat');
      }

      const recurringInfo = propsValue.recurringInfo as any;
      const rruleParts = [`FREQ=${recurringInfo.freq}`];

      rruleParts.push(`DTSTART=${formatDateOnly(String(dueDate))}`);

      if (recurringInfo.interval) {
        rruleParts.push(`INTERVAL=${recurringInfo.interval}`);
      }

      if (recurringInfo.count && shouldSendRecurrenceCount({ count: recurringInfo.count, until: recurringInfo.until })) {
        rruleParts.push(`COUNT=${recurringInfo.count}`);
      }

      if (recurringInfo.byday) {
        rruleParts.push(`BYDAY=${recurringInfo.byday}`);
      }

      if (recurringInfo.bymonthday) {
        rruleParts.push(`BYMONTHDAY=${recurringInfo.bymonthday}`);
      }

      if (recurringInfo.bysetpos) {
        rruleParts.push(`BYSETPOS=${recurringInfo.bysetpos}`);
      }

      if (recurringInfo.until) {
        rruleParts.push(`UNTIL=${formatDateOnly(recurringInfo.until)}`);
      }

      taskData['Recurring_Activity'] = {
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
        alarmValue += `;TRIGGER=-P${daysBefore}D;TRIGGER_TIME=${reminderTime}`;
      } else if (
        propsValue.recurringInfo &&
        reminderInfo.reminderType === 'weeks_before'
      ) {
        const weeksBefore = reminderInfo.reminderWeeksBefore || 1;
        alarmValue += `;TRIGGER=-P${weeksBefore}W;TRIGGER_TIME=${reminderTime}`;
      } else if (reminderInfo.reminderDateTime) {
        alarmValue += `;TRIGGER=DATE-TIME:${formatDateTime(reminderInfo.reminderDateTime)}`;
      } else {
        throw new Error('Pick When to Remind and fill in its date, or turn the reminder off');
      }

      taskData['Remind_At'] = {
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
      taskData['Related_To'] = { id: propsValue.relatedTo };
      taskData['$related_module'] = relatedModule;
    }

    if (Array.isArray(propsValue.tag) && propsValue.tag.length > 0) {
      taskData['Tag'] = propsValue.tag.map((tagName) => ({ name: tagName }));
    }

    recordChanges.assertAny({ record: taskData });

    const payload = { data: [taskData] };

    
      const response = await biginApiService.updateTask(
        access_token,
        api_domain,
        payload
      );

      assertWriteSucceeded(response.data?.[0]);
      return response.data[0];
    
  },
});

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value.trim() !== '';
  return !Array.isArray(value) || value.length > 0;
}

const SKIPPED_TASK_FIELDS = ['Owner', 'Related_To', '$related_module', 'Recurring_Activity', 'Remind_At'];
