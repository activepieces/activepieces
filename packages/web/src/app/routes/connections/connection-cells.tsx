import {
  AppConnectionScope,
  AppConnectionStatus,
  AppConnectionWithoutSensitiveData,
  PopulatedFlow,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Workflow } from 'lucide-react';
import { Suspense } from 'react';
import { Link } from 'react-router-dom';

import { ApAvatar } from '@/components/custom/ap-avatar';
import { StatusBadge } from '@/components/custom/status-badge';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { appConnectionUtils } from '@/features/connections';
import { PieceIconWithPieceName } from '@/features/pieces';
import {
  getProjectName,
  projectCollectionUtils,
} from '@/features/projects/stores/project-collection';
import { cn } from '@/lib/utils';

export function ConnectionNameCell({
  connection,
  meta,
}: {
  connection: AppConnectionWithoutSensitiveData;
  meta: React.ReactNode;
}) {
  const accountIdentifier =
    appConnectionUtils.getConnectionAccountIdentifier(connection);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="shrink-0">
        <PieceIconWithPieceName
          pieceName={connection.pieceName}
          showTooltip={false}
          size="sm"
        />
      </span>
      <div className="flex min-w-0 flex-col">
        <TextWithTooltip tooltipMessage={connection.displayName}>
          <span className="line-clamp-2 break-words font-medium">
            {connection.displayName || t('Untitled')}
          </span>
        </TextWithTooltip>
        {accountIdentifier && (
          <TextWithTooltip tooltipMessage={accountIdentifier}>
            <span className="truncate text-xs text-gray-11">
              {accountIdentifier}
            </span>
          </TextWithTooltip>
        )}
        <div className="flex min-w-0 flex-col items-start gap-1 pt-1 text-xs text-gray-11 md:hidden">
          {meta}
        </div>
      </div>
    </div>
  );
}

/** Same filter order on Connections and Variables: Owner after the other filters. */
export const ownerFilterLast = (
  a: { accessorKey: string },
  b: { accessorKey: string },
) => Number(a.accessorKey === 'owner') - Number(b.accessorKey === 'owner');

export function OwnerCell({ ownerId }: { ownerId: string | null | undefined }) {
  if (!ownerId) {
    return <span className="text-gray-11">—</span>;
  }
  return (
    <ApAvatar
      id={ownerId}
      includeAvatar={true}
      includeName={true}
      size="small"
    />
  );
}

export function ConnectionStatus({ status }: { status: AppConnectionStatus }) {
  return (
    <StatusBadge
      status={status}
      icon={appConnectionUtils.getStatusIcon(status)}
      text={appConnectionUtils.getStatusLabel(status)}
    />
  );
}

export function ConnectionFixButton({
  connection,
  disabledReason,
  onFix,
}: {
  connection: AppConnectionWithoutSensitiveData;
  disabledReason: string | undefined;
  onFix: () => void;
}) {
  if (connection.status === AppConnectionStatus.ACTIVE) {
    return null;
  }
  const button = (
    <Button
      size="xs"
      variant="outline"
      aria-disabled={disabledReason ? true : undefined}
      className={cn(disabledReason && 'opacity-50')}
      onClick={() => {
        if (!disabledReason) {
          onFix();
        }
      }}
    >
      {connection.status === AppConnectionStatus.MISSING
        ? t('Connect')
        : t('Reconnect')}
    </Button>
  );
  if (!disabledReason) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent className="max-w-60">{disabledReason}</TooltipContent>
    </Tooltip>
  );
}

export function UsedByCell({
  connection,
  flows,
  isLoading,
  isError,
}: {
  connection: AppConnectionWithoutSensitiveData;
  flows: PopulatedFlow[];
  isLoading: boolean;
  isError: boolean;
}) {
  if (isLoading) {
    return <Skeleton className="h-4 w-14" />;
  }
  if (isError) {
    return <span className="text-gray-11">—</span>;
  }
  if (flows.length === 0) {
    return <span className="text-gray-11">{t('Not used')}</span>;
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="link"
          size="xs"
          className="h-auto text-sm font-normal tabular-nums text-gray-12"
        >
          {t('flowCount', { count: flows.length })}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-1">
        <p className="px-2 pt-1.5 pb-1 text-xs font-medium text-gray-11">
          {t('Flows in this project using it')}
        </p>
        <ul className="max-h-64 overflow-y-auto">
          {flows.map((flow) => (
            <li key={flow.id}>
              <Link
                to={`/flows/${flow.id}`}
                className="flex h-8 min-w-0 items-center gap-2 rounded-md px-2 text-sm hover:bg-gray-3"
              >
                <Workflow className="size-4 shrink-0 text-gray-11" />
                <TextWithTooltip
                  tooltipMessage={flow.version.displayName || t('Untitled')}
                >
                  <span className="truncate">
                    {flow.version.displayName || t('Untitled')}
                  </span>
                </TextWithTooltip>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-1 border-t px-2 py-1.5">
          <Link
            to={`/flows?connection=${encodeURIComponent(
              connection.externalId,
            )}`}
            className="text-sm text-accent-11 underline-offset-4 hover:underline"
          >
            {t('Show in Flows')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ScopeCell({
  connection,
  isPlatformAdmin,
}: {
  connection: AppConnectionWithoutSensitiveData;
  isPlatformAdmin: boolean;
}) {
  if (connection.scope === AppConnectionScope.PROJECT) {
    return <span>{t('This project')}</span>;
  }
  const countLabel = t('projectCount', {
    count: connection.projectIds.length,
  });
  if (!isPlatformAdmin) {
    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="link"
            size="xs"
            className="h-auto text-sm font-normal text-gray-12"
          >
            {countLabel}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 text-sm">
          {t("Shared by an admin. Ask an admin to change where it's used.")}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <Suspense fallback={<span>{countLabel}</span>}>
      <AdminScope connection={connection} countLabel={countLabel} />
    </Suspense>
  );
}

function AdminScope({
  connection,
  countLabel,
}: {
  connection: AppConnectionWithoutSensitiveData;
  countLabel: string;
}) {
  const { data: projects } = projectCollectionUtils.useAllPlatformProjects();
  const reached = projects.filter((project) =>
    connection.projectIds.includes(project.id),
  );
  const everyProject =
    projects.length > 0 && reached.length === projects.length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="link"
          size="xs"
          className="h-auto text-sm font-normal text-gray-12"
        >
          {everyProject ? t('All projects') : countLabel}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1">
        <p className="px-2 pt-1.5 pb-1 text-xs font-medium text-gray-11">
          {t('Shared with')}
        </p>
        <ul className="max-h-64 overflow-y-auto">
          {reached.map((project) => (
            <li
              key={project.id}
              className="flex h-8 items-center truncate px-2 text-sm"
            >
              {getProjectName(project)}
            </li>
          ))}
        </ul>
        <div className="mt-1 border-t px-2 py-1.5">
          <Link
            to={`/platform/connections?displayName=${encodeURIComponent(
              connection.displayName,
            )}`}
            className="text-sm text-accent-11 underline-offset-4 hover:underline"
          >
            {t('Manage sharing in Admin')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
