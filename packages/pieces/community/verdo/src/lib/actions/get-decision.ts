import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { verdoAuth } from '../auth';
import { verdoRequest } from '../common/client';

export const getDecision = createAction({
  auth: verdoAuth,
  name: 'get_decision',
  displayName: 'Get Decision',
  description: 'Retrieve the current state of a decision by its ID.',
  props: {
    decision_id: Property.ShortText({
      displayName: 'Decision ID',
      description: 'The decision ID or short code.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return verdoRequest({
      auth: auth as string,
      method: HttpMethod.GET,
      path: `/zapier/decisions/${encodeURIComponent(propsValue.decision_id)}`,
    });
  },
});
