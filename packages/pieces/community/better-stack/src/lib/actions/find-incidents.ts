import { createAction, Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackProps } from '../common/props';

export const findIncidentsAction = createAction({
  auth: betterStackAuth,
  name: 'find_incidents',
  displayName: 'Find Incidents',
  description: 'List incidents, optionally by date, monitor or state',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists Better Stack incidents as rows, newest first, optionally only those that started within a range of days, were raised by one monitor, or are resolved, unresolved, acknowledged or not. Use resolved = no for ongoing incidents. Returns an empty list when nothing matches.',
    idempotent: true,
  },
  props: {
    from: Property.DateTime({
      displayName: 'Started From',
      description: 'Only incidents that started on or after this day. Only the day counts, in UTC.',
      required: false,
    }),
    to: Property.DateTime({
      displayName: 'Started Until',
      description: 'Only incidents that started by the end of this day, in UTC. Needs Started From.',
      required: false,
    }),
    monitorId: betterStackProps.monitor({
      description: 'Only incidents raised by this monitor. Leave empty for every monitor.',
      required: false,
    }),
    resolved: betterStackProps.yesNo({
      displayName: 'Resolved',
      description: 'Leave empty for both.',
      yes: 'Only resolved incidents',
      no: 'Only ongoing incidents',
    }),
    acknowledged: betterStackProps.yesNo({
      displayName: 'Acknowledged',
      description: 'Leave empty for both.',
      yes: 'Only acknowledged incidents',
      no: 'Only incidents nobody acknowledged',
    }),
    limit: betterStackProps.limit(),
  },
  async run({ auth, propsValue }) {
    const from = day(propsValue.from);
    const to = day(propsValue.to);
    if (to !== undefined && from === undefined) {
      throw new Error('Started From is required when Started Until is set.');
    }
    return betterStackApi.list({
      token: auth.secret_text,
      path: betterStackApi.PATHS.incidents,
      query: betterStackApi.defined({
        from,
        to,
        monitor_id: betterStackApi.text(propsValue.monitorId),
        resolved: betterStackApi.text(propsValue.resolved),
        acknowledged: betterStackApi.text(propsValue.acknowledged),
        sort: '-started_at',
      }),
      limit: betterStackProps.limitOf(propsValue.limit),
    });
  },
});

function day(value: unknown): string | undefined {
  const given = betterStackApi.text(value);
  return given !== undefined && /^\d{4}-\d{2}-\d{2}/.test(given) ? given.slice(0, 10) : given;
}
