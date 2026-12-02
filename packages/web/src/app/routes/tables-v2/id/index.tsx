import { ErrorCode } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { LoadingSpinner } from '@/components/custom/spinner';
import { TableV2Grid } from '@/features/tables-v2/components/table-v2-grid';
import { tablesV2Hooks } from '@/features/tables-v2/hooks/tables-v2-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/route-utils';

export function TableV2Page() {
  const { tableExternalId = '' } = useParams<{ tableExternalId: string }>();
  const table = tablesV2Hooks.useTable({ tableExternalId });
  const fields = tablesV2Hooks.useFields({ tableExternalId });

  if (
    api.isApError(table.error, ErrorCode.ENTITY_NOT_FOUND) ||
    api.isApError(fields.error, ErrorCode.ENTITY_NOT_FOUND)
  ) {
    return <TableNotFoundRedirect />;
  }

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
