import { PieceAuth } from '@activepieces/pieces-framework';

export const zooAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description:
    "To get your API key:\n1. Sign in to Zoo and open the [Developer page](https://zoo.dev/account/developer#api-tokens).\n2. Create an API token.\n3. Copy the token and paste it here.",
});
