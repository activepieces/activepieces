import { PieceAuth } from '@activepieces/pieces-framework';
import { send } from './client';
import { headersFor, VPNDETECTION_API_URL } from './common';

export const vpndetectionAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `Get a free key, with no card, at https://app.vpndetection.io and paste it here.

A free key answers the VPN, Tor and relay flags, location and ASN. A paid plan, at the volume you need, answers more fields, among them hosting, proxy, CDN and bot detection: https://vpndetection.io/pricing`,
  required: true,
  validate: async ({ auth }) => {
    try {
      const { status } = await send(`${VPNDETECTION_API_URL}/api/v1/entitlement`, { method: 'GET', headers: headersFor(auth.trim()) });
      if (status === 200) {
        return { valid: true };
      }
      const refused = status === 401 || status === 403;
      return { valid: false, error: refused ? 'VPNDetection did not accept this API key.' : `VPNDetection answered ${status}: try again shortly.` };
    } catch (error) {
      return { valid: false, error: error instanceof Error ? error.message : String(error) };
    }
  },
});
