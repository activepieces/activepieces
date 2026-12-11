import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const updateMonitorAction = createAction({
  auth: betterStackAuth,
  name: 'update_monitor',
  displayName: 'Update Monitor',
  description: 'Change the settings of a monitor',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Changes settings of one Better Stack monitor, such as its URL, name, check interval or alert channels. Only the fields that are filled in change; request headers are replaced as a whole. To pause or resume use Pause Monitor or Resume Monitor. Safe to retry.',
    idempotent: true,
  },
  props: {
    monitorId: betterStackProps.monitor({ description: 'The monitor to change.', required: true }),
    ...betterStackProps.monitorFields({ forUpdate: true }),
  },
  async run({ auth, propsValue }) {
    const monitorId = betterStackApi.text(propsValue.monitorId);
    if (monitorId === undefined) {
      throw new Error('Monitor is required.');
    }
    const body = betterStackProps.monitorBody(propsValue);
    if (Object.keys(body).length === 0) {
      throw new Error('Nothing to change. Fill in at least one field to update.');
    }
    return betterStackApi.one({
      token: auth.secret_text,
      method: HttpMethod.PATCH,
      path: `${betterStackApi.PATHS.monitors}/${encodeURIComponent(monitorId)}`,
      body,
    });
  },
});
