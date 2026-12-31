import { createAction } from '@activepieces/pieces-framework';
import { heygenListAll } from '../common/client';
import { heygenAuth } from '../common/auth';

export const listVoicesAction = createAction({
  auth: heygenAuth,
  name: 'list_voices',
  classification: 'SEARCH',
  displayName: 'List Voices',
  description: 'Retrieve a list of all voices that are ready to use.',
  audience: 'both',
  aiMetadata: {
    description: 'Retrieves all voices that are ready to use in the account, leaving out voices still in training or failed. Use to discover voice IDs before composing or generating a video. Takes no input; read-only and idempotent.',
    idempotent: true,
  },
  props: {},
  async run({ auth }) {
    const [privateVoices, publicVoices] = await Promise.all(
      ['private', 'public'].map((type) =>
        heygenListAll<{ status: string; preview_audio_url?: string | null }>({
          apiKey: auth.secret_text,
          resourceUri: '/models/audio/voices',
          query: { type, limit: 100 },
          maxPages: 50,
        }),
      ),
    );

    return {
      data: {
        voices: [...privateVoices.items, ...publicVoices.items]
          .filter((voice) => voice.status === 'ACTIVE')
          .map((voice) => ({
            ...voice,
            preview_audio: voice.preview_audio_url,
          })),
        has_more: privateVoices.hasMore || publicVoices.hasMore,
      },
    };
  },
});
