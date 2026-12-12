import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { bindTokenStore } from '../common/client';
import { bettermodeAuth } from '../auth';
import { bettermodeInput } from '../common/input';
import { bettermodeOps } from '../common/operations';
import { allSpacesDropdown } from '../common/props';
import { bettermodeSchemas } from '../common/schemas';

export const addSpaceMemberAction = createAction({
  name: 'add_space_member',
  classification: 'WRITE',
  auth: bettermodeAuth,
  displayName: 'Add Member To Space',
  description: 'Add a member to a space by email',
  audience: 'human',
  aiMetadata: {
    description:
      'Adds the member whose email matches exactly to a space, with the default space role. Agents should use Find Member by Email and Add Members to Space instead. Fails when no member has that exact email. Safe to retry: adding someone already in the space changes nothing.',
    idempotent: true,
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
  outputSchema: bettermodeSchemas.spaceMemberAdded,
  async run(context) {
    bindTokenStore({ credentials: context.auth.props, store: context.store });
    const auth = context.auth.props;
    const spaceId = bettermodeInput.requireText({ value: context.propsValue.spaceId, label: 'Space' });
    const email = bettermodeInput.email({ value: context.propsValue.email, label: 'Email' });
    const member = await bettermodeOps.requireMemberByEmail({ auth, email });
    const added = await bettermodeOps.addSpaceMembers({ auth, spaceId, memberIds: [member.id], roleId: undefined });
    return {
      space_id: spaceId,
      member_id: member.id,
      member_name: member.name,
      member_email: member.email,
      role_name: added[0]?.role_name ?? null,
      added: added.length > 0,
    };
  },
});
