import { Property, createAction } from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { clickupCommon } from '../../common';
import { taskComments } from '../../common/task-comments';
import { clickupAuth } from '../../auth';
import { getTaskCommentsOutputSchema } from '../../output-schemas';

export const getClickupTaskComments = createAction({
  auth: clickupAuth,
  name: 'get_task_comments',
  classification: 'SEARCH',
  description: 'Get the comments on a ClickUp task, with their replies.',
  audience: 'human',
  aiMetadata: { description: 'Read-only: retrieve the existing comments on a ClickUp task, with their replies, by its task ID. Use to review discussion or activity on a known task; does not create or modify anything. Safe to call repeatedly.', idempotent: true },
  displayName: 'Get Task Comments',
  props: {
    task_id: Property.ShortText({
      displayName: 'Task ID',
      description:
        'The code at the end of the task URL. Custom IDs such as DEV-42 do not work: map the ID from another ClickUp step instead.',
      placeholder: 'e.g. 86b0x1abc',
      required: true,
    }),
    include_replies: Property.Checkbox({
      displayName: 'Include Replies',
      description:
        'Needs one more request per comment that has replies, for up to 300 comments. Turn off on busy tasks: hundreds of threads can take minutes.',
      required: false,
      defaultValue: true,
    }),
  },
  outputSchema: getTaskCommentsOutputSchema,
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
