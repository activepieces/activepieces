import { expect, test } from '../../../fixtures/explore';
import { BuilderPage } from '../../../pages/builder.page';
import { ExplorePage } from '../../../pages/explore.page';

test.describe('Explore', { tag: ['@feature:explore', '@surface'] }, () => {
  test.describe.configure({ timeout: 90_000 });

  test('use a template and the new flow opens in the builder', async ({ page, cleanup, explore }) => {
    const template = await explore.serveOfficialTemplate();
    const explorePage = new ExplorePage(page);

    await explorePage.visit();
    await explorePage.openTemplate(template.name);
    const flowId = await explorePage.useTemplate({ onCreated: (id) => cleanup.track({ resource: 'flows', id }) });

    await expect(new BuilderPage(page).step('step_1')).toBeVisible();
    await explore.expectImportedFlow({ flowId, template });
  });
});
