import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { prosperSocialAuth } from '../auth';
import { ProsperItem, prosperRequest, withoutEmpty } from '../common/client';

export const addSubscriberAction = createAction({
	auth: prosperSocialAuth,
	name: 'add_subscriber',
	classification: 'WRITE',
	displayName: 'Add Subscriber',
	description: 'Adds a person to your Prosper Social subscribers.',
	audience: 'both',
	aiMetadata: {
		description:
			'Adds one email address to the creator’s Prosper Social subscribers, with an optional first name. Use only for people who agreed to receive the creator’s emails. Not guaranteed safe to retry.',
		idempotent: false,
	},
	props: {
		email: Property.ShortText({
			displayName: 'Email',
			description: 'Email address of the subscriber.',
			required: true,
		}),
		firstName: Property.ShortText({
			displayName: 'First Name',
			description: 'First name of the subscriber.',
			required: false,
		}),
	},
	async run(context) {
		const response = await prosperRequest<ProsperItem<Record<string, unknown>>>({
			auth: context.auth,
			method: HttpMethod.POST,
			path: '/abonnes',
			body: withoutEmpty({
				email: context.propsValue.email,
				prenom: context.propsValue.firstName,
			}),
		});
		return response.data;
	},
});
