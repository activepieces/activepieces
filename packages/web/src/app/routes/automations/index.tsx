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
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { ListMessage } from '@/components/custom/list-message';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import { useAgentsNavVisible } from '@/features/agents';
import { DeleteAgentDialog } from '@/features/agents/delete-agent-dialog';
import { MoveAgentDialog } from '@/features/agents/move-agent-dialog';
import { useAutomationsAssistantAskContext } from '@/features/assistant/assistant-page-contexts';
import { assistantActions } from '@/features/assistant/assistant-actions';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { AutomationsEmptyState } from '@/features/automations/components/automations-empty-state';
import { AutomationsFilters } from '@/features/automations/components/automations-filters';
import { AutomationsPagination } from '@/features/automations/components/automations-pagination';
import { AutomationsSelectionBar } from '@/features/automations/components/automations-selection-bar';
import {
  AutomationsTable,
  automationsItemHref,
} from '@/features/automations/components/automations-table';
import { CreateFolderDialog } from '@/features/automations/components/create-folder-dialog';
import { CreateNewMenu } from '@/features/automations/components/create-new-menu';
import { DeleteFolderDialog } from '@/features/automations/components/delete-folder-dialog';
import {
  FolderRail,
  FolderSelect,
} from '@/features/automations/components/folder-rail';
import { ItemActionsMenu } from '@/features/automations/components/item-actions-menu';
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
  AutomationsPageKind,
  FolderView,
  ListItem,
} from '@/features/automations/lib/types';
import {
  automationsUtils,
  DEFAULT_PAGE_SIZE,
} from '@/features/automations/lib/utils';
import { appConnectionsQueries } from '@/features/connections';
import { ImportFlowDialog } from '@/features/flows/components/import-flow-dialog';
import { piecesHooks } from '@/features/pieces';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { ImportTableDialog } from '@/features/tables/components/import-table-dialog';
import { TemplatesBrowseDialog } from '@/features/templates';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

import { useSpaceName } from './use-space-name';

export const AutomationsPage = ({ kind }: { kind: AutomationsPageKind }) => {
  const { projectId: projectIdFromUrl } = useParams<{ projectId: string }>();
  const projectId = projectIdFromUrl ?? authenticationSession.getProjectId()!;
  return (
    <AutomationsPageContent
      key={`${projectId}-${kind}`}
      projectId={projectId}
      kind={kind}
    />
  );
};

