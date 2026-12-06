import { e2eApi } from '../../fixtures/api';
import { expect, test } from '../../fixtures/explore';
import { BuilderPage } from '../../pages/builder.page';
import { ExplorePage } from '../../pages/explore.page';

test.describe('Explore', { tag: ['@feature:explore', '@surface'] }, () => {
  test.describe.configure({ timeout: 90_000 });

  test('open a shared flow link and import the flow', async ({ page, cleanup, explore }) => {
    const template = await explore.shareFlow();
    const explorePage = new ExplorePage(page);

    const flowId = await explorePage.useSharedTemplate({
      templateId: template.id,
      onCreated: (id) => cleanup.track({ resource: 'flows', id }),
    });

    await expect(new BuilderPage(page).step('step_1')).toBeVisible();
    await explore.expectImportedFlow({ flowId, template });
  });

  test('a template search with no match shows the empty state', async ({ page }) => {
    const explorePage = new ExplorePage(page);
    await explorePage.visit();

    const listed = await explorePage.search(e2eApi.uniqueName('no template'));

    expect(await listed.json()).toMatchObject({ data: [] });
    await expect(explorePage.emptyState()).toContainText('No templates found');
  });
});
