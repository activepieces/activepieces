import { createPiece, PieceCategory } from '@activepieces/pieces-framework';
import { createCustomApiCallAction } from '@activepieces/pieces-common';
import { rushAuth } from './lib/auth';
import { RUSH_API_URL } from './lib/common';
import { startSessionAction } from './lib/actions/start-session';
import { runTaskAndWaitAction } from './lib/actions/run-task-and-wait';
import { getSessionAction } from './lib/actions/get-session';
import { sendMessageAction } from './lib/actions/send-message';
import { cancelSessionAction } from './lib/actions/cancel-session';
import { sessionFinishedTrigger } from './lib/triggers/session-finished';

export const rush = createPiece({
  displayName: 'Rush',
  description:
    'Run agents (Claude Code, Codex, OpenCode) in their own cloud computers and get back a pull request, files, a report or an answer, with the cost of every run.',
  minimumSupportedRelease: '0.36.1',
  logoUrl:
    'https://raw.githubusercontent.com/phnx-labs/rush-mcp/main/assets/logo.png',
  categories: [
    PieceCategory.ARTIFICIAL_INTELLIGENCE,
    PieceCategory.DEVELOPER_TOOLS,
  ],
  auth: rushAuth,
  authors: ['muqsitnawaz'],
  actions: [
    runTaskAndWaitAction,
    startSessionAction,
    getSessionAction,
    sendMessageAction,
    cancelSessionAction,
    createCustomApiCallAction({
      baseUrl: (auth) =>
        auth
          ? `${RUSH_API_URL}/o/${encodeURIComponent(auth.props.org.trim())}`
          : RUSH_API_URL,
      auth: rushAuth,
      authMapping: async (auth) => ({
        Authorization: `Bearer ${auth.props.api_key.trim()}`,
      }),
    }),
  ],
  triggers: [sessionFinishedTrigger],
});
