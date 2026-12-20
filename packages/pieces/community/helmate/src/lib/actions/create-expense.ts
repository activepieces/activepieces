import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { helmateAuth } from '../common/auth';
import { helmateRequest } from '../common/client';

export const createExpense = createAction({
	auth: helmateAuth,
	name: 'create_expense',
	displayName: 'Create Expense',
	description: 'Creates an expense on a Helmate project.',
	props: {
		projectId: Property.ShortText({
			displayName: 'Project ID',
			required: true,
		}),
		amount: Property.Number({
			displayName: 'Amount',
			required: true,
		}),
		description: Property.ShortText({
			displayName: 'Description',
			required: false,
		}),
		date: Property.ShortText({
			displayName: 'Date',
			description: 'YYYY-MM-DD',
			required: false,
		}),
		vendorName: Property.ShortText({
			displayName: 'Vendor name',
			required: false,
		}),
	},
	async run(context) {
		const { projectId, amount, description, date, vendorName } = context.propsValue;
		return helmateRequest({
			apiKey: context.auth,
			method: HttpMethod.POST,
			path: `/api/v1/projects/${projectId}/expenses`,
			body: {
				amount,
				...(description ? { description } : {}),
				...(date ? { date } : {}),
				...(vendorName ? { vendorName } : {}),
			},
		});
	},
});
