import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sideQuestAuth } from '../..';
import { sideQuestRequest } from '../common';

export const approveQuest = createAction({
  auth: sideQuestAuth,
  name: 'approve_quest',
  displayName: 'Approve Quest',
  description: 'Approve submitted proof and pay the quester.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Approves the submitted proof on a SideQuest quest, releasing the escrowed payment to the quester. Use only after checking the proof. Approving twice has no extra effect.',
    idempotent: true,
  },
  props: {
    quest_id: Property.ShortText({
      displayName: 'Quest ID',
      required: true,
    }),
    rating: Property.Number({
      displayName: 'Rating',
      description: 'Optional. 1 (poor) to 5 (excellent).',
      required: false,
    }),
  },
  async run(context) {
    const { quest_id, rating } = context.propsValue;
    return sideQuestRequest({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/quests/' + encodeURIComponent(quest_id) + '/approve',
      body: rating ? { rating } : {},
    });
  },
});
