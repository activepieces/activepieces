import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { limitQuery, ProsperList, prosperRequest } from '../common/client';

export const listPostsAction = createAction({
	auth: prosperSocialAuth,
	name: 'list_posts',
	classification: 'SEARCH',
	displayName: 'List Posts',
	description: 'Gets your most recent posts.',
	audience: 'both',
	aiMetadata: {
		description: 'Lists the creator’s most recent Prosper Social posts (short updates, up to 50). For long-form content use List Articles. Read-only, safe to retry.',
		idempotent: true,
	},
	props: {
		limit: Property.Number({
			displayName: 'Limit',
			description: 'How many posts to return (1 to 50).',
			required: false,
			defaultValue: 50,
		}),
	},
	async run(context) {
		const response = await prosperRequest<ProsperList<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.GET,
			path: '/posts',
			query: limitQuery(context.propsValue.limit),
		});
		return response.data;
	},
});
