import { createAction, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeInput } from '../common/input';
import { bettermodeOps } from '../common/operations';
import { invitedSpacesDropdown } from '../common/props';
import { bettermodeSchemas } from '../common/schemas';

export const inviteMemberAction = createAction({
  name: 'invite_member',
  classification: 'WRITE',
  auth: bettermodeAuth,
  displayName: 'Invite Member',
  description: 'Invite someone to the community by email',
  audience: 'human',
  aiMetadata: {
    description:
      'Sends one invitation email to join the community, with an optional name, message and spaces to join. Agents should use Invite Members instead. A real email goes out, and each call sends a new invitation, so retries send duplicates.',
    idempotent: false,
  },
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'Where the invitation is sent.',
      placeholder: 'person@example.com',
      required: true,
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: "The person's name, used in the invitation.",
      required: false,
    }),
    spaceIds: invitedSpacesDropdown,
    message: Property.LongText({
      displayName: 'Invitation Message',
      description: 'A personal message in the email.',
      required: false,
    }),
  },
  outputSchema: bettermodeSchemas.invitation,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const email = bettermodeInput.email({ value: context.propsValue.email, label: 'Email' });
    const name = bettermodeInput.optionalText(context.propsValue.name);
    const [invitation] = await bettermodeOps.inviteMembers({
      auth: context.auth.props,
      invitees: [name === undefined ? { email } : { email, name }],
      message: bettermodeInput.optionalText(context.propsValue.message),
      roleId: undefined,
      spaceIds: bettermodeInput.stringList({ value: context.propsValue.spaceIds, label: 'Spaces' }),
    });
    if (invitation === undefined) {
      throw new Error(`Bettermode did not create an invitation for ${email}.`);
    }
    return invitation;
  },
});
