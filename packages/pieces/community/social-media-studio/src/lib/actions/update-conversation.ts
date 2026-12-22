import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const updateConversation = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_conversation',
  classification: 'WRITE',
  displayName: 'Update Conversation',
  description:
    'Marks a conversation read or unread, and opens, resolves or archives it.',
  audience: 'both',
  aiMetadata: {
    description:
      'Mark a conversation resolved, unresolved (open again) or archived, and/or read or unread. Marking it read also marks it read on the platform where it can.',
    idempotent: true,
  },
  props: {
    threadId: Property.ShortText({
      displayName: 'Thread ID',
      required: true,
      description:
        'Conversation id (id from "List Conversations" or "Search Messages")',
    }),
    threadStatus: Property.StaticDropdown({
      displayName: 'Thread Status',
      required: false,
      description: 'New status',
      options: {
        options: [
          { label: 'Unresolved', value: 'unresolved' },
          { label: 'Resolved', value: 'resolved' },
          { label: 'Archived', value: 'archived' },
        ],
      },
    }),
    isSeen: Property.Checkbox({
      displayName: 'Is Seen',
      required: false,
      description: 'true: read. false: unread.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'update_conversation',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
