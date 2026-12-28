import { createAction } from '@activepieces/pieces-framework';
import { Property } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { callClickUpApi3, clickupCommon } from '../../common';
import { clickupAuth } from '../../auth';
import { getMessageReactionsOutputSchema } from '../../output-schemas';

export const getClickupMessageReactions = createAction({
  auth: clickupAuth,
  name: 'get_message_reactions',
  classification: 'SEARCH',
  description: 'Get the emoji reactions on a chat message.',
  audience: 'both',
  aiMetadata: { description: 'Read-only: list the emoji reactions on a specific Chat message in a ClickUp workspace, given the workspace and message IDs. Use to inspect who reacted and with what; does not modify the message. When next_cursor is in the output, pass it as the cursor to read more reactions. Safe to call repeatedly.', idempotent: true },
  displayName: 'Get Message Reactions',
  props: {
    workspace_id: clickupCommon.workspace_id(),
    message_id: Property.ShortText({
      description: 'Returned by Get Channel Messages or Create Message.',
      displayName: 'Message ID',
      required: true,
    }),
    cursor: Property.ShortText({
      description: 'To read the next page, map next_cursor from an earlier run.',
      displayName: 'Next Page Cursor',
      required: false,
    }),
  },

  outputSchema: getMessageReactionsOutputSchema,
  async run(configValue) {
    const { workspace_id, message_id, cursor } = configValue.propsValue;
    const response = await callClickUpApi3(
      HttpMethod.GET,
      `workspaces/${workspace_id}/chat/messages/${message_id}/reactions`,
      getAccessTokenOrThrow(configValue.auth),
      {},
      clickupCommon.withoutEmptyValues({ cursor })
    );
    return response.body;
  },
});
