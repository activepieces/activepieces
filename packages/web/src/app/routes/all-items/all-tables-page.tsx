import { Field, PopulatedRecord } from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  CalendarDays,
  LifeBuoy,
  Plus,
  Receipt,
  Table2,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fieldsApi } from '@/features/tables/api/fields-api';
import { recordsApi } from '@/features/tables/api/records-api';
import { tablesApi } from '@/features/tables/api/tables-api';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';

import {
  ItemCard,
  ProjectChip,
  ProjectSection,
  projectLook,
} from './all-items-cards';
import {
  AllItemsLayout,
  AllItemsStatus,
  noMatchesText,
} from './all-items-layout';
import { AllItemsIdea, AllItemsPrompt } from './all-items-prompt';
import {
  ALL_PROJECTS,
  AllItemsSort,
  ProjectPicker,
  SearchPill,
  SortMenu,
  allItemsSort,
} from './all-items-toolbar';
import { TableItem, workspaceItemsHooks } from './use-workspace-items';

export function AllTablesPage() {
  const navigate = useNavigate();
  const { projects, items, isLoading, isError, refetch } =
    workspaceItemsHooks.useAllTables();
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState(ALL_PROJECTS);
  const [sort, setSort] = useState<AllItemsSort>('updated');
  const createTable = useMutation({
    mutationFn: async () => {
      const currentProjectId = authenticationSession.getProjectId();
      if (!currentProjectId) throw new Error('No current project');
      const table = await tablesApi.create({
        projectId: currentProjectId,
        name: t('New table'),
      });
      return { currentProjectId, table };
    },
    onSuccess: ({ currentProjectId, table }) =>
      navigate(`/projects/${currentProjectId}/tables/${table.id}`),
  });

  const shown = items.filter(
    ({ table, project }) =>
      table.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (projectId === ALL_PROJECTS || projectId === project.id),
  );
  const sections = projects
    .map((project) => ({
      project,
      items: allItemsSort.sortItems({
        items: shown.filter((item) => item.project.id === project.id),
        sort,
        of: (item) => ({
          name: item.table.name,
          created: item.table.created,
          updated: item.table.updated,
        }),
      }),
    }))
    .filter((section) => section.items.length > 0);

  return (
    <AllItemsLayout
      hero={
        <AllItemsPrompt
          heading={t('What do you want to keep track of?')}
          description={t('Describe it and chat sets up the table for you.')}
          placeholder={t(
            'A table of job applicants with role, stage, and interview date',
          )}
          ideas={tableIdeas()}
        />
      }
      listTitle={t('Your tables')}
      action={
        <Button
          variant="outline"
          size="sm"
          className="px-3.5 text-gray-11"
          onClick={() => createTable.mutate()}
          disabled={createTable.isPending}
        >
          <Plus size={15} />
          {t('New table')}
        </Button>
      }
      count={items.length}
      controls={
        <>
          <SearchPill
            value={search}
            onChange={setSearch}
            placeholder={t('Search tables')}
          />
          <ProjectPicker
            projects={projects}
            value={projectId}
            onChange={setProjectId}
          />
          <SortMenu value={sort} onChange={setSort} />
        </>
      }
    >
      {isLoading || isError || sections.length === 0 ? (
        <AllItemsStatus
          isLoading={isLoading}
          isError={isError}
          isEmpty={sections.length === 0}
          entity={t('tables')}
          emptyTitle={
            items.length === 0 ? t('No tables yet') : t('No tables match')
          }
          emptyDescription={
            items.length === 0
              ? t('Create a table to store data your automations can use.')
              : noMatchesText()
          }
          onRetry={refetch}
        />
      ) : (
        sections.map((section) => (
          <ProjectSection
            key={section.project.id}
            project={section.project}
            count={section.items.length}
          >
            {section.items.map((item) => (
              <TableCard
                key={item.table.id}
                item={item}
                onOpen={() =>
                  navigate(
                    `/projects/${item.project.id}/tables/${item.table.id}`,
                  )
                }
              />
            ))}
          </ProjectSection>
        ))
      )}
    </AllItemsLayout>
  );
}

