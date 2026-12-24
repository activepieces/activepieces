import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { assertPublicInstanceUrl, VtigerApiError } from './rest-client';
import { vtwsLogin } from './vtws';

const markdownProperty =
  'To find your Access Key:\n\n1. Sign in to Vtiger CRM.\n2. Click your profile picture (top right) and open **My Preferences**.\n3. Under **User Advanced Options**, copy the **Access Key**.\n\nTreat the key like a password.';

export const vtigerAuth = PieceAuth.CustomAuth({
  description: markdownProperty,
  props: {
    instance_url: Property.ShortText({
      displayName: 'Instance URL',
      description: 'Your Vtiger address only, without /restapi or any other path.',
      placeholder: 'https://yourcompany.od2.vtiger.com',
      required: true,
    }),
    username: Property.ShortText({
      displayName: 'Username',
      description: 'The username or email you sign in to Vtiger with.',
      required: true,
    }),
    password: PieceAuth.SecretText({
      displayName: 'Access Key',
      description: 'In Vtiger under My Preferences, User Advanced Options.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      assertPublicInstanceUrl(auth.instance_url);
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : String(error) };
    }
    try {
      await vtwsLogin(auth);
      return { valid: true };
    } catch (error) {
      if (error instanceof VtigerApiError) {
        return {
          valid: false,
          error: `Vtiger rejected the login (${error.message}). Check the username and access key.`,
        };
      }
      return {
        valid: false,
        error: `Could not reach the Vtiger instance: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  },
  required: true,
});
