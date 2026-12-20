import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { helmateAuth } from '../common/auth';
import { helmateRequest } from '../common/client';

export const listProjects = createAction({
	auth: helmateAuth,
	name: 'list_projects',
	displayName: 'List Projects',
	description: 'List projects the Helmate API key can access.',
	props: {},
	async run(context) {
		return helmateRequest({
			apiKey: context.auth,
			method: HttpMethod.GET,
			path: '/api/v1/projects',
		});
	},
});
