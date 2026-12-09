import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const pauseMonitorAction = pausedAction({
  name: 'pause_monitor',
  displayName: 'Pause Monitor',
  description: 'Stop the checks of a monitor until it is resumed',
  aiDescription:
    'Pauses one Better Stack monitor: it stops checking, opens no incidents and sends no alerts until Resume Monitor is used. Safe to retry.',
  paused: true,
});

export const resumeMonitorAction = pausedAction({
  name: 'resume_monitor',
  displayName: 'Resume Monitor',
  description: 'Start the checks of a paused monitor again',
  aiDescription:
    'Resumes one paused Better Stack monitor, so it checks and alerts again. Better Stack refuses it when the plan has no room for another active monitor. Safe to retry.',
  paused: false,
});

function pausedAction({
  name,
  displayName,
  description,
  aiDescription,
  paused,
}: {
  name: string;
  displayName: string;
  description: string;
  aiDescription: string;
  paused: boolean;
}) {
  return createAction({
    auth: betterStackAuth,
    name,
    displayName,
    description,
    audience: 'both',
    classification: 'WRITE',
    aiMetadata: { description: aiDescription, idempotent: true },
    props: {
      monitorId: betterStackProps.monitor({ description: `The monitor to ${paused ? 'pause' : 'resume'}.`, required: true }),
    },
    async run({ auth, propsValue }) {
      const monitorId = betterStackApi.text(propsValue.monitorId);
      if (monitorId === undefined) {
        throw new Error('Monitor is required.');
      }
      return betterStackApi.one({
        token: auth.secret_text,
        method: HttpMethod.PATCH,
        path: `${betterStackApi.PATHS.monitors}/${encodeURIComponent(monitorId)}`,
        body: { paused },
      });
    },
  });
}