export function TableCard({
  item,
  onOpen,
}: {
  item: TableItem;
  onOpen: () => void;
}) {
  const { table, project } = item;
  const { data: fields } = useQuery({
    queryKey: ['all-items', 'table-fields', table.id],
    queryFn: () => fieldsApi.list({ tableId: table.id }),
    staleTime: STALE_MS,
  });
  const { data: records } = useQuery({
    queryKey: ['all-items', 'table-rows', table.id],
    queryFn: () =>
      recordsApi.list({
        tableId: table.id,
        limit: ROW_COUNT_LIMIT,
        cursor: undefined,
      }),
    staleTime: STALE_MS,
  });
  const rowCount = records?.data.length ?? 0;
  const rows =
    rowCount >= ROW_COUNT_LIMIT ? `${ROW_COUNT_LIMIT}+` : String(rowCount);

  return (
    <ItemCard
      project={project}
      label={t('Open {name}', { name: table.name })}
      onOpen={onOpen}
    >
      <div className="flex items-center gap-3.5">
        <span
          className="flex size-11 shrink-0 items-center justify-center rounded-xl"
          style={{
            backgroundColor: projectLook.color(project),
            color: projectLook.onColor(project),
          }}
        >
          <Table2 className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="line-clamp-1 text-base font-semibold leading-5">
            {table.name}
          </span>
          <span className="text-sm leading-4 text-gray-11">
            {fields && records
              ? t('{rows} rows · {fields} fields', {
                  rows,
                  fields: fields.length,
                })
              : t('Counting rows…')}
          </span>
        </div>
      </div>
      <DataPeek fields={fields} records={records?.data} />
      <div className="mt-auto flex items-center gap-2">
        <ProjectChip project={project} />
        <span className="ml-auto shrink-0 text-xs text-gray-11">
          {t('Updated {time}', {
            time: formatUtils.formatDateToAgo(new Date(table.updated)),
          })}
        </span>
      </div>
    </ItemCard>
  );
}

function DataPeek({
  fields,
  records,
}: {
  fields: Field[] | undefined;
  records: PopulatedRecord[] | undefined;
}) {
  if (!fields || !records) {
    return <Skeleton className="h-[92px] rounded-lg" />;
  }
  const columns = fields.slice(0, PEEK_COLUMNS);
  const rows = records.slice(0, PEEK_ROWS);
  return (
    <div
      aria-hidden
      className="overflow-hidden rounded-lg border bg-gray-2 text-xs"
    >
      <div className="grid grid-cols-3 border-b bg-gray-3 font-medium text-gray-11">
        {columns.map((field) => (
          <span key={field.id} className="truncate px-2 py-1.5">
            {field.name}
          </span>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="px-2 py-3 text-gray-11">{t('No rows yet')}</p>
      ) : (
        rows.map((record) => (
          <div
            key={record.id}
            className="grid grid-cols-3 border-b last:border-b-0"
          >
            {columns.map((field) => (
              <span key={field.id} className="truncate px-2 py-1 text-gray-12">
                {String(record.cells[field.id]?.value ?? '')}
              </span>
            ))}
          </div>
        ))
      )}
    </div>
  );
}

function tableIdeas(): AllItemsIdea[] {
  return [
    {
      label: t('Track leads'),
      prompt: t(
        'A table to track leads with name, company, source, and status',
      ),
      icon: Users,
    },
    {
      label: t('Log support tickets'),
      prompt: t(
        'A table to log support tickets with customer, issue, priority, and status',
      ),
      icon: LifeBuoy,
    },
    {
      label: t('Plan content'),
      prompt: t(
        'A content calendar with title, channel, owner, and publish date',
      ),
      icon: CalendarDays,
    },
    {
      label: t('Track expenses'),
      prompt: t(
        'A table to track expenses with date, vendor, amount, and category',
      ),
      icon: Receipt,
    },
  ];
}

const STALE_MS = 30 * 1000;
const ROW_COUNT_LIMIT = 500;
const PEEK_COLUMNS = 3;
const PEEK_ROWS = 3;
