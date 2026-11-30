import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { breachspiderAuth } from './lib/auth';
import { checkDeviceAction } from './lib/actions/check-device';
import { checkDevicesAction } from './lib/actions/check-devices';
import { checkChangesAction } from './lib/actions/check-changes';
import { lookupCveAction } from './lib/actions/lookup-cve';
import { breachspiderCustomApiCallAction } from './lib/actions/custom-api-call';

export const breachspider = createPiece({
  displayName: 'BreachSpider',
  description:
    'Match industrial (ICS/OT) and IT devices to the CVEs that affect their exact firmware version, with the source advisory and vendor fix for each finding.',
  auth: breachspiderAuth,
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://breachspider.com/icon-512.png',
  authors: ['Citedrelevance'],
  categories: [PieceCategory.DEVELOPER_TOOLS],
  actions: [
    checkDeviceAction,
    checkDevicesAction,
    checkChangesAction,
    lookupCveAction,
    breachspiderCustomApiCallAction,
  ],
  triggers: [],
});
