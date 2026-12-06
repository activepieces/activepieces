import { FolderDto, ProjectWithLimits } from '@activepieces/shared';

import { SelectedItemsMap } from '@/features/automations/lib/types';

import { AgentItem, FlowItem, TableItem } from './use-workspace-items';

function key(entry: WorkspaceEntry): string {
  return entry.kind + '-' + id(entry);
}

function id(entry: WorkspaceEntry): string {
  switch (entry.kind) {
    case 'flow':
      return entry.item.flow.id;
    case 'table':
      return entry.item.table.id;
    case 'agent':
      return entry.item.agent.id;
  }
}

function project(entry: WorkspaceEntry): ProjectWithLimits {
  return entry.item.project;
}

function facts(entry: WorkspaceEntry): EntryFacts {
  switch (entry.kind) {
    case 'flow':
      return {
        name: entry.item.flow.version.displayName,
        created: entry.item.flow.created,
        updated: entry.item.flow.updated,
        folderId: entry.item.flow.folderId ?? null,
        ownerId: entry.item.flow.ownerId ?? null,
      };
    case 'table':
      return {
        name: entry.item.table.name,
        created: entry.item.table.created,
        updated: entry.item.table.updated,
        folderId: entry.item.table.folderId ?? null,
        ownerId: null,
      };
    case 'agent':
      return {
        name: entry.item.agent.displayName,
        created: entry.item.agent.created,
        updated: entry.item.agent.updated,
        folderId: entry.item.agent.folderId ?? null,
        ownerId: entry.item.agent.ownerId ?? null,
      };
  }
}

function folderName({
  entry,
  foldersByProject,
}: {
  entry: WorkspaceEntry;
  foldersByProject: Record<string, FolderDto[]>;
}): string | null {
  const folderId = facts(entry).folderId;
  if (!folderId) return null;
  const folder = (foldersByProject[project(entry).id] ?? []).find(
    (candidate) => candidate.id === folderId,
  );
  return folder?.displayName ?? null;
}

function toSelectedMap(entries: WorkspaceEntry[]): SelectedItemsMap {
  return new Map(entries.map((entry) => [key(entry), entry.kind]));
}

function sharedProjectId(entries: WorkspaceEntry[]): string | null {
  const ids = new Set(entries.map((entry) => project(entry).id));
  return ids.size === 1 ? [...ids][0] : null;
}

export const workspaceEntries = {
  key,
  id,
  project,
  facts,
  folderName,
  toSelectedMap,
  sharedProjectId,
};

export type WorkspaceEntry =
  | { kind: 'flow'; item: FlowItem }
  | { kind: 'table'; item: TableItem }
  | { kind: 'agent'; item: AgentItem };

export type EntryFacts = {
  name: string;
  created: string;
  updated: string;
  folderId: string | null;
  ownerId: string | null;
};
