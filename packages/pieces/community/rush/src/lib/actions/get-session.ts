import { createAction } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { rushAuth } from '../auth';
import { flattenSession, rushApiCall, RushSession } from '../common';
import { sessionIdProp } from '../props';

export const getSessionAction = createAction({
  auth: rushAuth,
  name: 'get_session',
  classification: 'READ',
  displayName: 'Get Session',
  description:
    'Read a session: its status, final answer, pull request, artifacts and cost.',
  audience: 'both',
  aiMetadata: {
    description:
      "Read one Rush session by id: status, the last finished turn's full answer (result), recap, pull request, artifact download links and total_cost_usd. A single read, not a wait; finished=true once it has ended. Safe to retry.",
    idempotent: true,
  },
  props: {
    session_id: sessionIdProp,
  },
  async run({ auth, propsValue }) {
    const session = await rushApiCall<RushSession>({
      auth: auth.props,
      method: HttpMethod.GET,
      path: `/sessions/${encodeURIComponent(propsValue.session_id.trim())}`,
    });
    return flattenSession(session);
  },
});
