import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const getMonitorAction = createAction({
  auth: betterStackAuth,
  name: 'get_monitor',
  displayName: 'Get Monitor',
  description: 'Get the settings and current status of a monitor',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Returns one Better Stack monitor by ID with its settings, its status (up, down, paused, pending, maintenance or validating) and when it was last checked. Use Find Monitors to look one up by URL or name.',
    idempotent: true,
  },
  props: {
    monitorId: betterStackProps.monitor({ description: 'The monitor to get.', required: true }),
  },
  async run({ auth, propsValue }) {
    const monitorId = betterStackApi.text(propsValue.monitorId);
    if (monitorId === undefined) {
      throw new Error('Monitor is required.');
    }
    return betterStackApi.one({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: `${betterStackApi.PATHS.monitors}/${encodeURIComponent(monitorId)}`,
    });
  },
});
