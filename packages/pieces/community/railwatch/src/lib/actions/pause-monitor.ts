import { createAction } from '@activepieces/pieces-framework';
import { railwatchAuth } from '../common/auth';
import { pauseMyMonitor } from '../common/client';
import { watchIdDropdownProp } from '../common/props';

export const pauseMonitorAction = createAction({
  auth: railwatchAuth,
  name: 'pause_monitor',
  classification: 'DESTRUCTIVE',
  displayName: 'Pause Monitor',
  description: 'Pause an active RailWatch monitor by watch ID.',
  audience: 'both',
  aiMetadata: {
    description:
      'Pauses one RailWatch monitor by its watch ID, stopping future change alerts for that monitor. Use find_monitors first to get the ID. Setting the same monitor paused again is safe and leaves it paused.',
    idempotent: true,
  },
  props: {
    watchId: watchIdDropdownProp(true),
  },
  async run(context) {
    const watchId = context.propsValue.watchId;
    if (!watchId) {
      throw new Error('Select a RailWatch monitor to pause.');
    }
    return pauseMyMonitor(context.auth.access_token, {
      watchId,
      active: false,
    });
  },
});
