import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const listApprovals = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_approvals',
  classification: 'SEARCH',
  displayName: 'List Posts Waiting for Approval',
  description: 'Returns the posts that wait for a reviewer.',
  audience: 'both',
  aiMetadata: {
    description:
      "List the posts waiting for the workspace owner's approval, newest first.",
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_approvals',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
