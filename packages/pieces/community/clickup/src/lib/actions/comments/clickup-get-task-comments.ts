import { Property, createAction } from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { clickupCommon } from '../../common';
import { taskComments } from '../../common/task-comments';
import { clickupAuth } from '../../auth';
import { getTaskCommentsOutputSchema } from '../../output-schemas';

export const clickupGetTaskComments = createAction({
  auth: clickupAuth,
  name: 'clickup_get_task_comments',
  classification: 'SEARCH',
  description: 'Gets comments from a task in ClickUp',
  audience: 'ai',
  aiMetadata: {
    description:
      'Read-only: retrieve the comments on a ClickUp task by its task ID. Use to review discussion or activity on a known task, or to obtain a comment ID to feed Update Comment or Delete Comment. Replies are inside each comment; replies_error on a comment means its replies are missing. Does not modify anything and is safe to call repeatedly.',
    idempotent: true,
  },
  displayName: 'Get Task Comments',
  outputSchema: getTaskCommentsOutputSchema,
  props: {
    task_id: Property.ShortText({
      description:
        'The ID of the task to get. Custom IDs such as DEV-42 do not work: use the ID another ClickUp step returned.',
      displayName: 'Task ID',
      required: true,
    }),
    include_replies: Property.StaticDropdown<string, false>({
      displayName: 'Include Replies',
      description:
        'Needs one more request per comment that has replies, for up to 300 comments. Turn off on busy tasks: hundreds of threads can take minutes. Leave empty for Yes.',
      required: false,
      options: {
        disabled: false,
        options: [
          { label: 'Yes', value: 'yes' },
          { label: 'No', value: 'no' },
        ],
      },
    }),
  },
  async run(configValue) {
    return taskComments.list({
      taskId: configValue.propsValue.task_id,
      includeReplies:
        clickupCommon.optionalBooleanValue(
          configValue.propsValue.include_replies
        ) ?? true,
      accessToken: getAccessTokenOrThrow(configValue.auth),
    });
  },
});
