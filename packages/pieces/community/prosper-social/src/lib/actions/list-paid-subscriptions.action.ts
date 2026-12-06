import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { limitQuery, ProsperList, prosperRequest } from '../common/client';

export const listPaidSubscriptionsAction = createAction({
	auth: prosperSocialAuth,
	name: 'list_paid_subscriptions',
	classification: 'SEARCH',
	displayName: 'List Paid Subscriptions',
	description: 'Gets your most recent paid subscriptions.',
	audience: 'both',
	aiMetadata: {
		description: 'Lists the creator’s most recent paid subscriptions on Prosper Social (up to 50). Read-only, safe to retry.',
		idempotent: true,
	},
	props: {
		limit: Property.Number({
			displayName: 'Limit',
			description: 'How many paid subscriptions to return (1 to 50).',
			required: false,
			defaultValue: 50,
		}),
	},
	async run(context) {
		const response = await prosperRequest<ProsperList<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.GET,
			path: '/abonnements-payants',
			query: limitQuery(context.propsValue.limit),
		});
		return response.data;
	},
});
