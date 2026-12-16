import { createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelItem, WorkelTask, workelClient } from '../common/client';
import { workelProps } from '../common/props';

export const getTask = createAction({
  auth: workelAuth,
  name: 'get_task',
  displayName: 'Get Task',
  description: 'Gets a task by ID, including its description, cover image and attachments.',
  classification: 'READ',
  aiMetadata: {
    description:
      'Fetches the full current record of one Workel task by ID, including description, cover image and attachments (each with a download URL). Use Find Tasks when you do not know the ID. Read-only.',
    idempotent: true,
  },
  props: {
    task_id: workelProps.taskId(),
  },
  async run({ auth, propsValue }) {
    const response = await workelClient.get<WorkelItem<WorkelTask>>({
      apiKey: auth.secret_text,
      path: `/tasks/${encodeURIComponent(propsValue.task_id)}`,
    });
    return workelClient.flattenTask(response.data);
  },
});
