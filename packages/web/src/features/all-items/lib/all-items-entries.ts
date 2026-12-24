import { ProjectWithLimits } from '@activepieces/shared';

import { FlowItem, TableItem } from '../hooks/use-all-items';

function key(entry: AllItemsEntry): string {
  return `${entry.kind}-${id(entry)}`;
}

function id(entry: AllItemsEntry): string {
  return entry.kind === 'flow' ? entry.item.flow.id : entry.item.table.id;
}

function project(entry: AllItemsEntry): ProjectWithLimits {
  return entry.item.project;
}

function facts(entry: AllItemsEntry): EntryFacts {
  if (entry.kind === 'flow') {
    return {
      name: entry.item.flow.version.displayName,
      created: entry.item.flow.created,
      updated: entry.item.flow.updated,
      ownerId: entry.item.flow.ownerId ?? null,
    };
  }
  return {
    name: entry.item.table.name,
    created: entry.item.table.created,
    updated: entry.item.table.updated,
    ownerId: null,
  };
}

function path(entry: AllItemsEntry): string {
  const base = `/projects/${project(entry).id}`;
  return entry.kind === 'flow'
    ? `${base}/flows/${entry.item.flow.id}`
    : `${base}/tables/${entry.item.table.id}`;
}

function sharedProjectId(entries: AllItemsEntry[]): string | null {
  const ids = new Set(entries.map((entry) => project(entry).id));
  return ids.size === 1 ? [...ids][0] : null;
}

function arrange({
  entries,
  sort,
  rank,
}: {
  entries: AllItemsEntry[];
  sort: AllItemsSort;
  rank: (entry: AllItemsEntry) => number;
}): AllItemsEntry[] {
  const keyed = entries.map((entry) => ({
    entry,
    rank: rank(entry),
    key: sortKey({ entry, sort }),
  }));
  return keyed
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (typeof a.key === 'string' && typeof b.key === 'string') {
        return a.key.localeCompare(b.key);
      }
      return Number(b.key) - Number(a.key);
    })
    .map(({ entry }) => entry);
}

function groupByProject({
  entries,
  projects,
}: {
  entries: AllItemsEntry[];
  projects: ProjectWithLimits[];
}): { project: ProjectWithLimits; entries: AllItemsEntry[] }[] {
  const byProject = entries.reduce<Map<string, AllItemsEntry[]>>(
    (groups, entry) => {
      const id = project(entry).id;
      groups.set(id, [...(groups.get(id) ?? []), entry]);
      return groups;
    },
    new Map(),
  );
  return projects.flatMap((candidate) => {
    const grouped = byProject.get(candidate.id);
    return grouped ? [{ project: candidate, entries: grouped }] : [];
  });
}

function sortKey({
  entry,
  sort,
}: {
  entry: AllItemsEntry;
  sort: AllItemsSort;
}): string | number {
  const entryFacts = facts(entry);
  return sort === 'name'
    ? entryFacts.name
    : new Date(entryFacts[sort]).getTime();
}

export const allItemsEntries = {
  key,
  id,
  project,
  facts,
  path,
  sharedProjectId,
  arrange,
  groupByProject,
};

export type AllItemsEntry =
  | { kind: 'flow'; item: FlowItem }
  | { kind: 'table'; item: TableItem };

export type AllItemsSort = 'updated' | 'created' | 'name';

type EntryFacts = {
  name: string;
  created: string;
  updated: string;
  ownerId: string | null;
};
