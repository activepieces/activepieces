import { HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { extractaApi } from './client';

export const extractaAiAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  required: true,
  description: 'Your Extracta.ai API key, from the API page of the Extracta.ai dashboard.',
  validate: async ({ auth }) => {
    try {
      await extractaApi.request({ apiKey: auth, method: HttpMethod.GET, path: '/credits', operation: 'validate API key' });
      return { valid: true };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : 'Invalid Extracta.ai API key.' };
    }
  },
});

export type ExtractaAiAuth = string;
