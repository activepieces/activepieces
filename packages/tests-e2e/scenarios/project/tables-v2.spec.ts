import { Response } from '@playwright/test';
import { expect, TABLES_V2_SEEDED_VALUES, test } from '../../fixtures/tables-v2';
import { TablesPage } from '../../pages/tables.page';
import { isFieldRestore, isRecordsInsert, isRecordsList, isRecordsUpdate, TablesV2Page } from '../../pages/tables-v2.page';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.describe('Tables v2', { tag: ['@feature:tables-v2', '@surface'] }, () => {
  test('tables v2: create a table, add fields and edit cells', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);

    const tableExternalId = await test.step('Create a Table from the Automations page', () =>
      tablesV2Page.createTableFromAutomations({ onCreated: (createdId) => tablesV2.trackTable({ tableExternalId: createdId }) }),
    );

    const fieldIds = await test.step('Add a Text, Number, Date and Dropdown Field from the grid', async () => ({
      notes: await tablesV2Page.addField({ name: 'Notes', type: 'TEXT' }),
      amount: await tablesV2Page.addField({ name: 'Amount', type: 'NUMBER' }),
      due: await tablesV2Page.addField({ name: 'Due', type: 'DATE' }),
      priority: await tablesV2Page.addField({ name: 'Priority', type: 'STATIC_DROPDOWN' }),
    }));

    const recordId = await test.step('Add a record from the grid', () => tablesV2Page.addRecord());

    await test.step('Edit one cell of each Field', async () => {
      expect((await tablesV2Page.editCell({ at: { recordId, fieldId: fieldIds.notes }, text: 'Hello' })).ok()).toBe(true);
      expect((await tablesV2Page.editCell({ at: { recordId, fieldId: fieldIds.amount }, text: '42' })).ok()).toBe(true);
      expect((await tablesV2Page.editDateCell({ at: { recordId, fieldId: fieldIds.due }, date: '2026-03-15' })).ok()).toBe(true);
      expect((await tablesV2Page.createOption({ at: { recordId, fieldId: fieldIds.priority }, option: 'High' })).ok()).toBe(true);
    });

    await test.step('The saved record holds the four values', async () => {
      await expect.poll(async () => (await tablesV2.readRecords({ tableExternalId })).map((record) => ({ id: record.id, ...record.fields }))).toEqual([
        expect.objectContaining({
          id: recordId,
          [fieldIds.notes]: 'Hello',
          [fieldIds.amount]: 42,
          [fieldIds.due]: '2026-03-15',
          [fieldIds.priority]: 'High',
        }),
      ]);
    });

    await test.step('The values show after a reload', async () => {
      await tablesV2Page.reload();
      await expect(tablesV2Page.cell({ recordId, fieldId: fieldIds.notes })).toHaveText('Hello');
      await expect(tablesV2Page.cell({ recordId, fieldId: fieldIds.amount })).toHaveText('42');
      await expect(tablesV2Page.cell({ recordId, fieldId: fieldIds.due })).toHaveText('3/15/2026');
      await expect(tablesV2Page.cell({ recordId, fieldId: fieldIds.priority })).toHaveText('High');
    });
  });

  test('tables v2: filter and sort records', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable({
      values: [
        { name: 'Charlie', score: 1, status: 'Done' },
        { name: 'Alpha', score: 2, status: 'Todo' },
        { name: 'Bravo', score: 3, status: 'Done' },
      ],
    });
    const [, alpha] = table.recordIds;

    await test.step('A Status filter sends a filter group and hides the Todo record', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      await expect(tablesV2Page.recordRows()).toHaveCount(3);
      const listed = await tablesV2Page.filterByOption({ fieldName: 'Status', option: 'Done' });
      expect(listed.request().postDataJSON().filters).toEqual({
        operator: 'and',
        items: [{ fieldExternalId: 'status', operator: 'any_of', value: ['Done'] }],
      });
      await expect(tablesV2Page.cell({ recordId: alpha, fieldId: 'name' })).toBeHidden();
      await expect(tablesV2Page.recordRows()).toHaveCount(2);
      await expect(tablesV2Page.recordRows()).toContainText(['Charlie', 'Bravo']);
    });

    await test.step('A sort by Name puts the filtered records in name order', async () => {
      const listed = await tablesV2Page.sortBy({ fieldName: 'Name' });
      expect(listed.request().postDataJSON()).toEqual(expect.objectContaining({
        sort: [{ fieldExternalId: 'name', order: 'ASC' }],
        filters: expect.objectContaining({ operator: 'and' }),
      }));
      await expect(tablesV2Page.recordRows()).toHaveCount(2);
      await expect(tablesV2Page.recordRows()).toContainText(['Bravo', 'Charlie']);
    });
  });

  test('tables v1: editor unchanged', async ({ page, tablesV1 }) => {
    const tablesPage = new TablesPage(page);
    const table = await tablesV1.seedTable({ value: 'Before' });
    const at = { rowIndex: 0, fieldId: table.fieldId };

    await test.step('A v1 Table opens in the v1 editor, not the v2 grid', async () => {
      await tablesPage.open({ tableId: table.id });
      await expect(tablesPage.cell(at)).toHaveText('Before');
      await expect(page).toHaveURL(new RegExp(`/tables/${table.id}`));
      await expect(new TablesV2Page(page).saveStatus()).toBeHidden();
    });

    await test.step('An edit is saved and shows after a reload', async () => {
      expect((await tablesPage.editCell({ at, text: 'After' })).ok()).toBe(true);
      await expect.poll(() => tablesV1.readValue({ tableId: table.id, recordId: table.recordId, fieldId: table.fieldId })).toBe('After');
      await tablesPage.reload();
      await expect(tablesPage.cell(at)).toHaveText('After');
    });
  });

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

  test('tables v2: clear a selection and undo', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable();
    const [first, second] = table.recordIds;

    await test.step('Clear the Name and Score cells of both records', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      const saved = await tablesV2Page.clearRange({
        from: { recordId: first, fieldId: 'name' },
        to: { recordId: second, fieldId: 'score' },
      });
      expect(saved.ok()).toBe(true);
    });

    await test.step('The cells are empty on the screen and in the saved records', async () => {
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'name' })).toHaveText('');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'score' })).toHaveText('');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'status' })).toHaveText('Done');
      await expect.poll(() => tablesV2.readValues({ tableExternalId: table.externalId })).toEqual([
        { name: '', score: null, status: 'Todo' },
        { name: '', score: null, status: 'Done' },
      ]);
    });

    await test.step('Undo brings the values back on the screen and in the saved records', async () => {
      const saved = await tablesV2Page.undo();
      expect(saved.ok()).toBe(true);
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'name' })).toHaveText('Alpha');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'score' })).toHaveText('2');
      await expect.poll(() => tablesV2.readValues({ tableExternalId: table.externalId })).toEqual(TABLES_V2_SEEDED_VALUES);
    });
  });

  test('tables v2: save indicator', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable();
    const [first, second] = table.recordIds;

    await test.step('The pill shows Saving… while the save request is open', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      await expect(tablesV2Page.saveStatus()).toHaveAttribute('data-phase', 'IDLE');
      const releaseSaves = await tablesV2Page.holdRecordSaves();
      const saved = tablesV2Page.clearRange({
        from: { recordId: first, fieldId: 'name' },
        to: { recordId: second, fieldId: 'score' },
      });
      await expect(tablesV2Page.saveStatus()).toHaveAttribute('data-phase', 'SAVING');
      await expect(tablesV2Page.saveStatus()).toHaveText('Saving…');
      await releaseSaves();
      expect((await saved).ok()).toBe(true);
    });

    await test.step('The pill shows Saved when the last save ends', async () => {
      await expect(tablesV2Page.saveStatus()).toHaveAttribute('data-phase', 'SAVED');
      await expect(tablesV2Page.saveStatus()).toHaveText('Saved');
    });
  });

  test('tables v2: undo a record delete brings the same record back', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable();
    const [first] = table.recordIds;

    await test.step('Delete the first record', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      const deleted = await tablesV2Page.deleteRecord({ recordId: first });
      expect(deleted.ok()).toBe(true);
      await expect.poll(() => tablesV2.readRecordIds({ tableExternalId: table.externalId })).not.toContain(first);
    });

    await test.step('Undo saves the record again with its old id and values', async () => {
      const restored = await tablesV2Page.undoUntil({ isResponse: isRecordsInsert });
      expect(restored.ok()).toBe(true);
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'name' })).toHaveText('Alpha');
      await expect.poll(() => tablesV2.readRecordIds({ tableExternalId: table.externalId })).toContain(first);
      await expect.poll(async () => (await tablesV2.readValues({ tableExternalId: table.externalId })).map((record) => record.name).sort()).toEqual(['Alpha', 'Beta']);
    });
  });

  test('tables v2: undo a Field delete brings the Field and its values back', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable();
    const [first, second] = table.recordIds;

    await test.step('Delete the Score Field', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      const deleted = await tablesV2Page.deleteField({ fieldName: 'Score' });
      expect(deleted.ok()).toBe(true);
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'score' })).toBeHidden();
    });

    await test.step('Undo restores the Field with the values it held', async () => {
      const restored = await tablesV2Page.undoUntil({ isResponse: isFieldRestore });
      expect(restored.ok()).toBe(true);
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'score' })).toHaveText('1');
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'score' })).toHaveText('2');
      await expect.poll(() => tablesV2.readValues({ tableExternalId: table.externalId })).toEqual(TABLES_V2_SEEDED_VALUES);
    });
  });

  test('tables v2: undo goes back through edits and a sort in the order they happened', async ({ page, tablesV2 }) => {
    const tablesV2Page = new TablesV2Page(page);
    const table = await tablesV2.seedTable();
    const [first, second] = table.recordIds;

    await test.step('Rename Alpha to Zulu, sort by Name, then rename Beta', async () => {
      await tablesV2Page.open({ tableExternalId: table.externalId });
      expect((await tablesV2Page.editCell({ at: { recordId: first, fieldId: 'name' }, text: 'Zulu' })).ok()).toBe(true);
      expect((await tablesV2Page.sortBy({ fieldName: 'Name' })).ok()).toBe(true);
      await expect(tablesV2Page.rows().nth(1)).toContainText('Beta');
      expect((await tablesV2Page.editCell({ at: { recordId: second, fieldId: 'name' }, text: 'Beta 2' })).ok()).toBe(true);
    });

    await test.step('The first undo puts back the last edit', async () => {
      expect((await tablesV2Page.undoUntil({ isResponse: isRecordsUpdate })).ok()).toBe(true);
      await expect(tablesV2Page.cell({ recordId: second, fieldId: 'name' })).toHaveText('Beta');
    });

    await test.step('The second undo removes the sort', async () => {
      expect((await tablesV2Page.undoUntil({ isResponse: isUnsortedRecordsList })).ok()).toBe(true);
      await expect(tablesV2Page.rows().nth(1)).toContainText('Zulu');
    });

    await test.step('The third undo puts back the first edit', async () => {
      expect((await tablesV2Page.undoUntil({ isResponse: isRecordsUpdate })).ok()).toBe(true);
      await expect(tablesV2Page.cell({ recordId: first, fieldId: 'name' })).toHaveText('Alpha');
      await expect.poll(() => tablesV2.readValues({ tableExternalId: table.externalId })).toEqual(TABLES_V2_SEEDED_VALUES);
    });
  });
});

function isUnsortedRecordsList(response: Response): boolean {
  return isRecordsList(response) && response.request().postDataJSON()?.sort === undefined;
}
