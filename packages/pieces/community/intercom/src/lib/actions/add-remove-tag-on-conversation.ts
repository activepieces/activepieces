import { intercomAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conversationIdProp, tagIdProp } from '../common/props';
import { intercomClient } from '../common';
import { tagOutputSchema } from '../output-schemas';

export const addOrRemoveTagOnConversationAction = createAction({
	auth: intercomAuth,
	name: 'add-or-remove-tag-on-conversation',
	classification: 'WRITE',
	displayName: 'Add/Remove Tag on Conversation',
	description: 'Attach or remove a tag from a specific conversation.',
	audience: 'human',
	aiMetadata: { description: 'Tag or untag a conversation by conversation ID and tag ID; set the Untag flag to remove rather than add. Adding a tag that is already there changes nothing; removing a tag that is gone can fail, so it is not marked idempotent. Requires an existing tag ID (use List Tags to discover one).', idempotent: false },
	propertyGroups: [
		{ key: 'conversation', display: 'section', label: 'Conversation', icon: 'inbox', props: ['conversationId'] },
		{ key: 'tag', display: 'section', label: 'Tag', icon: 'tag', props: ['tagId', 'untag'] },
	],
	props: {
		conversationId: conversationIdProp('Conversation', true),
		tagId: tagIdProp({ displayName: 'Tag', required: true }),
		untag: Property.Checkbox({
			displayName: 'Remove Tag',
			description: 'Turn on to remove the tag instead of adding it.',
			required: false,
			defaultValue: false,
		}),
	},
	outputSchema: tagOutputSchema,
	async run(context) {
		const client = await intercomClient(context.auth);

		const admin = await client.admins.identify();
		const adminId = admin.id;
		if (context.propsValue.untag) {
			const response = await client.tags.untagConversation({
				conversation_id: context.propsValue.conversationId!,
				tag_id: context.propsValue.tagId!,
				admin_id: adminId,
			});

			return response;
		}

		const response = await client.tags.tagConversation({
			conversation_id: context.propsValue.conversationId!,
			id: context.propsValue.tagId!,
			admin_id: adminId,
		});

		return response;
	},
});
