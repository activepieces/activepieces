import { e2eApi } from '../../fixtures/api';
import { expect, tablesV2PieceTemplates, test } from '../../fixtures/tables-v2-piece';
import tablesV2NewRecord from '../../fixtures/templates/tables-v2-new-record.json';
import tablesV2Records from '../../fixtures/templates/tables-v2-records.json';

test.describe('Tables V2 piece', { tag: '@feature:tables-v2-piece' }, () => {
  test('tables v2 piece: create, find, update, get and delete a record in a flow', async ({ tablesV2, tablesV2Piece, request, seed, flowRuns }) => {
    test.setTimeout(150000);
    const table = await tablesV2.seedTable();
    await tablesV2Piece.addDateField({ tableExternalId: table.externalId, name: 'Due', externalId: 'due' });
    const name = e2eApi.uniqueName('record');
    const flow = await seed.flow({ template: tablesV2PieceTemplates.withTable({ template: tablesV2Records, tableExternalId: table.externalId }), publish: true });

    const run = await test.step('Run the flow with the Score and Due date as text', async () => {
      await request.get(flow.webhookUrl, { params: { name, score: '12.50', due: 'March 4, 2026' } });
      const [succeeded] = await flowRuns.succeeded({ flowId: flow.flowId, count: 1 });
      return succeeded;
    });

    await test.step('Each step returns the record, with the Number and Date values in clean form', async () => {
      const created = {
        name: { name: 'Name', value: name },
        score: { name: 'Score', value: 12.5 },
        status: { name: 'Status', value: 'Todo' },
        due: { name: 'Due', value: '2026-03-04' },
      };
      const updated = { ...created, status: { name: 'Status', value: 'Done' } };
      const [createdRecord] = run.steps.step_1.output as { id: string }[];
      expect(run.steps.step_1.output).toEqual([expect.objectContaining({ fields: created })]);
      expect(run.steps.step_2.output).toEqual([expect.objectContaining({ id: createdRecord.id, fields: created })]);
      expect(run.steps.step_3.output).toEqual(expect.objectContaining({ id: createdRecord.id, fields: updated }));
      expect(run.steps.step_4.output).toEqual(expect.objectContaining({ id: createdRecord.id, fields: updated }));
    });

    await test.step('The table holds only the seeded records after the delete step', async () => {
      expect(await tablesV2.readRecordIds({ tableExternalId: table.externalId })).toEqual(table.recordIds);
    });
  });

  test('tables v2 piece: a new record starts the flow', async ({ tablesV2, tablesV2Piece, seed, flowRuns }) => {
    test.setTimeout(150000);
    const table = await tablesV2.seedTable();
    const flow = await seed.flow({ template: tablesV2PieceTemplates.withTable({ template: tablesV2NewRecord, tableExternalId: table.externalId }), publish: true });
    const name = e2eApi.uniqueName('record');

    const recordId = await test.step('Add a record by API', () =>
      tablesV2Piece.insertRecord({ tableExternalId: table.externalId, fields: { name, score: 7 } }),
    );

    await test.step('The run holds the new record and who added it', async () => {
      const [run] = await flowRuns.succeeded({ flowId: flow.flowId, count: 1 });
      expect(run.steps.trigger.output).toEqual({
        record: expect.objectContaining({ id: recordId, fields: { name: { name: 'Name', value: name }, score: { name: 'Score', value: 7 }, status: { name: 'Status', value: null } } }),
        metadata: { source: expect.objectContaining({ type: 'USER' }) },
      });
    });
  });
});
