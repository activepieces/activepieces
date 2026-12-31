import { createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const findSupplierAction = createAction({
	auth: workdayAuth,
	name: 'find_supplier',
	classification: 'READ',
	displayName: 'Find Supplier',
	description: 'Finds a supplier by ID in Workday using WQL.',
	audience: 'both',
	aiMetadata: {
		description:
			'Looks up a single supplier by its ID via a Workday Query Language (WQL) query against the suppliers dataset, returning the supplier and its name. Use to resolve or verify a supplier when you already have its ID. Read-only and idempotent.',
		idempotent: true,
	},
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'oauth', withIds: true }),
		supplierId: workdayProps.workdayId({ required: true, displayName: 'Supplier ID' }),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.findSupplier({ auth, supplierId: propsValue.supplierId });
	},
});
