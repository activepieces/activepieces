import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { limitQuery, ProsperList, prosperRequest } from '../common/client';

export const listSubscribersAction = createAction({
	auth: prosperSocialAuth,
	name: 'list_subscribers',
	classification: 'SEARCH',
	displayName: 'List Subscribers',
	description: 'Gets your most recent subscribers.',
	audience: 'both',
	aiMetadata: {
		description: 'Lists the creator’s most recent Prosper Social subscribers (up to 50). Read-only, safe to retry.',
		idempotent: true,
	},
	props: {
		limit: Property.Number({
			displayName: 'Limit',
			description: 'How many subscribers to return (1 to 50).',
			required: false,
			defaultValue: 50,
		}),
	},
	async run(context) {
		const response = await prosperRequest<ProsperList<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.GET,
			path: '/abonnes',
			query: limitQuery(context.propsValue.limit),
		});
		return response.data;
	},
});
