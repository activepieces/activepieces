import { t } from 'i18next';
import { useParams } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';
import { TableV2Grid } from '@/features/tables-v2/components/table-v2-grid';
import { tablesV2Hooks } from '@/features/tables-v2/hooks/tables-v2-hooks';

export function TableV2Page() {
  const { tableExternalId = '' } = useParams<{ tableExternalId: string }>();
  const table = tablesV2Hooks.useTable({ tableExternalId });
  const fields = tablesV2Hooks.useFields({ tableExternalId });

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <h1 className="text-lg font-semibold">{table.data?.name}</h1>
      {table.isError || fields.isError ? (
        <DataFetchErrorState
          entity={t('table')}
          onRetry={async () => {
            await Promise.all([table.refetch(), fields.refetch()]);
          }}
        />
      ) : table.isPending || fields.isPending ? (
        <div className="flex flex-1 items-center justify-center">
          <LoadingSpinner />
        </div>
      ) : (
        <TableV2Grid tableExternalId={tableExternalId} fields={fields.data} />
      )}
    </div>
  );
}
