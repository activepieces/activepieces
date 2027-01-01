import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { rushAuth } from '../auth';
import { flattenSession, rushApiCall, RushSession } from '../common';
import { sessionIdProp } from '../props';

export const cancelSessionAction = createAction({
  auth: rushAuth,
  name: 'cancel_session',
  classification: 'DESTRUCTIVE',
  displayName: 'Cancel Session',
  description:
    'Stop a running session and release its computer. A finished session keeps its answer.',
  audience: 'both',
  aiMetadata: {
    description:
      'Stop a Rush session and release its sandbox. On a session that already finished it only releases the kept sandbox, so no further follow-ups are possible; the answer stays. A session whose sandbox is already gone answers 409.',
    idempotent: false,
  },
  props: {
    session_id: sessionIdProp,
  },
  async run({ auth, propsValue }) {
    const session = await rushApiCall<RushSession>({
      auth: auth.props,
      method: HttpMethod.POST,
      path: `/sessions/${encodeURIComponent(propsValue.session_id.trim())}/cancel`,
    });
    return flattenSession(session);
  },
});
