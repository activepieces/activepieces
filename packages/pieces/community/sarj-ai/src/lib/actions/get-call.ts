import { createAction, Property } from '@activepieces/pieces-framework';
import { sarjAuth } from '../auth';
import { sarjApi } from '../common/client';

export const getCall = createAction({
  auth: sarjAuth,
  name: 'get_call',
  classification: 'READ',
  displayName: 'Get Call',
  description: 'Fetch the details of a Sarj AI call by its ID.',
  audience: 'human',
  aiMetadata: {
    description: 'Use a call ID from the Call Ended trigger or the Sarj dashboard to retrieve the call record and its available outcome. The lookup is safe to retry.',
    idempotent: true,
  },
  props: {
    callId: Property.ShortText({
      displayName: 'Call ID',
      description: 'The call_id from the Call Ended trigger or a UUID from the Sarj dashboard.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    return sarjApi.getCall({
      apiKey: auth.props.apiKey.trim(),
      callId: propsValue.callId,
    });
  },
});
