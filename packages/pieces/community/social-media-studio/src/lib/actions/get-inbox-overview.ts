import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const getInboxOverview = createAction({
  auth: socialMediaStudioAuth,
  name: 'get_inbox_overview',
  classification: 'READ',
  displayName: 'Get Inbox Overview',
  description: 'Returns what waits in the inbox and the comments, by account.',
  audience: 'both',
  aiMetadata: {
    description:
      'What is waiting in the inbox and in Comments: open, unread, resolved and unassigned counts, unread per platform, the people who have waited longest for an answer, and the posts with the most unread comments. Start here for "what needs my attention?".',
    idempotent: true,
  },
  props: {},
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'get_inbox_overview',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
