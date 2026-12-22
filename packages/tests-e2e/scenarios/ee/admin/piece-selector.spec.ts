import { e2eApi } from '../../../fixtures/api';
import { expect, test } from '../../../fixtures/piece-selector';
import formSubmit from '../../../fixtures/templates/form-submit.json';
import { PlatformPieceSelectorPage } from '../../../pages/platform-piece-selector.page';
import { ProjectSettingsPage } from '../../../pages/project-settings.page';

test.describe('Piece selector', { tag: ['@feature:piece-selector', '@surface'] }, () => {
  test.describe.configure({ timeout: 120_000 });

  test('pin a piece, group pieces in a new tab, and the builder shows the tab', { tag: '@platform-state' }, async ({ page, session, seed, pieceSelector }) => {
    expect(pieceSelector.before.pinnedPieces, 'A test pinned Webhook and did not unpin it').not.toContain(WEBHOOK.name);
    expect(pieceSelector.before.pinnedPieces, 'A test pinned Storage and did not unpin it').not.toContain(STORAGE.name);
    const tabName = e2eApi.uniqueName('tab');
    const sectionName = e2eApi.uniqueName('section');
    const selectorPage = new PlatformPieceSelectorPage(page);
    await selectorPage.open();

    await selectorPage.pinPiece({ search: WEBHOOK.displayName, pieceName: WEBHOOK.name });
    await expect(selectorPage.pinnedRow(WEBHOOK.displayName)).toBeVisible();
    await selectorPage.pinFromSearch(STORAGE.displayName);
    await expect(selectorPage.pinnedRow(STORAGE.displayName)).toBeVisible();
    await selectorPage.addTab(tabName);
    await selectorPage.addSection(sectionName);
    await selectorPage.addPieceToSection({ search: HTTP.displayName, pieceName: HTTP.name });
    await expect(selectorPage.groupHeading(sectionName)).toBeVisible();
    await expect(selectorPage.pieceRow(HTTP.displayName)).toBeVisible();
    await selectorPage.save();

    const saved = await pieceSelector.read();
    expect(saved.pinnedPieces).toEqual(expect.arrayContaining([WEBHOOK.name, STORAGE.name]));
    expect(saved.pieceSelectorConfig?.tabs.find((tab) => tab.title === tabName)).toMatchObject({
      kind: 'CUSTOM',
      hidden: false,
      sections: [{ title: sectionName, pieceNames: [HTTP.name] }],
    });

    await selectorPage.open();
    await expect(selectorPage.pinnedRow(WEBHOOK.displayName)).toBeVisible();
    await selectorPage.tab(tabName).click();
    await expect(selectorPage.groupHeading(sectionName)).toBeVisible();
    await expect(selectorPage.pieceRow(HTTP.displayName)).toBeVisible();

    const { flowId } = await seed.flow({ template: formSubmit, publish: false });
    const builder = new ProjectSettingsPage(page);
    await builder.openFlow({ projectId: session.projectId, flowId });
    await builder.openStepPickerOfTriggerOnlyFlow();
    await selectorPage.builderTab(tabName).click();
    await expect(builder.pieceCard(HTTP.displayName)).toBeVisible();
  });

  test('preview what a piece set blocks, then discard the draft', async ({ page, emptyPieceSet }) => {
    const tabName = e2eApi.uniqueName('tab');
    const selectorPage = new PlatformPieceSelectorPage(page);
    await selectorPage.open();

    await selectorPage.addTab(tabName);
    await selectorPage.addPiecesToEmptyTab({ search: HTTP.displayName, pieceName: HTTP.name });
    await expect(selectorPage.pieceRow(HTTP.displayName)).toBeVisible();
    await expect(selectorPage.blockedMark(HTTP.displayName)).toHaveCount(0);

    await selectorPage.previewPieceSet(emptyPieceSet.name);
    await expect(selectorPage.blockedMark(HTTP.displayName)).toHaveAccessibleName(`Projects in ${emptyPieceSet.name} can’t use ${HTTP.displayName}.`);

    await selectorPage.discard();
    await expect(selectorPage.tab(tabName)).toHaveCount(0);
    await expect(selectorPage.previewSet()).toContainText(emptyPieceSet.name);
  });
});

const HTTP = { name: '@activepieces/piece-http', displayName: 'HTTP' };
const WEBHOOK = { name: '@activepieces/piece-webhook', displayName: 'Webhook' };
const STORAGE = { name: '@activepieces/piece-store', displayName: 'Storage' };
