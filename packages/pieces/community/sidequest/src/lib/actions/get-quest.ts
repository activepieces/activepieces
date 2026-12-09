import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sideQuestAuth } from '../..';
import { sideQuestRequest } from '../common';

export const getQuest = createAction({
  auth: sideQuestAuth,
  name: 'get_quest',
  displayName: 'Get Quest',
  description: 'Get a quest’s status, the quester’s answers, and the call transcript.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns one SideQuest quest by id, including status, the quester notes and answers, and proof. Read only and safe to repeat.',
    idempotent: true,
  },
  props: {
    quest_id: Property.ShortText({
      displayName: 'Quest ID',
      description: 'The id from Make a $1 Phone Call, like q_abc123.',
      required: true,
    }),
  },
  async run(context) {
    return sideQuestRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/v1/quests/' + encodeURIComponent(context.propsValue.quest_id),
    });
  },
});
