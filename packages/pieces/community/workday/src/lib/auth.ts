import { AppConnectionType, PieceAuth, Property } from '@activepieces/pieces-framework';

import { workdayApi } from './common/api';

const apiHostDescription = 'Host of the Token Endpoint in View API Clients, without https://.';

const tenantDescription = 'The part after the host in your Workday URL.';

const wwsVersionProperty = Property.ShortText({
	displayName: 'WWS Version',
	description: 'Version of Workday Web Services (SOAP). Empty: v47.0.',
	required: false,
	defaultValue: 'v47.0',
});

export const workdayOAuth2Auth = PieceAuth.OAuth2({
	props: {
		authHost: Property.ShortText({
			displayName: 'Authorization Host',
			description: 'Authorization Endpoint in View API Clients, without https:// and /<tenant>/authorize.',
			required: true,
			defaultValue: 'impl.workday.com',
		}),
		apiHost: Property.ShortText({
			displayName: 'API Host',
			description: apiHostDescription,
			required: true,
			defaultValue: 'wd2-impl-services1.workday.com',
		}),
		tenant: Property.ShortText({
			displayName: 'Tenant',
			description: tenantDescription,
			required: true,
			placeholder: 'acme_impl',
		}),
		isuUsername: Property.ShortText({
			displayName: 'ISU Username',
			description: 'Integration System User, for SOAP actions such as hire or update.',
			required: false,
			placeholder: 'isu_activepieces',
		}),
		isuPassword: PieceAuth.SecretText({
			displayName: 'ISU Password',
			description: 'Password of the Integration System User.',
			required: false,
		}),
		wwsVersion: wwsVersionProperty,
	},
	required: true,
	description: `1. In Workday, run the **Register API Client** task and choose **Authorization Code Grant**.
2. Paste the redirect URL from this window as the Redirection URI.
3. Under Scope, include Staffing, Expenses, Time Tracking and Resource Management. Add System for steps that use WQL, and Help for cases.
4. Save, then copy the Client ID and Client Secret here.

Add ISU credentials below for steps that use SOAP, such as Hire Employee, Update Supplier or Search Business Object.`,
	authUrl: 'https://{authHost}/{tenant}/authorize',
	tokenUrl: 'https://{apiHost}/ccx/oauth2/{tenant}/token',
	scope: ['staffing', 'expenses', 'timeTracking', 'resourceManagement'],
});

export const workdayIsuAuth = PieceAuth.CustomAuth({
	displayName: 'Integration System User',
	description: `Connect with a Workday Integration System User (ISU) instead of OAuth 2.0.

This connection runs SOAP actions (hire, job changes, time off, suppliers, invoices, Call Operation in SOAP mode) and Get Report / Scheduled Report Fetch. Actions that use Workday's REST API or WQL need the OAuth 2.0 connection.

The ISU needs a security group with access to the domains and business processes your flows use. For reports, share the report with the ISU.`,
	required: true,
	props: {
		apiHost: Property.ShortText({
			displayName: 'API Host',
			description: apiHostDescription,
			required: true,
			placeholder: 'wd2-impl-services1.workday.com',
		}),
		tenant: Property.ShortText({
			displayName: 'Tenant',
			description: tenantDescription,
			required: true,
			placeholder: 'acme_impl',
		}),
		username: Property.ShortText({
			displayName: 'Username',
			description: 'The @tenant part is added when missing.',
			required: true,
			placeholder: 'isu_activepieces',
		}),
		password: PieceAuth.SecretText({
			displayName: 'Password',
			description: 'Password of the Integration System User.',
			required: true,
		}),
		wwsVersion: wwsVersionProperty,
	},
	validate: async ({ auth }) => {
		try {
			await workdayApi.getServerTimestamp({
				auth: { type: AppConnectionType.CUSTOM_AUTH, props: auth },
			});
			return { valid: true };
		} catch (e) {
			const message = e instanceof Error ? e.message : String(e);
			if (/invalid username or password/i.test(message)) {
				return { valid: false, error: 'Workday rejected the username or password.' };
			}
			return { valid: false, error: `Could not reach Workday with these details. ${message}` };
		}
	},
});

export const workdayAuth = [workdayOAuth2Auth, workdayIsuAuth];
