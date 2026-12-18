import { Permission } from '@activepieces/core-utils';
import { UncategorizedFolderId } from '@activepieces/shared';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { ProjectFilter } from '@/components/custom/project-filter';
import { ProjectPickerButton } from '@/components/custom/project-picker-button';
import { SearchInput } from '@/components/custom/search-input';
import { SortMenu } from '@/components/custom/sort-menu';
import { ViewToggle } from '@/components/custom/view-toggle';
import {
  AllItemsEntry,
  AllItemsLayout,
  AllItemsList,
  AllItemsStatus,
  AllItemsTableSkeleton,
  ItemCardsSkeleton,
  ProjectSection,
  TableCard,
  TableItem,
  allItemsEntries,
  allItemsHooks,
  allItemsToolbar,
  useAllItemsPins,
  useAllItemsView,
  useWritableProjects,
} from '@/features/all-items';
import { tableHooks } from '@/features/tables';

export function AllTablesPage() {
  const navigate = useNavigate();
  const { projects, items, isLoading, isError, refetch } =
    allItemsHooks.useAllTables();
  const projectIds = useMemo(
    () => projects.map((project) => project.id),
    [projects],
  );
  const pins = useAllItemsPins(projectIds);
  const view = useAllItemsView({
    items,
    projects,
    nameOf,
    projectIdOf,
  });
  const writableProjects = useWritableProjects({
    projects: view.projectOptions,
    permission: Permission.WRITE_TABLE,
  });
  const createTable = tableHooks.useCreateTable(UncategorizedFolderId);

  const entries = useMemo(
    () =>
      allItemsEntries.arrange({
        entries: view.matching.map(toEntry),
        sort: view.sort,
        rank: pins.rank,
      }),
    [view.matching, view.sort, pins.rank],
  );
  const open = (entry: AllItemsEntry) => navigate(allItemsEntries.path(entry));

  return (
    <AllItemsLayout
      title={t('Your tables')}
      count={items.length}
      controls={
        <>
          <SearchInput
            variant="pill"
            value={view.search}
            onChange={view.setSearch}
            placeholder={t('Search tables')}
            aria-label={t('Search tables')}
            data-testid="all-items-search"
          />
          <ProjectFilter
            projects={view.projectOptions}
            value={view.projectId}
            onChange={view.setProjectId}
            testId="all-items-project-filter"
          />
          <SortMenu
            value={view.sort}
            onChange={view.setSort}
            options={allItemsToolbar.sortOptions()}
            testId="all-items-sort"
          />
          <ViewToggle
            value={view.view}
            onChange={view.setView}
            options={allItemsToolbar.viewOptions()}
            testIdPrefix="all-items-view"
          />
        </>
      }
      action={
        writableProjects.length === 0 ? null : (
          <ProjectPickerButton
            projects={writableProjects}
            pending={createTable.isPending}
            onCreate={(projectId) =>
              createTable.mutate(
                { name: t('New table'), projectId },
                { onError: () => toast.error(t('Failed to create table')) },
              )
            }
            size="sm"
            className="px-3.5 text-gray-11"
            icon={<Plus size={15} />}
            label={t('New table')}
            testId="all-items-new-table"
          />
        )
      }
    >
      {isLoading || view.isSwitchingView || isError || entries.length === 0 ? (
        <AllItemsStatus
          isLoading={isLoading || view.isSwitchingView}
          skeleton={
            view.view === 'table' ? (
              <AllItemsTableSkeleton kind="table" />
            ) : (
              <ItemCardsSkeleton kind="table" />
            )
          }
          isError={isError}
          entity={t('tables')}
          emptyTitle={
            items.length === 0 ? t('No tables yet') : t('No tables match')
          }
          emptyDescription={
            items.length === 0
              ? t('Create a table to store data your workflows can use.')
              : undefined
          }
          onRetry={refetch}
        />
      ) : view.renderedView === 'table' ? (
        <AllItemsList
          key={view.listKey}
          entries={entries}
          pins={pins}
          onOpen={open}
        />
      ) : (
        allItemsEntries.groupByProject({ entries, projects }).map((group) => (
          <ProjectSection
            key={group.project.id}
            project={group.project}
            count={group.entries.length}
          >
            {group.entries.map((entry) =>
              entry.kind === 'table' ? (
                <TableCard
                  key={allItemsEntries.key(entry)}
                  item={entry.item}
                  onOpen={() => open(entry)}
                />
              ) : null,
            )}
          </ProjectSection>
        ))
      )}
    </AllItemsLayout>
  );
}

function nameOf(item: TableItem): string {
  return item.table.name;
}

function projectIdOf(item: TableItem): string {
  return item.project.id;
}

function toEntry(item: TableItem): AllItemsEntry {
  return { kind: 'table', item };
}
