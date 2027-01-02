import { createAction } from '@activepieces/pieces-framework';
import { fileFerryAuth } from '../auth';
import { fileFerryClient } from '../client';

export const getCredits = createAction({
  name: 'get_credits',
  classification: 'READ',
  aiMetadata: { idempotent: true },
  displayName: 'Get Credits',
  description:
    'Check remaining storage and download credits without uploading a file.',
  auth: fileFerryAuth,
  props: {},
  outputSchema: {
    fields: [
      {
        key: 'remainingStorageByteDays',
        label: 'Storage Remaining (byte-days)',
        format: 'number',
      },
      {
        key: 'remainingBandwidthBytes',
        label: 'Downloads Remaining (bytes)',
        format: 'number',
      },
    ],
  },
  async run({ auth }) {
    return fileFerryClient.getCredits(auth.secret_text);
  },
});
