import { createAction, OAuth2PropertyValue, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { quickbooksAuth } from '../lib/auth';
import { quickbooksApiCall, quickbooksQuery, QuickbooksEntityResponse } from '../lib/common';
import { QuickbooksTerm, QuickbooksVendor } from '../lib/types';

export const createVendorAction = createAction({
	auth: quickbooksAuth,
	name: 'create_vendor',
	classification: 'WRITE',
	displayName: 'Create Vendor',
	description: 'Creates a vendor you buy from or pay.',
	audience: 'both',
	aiMetadata: {
		description: 'Create a new QuickBooks vendor with a display name and optional company name, email, phone, billing address, 1099 tracking flag, tax identifier, account number, and payment term. Not idempotent: each call creates a new vendor, so guard against duplicates (e.g. with Find Vendor first).',
		idempotent: false,
	},
	propertyGroups: [
		{
			key: 'vendor',
			display: 'section',
			label: 'Vendor',
			icon: 'user',
			props: ['displayName', 'companyName'],
		},
		{
			key: 'contact',
			display: 'section',
			label: 'Contact',
			icon: 'inbox',
			props: ['email', 'phone'],
		},
		{
			key: 'address',
			display: 'section',
			label: 'Billing Address',
			icon: 'location',
			props: ['billAddrLine1', 'billAddrCity', 'billAddrState', 'billAddrPostalCode'],
		},
		{
			key: 'tax',
			display: 'section',
			label: 'Tax and Terms',
			icon: 'tag',
			props: ['vendor1099', 'taxIdentifier', 'acctNum', 'termRef'],
		},
	],
	props: {
		displayName: Property.ShortText({
			displayName: 'Display Name',
			description: 'Must be unique across vendors, customers and employees.',
			placeholder: 'Books by Bessie',
			required: true,
		}),
		companyName: Property.ShortText({
			displayName: 'Company Name',
			placeholder: "Bessie's Books LLC",
			required: false,
		}),
		email: Property.ShortText({
			displayName: 'Email',
			placeholder: 'ap@example.com',
			required: false,
			width: 'half',
		}),
		phone: Property.ShortText({
			displayName: 'Phone',
			placeholder: '(555) 555-0100',
			required: false,
			width: 'half',
		}),
		billAddrLine1: Property.ShortText({
			displayName: 'Street',
			placeholder: '123 Main St',
			required: false,
		}),
		billAddrCity: Property.ShortText({
			displayName: 'City',
			required: false,
			width: 'half',
		}),
		billAddrState: Property.ShortText({
			displayName: 'State',
			description: 'State or province code.',
			placeholder: 'CA',
			required: false,
			width: 'half',
		}),
		billAddrPostalCode: Property.ShortText({
			displayName: 'Postal Code',
			placeholder: '94043',
			required: false,
		}),
		vendor1099: Property.Checkbox({
			displayName: 'Track for 1099',
			description: 'Include this vendor in 1099 reporting.',
			required: false,
			defaultValue: false,
		}),
		taxIdentifier: Property.ShortText({
			displayName: 'Tax ID',
			description: "The vendor's SSN or EIN.",
			required: false,
		}),
		acctNum: Property.ShortText({
			displayName: 'Account Number',
			description: 'Your account number with this vendor. Printed on checks.',
			required: false,
		}),
		termRef: Property.Dropdown({
			auth: quickbooksAuth,
			displayName: 'Payment Term',
			description: "Default payment terms for this vendor's bills.",
			required: false,
			refreshers: [],
			options: async ({ auth }) => {
				if (!auth) {
					return { disabled: true, placeholder: 'Connect your account first', options: [] };
				}
				const { access_token, props } = auth as OAuth2PropertyValue;
				const companyId = props?.['companyId'] as string;
				const query = `SELECT Id, Name FROM Term MAXRESULTS 1000`;
				const response = await quickbooksQuery<QuickbooksEntityResponse<QuickbooksTerm>>({
					accessToken: access_token,
					companyId,
					query,
				});

				if (response.Fault) {
					return { disabled: true, placeholder: 'Unable to load payment terms', options: [] };
				}

				const terms = response.QueryResponse?.['Term'] ?? [];
				return {
					disabled: false,
					options: terms.map((term) => ({ label: term.Name, value: term.Id })),
				};
			},
		}),
	},
	async run(context) {
		const { access_token } = context.auth;
		const companyId = context.auth.props?.['companyId'] as string;

		if (!companyId) {
			throw new Error('Realm ID not found in authentication data. Please reconnect your account.');
		}

		const props = context.propsValue;

		const billAddr =
			props['billAddrLine1'] || props['billAddrCity'] || props['billAddrState'] || props['billAddrPostalCode']
				? {
						...(props['billAddrLine1'] && { Line1: props['billAddrLine1'] }),
						...(props['billAddrCity'] && { City: props['billAddrCity'] }),
						...(props['billAddrState'] && { CountrySubDivisionCode: props['billAddrState'] }),
						...(props['billAddrPostalCode'] && { PostalCode: props['billAddrPostalCode'] }),
				  }
				: undefined;

		const vendorPayload: Partial<QuickbooksVendor> = {
			DisplayName: props['displayName'],
			...(props['companyName'] && { CompanyName: props['companyName'] }),
			...(props['email'] && { PrimaryEmailAddr: { Address: props['email'] } }),
			...(props['phone'] && { PrimaryPhone: { FreeFormNumber: props['phone'] } }),
			...(billAddr && { BillAddr: billAddr }),
			...(props['vendor1099'] !== undefined && { Vendor1099: props['vendor1099'] }),
			...(props['taxIdentifier'] && { TaxIdentifier: props['taxIdentifier'] }),
			...(props['acctNum'] && { AcctNum: props['acctNum'] }),
			...(props['termRef'] && { TermRef: { value: props['termRef'] } }),
		};

		// https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/vendor#create-a-vendor
		const response = await quickbooksApiCall<{
			Vendor: QuickbooksVendor;
			time: string;
			Fault?: { Error: { Message: string; Detail?: string; code: string }[]; type: string };
		}>({
			accessToken: access_token,
			companyId,
			method: HttpMethod.POST,
			resourceUri: '/vendor',
			body: vendorPayload,
		});

		if (response.Fault) {
			throw new Error(
				`QuickBooks API Error creating vendor: ${response.Fault.Error.map(
					(e) => e.Message,
				).join(', ')} - Detail: ${response.Fault.Error.map((e) => e.Detail).join(', ')}`,
			);
		}

		return response.Vendor;
	},
});
