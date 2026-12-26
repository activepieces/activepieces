import { PieceAuth } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod, HttpRequest } from '@activepieces/pieces-common';

const markdownDescription = `
To get your access token:

1. In Smartsheet, click **Account** at the bottom of the left menu.
2. Click **Personal Settings**, then open **API Access**.
3. Click **Generate new access token**, name it and click **OK**.
4. Copy the token right away. Smartsheet shows it only once.

API access needs a Smartsheet Business or Enterprise plan. Accounts on Smartsheet's EU or government sites are not supported.
`;

export const smartsheetAuth = PieceAuth.SecretText({
	displayName: 'Access Token',
	description: markdownDescription,
	required: true,
	validate: async ({ auth }) => {
		if (!auth) {
			return {
				valid: false,
				error: 'Access token is required',
			};
		}
		try {
			const request: HttpRequest = {
				method: HttpMethod.GET,
				url: 'https://api.smartsheet.com/2.0/sheets',
				headers: {
					Authorization: `Bearer ${auth}`,
					'Content-Type': 'application/json',
				},
			};
			await httpClient.sendRequest(request);
			return { valid: true };
		} catch (error) {
			return {
				valid: false,
				error:
					'Could not connect. Check that the token is correct and belongs to an account on app.smartsheet.com.',
			};
		}
	},
});
