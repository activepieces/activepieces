import { createAction, Property } from '@activepieces/pieces-framework';
import { confluenceAuth } from '../auth';
import { confluenceApi } from '../common/api';
import { findUserOutputSchema } from '../output-schemas';

export const findUserAction = createAction({
	auth: confluenceAuth,
	name: 'find-user',
	outputSchema: findUserOutputSchema,
	classification: 'SEARCH',
	displayName: 'Find User',
	description: 'Finds Confluence users by name or account ID.',
	audience: 'both',
	aiMetadata: { description: 'Searches Confluence users by a keyword matched against full name or account ID (via CQL), returning matching user records plus a found flag and count. Use to resolve a person\'s name to a Confluence account ID (email search is not supported). Read-only and idempotent.', idempotent: true },
	propertyGroups: [
		{ key: 'search', display: 'section', label: 'Search', icon: 'user', props: ['keyword', 'limit'] },
	],
	props: {
		keyword: Property.ShortText({
			displayName: 'Name or Account ID',
			description: "Full name, or the user's account ID.",
			placeholder: 'Jane Doe',
			required: true,
		}),
		limit: Property.Number({
			displayName: 'Limit',
			description: 'Most users to return.',
			required: false,
			defaultValue: 25,
		}),
	},
	async run(context) {
		const { keyword, limit } = context.propsValue;

		const users = await confluenceApi.searchUsers({ auth: context.auth, keyword, limit });
		return {
			found: users.length > 0,
			count: users.length,
			results: users,
		};
	},
});
