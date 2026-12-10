import {
  PopulatedFlowApprovalRequest,
  FlowApprovalRequestState,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Eye, ShieldAlert } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import {
  CURSOR_QUERY_PARAM,
  DataTable,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { FormattedDate } from '@/components/custom/formatted-date';
import { Button } from '@/components/ui/button';
import { flowApprovalsHooks } from '@/features/flow-approvals';
import { authenticationSession } from '@/lib/authentication-session';

export function ApprovalsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const cursor = searchParams.get(CURSOR_QUERY_PARAM) ?? undefined;
  const limit = searchParams.get(LIMIT_QUERY_PARAM)
    ? parseInt(searchParams.get(LIMIT_QUERY_PARAM)!)
    : 10;

  useEffect(() => {
    queryClient.invalidateQueries({
      queryKey: ['flow-approval-requests', 'badge'],
    });
  }, [queryClient]);

  const { data, isLoading, isError, refetch } =
    flowApprovalsHooks.useListApprovals({
      cursor,
      limit,
      state: FlowApprovalRequestState.PENDING,
    });

  const onReview = (row: PopulatedFlowApprovalRequest) =>
    navigate(
      authenticationSession.appendProjectRoutePrefix(
        `/flows/${row.flowId}?versionId=${row.flowVersionId}`,
      ),
    );

  const columns: ColumnDef<
    RowDataWithActions<PopulatedFlowApprovalRequest>,
    unknown
  >[] = [
    {
      accessorKey: 'flow',
      header: () => <span>{t('Flow')}</span>,
      cell: ({ row }) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="font-medium [overflow-wrap:anywhere]">
            {row.original.flowVersion?.displayName ?? (
              <span className="text-gray-11">{row.original.flowId}</span>
            )}
          </span>
          <span className="text-xs text-gray-11">
            <FormattedDate
              date={new Date(row.original.submittedAt)}
              includeTime
            />
          </span>
        </div>
      ),
    },
    {
      accessorKey: 'actions',
      size: 112,
      header: () => null,
      cell: ({ row }) => (
        <div className="text-right">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onReview(row.original)}
          >
            <Eye className="size-4 me-1" />
            {t('Review')}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col w-full">
      <ProjectPageHeader title={t('Approvals')} />
      <DataTable
        errorStateEntity={t('pending approvals')}
        isError={isError}
        onRetry={refetch}
        columns={columns}
        page={data}
        isLoading={isLoading}
        onRowClick={(row) => onReview(row)}
        emptyStateTextTitle={t('No pending approvals')}
        emptyStateTextDescription={t(
          'When users request approval for sensitive flows, they will appear here.',
        )}
        emptyStateIcon={<ShieldAlert className="size-12 text-gray-11" />}
      />
    </div>
  );
}
