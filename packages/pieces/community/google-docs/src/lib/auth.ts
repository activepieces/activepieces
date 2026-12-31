import { AppConnectionType, PieceAuth, Property, tryCatch } from '@activepieces/pieces-framework';
import { googleDocsClient } from './common/client';

export const googleDocsAuth = [PieceAuth.OAuth2({
	description: '',
	authUrl: 'https://accounts.google.com/o/oauth2/auth',
	tokenUrl: 'https://oauth2.googleapis.com/token',
	required: true,
	scope: googleDocsClient.scopes,
}), PieceAuth.CustomAuth({
	displayName: 'Service Account (Advanced)',
	description: `Connect with a Google Cloud service account.

**How to get the key:**
1. Open the [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts) → **IAM & Admin** → **Service Accounts**.
2. Create a service account, or pick an existing one.
3. Open **Keys** → **Add key** → **Create new key** → **JSON** and download the file.
4. Share each document with the service account's email, or set up [domain-wide delegation](https://support.google.com/a/answer/162106) and fill in **User Email** below.`,
	required: true,
	props: {
		serviceAccount: PieceAuth.SecretText({
			displayName: 'Service Account JSON Key',
			required: true,
			description: 'Paste the full contents of the downloaded key file.',
		}),
		userEmail: Property.ShortText({
			displayName: 'User Email',
			required: false,
			description: 'Email address of the user to impersonate for domain-wide delegation.',
		}),
	},
	validate: async ({ auth }) => {
		const { error } = await tryCatch(() =>
			googleDocsClient.getAccessToken({
				auth: {
					type: AppConnectionType.CUSTOM_AUTH,
					props: { ...auth },
				},
			}),
		);
		if (error) {
			return {
				valid: false,
				error: error.message,
			};
		}
		return {
			valid: true,
		};
	},
})];
