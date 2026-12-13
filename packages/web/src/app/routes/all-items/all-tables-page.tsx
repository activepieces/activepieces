import { t } from 'i18next';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { ProjectFilter } from '@/components/custom/project-filter';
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
  TableCard,
  TableItem,
  ProjectSection,
  allItemsEntries,
  allItemsHooks,
  allItemsToolbar,
  useAllItemsView,
} from '@/features/all-items';

export function AllTablesPage() {
  const navigate = useNavigate();
  const { projects, items, isLoading, isError, refetch } =
    allItemsHooks.useAllTables();
  const view = useAllItemsView({
    items,
    projects,
    nameOf,
    projectIdOf,
  });

  const entries = useMemo(
    () =>
      allItemsEntries.arrange({
        entries: view.matching.map(toEntry),
        sort: view.sort,
        rank: notPinned,
      }),
    [view.matching, view.sort],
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
      action={null}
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
        <AllItemsList key={view.listKey} entries={entries} onOpen={open} />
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

function notPinned(): number {
  return Number.POSITIVE_INFINITY;
}
