import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { verdoAuth } from '../auth';
import { verdoRequest } from '../common/client';

export const cancelDecision = createAction({
  auth: verdoAuth,
  name: 'cancel_decision',
  displayName: 'Cancel Decision',
  description: 'Cancel an active decision. Only draft or active decisions can be cancelled.',
  props: {
    decision_id: Property.ShortText({
      displayName: 'Decision ID',
      description: 'The decision ID or short code to cancel.',
      required: true,
    }),
    reason: Property.LongText({
      displayName: 'Reason',
      description: 'Why the decision is being cancelled.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {};
    if (propsValue.reason) body.reason = propsValue.reason;

    return verdoRequest({
      auth: auth as string,
      method: HttpMethod.POST,
      path: `/v1/decisions/${encodeURIComponent(propsValue.decision_id)}/cancel`,
      body,
    });
  },
});
