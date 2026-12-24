import { HttpError, HttpMethod } from '@activepieces/pieces-common';
import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { talkableClient } from './client';

const markdownDescription = `
Follow these steps:

1. **Log in to your Talkable account:** Open Talkable https://www.talkable.com/login.

2. **Enter the Talkable site slug and API key:** Go to **All site Settings** > **API Settings**, and copy Site ID and API key.
`;

export const talkableAuth = PieceAuth.CustomAuth({
  description: markdownDescription,
  props: {
    site: Property.ShortText({
      displayName: 'Talkable site ID',
      required: true,
    }),
    api_key: PieceAuth.SecretText({
      displayName: 'API key',
      required: true,
    }),
  },
  required: true,
  validate: async ({ auth }) => {
    try {
      const query = { site_slug: auth.site };
      await talkableClient.request({ auth, method: HttpMethod.GET, path: ['campaigns'], query });
      return { valid: true };
    } catch (error) {
      return resultForError(error);
    }
  },
});

function resultForError(error: unknown): { valid: true } | { valid: false; error: string } {
  if (!(error instanceof HttpError)) {
    throw error;
  }
  const { status, body } = error.response;
  const message = apiMessage(body);
  if (status === 400 && message.startsWith('No site found')) {
    return { valid: false, error: 'Talkable has no site with this site ID. Check the site ID.' };
  }
  if (status !== 401) {
    throw error;
  }
  if (message.startsWith('Invalid `api_key`')) {
    return { valid: false, error: 'Talkable did not accept this API key for this site. Check the API key and the site ID.' };
  }
  if (message.startsWith('This Talkable sandbox has no owner')) {
    return { valid: false, error: message };
  }
  return { valid: true };
}

function apiMessage(body: unknown): string {
  const hasMessage = typeof body === 'object' && body !== null && 'error_message' in body;
  return hasMessage && typeof body.error_message === 'string' ? body.error_message : '';
}
