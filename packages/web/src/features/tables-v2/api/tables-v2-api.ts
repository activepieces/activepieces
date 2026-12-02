import { SeekPage } from '@activepieces/core-utils';
import {
  ListTableV2RecordsRequest,
  TableV2,
  TableV2FieldResponse,
  TableV2Record,
  UpdateTableV2FieldRequest,
  UpdateTableV2RecordsRequest,
  UpdateTableV2RecordsResponse,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export const tablesV2Api = {
  get({ tableExternalId }: TableRef): Promise<TableV2> {
    return api.get<TableV2>(`/v1/tables-v2/${tableExternalId}`, projectQuery());
  },

  listFields({ tableExternalId }: TableRef): Promise<TableV2FieldResponse[]> {
    return api.get<TableV2FieldResponse[]>(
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

  updateField({
    tableExternalId,
    fieldExternalId,
    request,
  }: TableRef & {
    fieldExternalId: string;
    request: UpdateTableV2FieldRequest;
  }): Promise<TableV2FieldResponse> {
    return api.post<TableV2FieldResponse>(
      `/v1/tables-v2/${tableExternalId}/fields/${fieldExternalId}`,
      request,
      projectQuery(),
    );
  },

  updateRecords({
    tableExternalId,
    request,
  }: TableRef & {
    request: UpdateTableV2RecordsRequest;
  }): Promise<UpdateTableV2RecordsResponse> {
    return api.post<UpdateTableV2RecordsResponse>(
      `/v1/tables-v2/${tableExternalId}/records/update`,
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
