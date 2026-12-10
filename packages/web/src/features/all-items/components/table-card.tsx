import { Field, PopulatedRecord } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Table2 } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { fieldsApi, recordsApi } from '@/features/tables';
import { formatUtils } from '@/lib/format-utils';

import { ALL_ITEMS_KEY, TableItem } from '../hooks/use-all-items';
import { projectLook } from '../lib/project-look';

import { ItemCard, ProjectChip } from './item-card';

export function TableCard({
  item,
  onOpen,
}: {
  item: TableItem;
  onOpen: () => void;
}) {
  const { table, project } = item;
  const { data: fields } = useQuery({
    queryKey: [...ALL_ITEMS_KEY, 'table-fields', table.id],
    queryFn: () => fieldsApi.list({ tableId: table.id }),
    staleTime: STALE_MS,
  });
  const { data: records } = useQuery({
    queryKey: [...ALL_ITEMS_KEY, 'table-rows', table.id],
    queryFn: () =>
      recordsApi.list({
        tableId: table.id,
        limit: PEEK_ROWS,
        cursor: undefined,
      }),
    staleTime: STALE_MS,
  });
  const rows = String(table.rowCount ?? records?.data.length ?? 0);

  return (
    <ItemCard
      project={project}
      label={t('Open {name}', { name: table.name })}
      testId="all-items-card"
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

const STALE_MS = 30 * 1000;
const PEEK_COLUMNS = 3;
const PEEK_ROWS = 3;
