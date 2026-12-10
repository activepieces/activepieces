import {
  FlowStatus,
  PopulatedFlowApprovalRequest,
  FlowApprovalRequestState,
  Permission,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { Eye, MoreHorizontal, ShieldCheck, Undo2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import {
  CURSOR_QUERY_PARAM,
  DataTable,
  LIMIT_QUERY_PARAM,
  RowDataWithActions,
} from '@/components/custom/data-table';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { FormattedDate } from '@/components/custom/formatted-date';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  flowApprovalsHooks,
  RejectApprovalDialog,
} from '@/features/flow-approvals';
import { projectMembersHooks } from '@/features/members/hooks/project-members-hooks';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

export function ApprovalsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { checkAccess } = useAuthorization();
  const canApprove = checkAccess(Permission.PUBLISH_SENSITIVE_FLOW_ACCESS);
  const canWithdraw = checkAccess(Permission.WRITE_FLOW);
  const nameOf = useMemberNames();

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

  const viewVersion = (row: PopulatedFlowApprovalRequest) =>
    navigate(
      authenticationSession.appendProjectRoutePrefix(
        `/flows/${row.flowId}?versionId=${row.flowVersionId}`,
      ),
    );

  const detailColumns: ColumnDef<
    RowDataWithActions<PopulatedFlowApprovalRequest>,
    unknown
  >[] = [
    {
      accessorKey: 'submitter',
      size: 200,
      header: () => <span>{t('Requested by')}</span>,
      cell: ({ row }) => (
        <TextWithTooltip tooltipMessage={nameOf(row.original.submitterId)}>
          <span className="block truncate text-gray-12">
            {nameOf(row.original.submitterId)}
          </span>
        </TextWithTooltip>
      ),
    },
    {
      accessorKey: 'submittedAt',
      size: 140,
      header: () => <span className="block text-right">{t('Requested')}</span>,
      cell: ({ row }) => (
        <div className="text-right text-gray-11 tabular-nums">
          <FormattedDate date={new Date(row.original.submittedAt)} />
        </div>
      ),
    },
  ];

  const columns: ColumnDef<
    RowDataWithActions<PopulatedFlowApprovalRequest>,
    unknown
  >[] = [
    {
      accessorKey: 'flow',
      size: 480,
      header: () => <span>{t('Flow')}</span>,
      cell: ({ row }) => {
        const name = row.original.flowVersion?.displayName ?? t('Untitled');
        return (
          <div className="flex min-w-0 flex-col gap-0.5">
            <TextWithTooltip tooltipMessage={name}>
              <span className="font-medium text-gray-12 break-words line-clamp-2 md:line-clamp-1">
                {name}
              </span>
            </TextWithTooltip>
            <span className="truncate text-xs text-gray-11">
              {row.original.requestedStatus === FlowStatus.ENABLED
                ? t('Publish and turn on')
                : t('Publish, stays off')}
            </span>
            <span className="truncate text-xs text-gray-11 md:hidden">
              {nameOf(row.original.submitterId)}
              {' · '}
              <FormattedDate date={new Date(row.original.submittedAt)} />
            </span>
          </div>
        );
      },
    },
    ...detailColumns,
    {
      accessorKey: 'actions',
      size: canApprove ? 248 : 72,
      header: () => <span className="sr-only">{t('Actions')}</span>,
      cell: ({ row }) => (
        <ApprovalRowActions
          request={row.original}
          flowName={row.original.flowVersion?.displayName ?? t('Untitled')}
          canApprove={canApprove}
          canWithdraw={canWithdraw}
          onView={() => viewVersion(row.original)}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col w-full">
      <ProjectPageHeader title={t('Approvals')} />
      {!canApprove && (
        <ViewOnlyNote
          className="px-4 pb-2"
          message={
            canWithdraw
              ? t(
                  'View only · Only project admins can approve or reject. You can withdraw your own requests.',
                )
              : t('View only · Only project admins can approve or reject.')
          }
        />
      )}
      <div
        className={cn(
          PHONE_HIDE_DETAIL_COLUMNS,
          canApprove && PHONE_NARROW_ACTIONS,
        )}
      >
        <DataTable
          errorStateEntity={t('approvals')}
          isError={isError}
          onRetry={refetch}
          columns={columns}
          page={data}
          isLoading={isLoading}
          onRowClick={(row) => viewVersion(row)}
          emptyStateTextTitle={t('No requests waiting')}
          emptyStateTextDescription={t(
            'This project needs approval to publish flows. Requests show up here.',
          )}
          emptyStateIcon={<ShieldCheck className="size-5 text-gray-11" />}
        />
      </div>
    </div>
  );
}

function ApprovalRowActions({
  request,
  flowName,
  canApprove,
  canWithdraw,
  onView,
}: {
  request: PopulatedFlowApprovalRequest;
  flowName: string;
  canApprove: boolean;
  canWithdraw: boolean;
  onView: () => void;
}) {
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const { mutateAsync: approve } = flowApprovalsHooks.useApprove();
  const { mutateAsync: withdraw } = flowApprovalsHooks.useWithdraw();
  const isOwnRequest =
    request.submitterId === authenticationSession.getCurrentUserId();
  const showWithdraw = canWithdraw && isOwnRequest;

  return (
    <div
      className="flex items-center justify-end gap-2"
      onClick={(e) => e.stopPropagation()}
    >
      {canApprove && (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="max-md:hidden"
            onClick={() => setRejectOpen(true)}
          >
            {t('Reject')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setApproveOpen(true)}
          >
            {t('Approve')}
          </Button>
        </>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('More actions for {name}', { name: flowName })}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={onView}>
            <Eye className="size-4" />
            {t('View version')}
          </DropdownMenuItem>
          {canApprove && (
            <DropdownMenuItem
              className="md:hidden"
              onSelect={() => setRejectOpen(true)}
            >
              <X className="size-4" />
              {t('Reject')}
            </DropdownMenuItem>
          )}
          {showWithdraw && (
            <DropdownMenuItem onSelect={() => setWithdrawOpen(true)}>
              <Undo2 className="size-4" />
              {t('Withdraw request')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {canApprove && (
        <>
          <RejectApprovalDialog
            requestId={request.id}
            flowName={flowName}
            open={rejectOpen}
            onOpenChange={setRejectOpen}
          />
          <ConfirmationDeleteDialog
            open={approveOpen}
            onOpenChange={setApproveOpen}
            confirmVariant="default"
            title={t('Approve "{name}"?', { name: flowName })}
            message={
              request.requestedStatus === FlowStatus.ENABLED
                ? t('This version is published and the flow turns on.')
                : t('This version is published. The flow stays off.')
            }
            buttonText={t('Approve and publish')}
            mutationFn={async () => {
              await approve(request.id);
            }}
          />
        </>
      )}
      {showWithdraw && (
        <ConfirmationDeleteDialog
          open={withdrawOpen}
          onOpenChange={setWithdrawOpen}
          confirmVariant="default"
          title={t('Withdraw the request for "{name}"?', { name: flowName })}
          message={t('The version goes back to a draft. Nothing is published.')}
          buttonText={t('Withdraw request')}
          mutationFn={async () => {
            await withdraw(request.id);
          }}
        />
      )}
    </div>
  );
}

// Phones: one column. Requester and time move under the name; Reject moves into ⋯.
const PHONE_HIDE_DETAIL_COLUMNS =
  'max-md:[&_tr>*:first-child]:w-auto! max-md:[&_tr>*:first-child]:min-w-0! max-md:[&_tr>*:first-child]:max-w-none! max-md:[&_tr>*:nth-child(2)]:hidden max-md:[&_tr>*:nth-child(3)]:hidden';
const PHONE_NARROW_ACTIONS =
  'max-md:[&_tr>*:last-child]:w-[120px]! max-md:[&_tr>*:last-child]:min-w-[120px]! max-md:[&_tr>*:last-child]:max-w-[120px]!';

function useMemberNames() {
  const { projectMembers } = projectMembersHooks.useProjectMembers();
  const { data: users } = platformUserHooks.useUsers();
  const currentUserId = authenticationSession.getCurrentUserId();
  return (userId: string | null | undefined) => {
    if (!userId) {
      return t('Unknown member');
    }
    if (userId === currentUserId) {
      return t('You');
    }
    const user =
      projectMembers?.find((member) => member.userId === userId)?.user ??
      users?.data.find((candidate) => candidate.id === userId);
    if (!user) {
      return t('Unknown member');
    }
    const fullName = `${user.firstName} ${user.lastName}`.trim();
    return fullName || user.email;
  };
}
