import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { fleetCustomApiCall } from './lib/actions/custom-api-call';
import { getHostAction } from './lib/actions/get-host';
import { getScriptResultAction } from './lib/actions/get-script-result';
import { listPolicyHostsAction } from './lib/actions/list-failing-hosts';
import { listActivitiesAction } from './lib/actions/list-activities';
import { listHostsAction } from './lib/actions/list-hosts';
import { listPoliciesAction } from './lib/actions/list-policies';
import { listSoftwareAction } from './lib/actions/list-software';
import { listVulnerableSoftwareAction } from './lib/actions/list-vulnerabilities';
import { lockHostAction } from './lib/actions/lock-host';
import { runScriptAction } from './lib/actions/run-script';
import { unlockHostAction } from './lib/actions/unlock-host';
import { fleetAuth } from './lib/auth';
import { newActivityTrigger } from './lib/triggers/new-activity';
import { newActivityWebhookTrigger } from './lib/triggers/new-activity-webhook';
import { policyFailingHostTrigger } from './lib/triggers/policy-failed';

export const fleet = createPiece({
  displayName: 'Fleet',
  description: 'Open-source device management (fleetdm.com) for macOS, Windows, Linux and mobile devices.',
  minimumSupportedRelease: '0.88.2',
  logoUrl: 'https://cdn.activepieces.com/pieces/fleet.png',
  categories: [PieceCategory.DEVELOPER_TOOLS],
  auth: fleetAuth,
  authors: ['OdaiAhmed99'],
  actions: [
    listHostsAction,
    getHostAction,
    runScriptAction,
    getScriptResultAction,
    lockHostAction,
    unlockHostAction,
    listPoliciesAction,
    listPolicyHostsAction,
    listSoftwareAction,
    listVulnerableSoftwareAction,
    listActivitiesAction,
    fleetCustomApiCall,
  ],
  triggers: [newActivityTrigger, newActivityWebhookTrigger, policyFailingHostTrigger],
});
