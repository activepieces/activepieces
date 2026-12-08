import {
	createAction,
	Property,
	OAuth2PropertyValue,
} from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { quickbooksAuth } from '../lib/auth';
import { QuickbooksEntityResponse, quickbooksApiCall, quickbooksQuery } from '../lib/common';
import { QuickbooksCustomer, QuickbooksInvoice, QuickbooksRef } from '../lib/types';

export const createInvoiceAction = createAction({
	auth: quickbooksAuth,
	name: 'create_invoice',
	classification: 'WRITE',
	displayName: 'Create Invoice',
	description: 'Creates an invoice for a customer.',
	audience: 'both',
	aiMetadata: {
		description: 'Create a new QuickBooks invoice for a customer with one or more line items (each line needs an amount and an Item/product Id). Optionally set due date, transaction date, invoice number, memos, and email status; setting email status to "Needs To Be Sent" requires a billing email. Not idempotent: each call creates a new invoice, so guard against duplicates.',
		idempotent: false,
	},
	propertyGroups: [
		{ key: 'customer', display: 'section', label: 'Bill To', icon: 'user', props: ['customerRef'] },
		{
			key: 'lines',
			display: 'section',
			label: 'Products and Services',
			icon: 'tag',
			props: ['lineItems'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Details',
			icon: 'calendar',
			props: ['txnDate', 'dueDate', 'docNumber'],
		},
		{
			key: 'email',
			display: 'section',
			label: 'Email',
			icon: 'send',
			props: ['emailStatus', 'billEmail'],
		},
		{
			key: 'notes',
			display: 'section',
			label: 'Notes',
			icon: 'text',
			props: ['customerMemo', 'privateNote'],
		},
	],
	props: {
		customerRef: Property.Dropdown({
			auth: quickbooksAuth,
			description: 'The customer to bill.',
			displayName: 'Customer',
			required: true,
			refreshers: [],
			options: async ({ auth }) => {
				if (!auth) {
					return {
						disabled: true,
						placeholder: 'Connect your account first',
						options: [],
					};
				}
				const { access_token, props } = auth as OAuth2PropertyValue;

				const companyId = props?.['companyId'];

				const query = `SELECT Id, DisplayName FROM Customer STARTPOSITION 1 MAXRESULTS 1000`;

				// https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/customer#query-a-customer
				const response = await quickbooksQuery<QuickbooksEntityResponse<QuickbooksCustomer>>({
					accessToken: access_token,
					companyId,
					query,
				});

				if (response.Fault) {
					throw new Error(
						`QuickBooks API Error: ${response.Fault.Error.map(
							(e: { Message: string }) => e.Message,
						).join(', ')}`,
					);
				}

				const customers = response.QueryResponse?.['Customer'] ?? [];
				return {
					disabled: false,
					options: customers.map((customer) => ({
						label: customer.DisplayName,
						value: customer.Id,
					})),
				};
			},
		}),
		lineItems: Property.Array({
			displayName: 'Line Items',
			description: 'The products or services on the invoice.',
			required: true,
			properties: {
				description: Property.ShortText({
					displayName: 'Description',
					required: false,
				}),
				amount: Property.Number({
					displayName: 'Amount',
					description: 'Line total before tax.',
					required: true,
				}),
				detailType: Property.StaticDropdown({
					displayName: 'Detail Type',
					required: true,
					options: {
						options: [{ label: 'Sales Item Line Detail', value: 'SalesItemLineDetail' }],
					},
					defaultValue: 'SalesItemLineDetail',
				}),
				itemId: Property.ShortText({
					displayName: 'Product/Service ID',
					description: 'The product or service ID. Custom API Call can query Item for it.',
					required: true,
				}),
				quantity: Property.Number({
					displayName: 'Quantity',
					required: false,
				}),
				unitPrice: Property.Number({
					displayName: 'Unit Price',
					description: 'Price per unit. Quantity × Unit Price must equal Amount.',
					required: false,
				}),
			},
		}),
		emailStatus: Property.StaticDropdown({
			displayName: 'Email Status',
			description: 'Flags the invoice to send from QuickBooks later; no email is sent now.',
			required: false,
			options: {
				options: [
					{ label: 'Not Set', value: 'NotSet' },
					{ label: 'Needs To Be Sent', value: 'NeedToSend' },
				],
			},
			defaultValue: 'NotSet',
		}),
		billEmail: Property.ShortText({
			displayName: 'Billing Email',
			description: 'Where QuickBooks sends the invoice. Needed for Needs To Be Sent.',
			placeholder: 'billing@example.com',
			required: false,
		}),
		dueDate: Property.DateTime({
			displayName: 'Due Date',
			description: "Empty: the customer's or company's payment terms.",
			required: false,
			width: 'half',
		}),
		docNumber: Property.ShortText({
			displayName: 'Invoice Number',
			description: 'Empty: the next number, unless custom transaction numbers are on.',
			placeholder: '1037',
			required: false,
		}),
		txnDate: Property.DateTime({
			displayName: 'Invoice Date',
			description: 'Empty: today.',
			required: false,
			width: 'half',
		}),
		privateNote: Property.LongText({
			displayName: 'Private Memo',
			description: 'Internal note. Not shown to the customer.',
			required: false,
		}),
		customerMemo: Property.LongText({
			displayName: 'Customer Memo',
			description: 'Shown to the customer on the invoice and statement.',
			required: false,
		}),
	},
	async run(context) {
		const { access_token } = context.auth;
		const companyId = context.auth.props?.['companyId'] as string;

		const props = context.propsValue;

		if (props['emailStatus'] === 'NeedToSend' && !props['billEmail']) {
			throw new Error('Billing Email is required when Email Status is "Needs To Be Sent".');
		}

		const lineItems = (props['lineItems'] as any[]).map((item: any) => {
			if (item['detailType'] === 'SalesItemLineDetail') {
				if (!item['itemId']) {
					throw new Error('Product/Service ID is required on each line.');
				}
				return {
					Amount: item['amount'],
					DetailType: item['detailType'],
					Description: item['description'],
					SalesItemLineDetail: {
						ItemRef: { value: item['itemId'] } as QuickbooksRef,
						...(item['quantity'] != null && { Qty: item['quantity'] }),
						...(item['unitPrice'] != null && { UnitPrice: item['unitPrice'] }),
					},
				};
			} else {
				return {
					Amount: item['amount'],
					DetailType: item['detailType'],
					Description: item['description'],
				};
			}
		});

		if (lineItems.length === 0) {
			throw new Error('At least one line item is required to create an invoice.');
		}

		const invoicePayload = {
			Line: lineItems,
			CustomerRef: { value: props['customerRef'] } as QuickbooksRef,
			...(props['emailStatus'] && { EmailStatus: props['emailStatus'] }),
			...(props['billEmail'] && { BillEmail: { Address: props['billEmail'] } }),
			...(props['dueDate'] && { DueDate: props['dueDate'].split('T')[0] }),
			...(props['docNumber'] && { DocNumber: props['docNumber'] }),
			...(props['txnDate'] && { TxnDate: props['txnDate'].split('T')[0] }),
			...(props['privateNote'] && { PrivateNote: props['privateNote'] }),
			...(props['customerMemo'] && { CustomerMemo: { value: props['customerMemo'] } }),
		};

		// https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/invoice#create-an-invoice
		const response = await quickbooksApiCall<{
			Invoice: QuickbooksInvoice;
			time: string;
			Fault?: { Error: { Message: string; Detail?: string; code: string }[]; type: string };
		}>({
			accessToken: access_token,
			companyId,
			method: HttpMethod.POST,
			resourceUri: '/invoice',
			body: invoicePayload,
		});

		if (response.Fault) {
			throw new Error(
				`QuickBooks API Error: ${response.Fault.Error.map((e: any) => e.Message).join(
					', ',
				)} - ${response.Fault.Error.map((e: any) => e.Detail).join(', ')}`,
			);
		}

		return response.Invoice;
	},
});
