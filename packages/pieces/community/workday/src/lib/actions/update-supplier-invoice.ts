import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';

import { workdayAuth } from '../auth';
import { workdayApi } from '../common/api';
import { workdayProps } from '../common/props';

export const updateSupplierInvoiceAction = createAction({
	auth: workdayAuth,
	name: 'update_supplier_invoice',
	classification: 'WRITE',
	displayName: 'Update Supplier Invoice',
	description: 'Updates an existing supplier invoice in Workday.',
	audience: 'both',
	aiMetadata: {
		description:
			'Updates an existing supplier invoice (identified by its invoice WID) in Workday, setting any of invoice date, invoice number, and total amount. Use to amend an existing supplier invoice. Idempotent: keyed on the invoice ID, so re-sending the same field values converges to the same state.',
		idempotent: true,
	},
	propertyGroups: [
		{
			key: 'invoice',
			display: 'section',
			label: 'Invoice',
			icon: 'file',
			props: ['connectionNotice', 'invoiceId'],
		},
		{
			key: 'changes',
			display: 'section',
			label: 'Changes',
			icon: 'sliders',
			props: ['changesNotice', 'invoiceNumber', 'invoiceDate', 'total'],
		},
	],
	props: {
		connectionNotice: workdayProps.connectionNotice({ connection: 'isu', withIds: true }),
		invoiceId: workdayProps.workdayId({ required: true, displayName: 'Invoice ID' }),
		changesNotice: Property.MarkDown({
			value: 'Empty fields are not sent to Workday.',
			variant: MarkdownVariant.INFO,
		}),
		invoiceNumber: Property.ShortText({
			displayName: 'Invoice Number',
			required: false,
			placeholder: 'SINV-10000885',
		}),
		invoiceDate: workdayProps.dateText({
			required: false,
			displayName: 'Invoice Date',
			width: 'half',
		}),
		total: Property.ShortText({
			displayName: 'Total Amount',
			description: 'Number without a currency sign or commas.',
			required: false,
			placeholder: '1250.00',
			width: 'half',
		}),
	},
	async run({ auth, propsValue }) {
		return await workdayApi.updateSupplierInvoice({
			auth,
			invoiceId: propsValue.invoiceId,
			invoiceDate: propsValue.invoiceDate,
			invoiceNumber: propsValue.invoiceNumber,
			total: propsValue.total,
		});
	},
});
