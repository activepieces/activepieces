import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { settleTeamsAuth } from '../auth';
import { settleRequest } from '../common/client';

export const getDecision = createAction({
  auth: settleTeamsAuth,
  name: 'get_decision',
  displayName: 'Get Decision',
  description: 'Retrieve the current state of a sign-off request.',
  props: {
    decision_id: Property.ShortText({
      displayName: 'Decision ID',
      description: 'The decision ID or short code.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return settleRequest({
      auth: auth as string,
      method: HttpMethod.GET,
      path: `/v1/decisions/${encodeURIComponent(propsValue.decision_id)}/status`,
    });
  },
});
