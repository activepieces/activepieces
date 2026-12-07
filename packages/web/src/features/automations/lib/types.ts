import {
  AgentSummary,
  FolderDto,
  PopulatedFlow,
  Table,
  TableV2,
} from '@activepieces/shared';

export type TreeItemType =
  | 'folder'
  | 'flow'
  | 'table'
  | 'table-v2'
  | 'agent'
  | 'load-more-folder';

export type SelectableItemType =
  | 'folder'
  | 'flow'
  | 'table'
  | 'table-v2'
  | 'agent';

export type SelectedItemsMap = Map<string, SelectableItemType>;

export type TreeItem = {
  id: string;
  type: TreeItemType;
  name: string;
  data: FolderDto | PopulatedFlow | Table | TableV2 | AgentSummary | null;
  depth: number;
  folderId: string | null;
  childCount?: number;
  loadMoreCount?: number;
};

export type AutomationsFilters = {
  searchTerm: string;
  typeFilter: string[];
  statusFilter: string[];
  connectionFilter: string[];
  ownerFilter: string[];
  folderFilter: string[];
};

export type FolderContent = {
  flows: PopulatedFlow[];
  tables: Table[];
  tablesV2: TableV2[];
  agents: AgentSummary[];
};

export type AutomationsSort = 'default' | 'name-asc' | 'name-desc';
