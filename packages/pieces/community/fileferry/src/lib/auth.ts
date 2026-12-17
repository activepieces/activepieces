import { PieceAuth, tryCatch } from '@activepieces/pieces-framework';
import { fileFerryClient } from './client';

export const fileFerryAuth = PieceAuth.SecretText({
  displayName: 'Upload Token',
  description:
    'Open Settings → Upload token in the FileFerry app. Use the account that will own the files and pay for storage and downloads.',
  required: true,
  async validate({ auth }) {
    const { error } = await tryCatch(() => fileFerryClient.getCredits(auth));
    if (error) {
      return { valid: false, error: error.message };
    }
    return { valid: true };
  },
});
