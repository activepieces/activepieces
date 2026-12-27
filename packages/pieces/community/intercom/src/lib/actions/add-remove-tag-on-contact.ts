import { intercomAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { contactIdProp, tagIdProp } from '../common/props';
import { intercomClient } from '../common';
import { tagOutputSchema } from '../output-schemas';

export const addOrRemoveTagOnContactAction = createAction({
	auth: intercomAuth,
	name: 'add-or-remove-tag-on-contact',
	classification: 'WRITE',
	displayName: 'Add/Remove Tag on Contact',
	description: 'Attach or remove a tag from a specific user.',
	audience: 'human',
	aiMetadata: { description: 'Tag or untag a contact by contact ID and tag ID; set the Untag flag to remove rather than add. Adding a tag that is already there changes nothing; removing a tag that is gone can fail, so it is not marked idempotent. Requires an existing tag ID (use List Tags to discover one).', idempotent: false },
	propertyGroups: [
		{ key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['contactId'] },
		{ key: 'tag', display: 'section', label: 'Tag', icon: 'tag', props: ['tagId', 'untag'] },
	],
	props: {
		contactId: contactIdProp('Contact', 'user', true),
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

		if (context.propsValue.untag) {
			const response = await client.tags.untagContact({
				contact_id: context.propsValue.contactId!,
				tag_id: context.propsValue.tagId!,
			});

			return response;
		}

		const response = await client.tags.tagContact({
			contact_id: context.propsValue.contactId!,
			id: context.propsValue.tagId!,
		});

		return response;
	},
});
