import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { ProsperItem, prosperRequest } from '../common/client';

export const getStatisticsAction = createAction({
	auth: prosperSocialAuth,
	name: 'get_statistics',
	classification: 'READ',
	displayName: 'Get Statistics',
	description: 'Gets your audience and content statistics.',
	audience: 'both',
	aiMetadata: {
		description: 'Returns the creator’s current Prosper Social statistics (audience and content totals). Read-only, safe to retry.',
		idempotent: true,
	},
	props: {},
	async run(context) {
		const response = await prosperRequest<ProsperItem<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.GET,
			path: '/statistiques',
		});
		return response.data;
	},
});
