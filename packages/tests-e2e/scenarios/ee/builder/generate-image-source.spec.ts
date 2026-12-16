import { mergeTests } from '@playwright/test';
import { expect, test as defaultsTest } from '../../../fixtures/ai-defaults';
import { test as stepSettingsTest } from '../../../fixtures/step-settings';
import generateImageTemplate from '../../../fixtures/templates/generate-image-source.json';
import { GenerateImageStepPage } from '../../../pages/generate-image-step.page';

const test = mergeTests(defaultsTest, stepSettingsTest);

test.describe('Generate Image source', { tag: ['@feature:ai-defaults', '@platform-state'] }, () => {
  test('a new image step starts on the platform default and can switch to a Fal model', async ({ page, seed, savedStepInput, falImageDefault: _falImageDefault }) => {
    test.setTimeout(120000);
    const imagePage = new GenerateImageStepPage(page);
    const flow = await seed.flow({ template: generateImageTemplate, publish: false });

    await test.step('The step shows the platform default, which is fal.ai', async () => {
      await imagePage.visitFlow(flow.flowId);
      await imagePage.openStep('step_1');
      await expect(imagePage.providerPicker()).toContainText('Platform default (fal.ai)');
    });

    await test.step('Picking fal.ai and Recraft v3 saves them on the step', async () => {
      await imagePage.pickProvider('fal.ai');
      await imagePage.pickModel('Recraft v3');
      await expect
        .poll(async () => {
          const input = await savedStepInput({ flowId: flow.flowId, stepName: 'step_1' });
          return { provider: input?.['provider'], model: input?.['model'] };
        })
        .toEqual({ provider: { source: 'fal' }, model: 'fal-ai/recraft-v3' });
    });
  });
});
