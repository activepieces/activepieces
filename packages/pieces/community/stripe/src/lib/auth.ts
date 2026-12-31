import { AppConnectionType, PieceAuth } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { stripeClient } from './common/client';

export const stripeAuth = PieceAuth.SecretText({
  displayName: 'Secret API Key',
  required: true,
  description:
    'Paste a secret key (sk_live_ or sk_test_) or a restricted key (rk_).\n\n1. In the Stripe Dashboard, open Developers > API keys.\n2. Copy the Secret key, or create a restricted key.\n3. A restricted key needs read access to Customers to connect, and access to everything your flows use.\n4. Paste it here.',
  validate: async ({ auth }) => {
    try {
      await stripeClient.request<unknown>({
        auth: { type: AppConnectionType.SECRET_TEXT, secret_text: auth },
        method: HttpMethod.GET,
        path: `/customers`,
      });
      return {
        valid: true,
      };
    } catch (e) {
      return {
        valid: false,
        error: 'Invalid API Key. Please check the key and try again.',
      };
    }
  },
});
