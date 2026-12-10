import { createAction, Property, OAuth2PropertyValue } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { quickbooksAuth } from '../lib/auth';
import { quickbooksApiCall, quickbooksQuery, QuickbooksEntityResponse } from '../lib/common';
import { QuickbooksCustomer, QuickbooksPayment, QuickbooksRef } from '../lib/types';

export const recordPaymentAction = createAction({
	auth: quickbooksAuth,
	name: 'record_payment',
	classification: 'WRITE',
	displayName: 'Record Payment',
	description: 'Records a customer payment, optionally applied to invoices.',
	audience: 'both',
	aiMetadata: {
		description: 'Record a payment received from a customer for a given total amount. Optionally apply the payment to one or more specific invoices by their transaction Id, set the deposit-to account, payment date, and reference number. If no invoices are specified, QuickBooks leaves the amount unapplied. Not idempotent: each call creates a new payment, so guard against duplicates.',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'payment',
			display: 'section',
			label: 'Payment',
			icon: 'user',
			props: ['customerRef', 'totalAmount'],
		},
		{
			key: 'apply',
			display: 'section',
			label: 'Applied To',
			icon: 'file',
			props: ['lineItems'],
		},
		{
			key: 'details',
			display: 'section',
			label: 'Details',
			icon: 'calendar',
			props: ['txnDate', 'paymentRefNum', 'depositToAccountId', 'privateNote'],
		},
	],
	props: {
		customerRef: Property.Dropdown({
			auth: quickbooksAuth,
			displayName: 'Customer',
			description: 'The customer who paid.',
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
		totalAmount: Property.Number({
			displayName: 'Total Amount',
			description: 'The full amount received.',
			required: true,
		}),
		lineItems: Property.Array({
			displayName: 'Apply to Invoices',
			description: 'Empty: the payment stays unapplied.',
			required: false,
			properties: {
				invoiceId: Property.ShortText({
					displayName: 'Invoice ID',
					description: "The invoice's ID, as returned by Find Invoice.",
					required: true,
				}),
				amount: Property.Number({
					displayName: 'Amount Applied',
					description: 'The amount of this payment to apply to the invoice.',
					required: true,
				}),
			},
		}),
		depositToAccountId: Property.ShortText({
			displayName: 'Deposit To Account ID',
			description: 'Empty: Undeposited Funds. Find Account returns account IDs.',
			placeholder: '35',
			required: false,
		}),
		txnDate: Property.DateTime({
			displayName: 'Payment Date',
			description: 'Empty: today.',
			required: false,
			width: 'half',
		}),
		paymentRefNum: Property.ShortText({
			displayName: 'Reference Number',
			description: 'Such as a check number.',
			placeholder: '1045',
			required: false,
			width: 'half',
		}),
		privateNote: Property.LongText({
			displayName: 'Private Memo',
			description: 'Internal note about the payment.',
			required: false,
		}),
	},
	async run(context) {
		const { access_token } = context.auth;
		const companyId = context.auth.props?.['companyId'] as string;

		const props = context.propsValue;

		const lines = ((props['lineItems'] as any[]) ?? []).map((line) => ({
			Amount: line['amount'],
			LinkedTxn: [{ TxnId: line['invoiceId'], TxnType: 'Invoice' }],
		}));

		const paymentPayload: Partial<QuickbooksPayment> = {
			CustomerRef: { value: props['customerRef'] } as QuickbooksRef,
			TotalAmt: props['totalAmount'],
			...(lines.length > 0 && { Line: lines }),
			...(props['depositToAccountId'] && {
				DepositToAccountRef: { value: props['depositToAccountId'] } as QuickbooksRef,
			}),
			...(props['txnDate'] && { TxnDate: props['txnDate'].split('T')[0] }),
			...(props['paymentRefNum'] && { PaymentRefNum: props['paymentRefNum'] }),
			...(props['privateNote'] && { PrivateNote: props['privateNote'] }),
		};

		// https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/payment#create-a-payment
		const response = await quickbooksApiCall<{
			Payment: QuickbooksPayment;
			time: string;
			Fault?: { Error: { Message: string; Detail?: string; code: string }[]; type: string };
		}>({
			accessToken: access_token,
			companyId,
			method: HttpMethod.POST,
			resourceUri: '/payment',
			body: paymentPayload,
		});

		if (response.Fault) {
			throw new Error(
				`QuickBooks API Error recording payment: ${response.Fault.Error.map(
					(e: any) => e.Message,
				).join(', ')} - Detail: ${response.Fault.Error.map((e: any) => e.Detail).join(', ')}`,
			);
		}

		return response.Payment;
	},
});
