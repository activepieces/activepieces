import { SeekPage } from '@activepieces/core-utils';
import {
  ListTableV2RecordsRequest,
  TableV2,
  TableV2FieldResponse,
  TableV2Record,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const tablesV2Api = {
  get({ tableExternalId }: { tableExternalId: string }): Promise<TableV2> {
    return api.get<TableV2>(
      `/v1/tables-v2/${tableExternalId}`,
      projectQuery(),
    );
  },

  listFields({ tableExternalId }: { tableExternalId: string }): Promise<TableV2FieldResponse[]> {
    return api.get<TableV2FieldResponse[]>(
      `/v1/tables-v2/${tableExternalId}/fields`,
      projectQuery(),
    );
  },

  listRecords({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: ListTableV2RecordsRequest;
  }): Promise<SeekPage<TableV2Record>> {
    return api.post<SeekPage<TableV2Record>>(
      `/v1/tables-v2/${tableExternalId}/records/list`,
      request,
      projectQuery(),
    );
  },
};

function projectQuery() {
  return { projectId: authenticationSession.getProjectId() ?? undefined };
}
