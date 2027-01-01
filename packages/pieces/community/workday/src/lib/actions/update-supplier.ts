import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const updateSupplierAction = createAction({
	auth: workdayAuth,
	name: 'update_supplier',
	classification: 'WRITE',
	displayName: 'Update Supplier',
	description: 'Updates an existing supplier in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Updates an existing supplier (identified by its supplier WID) in Workday, setting any of name, a tax ID with its Tax ID Type (e.g. USA-EIN; other tax IDs are kept), and payment-terms WID. Use to amend supplier master data. Idempotent: keyed on the supplier ID, so re-sending the same field values converges to the same state.',
		idempotent: true,
	},
	propertyGroups: [
		{
			key: 'supplier',
			display: 'section',
			label: 'Supplier',
			icon: 'users',
			props: ['connectionNotice', 'supplierId'],
		},
		{
			key: 'changes',
			display: 'section',
			label: 'Changes',
			icon: 'sliders',
			props: ['changesNotice', 'supplierName', 'taxId', 'taxIdType', 'paymentTermsId'],
		},
	],
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		supplierId: workdayProps.workdayId({ required: true, displayName: 'Supplier ID' }),
		changesNotice: Property.MarkDown({
			value: 'Empty fields are not sent to Workday.',
			variant: MarkdownVariant.INFO,
		}),
		supplierName: Property.ShortText({
			displayName: 'Supplier Name',
			required: false,
			placeholder: 'Acme Corp',
		}),
		taxId: Property.ShortText({
			displayName: 'Tax ID',
			description: 'Needs a Tax ID Type. Other tax IDs are kept.',
			required: false,
			placeholder: '12-3456789',
			width: 'half',
		}),
		taxIdType: Property.ShortText({
			displayName: 'Tax ID Type',
			description: 'A Tax_ID_Type from Workday.',
			required: false,
			placeholder: 'USA-EIN',
			width: 'half',
		}),
		paymentTermsId: workdayProps.workdayId({ required: false, displayName: 'Payment Terms ID' }),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.updateSupplier({
			auth,
			supplierId: propsValue.supplierId,
			supplierName: propsValue.supplierName,
			taxId: propsValue.taxId,
			taxIdType: propsValue.taxIdType,
			paymentTermsId: propsValue.paymentTermsId,
		});
	},
});
