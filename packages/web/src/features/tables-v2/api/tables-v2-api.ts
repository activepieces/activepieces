import { SeekPage } from '@activepieces/core-utils';
import {
  CountTableV2RecordsRequest,
  CountTableV2RecordsResponse,
  CreateTableV2FieldRequest,
  CreateTableV2Request,
  DeleteTableV2RecordsRequest,
  DeleteTableV2RecordsResponse,
  InsertTableV2RecordsRequest,
  InsertTableV2RecordsResponse,
  ListTableV2RecordsRequest,
  ListTablesV2Request,
  TableV2,
  TableV2FieldResponse,
  TableV2Record,
  UpdateTableV2FieldRequest,
  UpdateTableV2RecordsRequest,
  UpdateTableV2RecordsResponse,
  UpdateTableV2Request,
} from '@activepieces/shared';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

function projectQuery() {
  return { projectId: authenticationSession.getProjectId() ?? undefined };
}

export const tablesV2Api = {
  list(request: ListTablesV2Request): Promise<SeekPage<TableV2>> {
    return api.get<SeekPage<TableV2>>('/v1/tables-v2', request);
  },

  create(request: CreateTableV2Request): Promise<TableV2> {
    return api.post<TableV2>('/v1/tables-v2', request, projectQuery());
  },

  update({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: UpdateTableV2Request;
  }): Promise<TableV2> {
    return api.post<TableV2>(
      `/v1/tables-v2/${tableExternalId}`,
      request,
      projectQuery(),
    );
  },

  delete({ tableExternalId }: { tableExternalId: string }): Promise<void> {
    const projectId = authenticationSession.getProjectId();
    return api.delete<void>(
      `/v1/tables-v2/${tableExternalId}`,
      projectId ? { projectId } : undefined,
    );
  },

  get({ tableExternalId }: { tableExternalId: string }): Promise<TableV2> {
    return api.get<TableV2>(`/v1/tables-v2/${tableExternalId}`, projectQuery());
  },

  listFields({
    tableExternalId,
  }: {
    tableExternalId: string;
  }): Promise<TableV2FieldResponse[]> {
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

  countRecords({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: CountTableV2RecordsRequest;
  }): Promise<CountTableV2RecordsResponse> {
    return api.post<CountTableV2RecordsResponse>(
      `/v1/tables-v2/${tableExternalId}/records/count`,
      request,
      projectQuery(),
    );
  },

  createField({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: CreateTableV2FieldRequest;
  }): Promise<TableV2FieldResponse> {
    return api.post<TableV2FieldResponse>(
      `/v1/tables-v2/${tableExternalId}/fields`,
      request,
      projectQuery(),
    );
  },

  deleteField({
    tableExternalId,
    fieldExternalId,
  }: {
    tableExternalId: string;
    fieldExternalId: string;
  }): Promise<void> {
    const projectId = authenticationSession.getProjectId();
    return api.delete<void>(
      `/v1/tables-v2/${tableExternalId}/fields/${fieldExternalId}`,
      projectId ? { projectId } : undefined,
    );
  },

  restoreField({
    tableExternalId,
    fieldExternalId,
  }: {
    tableExternalId: string;
    fieldExternalId: string;
  }): Promise<TableV2FieldResponse> {
    return api.post<TableV2FieldResponse>(
      `/v1/tables-v2/${tableExternalId}/fields/${fieldExternalId}/restore`,
      {},
      projectQuery(),
    );
  },

  updateField({
    tableExternalId,
    fieldExternalId,
    request,
  }: {
    tableExternalId: string;
    fieldExternalId: string;
    request: UpdateTableV2FieldRequest;
  }): Promise<TableV2FieldResponse> {
    return api.post<TableV2FieldResponse>(
      `/v1/tables-v2/${tableExternalId}/fields/${fieldExternalId}`,
      request,
      projectQuery(),
    );
  },

  insertRecords({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: InsertRecordsRequest;
  }): Promise<InsertTableV2RecordsResponse> {
    return api.post<InsertTableV2RecordsResponse>(
      `/v1/tables-v2/${tableExternalId}/records`,
      request,
      projectQuery(),
    );
  },

  deleteRecords({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: DeleteTableV2RecordsRequest;
  }): Promise<DeleteTableV2RecordsResponse> {
    const projectId = authenticationSession.getProjectId();
    return api.delete<DeleteTableV2RecordsResponse>(
      `/v1/tables-v2/${tableExternalId}/records`,
      projectId ? { projectId } : undefined,
      request,
    );
  },

  updateRecords({
    tableExternalId,
    request,
  }: {
    tableExternalId: string;
    request: UpdateTableV2RecordsRequest;
  }): Promise<UpdateTableV2RecordsResponse> {
    return api.post<UpdateTableV2RecordsResponse>(
      `/v1/tables-v2/${tableExternalId}/records/update`,
      request,
      projectQuery(),
    );
  },
};

export type RecordDraft = InsertTableV2RecordsRequest['records'][number] & {
  id?: string;
};

type InsertRecordsRequest = Omit<InsertTableV2RecordsRequest, 'records'> & {
  records: RecordDraft[];
};
