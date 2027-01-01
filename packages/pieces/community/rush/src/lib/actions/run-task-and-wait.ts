import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { rushAuth } from '../auth';
import {
  FINISHED_STATUSES,
  flattenSession,
  rushApiCall,
  RushSession,
} from '../common';
import { startSession, startSessionProps } from './start-session';

const POLL_INTERVAL_MS = 15_000;

export const runTaskAndWaitAction = createAction({
  auth: rushAuth,
  name: 'run_task_and_wait',
  classification: 'WRITE',
  displayName: 'Run Task and Wait',
  description:
    'Start an agent run and wait for it to finish, then return its answer, pull request and cost.',
  audience: 'both',
  aiMetadata: {
    description:
      'Start one Rush agent run and poll it every 15 seconds until it ends (completed, needs_review, failed, cancelled, expired, or waiting for input), then return the final answer in result. If the wait limit passes first it returns the running session with finished=false; read it later with Get Session. Each call starts and bills a new run, so retries duplicate.',
    idempotent: false,
  },
  props: {
    ...startSessionProps,
    timeout_seconds: Property.Number({
      displayName: 'Wait Limit (seconds)',
      description:
        'How long to wait for the run before returning it unfinished. Keep it under your flow timeout (600 seconds by default).',
      required: false,
      defaultValue: 540,
    }),
  },
  async run({ auth, propsValue }) {
    const timeoutMs = Math.max(propsValue.timeout_seconds ?? 540, 15) * 1000;
    const deadline = Date.now() + timeoutMs;
    let session = await startSession(auth.props, propsValue);
    while (
      !FINISHED_STATUSES.includes(session.status) &&
      Date.now() + POLL_INTERVAL_MS <= deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      session = await rushApiCall<RushSession>({
        auth: auth.props,
        method: HttpMethod.GET,
        path: `/sessions/${encodeURIComponent(session.execution_id)}`,
      });
    }
    return flattenSession(session);
  },
});
