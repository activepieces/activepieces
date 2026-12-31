import {
  PieceAuth,
  Property,
} from '@activepieces/pieces-framework';
import { getProducts } from './api';

export type CartloomAuthType = { apiKey: string; domain: string };

export const cartloomAuth = PieceAuth.CustomAuth({
  description:
    'To get your API key:\n1. Log in to your Cartloom Seller Admin.\n2. Go to **Setup > Restful API**.\n3. Copy the API key and paste it below.',
  props: {
    domain: Property.ShortText({
      displayName: 'Cartloom Domain',
      description: 'For https://mycompany.cartloom.com, enter mycompany.',
      placeholder: 'mycompany',
      required: true,
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'From Setup > Restful API in your Cartloom Seller Admin.',
      required: true
    }),
  },
  validate: async ({ auth }) => {
    try {
      await validateAuth(auth);
      return {
        valid: true,
      };
    } catch (e) {
      return {
        valid: false,
        error: (e as Error)?.message,
      };
    }
  },
  required: true,
});

const validateAuth = async (auth: CartloomAuthType) => {
  const response = await getProducts(auth);
  if (response.success !== true) {
    throw new Error(
      'Authentication failed. Please check your domain and API key and try again.'
    );
  }
};
