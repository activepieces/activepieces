import { SeekPage } from '@activepieces/core-utils';
import {
  ListFlowsRequest,
  ListTablesRequest,
  PopulatedFlow,
  TableListItem,
} from '@activepieces/shared';

import { api } from '@/lib/api';

export const allItemsApi = {
  listFlows(request: Omit<ListFlowsRequest, 'projectId'>) {
    return api.get<SeekPage<PopulatedFlow>>('/v1/flows', request);
  },
  listTables(request: Omit<ListTablesRequest, 'projectId'>) {
    return api.get<SeekPage<TableListItem>>('/v1/tables', request);
  },
};