const AutomationsPageContent = ({
  projectId,
  kind,
}: {
  projectId: string;
  kind: AutomationsPageKind;
}) => {
  useAutomationsAssistantAskContext();
  const navigate = useNavigate();
  const { embedState } = useEmbedding();
  const foldersEnabled = !embedState.hideFolders;

  const { checkAccess } = useAuthorization();
  const isTables = kind === 'table';
  const canWrite = checkAccess(
    isTables ? Permission.WRITE_TABLE : Permission.WRITE_FLOW,
  );
  const canWriteAgent = checkAccess(Permission.WRITE_AGENT);
  const agentsVisible = useAgentsNavVisible() && !isTables;
  const assistantAvailable = useAssistantAvailable();
  const copy = pageCopy(kind);
  const canWriteFolder = checkAccess(Permission.WRITE_FOLDER);
  const canReadRuns = checkAccess(Permission.READ_RUN);

  const {
    searchInput,
    handleSearchChange,
    setStatusFilter,
    setConnectionFilter,
    setOwnerFilter,
    setTypeFilter,
    setMadeByAssistant,
    setSpaceFilter,
    clearFlowOnlyFilters,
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
    agentsVisible,
    filters,
    folderView: view,
    pinnedIds,
    sort,
    page,
    pageSize,
    foldersEnabled,
  });

  const isForeign = useCallback(
    (item: ListItem) => item.data.projectId !== projectId,
    [projectId],
  );
  const isSelectable = useCallback(
    (item: ListItem) => !isForeign(item),
    [isForeign],
  );
  const selection = useAutomationsSelection({
    visibleItems: data.items,
    isSelectable,
  });
  const mutations = useAutomationsMutations({
    invalidateAll: data.invalidateAll,
    clearSelection: selection.clearSelection,
    unpinItem,
  });

  const { counts: failedCounts, range: failedRange } = useFailedRunsToday({
    projectId,
    enabled: !isTables && canReadRuns,
  });

  const showOwner = !isTables && !embedState.isEmbedded;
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
  const spaceName = useSpaceName();
  const spaceOptions = embedState.isEmbedded
    ? []
    : [...allProjects]
        .sort((a, b) => Number(b.id === projectId) - Number(a.id === projectId))
        .map((project) => ({
          value: project.id,
          label:
            project.id === projectId
              ? t('{space} (this space)', { space: spaceName(project) })
              : spaceName(project),
        }));
  const spaceNames = new Map(
    allProjects.map((project) => [project.id, spaceName(project)]),
  );
  const showSpaceColumn =
    automationsUtils.spacesToShow({
      currentProjectId: projectId,
      spaceFilter: filters.spaceFilter,
    }).others.length > 0;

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

  const handleCreate = () =>
    isTables
      ? mutations.createTable(targetFolderId)
      : mutations.createFlow(targetFolderId);

  const handleCreateAgent = () => mutations.createAgent(targetFolderId);

  const handleImport = () =>
    isTables ? setIsImportTableOpen(true) : setIsImportFlowOpen(true);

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
        projectName: projectNameOf(
          allProjects.find((project) => project.id === item.data.projectId),
        ),
      });
    },
    [data.folders, allProjects],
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
  const canWriteSelection = selectedItems.every((item) =>
    checkAccess(WRITE_PERMISSION[item.type]),
  );
  const askAssistant = () =>
    assistantActions.askAbout({
      context: {
        kind: 'automations',
        label: t(
          '{count, plural, =1 {1 selected item} other {# selected items}}',
          {
            count: selectedCount,
          },
        ),
        items: selectedItems.map((item) => ({
          id: item.id,
          name: item.name,
          type: item.type,
        })),
      },
    });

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

  const hiddenAgentsFilters = [
    filters.statusFilter.length > 0 && t('Status'),
    filters.connectionFilter.length > 0 && t('Connection'),
  ].filter((name): name is string => !!name);
  const agentsHiddenByFilters =
    agentsVisible &&
    hiddenAgentsFilters.length > 0 &&
    (filters.typeFilter.length === 0 || filters.typeFilter.includes('agent'));
  const agentsNote = data.isAgentsError ? (
    <div className="px-4 pb-2">
      <DataFetchErrorState
        variant="inline"
        entity={t('agents')}
        onRetry={data.retryAgents}
      />
    </div>
  ) : agentsHiddenByFilters ? (
    <div className="flex flex-wrap items-center gap-2 px-4 pb-2 text-sm text-gray-11">
      {hiddenAgentsFilters.length > 1
        ? t('Agents are hidden by the Status and Connection filters')
        : t('Agents are hidden by the {filter} filter', {
            filter: hiddenAgentsFilters[0],
          })}
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0"
        onClick={clearFlowOnlyFilters}
      >
        {t('Clear')}
      </Button>
    </div>
  ) : null;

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
          canWriteAgent={agentsVisible && canWriteAgent}
          onCreateAgent={handleCreateAgent}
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
              !showSpaceColumn &&
              (view.type === 'all' || view.type === 'favorites'),
            owner: showOwner,
            type: agentsVisible,
            space: showSpaceColumn,
          }}
          spaceName={(item) => spaceNames.get(item.data.projectId) ?? ''}
          isForeign={isForeign}
          showAssistantMark={assistantAvailable}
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
          renderActions={(item) =>
            isForeign(item) ? null : (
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
            )
          }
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
              {isTables ? t('Create table') : t('Create flow')}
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
            canWriteAgent={canWriteAgent}
            showAgents={agentsVisible}
            isCreating={mutations.isCreating}
            onCreate={handleCreate}
            onCreateAgent={handleCreateAgent}
            onImport={handleImport}
            onSelectTemplate={handleBrowseTemplates}
          />
        }
      />
      {!canWrite && <ViewOnlyNote className="px-4 pb-2" />}
      <div
        className={cn(
          'flex min-w-0 @6xl/page:pl-4',
          embedState.isEmbedded && '@6xl/page:pr-4',
        )}
      >
        {foldersEnabled && (
          <div className="hidden pt-2 @6xl/page:block">
            <FolderRail {...railProps} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="min-h-12 px-4">
            {!isProjectEmpty && selectedCount === 0 && (
              <div>
                <AutomationsFilters
                  kind={kind}
                  searchInput={searchInput}
                  onSearchChange={handleSearchChange}
                  filters={filters}
                  onStatusFilterChange={setStatusFilter}
                  onConnectionFilterChange={setConnectionFilter}
                  onOwnerFilterChange={setOwnerFilter}
                  onTypeFilterChange={setTypeFilter}
                  onMadeByAssistantChange={setMadeByAssistant}
                  showTypes={agentsVisible}
                  showMadeByAssistant={assistantAvailable && !isTables}
                  spaceOptions={spaceOptions}
                  currentSpaceId={projectId}
                  onSpaceFilterChange={setSpaceFilter}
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
              </div>
            )}
            {selectedCount > 0 && (
              <div>
                <AutomationsSelectionBar
                  kind={kind}
                  selectedCount={selectedCount}
                  canExport={selectedItems.some(
                    (item) => item.type !== 'agent',
                  )}
                  exportsFlowsOnly={selectedItems.some(
                    (item) => item.type === 'agent',
                  )}
                  onAskAssistant={assistantAvailable ? askAssistant : undefined}
                  canWrite={canWriteSelection}
                  canMove={canWriteSelection && canWriteFolder}
                  isMoving={mutations.isMoving}
                  isExporting={mutations.isExporting}
                  onMoveClick={() => openMove(selectedItems)}
                  onDeleteClick={() => setIsBulkDeleteOpen(true)}
                  onExportClick={() =>
                    mutations.bulkExport(selection.selectedItems)
                  }
                  onClearSelection={selection.clearSelection}
                />
              </div>
            )}
          </div>
          {agentsNote}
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
              ? t('Delete flow?')
              : t('Delete table?')
          }
          itemName={itemToDelete.name}
          message={
            itemToDelete.type === 'flow'
              ? t('Its versions and run history will be deleted too.')
              : t('All its records will be deleted too.')
          }
          buttonText={t('Delete')}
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
        title={bulkDeleteCopy(selectedItems).title}
        message={
          showSpaceColumn
            ? `${bulkDeleteCopy(selectedItems).body} ${t(
                'They are in {space}.',
                {
                  space: spaceNames.get(projectId) ?? '',
                },
              )}`
            : bulkDeleteCopy(selectedItems).body
        }
        warning={
          enabledSelectedCount > 0
            ? t(
                '{count, plural, =1 {1 of them is on and will stop running.} other {# of them are on and will stop running.}}',
                { count: enabledSelectedCount },
              )
            : undefined
        }
        buttonText={t('Delete')}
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

      {!isTables && (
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

      {isTables && !embedState.hideTables && (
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

function projectNameOf(
  project: Parameters<typeof getProjectName>[0] | undefined,
): string | null {
  return project ? getProjectName(project) : null;
}

function pageCopy(kind: AutomationsPageKind) {
  if (kind === 'table') {
    return {
      title: t('Tables'),
      entity: t('tables'),
      noMatches: t('No tables match this search'),
      starHint: t('Star a table to keep it here.'),
      allInFolders: t('Every table is in a folder'),
    };
  }
  return {
    title: t('Automations'),
    entity: t('automations'),
    noMatches: t('No automations match these filters'),
    starHint: t('Star an automation to keep it here.'),
    allInFolders: t('Every automation is in a folder'),
  };
}

function bulkDeleteCopy(items: ListItem[]): { title: string; body: string } {
  const count = items.length;
  const types = new Set(items.map((item) => item.type));
  if (types.size === 1 && types.has('table')) {
    return {
      title: t(
        '{count, plural, =1 {Delete 1 table?} other {Delete # tables?}}',
        { count },
      ),
      body: t('All their rows are deleted too. This can’t be undone.'),
    };
  }
  if (types.size === 1 && types.has('agent')) {
    return {
      title: t(
        '{count, plural, =1 {Delete 1 agent?} other {Delete # agents?}}',
        { count },
      ),
      body: t(
        'Their instructions, tools and conversations are deleted too. This can’t be undone.',
      ),
    };
  }
  if (types.size === 1) {
    return {
      title: t('{count, plural, =1 {Delete 1 flow?} other {Delete # flows?}}', {
        count,
      }),
      body: t(
        'Their versions and run history are deleted too. This can’t be undone.',
      ),
    };
  }
  return {
    title: t(
      '{count, plural, =1 {Delete 1 automation?} other {Delete # automations?}}',
      { count },
    ),
    body: t(
      'Flows lose their versions and run history. Agents lose their instructions, tools and conversations. This can’t be undone.',
    ),
  };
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
