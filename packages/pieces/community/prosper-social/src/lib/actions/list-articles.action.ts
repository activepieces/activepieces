import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { limitQuery, ProsperList, prosperRequest } from '../common/client';

export const listArticlesAction = createAction({
	auth: prosperSocialAuth,
	name: 'list_articles',
	classification: 'SEARCH',
	displayName: 'List Articles',
	description: 'Gets your most recent published articles.',
	audience: 'both',
	aiMetadata: {
		description: 'Lists the creator’s most recent published Prosper Social articles (up to 50). Read-only, safe to retry.',
		idempotent: true,
	},
	props: {
		limit: Property.Number({
			displayName: 'Limit',
			description: 'How many articles to return (1 to 50).',
			required: false,
			defaultValue: 50,
		}),
	},
	async run(context) {
		const response = await prosperRequest<ProsperList<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.GET,
			path: '/articles',
			query: limitQuery(context.propsValue.limit),
		});
		return response.data;
	},
});
