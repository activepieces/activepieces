import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sideQuestAuth } from '../..';
import { sideQuestCommon } from '../common';

export const getQuest = createAction({
  auth: sideQuestAuth,
  name: 'get_quest',
  displayName: 'Get Call Results',
  description: 'Get the answers, notes, and recording from a call.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Returns one SideQuest quest by id, including status, the quester notes and answers, and proof. Read only and safe to repeat.',
    idempotent: true,
  },
  props: {
    quest_id: Property.ShortText({
      displayName: 'Call ID',
      description: 'The id from Call a Business, like q_abc123.',
      required: true,
    }),
  },
  async run(context) {
    return sideQuestCommon.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/v1/quests/' + encodeURIComponent(context.propsValue.quest_id),
    });
  },
});
