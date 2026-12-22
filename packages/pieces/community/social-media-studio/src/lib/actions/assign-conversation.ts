import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const assignConversation = createAction({
  auth: socialMediaStudioAuth,
  name: 'assign_conversation',
  classification: 'WRITE',
  displayName: 'Assign Conversation',
  description:
    'Assigns a conversation to a team member, or removes the assignment.',
  audience: 'both',
  aiMetadata: {
    description:
      'Give a conversation to a team member (they are told), or unassign it. The inbox lists it under that member.',
    idempotent: true,
  },
  props: {
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      required: true,
      description:
        'Conversation id (id from "List Conversations" or "Search Messages")',
    }),
    assigneeMemberId: Property.ShortText({
      displayName: 'Assignee Member ID',
      required: true,
      description:
        'Team member id (id from "List Team Members"), "me" for yourself, or null to unassign. Enter none to clear it.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'assign_conversation',
      values: context.propsValue,
      nullable: ['assigneeMemberId'],
      list: undefined,
    });
  },
});
