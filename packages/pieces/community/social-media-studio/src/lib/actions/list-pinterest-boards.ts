import { createAction } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const listPinterestBoards = createAction({
  auth: socialMediaStudioAuth,
  name: 'list_pinterest_boards',
  classification: 'SEARCH',
  displayName: 'List Pinterest Boards',
  description: 'Returns the boards of a connected Pinterest account.',
  audience: 'both',
  aiMetadata: {
    description:
      'List the Pinterest boards of an account. A Pinterest post is published to one of these boards. Snapchat is not supported in this posting connector release.',
    idempotent: true,
  },
  props: {
    accountId: socialMediaStudioProps.account({
      displayName: 'Account ID',
      required: true,
      description: 'Pinterest account UUID or provider id',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'list_pinterest_boards',
      values: context.propsValue,
      nullable: [],
      list: 'items',
    });
  },
});
