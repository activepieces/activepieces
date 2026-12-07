import { expect, test } from '../../fixtures/tables-v2';
import { TablesV2Page } from '../../pages/tables-v2.page';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.describe('Tables v2', { tag: ['@feature:tables-v2', '@surface'] }, () => {
  test('tables v2: paste a block of cells', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable();
    const [first, second] = table.recordIds;

    await test.step('Paste a 2 by 2 block with a number that does not fit its Field', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      const saved = await tablesV2Page.paste({ at: { recordId: first, fieldId: 'score' }, text: '10\tDone\nabc\tTodo' });
      expect(saved.ok()).toBe(true);
    });

    await test.step('The good values show, and the cell that got "abc" is empty', async () => {
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'score' })).toHaveText('10');
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'status' })).toHaveText('Done');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'score' })).toHaveText('');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'status' })).toHaveText('Todo');
    });

    await test.step('The saved records hold the same values after a reload', async () => {
      const expected = [
        { name: 'Alpha', score: 10, status: 'Done' },
        { name: 'Beta', score: null, status: 'Todo' },
      ];
      await expect.poll(() => tablesV2.readValues({ tableExternalId: table.externalId })).toEqual(expected);
      await tablesV2Page.reload();
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'score' })).toHaveText('10');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'score' })).toHaveText('');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'status' })).toHaveText('Todo');
    });
  });

});
