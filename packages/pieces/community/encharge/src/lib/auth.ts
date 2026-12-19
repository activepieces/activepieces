import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { enchargeApi } from './common/client';

export const enchargeAuth = PieceAuth.CustomAuth({
  displayName: 'Encharge Connection',
  description: `1. Sign in to Encharge and open **Account** > **Account Info** (https://app.encharge.io/account/info).
2. Copy the **API Key** and paste it below.
3. Optional: copy the **Write Key** from the same page into the Write Key field. The Record Event action then uses it in place of the API key.

The API key is the long key with two dots in it. The Write Key is the short one.`,
  required: true,
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'The API key of your Encharge account, from Account > Account Info.',
      required: true,
    }),
    writeKey: PieceAuth.SecretText({
      displayName: 'Write Key',
      description: 'Optional. The Record Event action uses it when it is filled in, and the API key when it is empty. It is the short key on the same page as the API key.',
      required: false,
    }),
  },
  validate: async ({ auth }) => {
    const writeKey = enchargeApi.text(auth.writeKey);
    if (writeKey !== undefined && enchargeApi.isApiKeyShape(writeKey)) {
      return {
        valid: false,
        error:
          'The Write Key field holds what looks like the API key. The Write Key is the short key under Account > Account Info in Encharge; leave the field empty to use the API key for Record Event.',
      };
    }
    try {
      await enchargeApi.call({ apiKey: auth.apiKey, method: HttpMethod.GET, path: '/accounts/info' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Encharge could not be reached.' };
    }
  },
});
