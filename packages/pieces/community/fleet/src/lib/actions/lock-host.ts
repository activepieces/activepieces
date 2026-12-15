import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, OutputSchemaField, Property } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetApiError, FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';

export const lockHostAction = createAction({
  auth: fleetAuth,
  name: 'lock_host',
  classification: 'DESTRUCTIVE',
  displayName: 'Lock Host',
  description: 'Locks a host (Fleet Premium) the next time it is online.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lock one Fleet host so the end user cannot use it until it is unlocked (Fleet Premium; macOS/iOS need MDM, Windows/Linux need scripts enabled). On Android the lock resets the device PIN to a random 6-digit PIN. Optionally returns the unlock PIN (macOS and Android). Pass the host as a serial number, UUID or hostname, or as id:<n> with the numeric id from List or Search Hosts or List Hosts by Policy Result (for example id:42). Only use when explicitly asked to lock a device; Fleet rejects a second lock while one is pending.',
    idempotent: false,
  },
  props: {
    lock_warning: Property.MarkDown({
      variant: MarkdownVariant.WARNING,
      value: 'The user cannot use the device until it is unlocked. On Android this sets a new random PIN.',
    }),
    host: fleetProps.host(),
    view_pin: fleetProps.yesNo({
      displayName: 'Return Unlock PIN',
      description: 'Return the 6-digit unlock PIN (macOS and Android).',
      defaultValue: 'no',
    }),
  },
  outputSchema: { fields: lockFields() },
  async run(context) {
    return lockHost({ auth: context.auth.props, host: context.propsValue.host, viewPin: context.propsValue.view_pin === 'yes' });
  },
});

export const fleetLock = { lockHost, mapLockResponse, withFriendlyErrors, lockFields };

async function lockHost({ auth, host, viewPin }: { auth: FleetCredentials; host: unknown; viewPin: boolean }): Promise<LockResult> {
  const hostValue = fleetClient.readHostInput(host);
  const majorVersion = await fleetClient.getMajorVersion(auth);
  const hostId = await fleetClient.resolveHostId({ auth, host: hostValue, majorVersion });
  const post = (path: string) => fleetClient.request<unknown>({ auth, method: HttpMethod.POST, path, queryParams: viewPin ? { view_pin: 'true' } : undefined });
  const response = await withFriendlyErrors(() =>
    fleetClient.withVersionFallback({ majorVersion, v5: () => post(`/hosts/${hostId}/lock`), v4: () => post(`/mdm/hosts/${hostId}/lock`) }),
  );
  return mapLockResponse({ body: response.body, hostId, pendingAction: 'lock' });
}

function mapLockResponse({ body, hostId, pendingAction }: { body: unknown; hostId: number; pendingAction: string }): LockResult {
  const raw = fleetClient.isRecord(body) ? body : {};
  return {
    host_id: fleetClient.readNumber(raw['host_id']) ?? hostId,
    device_status: fleetClient.readString(raw['device_status']),
    pending_action: fleetClient.readString(raw['pending_action']) ?? pendingAction,
    unlock_pin: fleetClient.readString(raw['unlock_pin']),
  };
}

async function withFriendlyErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof FleetApiError && (error.status === 409 || error.status === 422 || error.status === 400)) {
      throw new FleetApiError({
        message: `Fleet could not change the lock state: ${error.message} Check that no other lock, unlock or wipe is pending, and that the host has MDM (macOS/iOS) or scripts enabled (Windows/Linux).`,
        status: error.status,
        responseBody: error.responseBody,
      });
    }
    throw error;
  }
}

function lockFields(): OutputSchemaField[] {
  return [
    { key: 'host_id', label: 'Host ID', format: 'number' },
    { key: 'device_status', label: 'Device Status' },
    { key: 'pending_action', label: 'Pending Action' },
    { key: 'unlock_pin', label: 'Unlock PIN' },
  ];
}

export type LockResult = {
  host_id: number;
  device_status: string | null;
  pending_action: string | null;
  unlock_pin: string | null;
};
