import type { APIRequestContext } from '@playwright/test';
import { e2eApi, E2eSession } from '../../fixtures/api';
import { expect, test } from '../../fixtures/list-response';
import storeCarry from '../../fixtures/templates/store-carry.json';
import webhookEcho from '../../fixtures/templates/webhook-echo.json';
import { PieceSelectorPage } from '../../pages/piece-selector.page';

test.describe('Piece selector', { tag: '@feature:piece-selector' }, () => {
  test('replace a step: the selector opens on the current piece and swaps the action', async ({ page, request, session, seed }) => {
    const { flowId } = await seed.flow({ template: storeCarry, publish: false });
    const selector = new PieceSelectorPage(page);
    await selector.visitFlow(flowId);

    await selector.openReplace('step_1');
    await expect(selector.searchInput()).toHaveValue('');
    await expect(selector.item('Get')).toBeVisible();
    await selector.pick('Append');

    await expect.poll(() => readStep({ request, session, flowId, stepName: 'step_1' })).toMatchObject({
      pieceName: '@activepieces/piece-store',
      actionName: 'append',
    });
  });

  test('replace the trigger from the selector', async ({ page, request, session, seed }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false });
    const selector = new PieceSelectorPage(page);
    await selector.visitFlow(flowId);

    await selector.openReplace('trigger');
    await selector.search('Webhook');
    await expect(selector.item('Catch Webhook')).toBeVisible();
    await expect(selector.item('Return Response')).toBeHidden();
    await selector.search('Schedule');
    await selector.pick('Every Day');

    await expect.poll(() => readStep({ request, session, flowId, stepName: 'trigger' })).toMatchObject({
      pieceName: '@activepieces/piece-schedule',
      triggerName: 'every_day',
    });
  });

  test('explore tab: pick a piece, then one of its actions', async ({ page, request, session, seed }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false });
    const selector = new PieceSelectorPage(page);
    await selector.visitFlow(flowId);

    await selector.openAfter('step_1');
    await selector.openTab('EXPLORE');
    await selector.openExplorePiece('HTTP');
    await selector.pick('Send HTTP request');

    await expect.poll(() => readStep({ request, session, flowId, stepName: 'step_2' })).toMatchObject({
      pieceName: '@activepieces/piece-http',
      actionName: 'send_request',
    });
  });

  test('the AI tab is hidden when the platform has no AI provider', async ({ page, seed }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false });
    const selector = new PieceSelectorPage(page);
    await selector.answerNoAiProviders();
    const providersAnswered = selector.waitForAiProviders();
    const aiPieceLoaded = selector.waitForAiPiece();
    await selector.visitFlow(flowId);
    await providersAnswered;
    expect((await aiPieceLoaded).ok(), 'The AI piece is not installed').toBe(true);

    await selector.openAfter('step_1');
    await expect(selector.tab('EXPLORE')).toBeVisible();
    await expect(selector.tab('APPROVALS')).toBeVisible();
    await expect(selector.tab('AI_AND_AGENTS')).toBeHidden();
  });

  test('a search with no match shows no results', async ({ page, seed }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false });
    const selector = new PieceSelectorPage(page);
    await selector.visitFlow(flowId);

    await selector.openAfter('step_1');
    await selector.search('Storage');
    await expect(selector.item('Put')).toBeVisible();
    await selector.search(e2eApi.uniqueName('no piece matches'));
    await expect(selector.noResults()).toBeVisible();
    await expect(selector.item('Put')).toBeHidden();
  });

  test('the selector shows an error state when the pieces request fails', async ({ page, seed, listResponse }) => {
    const { flowId } = await seed.flow({ template: webhookEcho, publish: false });
    const selector = new PieceSelectorPage(page);
    await selector.visitFlow(flowId);
    const restore = await listResponse.fail({ resource: 'pieces' });

    await test.step('The Explore tab shows the error state', async () => {
      await selector.openAfter('step_1');
      await expect(selector.errorState()).toBeVisible({ timeout: listResponse.ERROR_STATE_TIMEOUT_MS });
    });

    await test.step('The search list shows the error state', async () => {
      const searched = selector.waitForPiecesSearch('Storage');
      await selector.search('Storage');
      await searched;
      await expect(selector.errorState()).toBeVisible({ timeout: listResponse.ERROR_STATE_TIMEOUT_MS });
    });

    await test.step('Try again loads the list', async () => {
      await restore();
      await selector.retryAfterError();
      await expect(selector.item('Put')).toBeVisible();
      await expect(selector.errorState()).toBeHidden();
    });

    await test.step('A failed refresh of a cached search shows the error state', async () => {
      await listResponse.fail({ resource: 'pieces' });
      await selector.search('');
      await selector.search('Storage');
      await expect(selector.item('Put')).toBeVisible();
      await expect(selector.errorState()).toBeVisible({ timeout: listResponse.ERROR_STATE_TIMEOUT_MS });
    });
  });
});

async function readStep({ request, session, flowId, stepName }: { request: APIRequestContext; session: E2eSession; flowId: string; stepName: string }) {
  const flow = await e2eApi.callApi<SavedFlow>({ request, session, method: 'GET', path: `/api/v1/flows/${flowId}` });
  const steps = (step: SavedStep | null | undefined): SavedStep[] => (step ? [step, ...steps(step.nextAction)] : []);
  return steps(flow.version.trigger).find((step) => step.name === stepName)?.settings;
}

type SavedStep = {
  name: string;
  settings: { pieceName?: string; actionName?: string; triggerName?: string };
  nextAction?: SavedStep | null;
};

type SavedFlow = { version: { trigger: SavedStep } };
