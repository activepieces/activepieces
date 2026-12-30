import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { PdfopsError, request } from './common/client';

export const pdfopsAuth = PieceAuth.SecretText({
	displayName: 'API Key',
	description: `To get your PDFops API key:
1. Open [pdfops.dev/pricing](https://pdfops.dev/pricing?utm_source=activepieces&utm_medium=integration&utm_campaign=credential) and create a free key, or use a paid plan's key.
2. Copy the key and paste it here.`,
	required: true,
	validate: async ({ auth }) => {
		const apiKey = auth.trim();
		if (apiKey === '') {
			return { valid: false, error: 'Enter your PDFops API key.' };
		}
		try {
			// GET /api/usage needs a valid key, answers 401 for a wrong one, and does not use up quota.
			await request({ apiKey, method: HttpMethod.GET, path: '/api/usage' });
			return { valid: true };
		} catch (error) {
			// Only a rejected key fails the check; a network or server problem must not block saving the connection.
			if (error instanceof PdfopsError && (error.status === 401 || error.status === 403)) {
				return { valid: false, error: error.message };
			}
			return { valid: true };
		}
	},
});
