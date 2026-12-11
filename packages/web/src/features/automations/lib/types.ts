import { AgentSummary, PopulatedFlow, Table } from '@activepieces/shared';

export type AutomationsKind = 'flow' | 'table' | 'agent';

export type AutomationsPageKind = 'automations' | 'table';

export type AutomationType = 'flow' | 'agent';

export type AutomationsSort = 'default' | 'name-asc' | 'name-desc';

export type FolderView =
  | { type: 'all' }
  | { type: 'favorites' }
  | { type: 'none' }
  | { type: 'folder'; folderId: string };

type ListItemBase = {
  id: string;
  name: string;
  folderId: string | null;
  updated: string;
};

export type FlowListItem = ListItemBase & { type: 'flow'; data: PopulatedFlow };
export type TableListItem = ListItemBase & { type: 'table'; data: Table };
export type AgentListItem = ListItemBase & {
  type: 'agent';
  data: AgentSummary;
};
export type ListItem = FlowListItem | TableListItem | AgentListItem;

export type SelectedItemsMap = Map<string, ListItem>;

export type AutomationsFilters = {
  searchTerm: string;
  statusFilter: string[];
  connectionFilter: string[];
  ownerFilter: string[];
  typeFilter: AutomationType[];
  madeByAssistant: boolean;
  spaceFilter: string[];
};
