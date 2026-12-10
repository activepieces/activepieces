import { Permission } from '@activepieces/core-utils';
import {
  AgentSummary,
  FolderDto,
  FlowStatus,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { t } from 'i18next';
import { FolderOpen, Plus, SearchX, Star } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { recordAccess } from '@/app/components/global-search/access-history';
import { LockedFeatureGuard } from '@/app/components/locked-feature-guard';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import { useAgentsAvailable } from '@/features/agents';
import { DeleteAgentDialog } from '@/features/agents/delete-agent-dialog';
import { MoveAgentDialog } from '@/features/agents/move-agent-dialog';
import { AutomationsEmptyState } from '@/features/automations/components/automations-empty-state';
import { AutomationsFilters } from '@/features/automations/components/automations-filters';
import { AutomationsPagination } from '@/features/automations/components/automations-pagination';
import { AutomationsSelectionBar } from '@/features/automations/components/automations-selection-bar';
import {
  AutomationsTable,
  automationsItemHref,
} from '@/features/automations/components/automations-table';
import { CreateFolderDialog } from '@/features/automations/components/create-folder-dialog';
import {
  CreateNewMenu,
  createLabel,
} from '@/features/automations/components/create-new-menu';
import { DeleteFolderDialog } from '@/features/automations/components/delete-folder-dialog';
import {
  FolderRail,
  FolderSelect,
} from '@/features/automations/components/folder-rail';
import { ItemActionsMenu } from '@/features/automations/components/item-actions-menu';
import { ListMessage } from '@/features/automations/components/list-message';
import { MoveToFolderDialog } from '@/features/automations/components/move-to-folder-dialog';
import { RenameDialog } from '@/features/automations/components/rename-dialog';
import { useAutomationsData } from '@/features/automations/hooks/use-automations-data';
import { useAutomationsFilters } from '@/features/automations/hooks/use-automations-filters';
import {
  RenameTarget,
  useAutomationsMutations,
} from '@/features/automations/hooks/use-automations-mutations';
import { useAutomationsSelection } from '@/features/automations/hooks/use-automations-selection';
import { useFailedRunsToday } from '@/features/automations/hooks/use-failed-runs-today';
import { useOwnerOptions } from '@/features/automations/hooks/use-owner-options';
import { usePinnedItems } from '@/features/automations/hooks/use-pinned-items';
import {
  AutomationsKind,
  FolderView,
  ListItem,
} from '@/features/automations/lib/types';
import { DEFAULT_PAGE_SIZE } from '@/features/automations/lib/utils';
import { appConnectionsQueries } from '@/features/connections';
import { ImportFlowDialog } from '@/features/flows/components/import-flow-dialog';
import { piecesHooks } from '@/features/pieces';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { ImportTableDialog } from '@/features/tables/components/import-table-dialog';
import { TemplatesBrowseDialog } from '@/features/templates';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';

export const AutomationsPage = ({ kind }: { kind: AutomationsKind }) => {
  const { projectId: projectIdFromUrl } = useParams<{ projectId: string }>();
  const projectId = projectIdFromUrl ?? authenticationSession.getProjectId()!;

  const agentsAvailable = useAgentsAvailable();
  const content = (
    <AutomationsPageContent
      key={`${projectId}-${kind}`}
      projectId={projectId}
      kind={kind}
    />
  );
  if (kind !== 'agent') {
    return content;
  }
  return (
    <LockedFeatureGuard
      featureKey="AGENTS"
      locked={!agentsAvailable}
      lockTitle={t('Unlock Agents')}
      lockDescription={t('Build an agent once, then use it in any flow.')}
    >
      {content}
    </LockedFeatureGuard>
  );
};

const AutomationsPageContent = ({
  projectId,
  kind,
}: {
  projectId: string;
  kind: AutomationsKind;
}) => {
  const navigate = useNavigate();
  const { embedState } = useEmbedding();
  const foldersEnabled = !embedState.hideFolders;

  const { checkAccess } = useAuthorization();
  const canWrite = checkAccess(WRITE_PERMISSION[kind]);
  const copy = pageCopy(kind);
  const canWriteFolder = checkAccess(Permission.WRITE_FOLDER);
  const canReadRuns = checkAccess(Permission.READ_RUN);

  const {
    searchInput,
    handleSearchChange,
    setStatusFilter,
    setConnectionFilter,
    setOwnerFilter,
    folderView,
    setFolderView,
    sort,
    setSort,
    filters,
    filtersActive,
    clearAllFilters,
  } = useAutomationsFilters();
  const view: FolderView = foldersEnabled ? folderView : { type: 'all' };

  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const viewKey = JSON.stringify([view, filters, sort, pageSize]);
  const [pageState, setPageState] = useState({ key: viewKey, page: 0 });
  const page = pageState.key === viewKey ? pageState.page : 0;

  const { pinnedIds, isPinned, togglePin, unpinItem } = usePinnedItems();

  const data = useAutomationsData({
    projectId,
    kind,
    filters,
    folderView: view,
    pinnedIds,
    sort,
    page,
    pageSize,
    foldersEnabled,
  });

  const selection = useAutomationsSelection(data.items);
  const mutations = useAutomationsMutations({
    invalidateAll: data.invalidateAll,
    clearSelection: selection.clearSelection,
    unpinItem,
  });

  const { counts: failedCounts, range: failedRange } = useFailedRunsToday({
    projectId,
    enabled: kind === 'flow' && canReadRuns,
  });

  const showOwner = kind === 'flow' && !embedState.isEmbedded;
  const ownerOptions = useOwnerOptions();
  const owners = useMemo(
    () => new Map(ownerOptions.map((option) => [option.value, option])),
    [ownerOptions],
  );
  const { data: connections } = appConnectionsQueries.useAppConnections({
    request: { projectId, limit: 10000 },
    extraKeys: [projectId],
  });
  const { pieces } = piecesHooks.usePieces({});
  const { data: allProjects = [] } = projectCollectionUtils.useAll();
  const currentProject = allProjects.find((p) => p.id === projectId);

  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [moveTargets, setMoveTargets] = useState<ListItem[] | null>(null);
  const [moveFolderId, setMoveFolderId] = useState('');
  const [itemToDelete, setItemToDelete] = useState<ListItem | null>(null);
  const [agentToMove, setAgentToMove] = useState<AgentSummary | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [folderToDelete, setFolderToDelete] = useState<FolderDto | null>(null);
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [isImportFlowOpen, setIsImportFlowOpen] = useState(false);
  const [isImportTableOpen, setIsImportTableOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);

  const selectedFolder =
    view.type === 'folder'
      ? data.folders.find((folder) => folder.id === view.folderId)
      : undefined;
  const targetFolderId = selectedFolder?.id;
  const isMissingFolder =
    view.type === 'folder' &&
    data.isFoldersReady &&
    selectedFolder === undefined;
  useEffect(() => {
    if (isMissingFolder) {
      setFolderView({ type: 'all' });
    }
  }, [isMissingFolder, setFolderView]);

  const openRename = (target: RenameTarget) => {
    setRenameTarget(target);
    setRenameValue(target.name);
  };

  const openMove = (items: ListItem[]) => {
    setMoveTargets(items);
    setMoveFolderId('');
  };

  const handleCreate = () => {
    switch (kind) {
      case 'flow':
        return mutations.createFlow(targetFolderId);
      case 'table':
        return mutations.createTable(targetFolderId);
      case 'agent':
        return mutations.createAgent(targetFolderId);
    }
  };

  const handleImport = () =>
    kind === 'flow' ? setIsImportFlowOpen(true) : setIsImportTableOpen(true);

  const handleBrowseTemplates = () => {
    if (embedState.isEmbedded) {
      setIsTemplatesOpen(true);
    } else {
      navigate('/templates');
    }
  };

  const handleViewChange = (next: FolderView) => {
    selection.clearSelection();
    setFolderView(next);
  };

  const handleOpen = useCallback(
    (item: ListItem, event: React.MouseEvent) => {
      const href = automationsItemHref(item);
      if (event.metaKey || event.ctrlKey) {
        event.preventDefault();
        window.open(href, '_blank');
      }
      if (item.type === 'agent') {
        return;
      }
      recordAccess({
        id: `${item.type}-${item.id}`,
        type: item.type,
        label: item.name,
        href,
        status: item.type === 'flow' ? item.data.status : null,
        folderName:
          data.folders.find((folder) => folder.id === item.folderId)
            ?.displayName ?? null,
        projectName: currentProject ? getProjectName(currentProject) : null,
      });
    },
    [data.folders, currentProject],
  );

  const isProjectEmpty =
    !data.isLoading &&
    !data.isError &&
    view.type === 'all' &&
    !filtersActive &&
    data.totalItems === 0;
  const selectedCount = selection.selectedItems.size;
  const selectedItems = [...selection.selectedItems.values()];
  const enabledSelectedCount = selectedItems.filter(
    (item) => item.type === 'flow' && item.data.status === FlowStatus.ENABLED,
  ).length;

  const railProps = {
    kind,
    folders: data.folders,
    folderCounts: data.folderCounts,
    isLoading: data.isFoldersLoading,
    view,
    onViewChange: handleViewChange,
    canWriteFolder,
    onCreateFolder: () => setIsCreateFolderOpen(true),
    onRenameFolder: (folder: FolderDto) =>
      openRename({ type: 'folder', id: folder.id, name: folder.displayName }),
    onDeleteFolder: setFolderToDelete,
  };

  const renderBody = () => {
    if (data.isError) {
      return (
        <div className="border-t border-gray-6">
          <DataFetchErrorState
            entity={copy.entity}
            onRetry={data.invalidateAll}
            className="py-16"
          />
        </div>
      );
    }
    if (isProjectEmpty) {
      return (
        <AutomationsEmptyState
          kind={kind}
          canWrite={canWrite}
          isCreating={mutations.isCreating}
          onCreate={handleCreate}
          onImport={handleImport}
          onBrowseTemplates={handleBrowseTemplates}
        />
      );
    }
    return (
      <>
        <AutomationsTable
          kind={kind}
          items={data.items}
          isLoading={data.isLoading}
          folders={data.folders}
          columns={{
            folder:
              foldersEnabled &&
              (view.type === 'all' || view.type === 'favorites'),
            owner: showOwner,
          }}
          owners={owners}
          headerState={selection.headerState}
          isSelected={(item) => selection.selectedItems.has(item.id)}
          onToggleItem={selection.toggleItemSelection}
          onToggleAll={selection.toggleAllSelection}
          isPinned={isPinned}
          onTogglePin={togglePin}
          failedCounts={failedCounts}
          failedRange={failedRange}
          sort={sort}
          onSortChange={setSort}
          onOpen={handleOpen}
          emptyState={renderEmptyView()}
          renderActions={(item) => (
            <ItemActionsMenu
              item={item}
              isDuplicating={mutations.isDuplicating}
              onRename={() =>
                openRename({ type: item.type, id: item.id, name: item.name })
              }
              onMove={() => openMove([item])}
              onDuplicate={() =>
                item.type === 'flow' && mutations.duplicateFlow(item.data)
              }
              onExport={() => {
                if (item.type === 'flow') mutations.exportFlow(item.data);
                if (item.type === 'table') mutations.exportTable(item.data);
              }}
              onDelete={() => setItemToDelete(item)}
              onOwnerChange={data.invalidateAll}
              onMoveToProject={() =>
                item.type === 'agent' && setAgentToMove(item.data)
              }
            />
          )}
        />
        {data.isTruncated && (
          <p className="px-4 pt-3 text-xs text-gray-11">
            {t(
              'Showing the first {count} matches. Search or filter to find others.',
              { count: data.totalItems },
            )}
          </p>
        )}
        <AutomationsPagination
          page={page}
          pageSize={pageSize}
          total={data.totalItems}
          onPageChange={(next) => {
            selection.clearSelection();
            setPageState({ key: viewKey, page: next });
          }}
          onPageSizeChange={setPageSize}
        />
      </>
    );
  };

  const renderEmptyView = () => {
    if (filtersActive) {
      return (
        <ListMessage
          testId="automations-no-results"
          icon={<SearchX />}
          title={copy.noMatches}
          action={
            <Button variant="outline" size="sm" onClick={clearAllFilters}>
              {t('Clear filters')}
            </Button>
          }
        />
      );
    }
    if (view.type === 'favorites') {
      return (
        <ListMessage
          icon={<Star />}
          title={t('No favorites yet')}
          description={copy.starHint}
        />
      );
    }
    if (view.type === 'none') {
      return <ListMessage icon={<FolderOpen />} title={copy.allInFolders} />;
    }
    return (
      <ListMessage
        icon={<FolderOpen />}
        title={t('Nothing in {folder} yet', {
          folder: selectedFolder?.displayName ?? t('this folder'),
        })}
        action={
          canWrite ? (
            <Button size="sm" onClick={handleCreate}>
              <Plus />
              {createLabel(kind)}
            </Button>
          ) : undefined
        }
      />
    );
  };

  return (
    <div className="flex w-full flex-col">
      <ProjectPageHeader
        title={copy.title}
        actions={
          <CreateNewMenu
            kind={kind}
            canWrite={canWrite}
            isCreating={mutations.isCreating}
            onCreate={handleCreate}
            onImport={handleImport}
            onSelectTemplate={handleBrowseTemplates}
          />
        }
      />
      {!canWrite && <ViewOnlyNote className="px-4 pb-2" />}
      <div className="flex min-w-0 xl:pl-4">
        {foldersEnabled && (
          <div className="hidden pt-2 xl:block">
            <FolderRail {...railProps} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="px-4">
            {selectedCount > 0 ? (
              <AutomationsSelectionBar
                kind={kind}
                selectedCount={selectedCount}
                canWrite={canWrite}
                canMove={canWrite && canWriteFolder}
                isMoving={mutations.isMoving}
                isExporting={mutations.isExporting}
                onMoveClick={() => openMove(selectedItems)}
                onDeleteClick={() => setIsBulkDeleteOpen(true)}
                onExportClick={() =>
                  mutations.bulkExport(selection.selectedItems)
                }
                onClearSelection={selection.clearSelection}
              />
            ) : (
              !isProjectEmpty && (
                <AutomationsFilters
                  kind={kind}
                  searchInput={searchInput}
                  onSearchChange={handleSearchChange}
                  filters={filters}
                  onStatusFilterChange={setStatusFilter}
                  onConnectionFilterChange={setConnectionFilter}
                  onOwnerFilterChange={setOwnerFilter}
                  ownerOptions={ownerOptions}
                  showOwner={showOwner}
                  connections={connections?.data}
                  pieces={pieces}
                  hasActiveFilters={filtersActive}
                  onClearAllFilters={clearAllFilters}
                  leading={
                    foldersEnabled ? <FolderSelect {...railProps} /> : null
                  }
                />
              )
            )}
          </div>
          {renderBody()}
        </div>
      </div>

      <RenameDialog
        open={renameTarget !== null}
        onOpenChange={(open) => !open && setRenameTarget(null)}
        title={renameTitle(renameTarget)}
        value={renameValue}
        onChange={setRenameValue}
        isRenaming={mutations.isRenaming}
        onConfirm={async () => {
          if (!renameTarget) return;
          await mutations.renameItem(renameTarget, renameValue);
          setRenameTarget(null);
        }}
      />

      <MoveToFolderDialog
        open={moveTargets !== null}
        onOpenChange={(open) => !open && setMoveTargets(null)}
        folders={data.folders}
        selectedFolderId={moveFolderId}
        onFolderChange={setMoveFolderId}
        isMoving={mutations.isMoving}
        onConfirm={async () => {
          if (!moveTargets) return;
          await mutations.moveItems(moveTargets, moveFolderId);
          setMoveTargets(null);
        }}
      />

      {itemToDelete && itemToDelete.type === 'agent' && (
        <DeleteAgentDialog
          agent={itemToDelete.data}
          open={true}
          onOpenChange={(open) => !open && setItemToDelete(null)}
          onDeleted={() => {
            unpinItem(itemToDelete.id);
            setItemToDelete(null);
          }}
        />
      )}

      {itemToDelete && itemToDelete.type !== 'agent' && (
        <ConfirmationDeleteDialog
          open={true}
          onOpenChange={(open) => !open && setItemToDelete(null)}
          title={
            itemToDelete.type === 'flow'
              ? t('Delete flow "{name}"?', { name: itemToDelete.name })
              : t('Delete table "{name}"?', { name: itemToDelete.name })
          }
          message={
            itemToDelete.type === 'flow'
              ? t(
                  'The flow, its versions and its run history are deleted. This can’t be undone.',
                )
              : t(
                  'The table and all its rows are deleted. This can’t be undone.',
                )
          }
          buttonText={
            itemToDelete.type === 'flow' ? t('Delete flow') : t('Delete table')
          }
          warning={
            itemToDelete.type === 'flow' &&
            itemToDelete.data.status === FlowStatus.ENABLED
              ? t('This flow is on and will stop running.')
              : undefined
          }
          mutationFn={() => mutations.deleteItem(itemToDelete)}
          showToast
          entityName={itemToDelete.name}
          successVerb="deleted"
          keepOpenOnOutsideClick
        />
      )}

      {agentToMove && (
        <MoveAgentDialog
          agent={agentToMove}
          open={true}
          onOpenChange={(open) => !open && setAgentToMove(null)}
        />
      )}

      <ConfirmationDeleteDialog
        open={isBulkDeleteOpen}
        onOpenChange={setIsBulkDeleteOpen}
        title={bulkDeleteTitle({ kind, count: selectedCount })}
        message={copy.bulkDeleteBody}
        warning={
          enabledSelectedCount > 0
            ? t(
                '{count, plural, =1 {1 of them is on and will stop running.} other {# of them are on and will stop running.}}',
                { count: enabledSelectedCount },
              )
            : undefined
        }
        buttonText={bulkDeleteButton({ kind, count: selectedCount })}
        mutationFn={() => mutations.bulkDelete(selection.selectedItems)}
        keepOpenOnOutsideClick
      />

      <DeleteFolderDialog
        folder={folderToDelete}
        projectId={projectId}
        onOpenChange={(open) => !open && setFolderToDelete(null)}
        onConfirm={async (folder) => {
          await mutations.deleteFolder(folder.id);
          if (view.type === 'folder' && view.folderId === folder.id) {
            setFolderView({ type: 'all' });
          }
        }}
      />

      <CreateFolderDialog
        open={isCreateFolderOpen}
        onOpenChange={setIsCreateFolderOpen}
        onCreated={(folder) => {
          data.invalidateAll();
          handleViewChange({ type: 'folder', folderId: folder.id });
        }}
      />

      {kind === 'flow' && (
        <ImportFlowDialog
          key={targetFolderId ?? 'root-import-flow'}
          insideBuilder={false}
          folderId={targetFolderId ?? UncategorizedFolderId}
          onRefresh={() => data.invalidateAll()}
        >
          <button
            className="hidden"
            ref={(el) => {
              if (el && isImportFlowOpen) {
                el.click();
                setIsImportFlowOpen(false);
              }
            }}
          />
        </ImportFlowDialog>
      )}

      {kind === 'table' && !embedState.hideTables && (
        <ImportTableDialog
          open={isImportTableOpen}
          setIsOpen={setIsImportTableOpen}
          showTrigger={false}
          folderId={targetFolderId}
          onImportSuccess={() => data.invalidateAll()}
        />
      )}

      <TemplatesBrowseDialog
        open={isTemplatesOpen}
        onOpenChange={setIsTemplatesOpen}
      />
    </div>
  );
};

function pageCopy(kind: AutomationsKind) {
  switch (kind) {
    case 'flow':
      return {
        title: t('Flows'),
        entity: t('flows'),
        noMatches: t('No flows match these filters'),
        starHint: t('Star a flow to keep it here.'),
        allInFolders: t('Every flow is in a folder'),
        bulkDeleteBody: t(
          'Their versions and run history are deleted too. This can’t be undone.',
        ),
      };
    case 'table':
      return {
        title: t('Tables'),
        entity: t('tables'),
        noMatches: t('No tables match this search'),
        starHint: t('Star a table to keep it here.'),
        allInFolders: t('Every table is in a folder'),
        bulkDeleteBody: t(
          'All their rows are deleted too. This can’t be undone.',
        ),
      };
    case 'agent':
      return {
        title: t('Agents'),
        entity: t('agents'),
        noMatches: t('No agents match this search'),
        starHint: t('Star an agent to keep it here.'),
        allInFolders: t('Every agent is in a folder'),
        bulkDeleteBody: t(
          'Their instructions, tools and conversations are deleted too. This can’t be undone.',
        ),
      };
  }
}

function bulkDeleteTitle({
  kind,
  count,
}: {
  kind: AutomationsKind;
  count: number;
}): string {
  switch (kind) {
    case 'flow':
      return t('{count, plural, =1 {Delete 1 flow?} other {Delete # flows?}}', {
        count,
      });
    case 'table':
      return t(
        '{count, plural, =1 {Delete 1 table?} other {Delete # tables?}}',
        { count },
      );
    case 'agent':
      return t(
        '{count, plural, =1 {Delete 1 agent?} other {Delete # agents?}}',
        { count },
      );
  }
}

function bulkDeleteButton({
  kind,
  count,
}: {
  kind: AutomationsKind;
  count: number;
}): string {
  switch (kind) {
    case 'flow':
      return t('{count, plural, =1 {Delete flow} other {Delete # flows}}', {
        count,
      });
    case 'table':
      return t('{count, plural, =1 {Delete table} other {Delete # tables}}', {
        count,
      });
    case 'agent':
      return t('{count, plural, =1 {Delete agent} other {Delete # agents}}', {
        count,
      });
  }
}

function renameTitle(target: RenameTarget | null): string {
  switch (target?.type) {
    case 'flow':
      return t('Rename flow');
    case 'table':
      return t('Rename table');
    case 'agent':
      return t('Rename agent');
    case 'folder':
      return t('Rename folder');
    default:
      return t('Rename');
  }
}

const WRITE_PERMISSION = {
  flow: Permission.WRITE_FLOW,
  table: Permission.WRITE_TABLE,
  agent: Permission.WRITE_AGENT,
} as const;
