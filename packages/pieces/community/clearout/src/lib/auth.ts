import { PieceAuth } from '@activepieces/pieces-framework';
import { getCredits } from './api';
import * as z from 'zod/mini'
import { HttpError, propsValidation } from '@activepieces/pieces-common';

export type ClearoutAuthType = { apiKey: string };

export const clearoutAuth = PieceAuth.CustomAuth({
  description: `To get your API token:
1. Log in to [Clearout](https://app.clearout.io/developer/api/list).
2. Go to **Developer > API**.
3. Click **Create API Token** and copy the token.`,
  props: {
    apiKey: PieceAuth.SecretText({
      displayName: 'API Token',
      description: 'Found in Clearout under Developer > API.',
      required: true,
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
        error: describeAuthError(e),
      };
    }
  },
  required: true,
});

const validateAuth = async (auth: ClearoutAuthType) => {
  await propsValidation.validateZod(auth, {
    apiKey: z.string().check(z.minLength(1)),
  });

  await getCredits(auth);
};

function describeAuthError(error: unknown): string {
  if (error instanceof HttpError) {
    const { status, body } = error.response;
    const vendorMessage = readVendorMessage(body);
    if (status === 401) {
      const reason = vendorMessage ? ` (${vendorMessage})` : '';
      return `Clearout did not accept this API token${reason}. Create a new one in Clearout under Developer > API.`;
    }
    return `Clearout answered with an error (HTTP ${status})${
      vendorMessage ? `: ${vendorMessage}` : ''
    }`;
  }
  return error instanceof Error ? error.message : String(error);
}

function readVendorMessage(body: unknown): string {
  if (typeof body !== 'object' || body === null || !('error' in body)) {
    return '';
  }
  const { error } = body;
  if (typeof error !== 'object' || error === null || !('message' in error)) {
    return '';
  }
  return typeof error.message === 'string' ? error.message : '';
}
