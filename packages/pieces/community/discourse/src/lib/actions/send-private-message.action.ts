import { createAction, Property } from '@activepieces/pieces-framework';
import { discourseAuth } from '../auth';
import { discourseOps } from '../common/operations';
import { discourseSchemas } from '../common/schemas';

export const sendPrivateMessage = createAction({
  auth: discourseAuth,
  name: 'send_private_message',
  classification: 'WRITE',
  description: 'Send a private message to users, and optionally to groups.',
  audience: 'both',
  aiMetadata: {
    description:
      'Start a new private message conversation with one or more Discourse users (by username) and/or groups (by group name), with a title and Markdown body. Use to message members directly instead of posting publicly; to reply inside an existing message use Reply to Topic with its topic ID. Recipients get a notification and possibly an email. Each call starts a new conversation, so retries duplicate.',
    idempotent: false,
  },
  displayName: 'Send Private Message',
  props: {
    target_recipients: Property.Array({
      description: 'Usernames to send the message to.',
      displayName: 'Users',
      required: true,
    }),
    target_groups: Property.Array({
      description: 'Group names as in the group URL, /g/<name>.',
      displayName: 'Groups',
      required: false,
    }),
    title: Property.ShortText({
      description: 'Subject line the recipients see.',
      displayName: 'Message Title',
      required: true,
    }),
    raw: Property.LongText({
      description: 'Markdown, at least 10 characters on a default forum.',
      displayName: 'Message Content',
      required: true,
    }),
  },
  propertyGroups: [
    { key: 'recipients', display: 'section', label: 'Send to', icon: 'send', props: ['target_recipients', 'target_groups'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'text', props: ['title', 'raw'] },
  ],
  outputSchema: discourseSchemas.createdPost,
  async run({ auth, propsValue }) {
    return discourseOps.sendPrivateMessage({
      auth: auth.props,
      title: propsValue.title,
      raw: propsValue.raw,
      recipients: propsValue.target_recipients,
      groups: propsValue.target_groups,
    });
  },
});
