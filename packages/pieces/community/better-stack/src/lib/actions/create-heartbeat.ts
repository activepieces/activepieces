import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const createHeartbeatAction = createAction({
  auth: betterStackAuth,
  name: 'create_heartbeat',
  displayName: 'Create Heartbeat',
  description: 'Create a heartbeat that alerts when a scheduled job stops reporting in',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a Better Stack heartbeat and returns its URL. A cron job or service requests that URL every period; an incident opens when a request is later than the period plus the grace time. Each call creates a new heartbeat, so a retry duplicates it.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      description: 'A name for the job this heartbeat watches, for example Nightly backup.',
      required: true,
    }),
    period: Property.Number({
      displayName: 'Expected Every (Seconds)',
      description: 'How often the job reports in, in seconds: 3600 for hourly, 86400 for daily. At least 30.',
      required: true,
    }),
    grace: Property.Number({
      displayName: 'Grace Time (Seconds)',
      description: 'How late the job may report in before it counts as missed, in seconds. For example 300 for 5 minutes.',
      required: true,
    }),
    ...betterStackProps.alertSwitches({ forUpdate: false }),
  },
  async run({ auth, propsValue }) {
    return betterStackApi.one({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: betterStackApi.PATHS.heartbeats,
      body: {
        name: propsValue.name,
        period: propsValue.period,
        grace: propsValue.grace,
        ...betterStackProps.alertBody(propsValue),
      },
    });
  },
});
