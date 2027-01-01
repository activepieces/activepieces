import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { watchgooseAuth } from '../..';
import { sanitizeCheck, WatchgooseCheck, watchgooseRequest } from '../common/client';

export const listChecks = createAction({
  name: 'list_checks',
  auth: watchgooseAuth,
  displayName: 'List Checks',
  description: 'List heartbeat checks in the connected Watchgoose project.',
  props: {
    tag: Property.ShortText({
      displayName: 'Tag Filter',
      description: 'Optional tag to filter returned checks.',
      required: false,
    }),
    status: Property.StaticDropdown({
      displayName: 'Status Filter',
      required: false,
      options: {
        options: [
          { label: 'Up', value: 'up' },
          { label: 'Down', value: 'down' },
          { label: 'Grace (Late)', value: 'grace' },
          { label: 'Paused', value: 'paused' },
          { label: 'New (Unarmed)', value: 'new' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const qs: QueryParams = {};
    if (propsValue.tag) qs['tag'] = propsValue.tag;
    const res = await watchgooseRequest<{ checks: WatchgooseCheck[] }>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: '/checks/',
      queryParams: qs,
    });
    let checks = (res.checks ?? []).map(sanitizeCheck);
    if (propsValue.status) {
      checks = checks.filter((c) => c.status === propsValue.status);
    }
    return { total: checks.length, checks };
  },
});
