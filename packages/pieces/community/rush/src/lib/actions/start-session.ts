import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { rushAuth } from '../auth';
import {
  flattenSession,
  rushApiCall,
  RushCredentials,
  RushSession,
} from '../common';
import { agentDropdown } from '../props';

export const startSessionProps = {
  agent: agentDropdown,
  input: Property.LongText({
    displayName: 'Task',
    description:
      'What the agent should do, in plain words. For work on code, name the repository and what you expect back, such as a pull request.',
    required: true,
  }),
  model: Property.ShortText({
    displayName: 'Model',
    description:
      'Optional model id for the chosen harness, such as claude-sonnet-5-5. Leave empty for the default, or for a saved agent, its own model.',
    required: false,
  }),
};

export async function startSession(
  auth: RushCredentials,
  props: { agent: string; input: string; model?: string }
): Promise<RushSession> {
  return rushApiCall<RushSession>({
    auth,
    method: HttpMethod.POST,
    path: '/sessions',
    body: {
      agent: props.agent,
      input: props.input,
      ...(props.model ? { model: props.model.trim() } : {}),
    },
  });
}

export const startSessionAction = createAction({
  auth: rushAuth,
  name: 'start_session',
  classification: 'WRITE',
  displayName: 'Start Session',
  description: 'Start an agent run in its own cloud computer and return at once.',
  audience: 'both',
  aiMetadata: {
    description:
      'Start one Rush agent run and return its session id and status immediately, without waiting for the result. Use Run Task and Wait instead when the flow needs the answer in the same step. Each call starts and bills a new run, so retries duplicate.',
    idempotent: false,
  },
  props: startSessionProps,
  async run({ auth, propsValue }) {
    const session = await startSession(auth.props, propsValue);
    return flattenSession(session);
  },
});
