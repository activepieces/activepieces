import { FlowStatus } from '@activepieces/shared';
import { t } from 'i18next';
import { useMemo, useState } from 'react';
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
  FlowCard,
  FlowItem,
  ProjectSection,
  SegmentedTabs,
  allItemsEntries,
  allItemsHooks,
  allItemsToolbar,
  useAllItemsView,
} from '@/features/all-items';

export function AllFlowsPage() {
  const navigate = useNavigate();
  const { projects, items, isLoading, isError, refetch } =
    allItemsHooks.useAllFlows();
  const view = useAllItemsView({
    items,
    projects,
    nameOf,
    projectIdOf,
  });
  const [tab, setTab] = useState<FlowsTab>('all');

  const byTab = useMemo(
    (): Record<FlowsTab, FlowItem[]> => ({
      all: view.matching,
      on: view.matching.filter(
        ({ flow }) => flow.status === FlowStatus.ENABLED,
      ),
      drafts: view.matching.filter(({ flow }) => !flow.publishedVersionId),
    }),
    [view.matching],
  );
  const entries = useMemo(
    () =>
      allItemsEntries.arrange({
        entries: byTab[tab].map(toEntry),
        sort: view.sort,
        rank: notPinned,
      }),
    [byTab, tab, view.sort],
  );
  const open = (entry: AllItemsEntry) => navigate(allItemsEntries.path(entry));

  return (
    <AllItemsLayout
      title={t('Your workflows')}
      count={items.length}
      controls={
        <>
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: 'all', label: t('All'), count: byTab.all.length },
              { value: 'on', label: t('On'), count: byTab.on.length },
              {
                value: 'drafts',
                label: t('Drafts'),
                count: byTab.drafts.length,
              },
            ]}
          />
          <SearchInput
            variant="pill"
            value={view.search}
            onChange={view.setSearch}
            placeholder={t('Search workflows')}
            aria-label={t('Search workflows')}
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
              <AllItemsTableSkeleton kind="flow" />
            ) : (
              <ItemCardsSkeleton kind="flow" />
            )
          }
          isError={isError}
          entity={t('workflows')}
          emptyTitle={
            items.length === 0 ? t('No workflows yet') : t('No workflows match')
          }
          emptyDescription={
            items.length === 0
              ? t('Create your first workflow to start automating.')
              : undefined
          }
          onRetry={refetch}
        />
      ) : view.renderedView === 'table' ? (
        <AllItemsList
          key={`${view.listKey}|${tab}`}
          entries={entries}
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
              entry.kind === 'flow' ? (
                <FlowCard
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

function nameOf(item: FlowItem): string {
  return item.flow.version.displayName;
}

function projectIdOf(item: FlowItem): string {
  return item.project.id;
}

function toEntry(item: FlowItem): AllItemsEntry {
  return { kind: 'flow', item };
}

function notPinned(): number {
  return Number.POSITIVE_INFINITY;
}

type FlowsTab = 'all' | 'on' | 'drafts';
