import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';
import { fleetLock, LockResult } from './lock-host';

export const unlockHostAction = createAction({
  auth: fleetAuth,
  name: 'unlock_host',
  classification: 'WRITE',
  displayName: 'Unlock Host',
  description: 'Unlocks a locked host (Fleet Premium). For macOS hosts it returns the PIN to type on the device.',
  audience: 'both',
  aiMetadata: {
    description:
      'Unlock one locked Fleet host (Fleet Premium). Windows/Linux get an unlock command; macOS returns the unlock PIN to enter on the device. Pass the host as a serial number, UUID or hostname, or as id:<n> with the numeric id from List or Search Hosts or List Hosts by Policy Result (for example id:42). Fails if the host is already unlocked or a lock/wipe is still pending.',
    idempotent: false,
  },
  props: {
    host: fleetProps.host(),
  },
  outputSchema: { fields: fleetLock.lockFields() },
  async run(context) {
    return unlockHost({ auth: context.auth.props, host: context.propsValue.host });
  },
});

export const fleetUnlock = { unlockHost };

async function unlockHost({ auth, host }: { auth: FleetCredentials; host: unknown }): Promise<LockResult> {
  const hostValue = fleetClient.readHostInput(host);
  const majorVersion = await fleetClient.getMajorVersion(auth);
  const hostId = await fleetClient.resolveHostId({ auth, host: hostValue, majorVersion });
  const post = (path: string) => fleetClient.request<unknown>({ auth, method: HttpMethod.POST, path });
  const response = await fleetLock.withFriendlyErrors(() =>
    fleetClient.withVersionFallback({ majorVersion, v5: () => post(`/hosts/${hostId}/unlock`), v4: () => post(`/mdm/hosts/${hostId}/unlock`) }),
  );
  return fleetLock.mapLockResponse({ body: response.body, hostId, pendingAction: 'unlock' });
}
