// @vitest-environment jsdom
import { TableV2SortOrder } from '@activepieces/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { tablesV2QueryKeys } from '@/features/tables-v2/lib/tables-v2-query-keys';
import { authenticationSession } from '@/lib/authentication-session';

describe('tablesV2QueryKeys', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives the same Table in two projects different keys', () => {
    const projectId = vi.spyOn(authenticationSession, 'getProjectId');
    projectId.mockReturnValue('project-a');
    const keysInProjectA = buildEveryKey();
    projectId.mockReturnValue('project-b');
    const keysInProjectB = buildEveryKey();

    keysInProjectA.forEach((key, index) => {
      expect(key).not.toEqual(keysInProjectB[index]);
    });
  });

  it('keeps the records key a prefix of every view of the records, so one invalidation reaches them all', () => {
    vi.spyOn(authenticationSession, 'getProjectId').mockReturnValue(
      'project-a',
    );
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId: TABLE });

    expect(
      tablesV2QueryKeys
        .viewRecords({ tableExternalId: TABLE, sort: SORT, filters: undefined })
        .slice(0, recordsKey.length),
    ).toEqual(recordsKey);
  });
});

function buildEveryKey(): unknown[] {
  const tableExternalId = TABLE;
  return [
    tablesV2QueryKeys.table({ tableExternalId }),
    tablesV2QueryKeys.fields({ tableExternalId }),
    tablesV2QueryKeys.records({ tableExternalId }),
    tablesV2QueryKeys.viewRecords({
      tableExternalId,
      sort: SORT,
      filters: undefined,
    }),
    tablesV2QueryKeys.viewRecordCount({ tableExternalId, filters: undefined }),
    tablesV2QueryKeys.pendingChanges({ tableExternalId }),
    tablesV2QueryKeys.pendingChangesMutationOptions({ tableExternalId }),
    tablesV2QueryKeys.saveCells({ tableExternalId }),
    tablesV2QueryKeys.moveField({ tableExternalId }),
  ];
}

const TABLE = 'same-external-id';

const SORT = [{ fieldExternalId: 'name', order: TableV2SortOrder.ASC }];
