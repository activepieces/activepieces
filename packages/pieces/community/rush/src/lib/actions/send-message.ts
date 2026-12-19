import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { rushAuth } from '../auth';
import { flattenSession, rushApiCall, RushSession } from '../common';
import { sessionIdProp } from '../props';

export const sendMessageAction = createAction({
  auth: rushAuth,
  name: 'send_message',
  classification: 'WRITE',
  displayName: 'Send Follow-up',
  description:
    'Send a follow-up message to a session; it wakes a parked session or waits for the current turn.',
  audience: 'both',
  aiMetadata: {
    description:
      'Send a follow-up instruction to an existing Rush session, which keeps its computer and context. Returns at once with the turn it opened (running or queued); read the session later for the answer. Each call queues a new turn, so retries duplicate.',
    idempotent: false,
  },
  props: {
    session_id: sessionIdProp,
    input: Property.LongText({
      displayName: 'Message',
      description: 'The follow-up instruction for the agent.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const session = await rushApiCall<RushSession>({
      auth: auth.props,
      method: HttpMethod.POST,
      path: `/sessions/${encodeURIComponent(propsValue.session_id.trim())}/messages`,
      body: { input: propsValue.input },
    });
    return flattenSession(session);
  },
});
