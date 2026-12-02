import { SeekPage } from '@activepieces/core-utils';
import {
  ListTableV2RecordsRequest,
  TableV2,
  TableV2FieldResponse,
  TableV2Record,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const tablesV2Api = {
  get({ tableExternalId }: TableRef): Promise<TableV2> {
    return api.get<TableV2>(`/v1/tables-v2/${tableExternalId}`);
  },

  listFields({ tableExternalId }: TableRef): Promise<TableV2FieldResponse[]> {
    return api.get<TableV2FieldResponse[]>(
      `/v1/tables-v2/${tableExternalId}/fields`,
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
    );
  },
};

type TableRef = {
  tableExternalId: string;
};
