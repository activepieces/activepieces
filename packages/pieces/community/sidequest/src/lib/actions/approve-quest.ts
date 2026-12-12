import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sideQuestAuth } from '../..';
import { sideQuestCommon } from '../common';

export const approveQuest = createAction({
  auth: sideQuestAuth,
  name: 'approve_quest',
  displayName: 'Approve and Pay Caller',
  description: 'Approve the results and pay the person who made the call.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Approves the submitted proof on a SideQuest quest, releasing the escrowed payment to the quester. Use only after checking the proof. Approving twice has no extra effect.',
    idempotent: true,
  },
  props: {
    quest_id: Property.ShortText({
      displayName: 'Call ID',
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
    return sideQuestCommon.request({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v1/quests/' + encodeURIComponent(quest_id) + '/approve',
      body: rating ? { rating } : {},
    });
  },
});
