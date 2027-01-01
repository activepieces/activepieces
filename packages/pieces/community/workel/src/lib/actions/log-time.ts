import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelItem, WorkelTimeEntry, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelValidation } from '../common/validation';

export const logTime = createAction({
  auth: workelAuth,
  name: 'log_time',
  displayName: 'Log Time',
  description: 'Logs time already spent on a task.',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Records a completed block of time on a Workel task, as the API key owner: duration in minutes, optional start time (defaults to ending now), note and billable flag. There is no live start/stop timer. Each run adds a new time entry.',
    idempotent: false,
  },
  props: {
    task_id: workelProps.taskId(),
    duration_minutes: Property.Number({
      displayName: 'Duration (minutes)',
      required: true,
    }),
    started_at: Property.DateTime({
      displayName: 'Started At',
      description: 'When the work started. Leave empty to log time ending now.',
      required: false,
    }),
    note: Property.LongText({ displayName: 'Note', required: false }),
    billable: Property.Checkbox({
      displayName: 'Billable',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const minutes = Math.round(propsValue.duration_minutes);
    if (!Number.isFinite(minutes) || minutes < 1) {
      throw new Error('Duration must be at least 1 minute.');
    }
    const { isBlank } = workelValidation;
    const body: Record<string, unknown> = {
      task_id: propsValue.task_id,
      duration_seconds: minutes * 60,
      ...(isBlank(propsValue.started_at) ? {} : { started_at: propsValue.started_at }),
      ...(isBlank(propsValue.note) ? {} : { note: propsValue.note }),
      ...(typeof propsValue.billable === 'boolean' ? { billable: propsValue.billable } : {}),
    };

    const response = await workelClient.post<WorkelItem<WorkelTimeEntry>>({
      apiKey: auth.secret_text,
      path: '/time-entries',
      body,
    });
    return response.data;
  },
});
