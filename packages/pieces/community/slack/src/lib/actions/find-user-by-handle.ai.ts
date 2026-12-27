import { createAction } from '@activepieces/pieces-framework';
import { slackAuth } from '../auth';
import { findUserByHandleAction } from './find-user-by-handle';
import { findUserByHandleActionOutputSchema } from '../output-schemas';

export const slackFindUserByHandle = createAction({
  auth: slackAuth,
  name: 'find_user_by_handle',
  classification: 'SEARCH',
  displayName: 'Find User by Handle',
  description: 'Find a Slack user by their handle (display name or username).',
  audience: 'ai',
  aiMetadata: {
    description:
      'Looks up a workspace member by their Slack handle (display name or username, without the leading @) and returns that user. Pick this when you only know the handle and need the user object or ID; use Find User by Email when you have an email, or Get User when you already have the ID. Scans the full member list and errors if nobody matches or if more than one active member does (the error lists their usernames and IDs); capital letters are ignored and deactivated members are skipped; read-only and idempotent.',
    idempotent: true,
  },
  outputSchema: findUserByHandleActionOutputSchema,
  props: findUserByHandleAction.props,
  run: findUserByHandleAction.run,
});
