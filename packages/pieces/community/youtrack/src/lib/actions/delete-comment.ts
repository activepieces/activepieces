import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { youtrackAuth } from '../auth';
import { commentDropdown, issueDropdown } from '../common';
import { youtrackClient } from '../common/client';
import { deleteCommentActionOutputSchema } from '../output-schemas';

export const deleteCommentAction = createAction({
  auth: youtrackAuth,
  name: 'delete_comment',
  classification: 'DESTRUCTIVE',
  outputSchema: deleteCommentActionOutputSchema,
  displayName: 'Delete Comment',
  description: 'Deletes a comment from an issue.',
  audience: 'both',
  aiMetadata: {
    description:
      'Delete one comment from an issue, given the issue ID and the comment ID from List Comments. Not idempotent: a second call may fail because the comment no longer exists.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'comment', display: 'section', label: 'Comment to delete', icon: 'trash', props: ['warning', 'issue', 'comment'] },
  ],
  props: {
    warning: Property.MarkDown({
      variant: MarkdownVariant.WARNING,
      value: 'This deletes the comment for good. It cannot be restored in YouTrack.',
    }),
    issue: issueDropdown,
    comment: commentDropdown,
  },
  async run(context) {
    const issue = youtrackClient.segment({ value: context.propsValue.issue, label: 'Issue' });
    const comment = youtrackClient.segment({ value: context.propsValue.comment, label: 'Comment' });
    await youtrackClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.DELETE,
      path: `/issues/${issue}/comments/${comment}`,
      operation: 'delete the comment',
    });
    return { success: true, issue_id: context.propsValue.issue, comment_id: context.propsValue.comment };
  },
});
