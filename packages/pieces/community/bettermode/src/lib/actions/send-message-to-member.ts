import { createAction, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeInput } from '../common/input';
import { bettermodeOps } from '../common/operations';
import { bettermodeSchemas } from '../common/schemas';

export const sendMessageToMemberAction = createAction({
  name: 'send_message_to_member',
  classification: 'WRITE',
  auth: bettermodeAuth,
  displayName: 'Send Direct Message',
  description: 'Send a private message to a member by email',
  audience: 'human',
  aiMetadata: {
    description:
      'Sends a private chat message from the connected member to the member whose email matches exactly. Agents should use Find Member by Email and Send Direct Message instead. Needs chat enabled on the community plan. Each call sends a new message, so retries send duplicates.',
    idempotent: false,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: "The member's exact email address. The connection must use an admin account to look members up by email.",
      placeholder: 'member@example.com',
      required: true,
    }),
    content: Property.LongText({
      displayName: 'Message',
      description: 'The message text. It is sent from the member of the connection.',
      required: true,
    }),
  },
  outputSchema: bettermodeSchemas.message,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const auth = context.auth.props;
    const email = bettermodeInput.email({ value: context.propsValue.email, label: 'Email' });
    const content = bettermodeInput.requireText({ value: context.propsValue.content, label: 'Message' });
    const member = await bettermodeOps.requireMemberByEmail({ auth, email });
    return bettermodeOps.sendDirectMessage({ auth, recipientId: member.id, content });
  },
});
