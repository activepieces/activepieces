import { createPiece } from '@activepieces/pieces-framework';
import actions from './lib/actions';
import { spotifyCustomApiCall } from './lib/actions/custom-api-call';
import { spotifyCommon } from './lib/common';
import triggers from './lib/triggers';

export const spotify = createPiece({
  displayName: 'Spotify',
  description: 'Music for everyone',
  auth: spotifyCommon.authentication,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/spotify.png',
  categories: [],
  authors: [
    'JanHolger',
    'kishanprmr',
    'MoShizzle',
    'abuaboud',
    'jerboa88',
    'Jarva',
    'OdaiAhmed99',
  ],
  actions: [
    ...actions,
    spotifyCustomApiCall,
  ],
  triggers,
});
