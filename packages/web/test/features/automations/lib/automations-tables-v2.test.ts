import { TableV2 } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { getSelectedIdsByType } from '@/features/automations/hooks/use-automations-selection';
import { mergeAndSortItems } from '@/features/automations/lib/utils';

describe('v2 Tables in the Automations list', () => {
  it('lists a v2 Table with its external id and its own item type', () => {
    const items = mergeAndSortItems({
      flows: [],
      tables: [],
      tablesV2: [buildTable({ externalId: 'leads', name: 'Leads' })],
      agents: [],
      sort: 'name-asc',
    });
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: 'leads',
      type: 'table-v2',
      name: 'Leads',
      depth: 0,
    });
  });

  it('sorts v2 Tables by name', () => {
    const items = mergeAndSortItems({
      flows: [],
      tables: [],
      tablesV2: [
        buildTable({ externalId: 'b', name: 'Beta' }),
        buildTable({ externalId: 'a', name: 'Alpha' }),
      ],
      agents: [],
      sort: 'name-asc',
    });
    expect(items.map((item) => item.name)).toEqual(['Alpha', 'Beta']);
  });

  it('keeps the full external id when it holds a dash', () => {
    const selected = new Map([
      ['table-v2-my-leads', 'table-v2' as const],
      ['table-abc', 'table' as const],
    ]);
    expect(getSelectedIdsByType(selected)).toMatchObject({
      tableV2Ids: ['my-leads'],
      tableIds: ['abc'],
    });
  });
});

function buildTable({
  externalId,
  name,
}: {
  externalId: string;
  name: string;
}): TableV2 {
  return {
    id: `id-${externalId}`,
    created: '2026-01-01T00:00:00.000Z',
    updated: '2026-01-01T00:00:00.000Z',
    projectId: 'project',
    folderId: null,
    externalId,
    name,
    recordCount: 0,
    sourceTableId: null,
  };
}
