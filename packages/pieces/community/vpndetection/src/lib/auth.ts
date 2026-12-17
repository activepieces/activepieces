import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { PieceAuth } from '@activepieces/pieces-framework';
import { USER_AGENT, VPNDETECTION_API_URL } from './common';

export const vpndetectionAuth = PieceAuth.SecretText({
  displayName: 'API Key',
  description: `Get a free key, with no card, at https://app.vpndetection.io and paste it here.

A free key answers the VPN, Tor and relay flags, location and ASN. A paid plan, at the volume you need, answers more fields, among them hosting, proxy, CDN and bot detection: https://vpndetection.io/pricing`,
  required: true,
  validate: async ({ auth }) => {
    try {
      await httpClient.sendRequest({
        method: HttpMethod.GET,
        url: `${VPNDETECTION_API_URL}/api/v1/entitlement`,
        headers: { Authorization: `Bearer ${auth}`, 'User-Agent': USER_AGENT },
      });
      return { valid: true };
    } catch {
      return { valid: false, error: 'VPNDetection did not accept this API key.' };
    }
  },
});
