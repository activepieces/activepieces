import { createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const findSupplierPaymentAction = createAction({
	auth: workdayAuth,
	name: 'find_supplier_payment',
	classification: 'SEARCH',
	displayName: 'Find Supplier Payment',
	description: 'Finds supplier payments in Workday using WQL.',
	audience: 'both',
	aiMetadata: {
		description:
			'Searches supplier payments via a Workday Query Language (WQL) query against the supplierPayments dataset. Both filters are optional: supply a supplier ID and/or a specific payment ID to narrow results, or omit both to list all supplier payments. Use to look up a payment or enumerate a supplier’s payments. Read-only and idempotent.',
		idempotent: true,
	},
	propertyGroups: [
		{
			key: 'filters',
			display: 'section',
			label: 'Filters',
			icon: 'filter',
			props: ['connectionNotice', 'supplierId', 'paymentId'],
		},
	],
	props: {
		connectionNotice: workdayProps.connectionNotice({
			connection: 'oauth',
			withIds: true,
			extra: 'Leave both filters empty to list every payment.',
		}),
		supplierId: workdayProps.workdayId({
			required: false,
			displayName: 'Supplier ID',
			description: 'Only payments to this supplier.',
		}),
		paymentId: workdayProps.workdayId({
			required: false,
			displayName: 'Payment ID',
			description: 'Only this payment.',
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.findSupplierPayments({
			auth,
			supplierId: propsValue.supplierId,
			paymentId: propsValue.paymentId,
		});
	},
});
