import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeInput } from '../common/input';
import { bettermodeOps } from '../common/operations';
import { allSpacesDropdown } from '../common/props';
import { bettermodeSchemas } from '../common/schemas';

export const removeSpaceMemberAction = createAction({
  name: 'remove_space_member',
  classification: 'DESTRUCTIVE',
  auth: bettermodeAuth,
  displayName: 'Remove Member From Space',
  description: 'Remove a member from a space by email',
  audience: 'human',
  aiMetadata: {
    description:
      'Removes the member whose email matches exactly from a space; they lose access to a private space until re-added. Agents should use Find Member by Email and Remove Members from Space instead. Fails when no member has that exact email or the member is not in the space.',
    idempotent: false,
  },
  props: {
    adminNote: Property.MarkDown({
      value: 'This action needs a connection that uses a Bettermode admin account, or an admin of the space.',
      variant: MarkdownVariant.INFO,
    }),
    spaceId: allSpacesDropdown,
    email: Property.ShortText({
      displayName: 'Email',
      description: "The member's exact email address.",
      placeholder: 'member@example.com',
      required: true,
    }),
  },
  outputSchema: bettermodeSchemas.spaceMemberRemoved,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const auth = context.auth.props;
    const spaceId = bettermodeInput.requireText({ value: context.propsValue.spaceId, label: 'Space' });
    const email = bettermodeInput.email({ value: context.propsValue.email, label: 'Email' });
    const member = await bettermodeOps.requireMemberByEmail({ auth, email });
    const result = await bettermodeOps.removeSpaceMembers({ auth, spaceId, memberIds: [member.id] });
    return { ...result, member_id: member.id, member_name: member.name, member_email: member.email };
  },
});
