import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { watchgooseAuth } from '../..';
import { checkDropdownProp, sanitizeCheck, WatchgooseCheck, watchgooseRequest } from '../common/client';

export const getCheck = createAction({
  name: 'get_check',
  auth: watchgooseAuth,
  displayName: 'Get Check',
  description: 'Retrieve status, schedule, grace period, and last ping for one Watchgoose check.',
  props: {
    checkId: checkDropdownProp,
  },
  async run({ auth, propsValue }) {
    const check = await watchgooseRequest<WatchgooseCheck>({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/checks/${encodeURIComponent(propsValue.checkId)}`,
    });
    return sanitizeCheck(check);
  },
});
