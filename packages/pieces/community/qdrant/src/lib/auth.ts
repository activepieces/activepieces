import { PieceAuth, Property } from '@activepieces/pieces-framework';

const qdrantConnectionDescription = `
### Qdrant Cloud
1. Sign in to [Qdrant Cloud](https://cloud.qdrant.io) and create a cluster if you have none.
2. Open **API Keys** for the cluster, create a key and copy it.
3. Open the cluster and copy its **Cluster URL**.

### Self-hosted Qdrant
Use your server's URL and the API key set in its config. See the [Qdrant guides](https://qdrant.tech/documentation/guides/).
`;

export const qdrantAuth = PieceAuth.CustomAuth({
	description: qdrantConnectionDescription,
	props: {
		serverAddress: Property.ShortText({
			displayName: 'Server Address',
			required: true,
			description: 'Your Qdrant URL. Port 6333 is used when none is given or it is 443. A path is ignored.',
			placeholder: 'https://xyz-example.cloud.qdrant.io:6333',
		}),
		key: PieceAuth.SecretText({
			displayName: 'API Key',
			required: true,
			description: 'API key for your Qdrant cluster.',
		}),
	},
	required: true,
});
