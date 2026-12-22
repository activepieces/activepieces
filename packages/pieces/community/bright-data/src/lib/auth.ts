import { PieceAuth } from '@activepieces/pieces-framework';
import { brightDataClient } from './common/client';

export const brightDataAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: `
**Get your Bright Data API key:**

1. Sign in to Bright Data, or create a free account. The free tier includes 5,000 credits a month. Reading web pages also needs a verified business email and a payment method on the account.
2. Open the [API keys page](https://brightdata.com/cp/setting/users?utm_source=alg&utm_medium=referral&utm_campaign=oss-repos&utm_content=activepieces) in **Account settings**.
3. Create a key with **Admin** permissions, so this piece can set up the zones it needs for you.
4. Copy the key and paste it here.
  `,
  validate: async ({ auth }) => {
    try {
      await brightDataClient.listZones({ apiKey: auth });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Invalid API key' };
    }
  },
});
