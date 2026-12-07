import { t } from 'i18next';
import { Columns3Icon, PlusIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

import { tablesV2Hooks } from '../hooks/tables-v2-hooks';
import { NewFieldPopoverPlace } from '../hooks/tables-v2-ui-hooks';

import { TableV2NewFieldPopover } from './table-v2-new-field-form';

export function TableV2NoFieldsState({
  tableExternalId,
}: TableV2NoFieldsStateProps) {
  const canEditTable = tablesV2Hooks.useCanEditTable();
  return (
    <div className="pointer-events-none absolute inset-x-0 top-12 bottom-0 flex">
      <Empty data-testid="table-v2-no-fields-state">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Columns3Icon />
          </EmptyMedia>
          <EmptyTitle>{t('This table has no fields')}</EmptyTitle>
          <EmptyDescription>
            {canEditTable
              ? t('Add a field first. Then you can start adding records.')
              : t('Someone with edit access can add fields to this table.')}
          </EmptyDescription>
        </EmptyHeader>
        {canEditTable && (
          <EmptyContent>
            <TableV2NewFieldPopover
              tableExternalId={tableExternalId}
              position={0}
              place={NewFieldPopoverPlace.NO_FIELDS_STATE}
            >
              <Button className="pointer-events-auto">
                <PlusIcon />
                {t('Add field')}
              </Button>
            </TableV2NewFieldPopover>
          </EmptyContent>
        )}
      </Empty>
    </div>
  );
}

export function TableV2NoMatchingRecordsState({
  onClearFilters,
}: {
  onClearFilters: () => void;
}) {
  return (
    <div
      className="flex items-center gap-3 border-b px-3 py-4 text-sm text-gray-11"
      data-testid="table-v2-no-matching-records"
    >
      {t('No records match these filters')}
      <Button variant="outline" size="sm" onClick={onClearFilters}>
        {t('Clear filters')}
      </Button>
    </div>
  );
}

type TableV2NoFieldsStateProps = {
  tableExternalId: string;
};
