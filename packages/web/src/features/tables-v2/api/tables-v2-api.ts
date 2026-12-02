import { SeekPage } from '@activepieces/core-utils';
import {
  ListTableV2RecordsRequest,
  TableV2,
  TableV2Field,
  TableV2Record,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const tablesV2Api = {
  get({ tableExternalId }: TableRef): Promise<TableV2> {
    return api.get<TableV2>(
      `/v1/tables-v2/${tableExternalId}`,
      projectQuery(),
    );
  },

  listFields({ tableExternalId }: TableRef): Promise<TableV2Field[]> {
    return api.get<TableV2Field[]>(
      `/v1/tables-v2/${tableExternalId}/fields`,
      projectQuery(),
    );
  },

  listRecords({
    tableExternalId,
    request,
  }: TableRef & {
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

type TableRef = {
  tableExternalId: string;
};
