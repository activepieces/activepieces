import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { smartSuiteClient } from './common/client';

export const smartsuiteAuth = PieceAuth.CustomAuth({
	description:
		'1. In SmartSuite, open **My Profile → API Key** from the top-right menu and copy the key.\n2. Your **Account ID** is the part of your workspace URL after app.smartsuite.com/. For https://app.smartsuite.com/xyz/home it is **xyz**.',
	required: true,
	props: {
		apiKey: PieceAuth.SecretText({
			displayName: 'API Key',
			description: 'From My Profile → API Key in SmartSuite.',
			required: true,
		}),
		accountId: Property.ShortText({
			displayName: 'Account ID',
			description: 'The part of your workspace URL after app.smartsuite.com/.',
			placeholder: 'xyz',
			required: true,
		}),
	},
	validate: async ({ auth }) => {
		try {
			await smartSuiteClient.request<unknown>({
				credentials: { apiKey: auth.apiKey, accountId: auth.accountId },
				method: HttpMethod.GET,
				path: '/solutions/',
				operation: 'check credentials',
			});
			return { valid: true };
		} catch (error) {
			return { valid: false, error: validationMessage(error) };
		}
	},
});

function validationMessage(error: unknown): string {
	const status = smartSuiteClient.statusOf(error);
	if (status === 401 || status === 403) {
		return 'Invalid Credentials. Check the API key and the Account ID.';
	}
	if (status === 402) {
		return 'This SmartSuite workspace has no API access: its trial or plan has expired or does not include the API.';
	}
	return `Could not reach SmartSuite to check the credentials: ${error instanceof Error ? error.message : String(error)}`;
}
