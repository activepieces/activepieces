import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { gravitecAuth } from '../auth';
import { gravitecApi } from '../common/client';
import { gravitecProps } from '../common/props';

export const getSubscriberAction = createAction({
  auth: gravitecAuth,
  name: 'get_subscriber',
  displayName: 'Get Subscriber',
  description: 'Check whether a subscriber token exists, is still subscribed, and which alias it has',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Looks up one subscriber by token and returns whether the token exists, whether it is still an active subscriber, and its alias. A token that belongs to another site is also reported as existing and active, so this does not prove the token can be reached with this connection. It cannot search by alias or tag and cannot list subscribers. Safe to retry.',
    idempotent: true,
  },
  props: {
    token: gravitecProps.token({
      description:
        'The subscriber to look up. Gravitec also reports a token from a different site as existing; sending to it and changing its alias or tags only work with the connection of the site it subscribed on.',
    }),
  },
  async run({ auth, propsValue }) {
    const token = gravitecApi.required({ value: propsValue.token, field: 'Subscriber Token' });
    const response = await gravitecApi.call({ auth, method: HttpMethod.GET, path: '/alias', query: { regId: token } });
    const subscriber = gravitecApi.scalars(response);
    return {
      token,
      exists: subscriber['reg_id_exists'] ?? null,
      has_alias: subscriber['alias_exists'] ?? null,
      alias: subscriber['alias'] ?? null,
      is_active: subscriber['is_active_follower'] ?? null,
    };
  },
});
