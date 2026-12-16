import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { watchgooseAuth } from '../..';
import { sanitizeCheck, WatchgooseCheck, watchgooseRequest } from '../common/client';

export const createCheck = createAction({
  name: 'create_check',
  auth: watchgooseAuth,
  displayName: 'Create or Upsert Check',
  description: 'Create or upsert a Watchgoose heartbeat check (Simple interval, Cron, or systemd OnCalendar).',
  props: {
    name: Property.ShortText({
      displayName: 'Check Name',
      required: true,
    }),
    timeout: Property.Number({
      displayName: 'Timeout (seconds)',
      description: 'Expected period in seconds for Simple checks (default 86400). Ignored when Schedule is set.',
      required: false,
      defaultValue: 86400,
    }),
    schedule: Property.ShortText({
      displayName: 'Cron or OnCalendar Schedule',
      description: 'Optional 5-field cron expression (e.g. 0 2 * * *) or systemd OnCalendar schedule.',
      required: false,
    }),
    tz: Property.ShortText({
      displayName: 'Timezone',
      description: 'IANA timezone when Schedule is provided (e.g. UTC, Europe/London).',
      required: false,
      defaultValue: 'UTC',
    }),
    grace: Property.Number({
      displayName: 'Grace Period (seconds)',
      description: 'Seconds a job may run late before alerting.',
      required: false,
      defaultValue: 3600,
    }),
    tags: Property.ShortText({
      displayName: 'Tags',
      description: 'Optional space-separated tags.',
      required: false,
    }),
    desc: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    channels: Property.ShortText({
      displayName: 'Channels',
      description: 'Use * to attach all configured project integrations.',
      required: false,
      defaultValue: '*',
    }),
    upsertByName: Property.Checkbox({
      displayName: 'Upsert Existing Check by Name',
      required: false,
      defaultValue: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      name: propsValue.name,
      grace: propsValue.grace ?? 3600,
    };
    if (propsValue.schedule && propsValue.schedule.trim()) {
      body['schedule'] = propsValue.schedule.trim();
      body['tz'] = (propsValue.tz || 'UTC').trim();
    } else {
      body['timeout'] = propsValue.timeout ?? 86400;
    }
    if (propsValue.tags) body['tags'] = propsValue.tags;
    if (propsValue.desc) body['desc'] = propsValue.desc;
    if (propsValue.channels) body['channels'] = propsValue.channels;
    if (propsValue.upsertByName) body['unique'] = ['name'];

    const check = await watchgooseRequest<WatchgooseCheck>({
      apiKey: auth.secret_text,
      method: HttpMethod.POST,
      path: '/checks/',
      body,
    });
    return sanitizeCheck(check);
  },
});
