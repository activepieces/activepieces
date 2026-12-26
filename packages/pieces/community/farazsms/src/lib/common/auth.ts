import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { farazsmsClient } from './client';

export const farazsmsAuth = PieceAuth.CustomAuth({
  displayName: 'Connection',
  description: `Connect your Faraz SMS account with an API key.

**How to get your API key:**
1. Log in to the [Faraz SMS panel](https://farazsms.com).
2. Open **Services and Web Service** → **Access Keys**.
3. Create or copy an access key and paste it below.

Requests send the key in the \`Api-Key\` header. Username and password are not used.`,
  required: true,
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description:
        'The Faraz SMS web-service access key. Create it in the panel under Services and Web Service → Access Keys.',
      required: true,
    }),
    lineNumber: Property.ShortText({
      displayName: 'Default Line Number',
      description:
        'Optional default sender line, for example 90008361. Actions use this line when the step leaves Line Number empty.',
      required: false,
    }),
  },
  validate: async ({ auth }) => {
    return farazsmsClient.validateApiKey({ apiKey: auth.apiKey });
  },
});
