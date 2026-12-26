import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelComment, WorkelItem, workelClient } from '../common/client';
import { workelProps } from '../common/props';

export const addComment = createAction({
  auth: workelAuth,
  name: 'add_comment',
  displayName: 'Add Comment to Task',
  description: 'Adds a plain-text comment to a task.',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Posts a plain-text comment on a Workel task, authored as the API key owner. @-mentions are not supported. Each run adds a new comment.',
    idempotent: false,
  },
  props: {
    task_id: workelProps.taskId(),
    body: Property.LongText({
      displayName: 'Comment',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const response = await workelClient.post<WorkelItem<WorkelComment>>({
      apiKey: auth.secret_text,
      path: `/tasks/${encodeURIComponent(propsValue.task_id)}/comments`,
      body: { body: propsValue.body },
    });
    return response.data;
  },
});
