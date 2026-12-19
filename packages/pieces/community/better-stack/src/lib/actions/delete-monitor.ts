import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const deleteMonitorAction = createAction({
  auth: betterStackAuth,
  name: 'delete_monitor',
  displayName: 'Delete Monitor',
  description: 'Delete a monitor for good',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Permanently deletes one Better Stack monitor: its checks stop, it leaves every status page and its open incidents resolve. It cannot be undone; use Pause Monitor to stop checks for a while. Fails when the monitor does not exist.',
    idempotent: false,
  },
  props: {
    monitorId: betterStackProps.monitor({ description: 'The monitor to delete. This cannot be undone.', required: true }),
  },
  async run({ auth, propsValue }) {
    const monitorId = betterStackApi.text(propsValue.monitorId);
    if (monitorId === undefined) {
      throw new Error('Monitor is required.');
    }
    await betterStackApi.call({
      token: auth.secret_text,
      method: HttpMethod.DELETE,
      path: `${betterStackApi.PATHS.monitors}/${encodeURIComponent(monitorId)}`,
    });
    return { id: monitorId, deleted: true };
  },
});
