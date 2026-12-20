import { t } from 'i18next';
import { Table2 } from 'lucide-react';
import { ReactNode } from 'react';

import { formatUtils } from '@/lib/format-utils';

import { TableItem } from '../hooks/use-all-items';
import { projectLook } from '../lib/project-look';

import { ItemCard, ProjectChip } from './item-card';

export function TableCard({
  item,
  onOpen,
  menu,
}: {
  item: TableItem;
  onOpen: () => void;
  menu?: ReactNode;
}) {
  const { table, project } = item;
  const fieldNames = table.fieldNames ?? [];
  const fieldCount = table.fieldCount ?? fieldNames.length;

  return (
    <ItemCard
      project={project}
      label={t('Open {name}', { name: table.name })}
      testId="all-items-card"
      onOpen={onOpen}
      menu={menu}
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
        <div className="flex min-w-0 flex-col gap-1 pe-7">
          <span className="line-clamp-1 text-base font-semibold leading-5">
            {table.name}
          </span>
          <span className="text-sm leading-4 text-gray-11">
            {t('{rows} rows · {fields} fields', {
              rows: table.rowCount ?? 0,
              fields: fieldCount,
            })}
          </span>
        </div>
      </div>
      <FieldStrip names={fieldNames} hidden={fieldCount - fieldNames.length} />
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

function FieldStrip({ names, hidden }: { names: string[]; hidden: number }) {
  return (
    <div
      aria-hidden
      className="flex min-w-0 items-center gap-1.5 overflow-hidden rounded-lg border bg-gray-2 px-2.5 py-2 text-xs"
    >
      {names.length === 0 ? (
        <span className="text-gray-11">{t('No fields yet')}</span>
      ) : (
        names.map((name, index) => (
          <span
            key={`${index}-${name}`}
            className="min-w-0 truncate rounded-md border bg-panel px-2 py-0.5 text-gray-12"
          >
            {name}
          </span>
        ))
      )}
      {hidden > 0 && <span className="shrink-0 text-gray-11">+{hidden}</span>}
    </div>
  );
}
