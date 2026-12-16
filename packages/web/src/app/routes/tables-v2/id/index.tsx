import { ErrorCode } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';
import { TableV2Grid } from '@/features/tables-v2/components/table-v2-grid';
import { TableV2ViewBar } from '@/features/tables-v2/components/table-v2-view-bar';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';
import { tablesV2Hooks } from '@/features/tables-v2/hooks/tables-v2-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/route-utils';

export function TableV2Page() {
  const { tableExternalId = '' } = useParams<{ tableExternalId: string }>();
  return (
    <TableV2PageContent
      key={tableExternalId}
      tableExternalId={tableExternalId}
    />
  );
}

function TableV2PageContent({ tableExternalId }: { tableExternalId: string }) {
  const table = tablesV2Hooks.useTable({ tableExternalId });
  const fields = tablesV2Hooks.useFields({ tableExternalId });
  const heading = <h1 className="text-lg font-semibold">{table.data?.name}</h1>;

  if (
    api.isApError(table.error, ErrorCode.ENTITY_NOT_FOUND) ||
    api.isApError(fields.error, ErrorCode.ENTITY_NOT_FOUND)
  ) {
    return <TableNotFoundRedirect />;
  }

  return (
    <TableV2ViewStoreProvider tableExternalId={tableExternalId}>
      <div className="flex h-full min-h-0 flex-col gap-3 p-4">
        {fields.data ? <TableV2ViewBar heading={heading} /> : heading}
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
          <div className="flex min-h-0 flex-1 flex-col">
            <TableV2Grid />
          </div>
        )}
      </div>
    </TableV2ViewStoreProvider>
  );
}

function TableNotFoundRedirect() {
  useEffect(() => {
    toast.error(t('This table was not found'), {
      id: TABLE_NOT_FOUND_TOAST_ID,
    });
  }, []);
  return (
    <Navigate
      to={authenticationSession.appendProjectRoutePrefix(
        routesThatRequireProjectId.automations,
      )}
      replace
    />
  );
}

const TABLE_NOT_FOUND_TOAST_ID = 'table-v2-not-found';
