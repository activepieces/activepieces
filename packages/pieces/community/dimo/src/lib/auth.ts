import { PieceAuth, Property } from '@activepieces/pieces-framework';

export const dimoAuth = PieceAuth.CustomAuth({
	description: `1. Sign in to the [DIMO Developer Console](https://console.dimo.org) and create a developer license, or open one.
2. Copy the **Client ID**.
3. Add a **Redirect URI** and copy it exactly.
4. Generate an **API Key** and copy it right away, DIMO shows it only once.`,
	required: true,
	props: {
		clientId: Property.ShortText({
			displayName: 'Client ID',
			description: 'The 0x address shown on your developer license.',
			required: true,
		}),
		redirectUri: Property.ShortText({
			displayName: 'Redirect URI',
			description: 'One of the redirect URIs saved on the license, with https://.',
			required: true,
		}),
		apiKey: PieceAuth.SecretText({
			displayName: 'API Key',
			description: 'The key generated on the license, not the Client ID.',
			required: true,
		}),
	},
});
