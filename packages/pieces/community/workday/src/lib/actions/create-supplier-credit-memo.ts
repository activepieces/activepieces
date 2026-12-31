import { Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const createSupplierCreditMemoAction = createAction({
	auth: workdayAuth,
	name: 'create_supplier_credit_memo',
	classification: 'WRITE',
	displayName: 'Create Supplier Credit Memo',
	description: 'Creates a new supplier credit memo in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Submits a supplier invoice adjustment (credit memo) against a supplier (by WID) with an adjustment date and control-total amount, plus an optional memo. Use to record a credit owed by a supplier. Not idempotent: each call submits a separate credit memo.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'supplier',
			display: 'section',
			label: 'Supplier',
			icon: 'users',
			props: ['approvalNotice', 'connectionNotice', 'supplierId'],
		},
		{
			key: 'credit_memo',
			display: 'section',
			label: 'Credit memo',
			icon: 'file',
			props: ['memoDate', 'amount', 'description'],
		},
	],
	props: {
		approvalNotice: workdayProps.approvalWarning({
			effect: 'The credit memo is submitted right away.',
		}),
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		supplierId: workdayProps.workdayId({
			displayName: 'Supplier ID',
			required: true,
		}),
		memoDate: workdayProps.dateText({
			displayName: 'Memo Date',
			required: true,
			width: 'half',
		}),
		amount: Property.ShortText({
			displayName: 'Amount',
			description: 'Number without a currency sign or commas.',
			placeholder: '1250.00',
			required: true,
			width: 'half',
		}),
		description: Property.LongText({
			displayName: 'Description',
			description: 'Saved as the memo on the document.',
			required: false,
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.createSupplierCreditMemo({
			auth,
			supplierId: propsValue.supplierId,
			memoDate: propsValue.memoDate,
			amount: propsValue.amount,
			description: propsValue.description,
		});
	},
});
