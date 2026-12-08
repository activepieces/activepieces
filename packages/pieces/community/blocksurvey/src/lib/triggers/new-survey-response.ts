import { HttpMethod } from '@activepieces/pieces-common';
import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { blockSurveyAuth } from '../common/auth';
import { blockSurveyRequest, flattenResponse, workspaceDropdown, workspaceItemDropdown } from '../common/client';

type StoredHook = { id: string; teamId: string; surveyId: string };

const STORE_KEY = 'blocksurvey_response_hook';

export const newSurveyResponse = createTrigger({
  auth: blockSurveyAuth,
  name: 'new_survey_response',
  displayName: 'New Survey Response',
  description: 'Triggers when a survey receives a new response.',
  props: {
    workspaceId: workspaceDropdown,
    surveyId: workspaceItemDropdown('Survey', 'Only live surveys are listed.', '/surveys'),
  },
  type: TriggerStrategy.WEBHOOK,
  sampleData: {
    response_id: 'sample-response-id',
    survey_id: 'sample-survey-id',
    survey_title: 'Customer Feedback',
    submitted_at: '2026-12-07T10:00:00.000Z',
    'What is your email?': 'jane@example.com',
    'How likely are you to recommend us?': 9,
  },
  async onEnable(context) {
    const { workspaceId, surveyId } = context.propsValue;
    const hook = await blockSurveyRequest<{ id: string }>(context.auth, HttpMethod.POST, '/hooks/responses', {
      body: {
        teamId: workspaceId,
        surveyId,
        hookUrl: context.webhookUrl,
      },
    });
    await context.store.put<StoredHook>(STORE_KEY, { id: hook.id, teamId: workspaceId, surveyId });
  },
  async onDisable(context) {
    const hook = await context.store.get<StoredHook>(STORE_KEY);
    if (hook?.id) {
      // Idempotent on the BlockSurvey side: an unknown id still answers success
      await blockSurveyRequest(context.auth, HttpMethod.DELETE, `/hooks/responses/${hook.id}`, {
        queryParams: { teamId: hook.teamId, surveyId: hook.surveyId },
      });
    }
    await context.store.delete(STORE_KEY);
  },
  async test(context) {
    // Webhook triggers can't wait for a live event in the editor, so build a sample from the
    // survey's real questions
    return blockSurveyRequest<unknown[]>(context.auth, HttpMethod.GET, '/responses/sample', {
      queryParams: {
        teamId: context.propsValue.workspaceId,
        surveyId: context.propsValue.surveyId,
      },
    });
  },
  async run(context) {
    const body = context.payload.body as Record<string, unknown>;
    if (!body || typeof body !== 'object') {
      return [];
    }
    return [flattenResponse(body)];
  },
});
