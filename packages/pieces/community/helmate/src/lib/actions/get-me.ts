import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { helmateAuth } from '../common/auth';
import { helmateRequest } from '../common/client';

export const getMe = createAction({
	auth: helmateAuth,
	name: 'get_me',
	displayName: 'Get Me',
	description: 'Validate the Helmate API key and return account info.',
	props: {},
	async run(context) {
		return helmateRequest({
			apiKey: context.auth,
			method: HttpMethod.GET,
			path: '/api/v1/me',
		});
	},
});
