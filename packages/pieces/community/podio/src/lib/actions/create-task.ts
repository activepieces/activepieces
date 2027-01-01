import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioUtils } from '../common/utils';
import { podioAuth } from '../auth';
import { createTaskOutputSchema } from '../output-schemas';

export const createTaskAction = createAction({
  auth: podioAuth,
  name: 'create_task',
  outputSchema: createTaskOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Task',
  description: 'Add a new task to an item or workspace with due dates, assignees, and attachments.',
  audience: 'human',
  aiMetadata: { description: 'Creates a Podio task, optionally attached to a reference object (item, status, or another task via the reference type/id) or standalone if no reference is given. Supports due date/time, a responsible assignee, file attachments, labels, reminders, and recurrence. Use to add a to-do; requires task text. Not idempotent — each call creates a new task.', idempotent: false },
  propertyGroups: [
    { key: 'details', display: 'section', label: 'Task details', icon: 'text', props: ['text', 'description'] },
    { key: 'schedule', display: 'section', label: 'Schedule', icon: 'calendar', props: ['dueDate', 'dueTime'] },
    { key: 'people', display: 'section', label: 'People', icon: 'user', props: ['responsible', 'private'] },
    { key: 'extras', display: 'section', label: 'Labels and files', icon: 'tag', props: ['labels', 'labelIds', 'fileIds'] },
    { key: 'destination', display: 'section', label: 'Destination', icon: 'inbox', props: ['orgId', 'spaceId', 'refType', 'appId', 'refId'] },
  ],
  props: {
    text: Property.LongText({
      displayName: 'Task Text',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),

    dueDate: Property.DateTime({
      displayName: 'Due Date',
      description: 'Date only.',
      required: false,
      width: 'half',
      placeholder: '2026-12-31',
    }),
    dueTime: Property.ShortText({
      displayName: 'Due Time',
      description: 'In your Podio time zone.',
      required: false,
      width: 'half',
      placeholder: '14:30:00',
    }),

    responsible: Property.Object({
      displayName: 'Responsible Person',
      description: 'Keys: type (user, mail, profile, space or external) and id.',
      required: false,
    }),
    private: Property.Checkbox({
      displayName: 'Private',
      description: 'Only you and the people on the task can see it.',
      required: false,
      defaultValue: false,
    }),

    labels: Property.Array({
      displayName: 'Labels',
      required: false,
    }),
    labelIds: Property.Array({
      displayName: 'Label IDs',
      description: 'Used only when Labels is empty.',
      required: false,
    }),
    fileIds: Property.Array({
      displayName: 'Attach Files',
      description: 'IDs of files already uploaded to Podio.',
      required: false,
    }),

    orgId: podioProps.orgId({ required: false }),
    spaceId: podioProps.spaceId({ required: false, description: 'Narrows the lists below.' }),
    refType: podioProps.refType({ required: false, description: 'Leave empty for a task on its own.' }),
    appId: podioProps.appId({ required: false, description: 'Only needed to list items to pick from.' }),
    refId: podioProps.refId({ required: false }),

    dueOn: Property.DateTime({
      displayName: 'Due Date and Time',
      description: 'In UTC. Used instead of Due Date and Due Time.',
      required: false,
      placeholder: '2026-12-31 14:30',
      advanced: true,
    }),
    reminder: Property.Object({
      displayName: 'Reminder',
      description: 'Key: remind_delta, in minutes before the due date.',
      required: false,
      advanced: true,
    }),
    recurrence: Property.Object({
      displayName: 'Recurrence',
      description: 'Keys: name (weekly, monthly or yearly), config, step and until. For config, weekly takes {"days": ["monday"]} and monthly {"repeat_on": "day_of_month"}.',
      required: false,
      advanced: true,
    }),
    externalId: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID for this task, from another system.',
      required: false,
      advanced: true,
    }),
    hook: podioProps.hook({ required: false, advanced: true }),
    silent: podioProps.silent({ required: false, advanced: true }),
  },
  async run(context) {
    const { 
      text, 
      description,
      private: isPrivate,
      dueDate,
      dueTime,
      dueOn,
      refType,
      refId,
      responsible,
      fileIds,
      labels,
      labelIds,
      reminder,
      recurrence,
      externalId,
      hook,
      silent
    } = context.propsValue;

    if (!text || typeof text !== 'string' || text.trim().length === 0) {
      throw new Error('Task text is required and cannot be empty.');
    }

    if (refType && !refId) {
      throw new Error('Object is required when Attach To is set. Please select an object from the dropdown.');
    }

    if (!refType && refId) {
      throw new Error('Attach To is required when Object is set. Please choose what to attach to first.');
    }

    if (fileIds && !Array.isArray(fileIds)) {
      throw new Error('Attach Files must be provided as an array of numbers.');
    }

    if (labels && !Array.isArray(labels)) {
      throw new Error('Labels must be provided as an array of strings.');
    }

    if (labelIds && !Array.isArray(labelIds)) {
      throw new Error('Label IDs must be provided as an array of numbers.');
    }

    if (reminder && typeof reminder !== 'object') {
      throw new Error('Reminder must be an object with remind_delta property.');
    }

    if (recurrence && typeof recurrence !== 'object') {
      throw new Error('Recurrence must be an object with name and config properties.');
    }

    const body: CreateTaskBody = {
      text: text.trim(),
    };

    if (description && description.trim()) {
      body.description = description.trim();
    }

    if (typeof isPrivate === 'boolean') {
      body.private = isPrivate;
    }

    if (dueOn) {
      body.due_on = podioUtils.dueOn({ value: dueOn });
    } else if (dueDate || dueTime) {
      if (dueDate) {
        body.due_date = podioUtils.dueDate({ value: dueDate });
      }
      if (dueTime) {
        body.due_time = dueTime;
      }
    }

    if (refType && refId) {
      body.ref_type = refType;
      body.ref_id = refId;
    }

    if (responsible && Object.keys(responsible).length > 0) {
      body.responsible = responsible;
    }

    const usableFileIds = podioUtils.usableIds({ values: fileIds ?? [] });
    if (usableFileIds.length > 0) {
      body.file_ids = usableFileIds;
    }

    const usableLabels = (labels ?? [])
      .filter((label: unknown): label is string => typeof label === 'string' && label.trim().length > 0)
      .map((label: string) => label.trim());
    const usableLabelIds = podioUtils.usableIds({ values: labelIds ?? [] });
    if (usableLabels.length > 0) {
      body.labels = usableLabels;
    } else if (usableLabelIds.length > 0) {
      body.label_ids = usableLabelIds;
    }

    const parsedReminder = podioUtils.reminder({ value: reminder });
    if (parsedReminder) {
      body.reminder = parsedReminder;
    }

    const parsedRecurrence = podioUtils.recurrence({ value: recurrence });
    if (parsedRecurrence) {
      body.recurrence = parsedRecurrence;
    }

    if (externalId && externalId.trim()) {
      body.external_id = externalId.trim();
    }

    const queryParams: QueryParams = {};
    if (typeof hook === 'boolean') {
      queryParams['hook'] = hook.toString();
    }
    if (typeof silent === 'boolean') {
      queryParams['silent'] = silent.toString();
    }

    let path = '/task/';
    
    if (refType && refId) {
      path = `/task/${refType}/${refId}/`;
      
      delete body.ref_type;
      delete body.ref_id;
    }

    return await podioClient.request<{
      task_id: number;
      text: string;
      }>({
      method: HttpMethod.POST,
      auth: context.auth,
      path,
      body,
      query: queryParams,
    });
  },
});

type CreateTaskBody = {
  text: string;
  description?: string;
  private?: boolean;
  due_on?: string;
  due_date?: string;
  due_time?: string;
  ref_type?: string;
  ref_id?: unknown;
  responsible?: Record<string, unknown>;
  file_ids?: unknown[];
  labels?: string[];
  label_ids?: unknown[];
  reminder?: Record<string, unknown>;
  recurrence?: Record<string, unknown>;
  external_id?: string;
};
