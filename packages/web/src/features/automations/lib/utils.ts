import {
  AgentSummary,
  PopulatedFlow,
  Table,
  UncategorizedFolderId,
} from '@activepieces/shared';

import {
  AutomationsFilters,
  AutomationsSort,
  FolderView,
  ListItem,
} from './types';

function flowToItem(flow: PopulatedFlow): ListItem {
  return {
    type: 'flow',
    id: flow.id,
    name: flow.version.displayName,
    folderId: flow.folderId ?? null,
    updated: flow.updated,
    data: flow,
  };
}

function tableToItem(table: Table): ListItem {
  return {
    type: 'table',
    id: table.id,
    name: table.name,
    folderId: table.folderId ?? null,
    updated: table.updated,
    data: table,
  };
}

function agentToItem(agent: AgentSummary): ListItem {
  return {
    type: 'agent',
    id: agent.id,
    name: agent.displayName,
    folderId: agent.folderId ?? null,
    updated: agent.updated,
    data: agent,
  };
}

function sortItems({
  items,
  sort,
}: {
  items: ListItem[];
  sort: AutomationsSort;
}): ListItem[] {
  if (sort === 'default') {
    return [...items].sort(
      (a, b) => new Date(b.updated).getTime() - new Date(a.updated).getTime(),
    );
  }
  const direction = sort === 'name-asc' ? 1 : -1;
  return [...items].sort(
    (a, b) =>
      direction *
      a.name.localeCompare(b.name, NAME_SORT_LOCALE, { sensitivity: 'accent' }),
  );
}

function filterItems({
  items,
  view,
  pinnedIds,
  ownerFilter,
  madeByAssistant = false,
}: {
  items: ListItem[];
  view: FolderView;
  pinnedIds: Set<string>;
  ownerFilter: string[];
  madeByAssistant?: boolean;
}): ListItem[] {
  const owners = new Set(ownerFilter);
  return items.filter((item) => {
    if (madeByAssistant && !isMadeByAssistant(item)) return false;
    if (owners.size > 0) {
      const ownerId = item.type === 'table' ? null : item.data.ownerId;
      if (!ownerId || !owners.has(ownerId)) return false;
    }
    switch (view.type) {
      case 'all':
        return true;
      case 'favorites':
        return pinnedIds.has(item.id);
      case 'none':
        return item.folderId === null;
      case 'folder':
        return item.folderId === view.folderId;
    }
  });
}

function isMadeByAssistant(item: ListItem): boolean {
  if (item.type === 'table') return false;
  const metadata: unknown =
    'metadata' in item.data ? item.data.metadata : undefined;
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    'madeByAssistant' in metadata &&
    metadata.madeByAssistant === true
  );
}

function spacesToShow({
  currentProjectId,
  spaceFilter,
}: {
  currentProjectId: string;
  spaceFilter: string[];
}): { current: boolean; others: string[] } {
  if (spaceFilter.length === 0) {
    return { current: true, others: [] };
  }
  return {
    current: spaceFilter.includes(currentProjectId),
    others: spaceFilter
      .filter((id) => id !== currentProjectId)
      .slice(0, MAX_OTHER_SPACES),
  };
}

function countByFolder(items: ListItem[]): Map<string, number> {
  return items.reduce((counts, item) => {
    if (item.folderId) {
      counts.set(item.folderId, (counts.get(item.folderId) ?? 0) + 1);
    }
    return counts;
  }, new Map<string, number>());
}

function hasActiveFilters(filters: AutomationsFilters): boolean {
  return (
    filters.searchTerm.length > 0 ||
    filters.statusFilter.length > 0 ||
    filters.connectionFilter.length > 0 ||
    filters.ownerFilter.length > 0 ||
    filters.typeFilter.length > 0 ||
    filters.madeByAssistant ||
    filters.spaceFilter.length > 0
  );
}

function nextSort(sort: AutomationsSort): AutomationsSort {
  switch (sort) {
    case 'default':
      return 'name-asc';
    case 'name-asc':
      return 'name-desc';
    case 'name-desc':
      return 'default';
  }
}

function parseFolderView(value: string | null): FolderView {
  if (!value) return { type: 'all' };
  if (value === FAVORITES_PARAM_VALUE) return { type: 'favorites' };
  if (value === UncategorizedFolderId) return { type: 'none' };
  return { type: 'folder', folderId: value };
}

function folderViewToParam(view: FolderView): string | null {
  switch (view.type) {
    case 'all':
      return null;
    case 'favorites':
      return FAVORITES_PARAM_VALUE;
    case 'none':
      return UncategorizedFolderId;
    case 'folder':
      return view.folderId;
  }
}

function serverFolderId(view: FolderView): string | undefined {
  switch (view.type) {
    case 'none':
      return UncategorizedFolderId;
    case 'folder':
      return view.folderId;
    default:
      return undefined;
  }
}

function isSameView(a: FolderView, b: FolderView): boolean {
  return folderViewToParam(a) === folderViewToParam(b);
}

function paginate<T>({
  items,
  page,
  pageSize,
}: {
  items: T[];
  page: number;
  pageSize: number;
}): T[] {
  const start = page * pageSize;
  return items.slice(start, start + pageSize);
}

const NAME_SORT_LOCALE = 'en';
const MAX_OTHER_SPACES = 10;
const FAVORITES_PARAM_VALUE = 'favorites';

export const automationsUtils = {
  flowToItem,
  tableToItem,
  agentToItem,
  sortItems,
  countByFolder,
  filterItems,
  isMadeByAssistant,
  spacesToShow,
  hasActiveFilters,
  nextSort,
  parseFolderView,
  folderViewToParam,
  serverFolderId,
  isSameView,
  paginate,
};

export const DEFAULT_PAGE_SIZE = 20;
export const PAGE_SIZE_OPTIONS = [10, 20, 50];
export const ROOT_ITEMS_LIMIT = 1000;
