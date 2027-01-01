import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const updateConversationsBulk = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_conversations_bulk',
  classification: 'WRITE',
  displayName: 'Update Conversations in Bulk',
  description: 'Applies one action to several conversations.',
  audience: 'both',
  aiMetadata: {
    description:
      'One action on up to 100 conversations: resolve, unresolve, archive, unarchive, read, unread, assign (with assigneeMemberId), pin or unpin (pins are your own). Conversations already in that state are skipped; the answer lists the ones that changed.',
    idempotent: true,
  },
  props: {
    threadIds: Property.Array({
      displayName: 'Thread IDs',
      required: true,
      description: 'Conversation ids',
    }),
    action: Property.StaticDropdown({
      displayName: 'Action',
      required: true,
      options: {
        options: [
          { label: 'Resolve', value: 'resolve' },
          { label: 'Unresolve', value: 'unresolve' },
          { label: 'Archive', value: 'archive' },
          { label: 'Unarchive', value: 'unarchive' },
          { label: 'Read', value: 'read' },
          { label: 'Unread', value: 'unread' },
          { label: 'Assign', value: 'assign' },
          { label: 'Pin', value: 'pin' },
          { label: 'Unpin', value: 'unpin' },
        ],
      },
    }),
    assigneeMemberId: Property.ShortText({
      displayName: 'Assignee Member ID',
      required: false,
      description:
        'assign only: Team member id (id from "List Team Members"), "me" for yourself, or null to unassign. Enter none to clear it.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'update_conversations_bulk',
      values: context.propsValue,
      nullable: ['assigneeMemberId'],
      list: undefined,
    });
  },
});
