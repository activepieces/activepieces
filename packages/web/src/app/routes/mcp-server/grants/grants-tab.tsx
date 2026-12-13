import {
  McpOAuthClientKey,
  McpOAuthGrant,
  PLATFORM_WIDE_PROJECT_FILTER_VALUE,
} from '@activepieces/shared';
import { t } from 'i18next';
import { CheckIcon, FolderOpen, Plug, User } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

import {
  CURSOR_QUERY_PARAM,
  DataTable,
  DataTableFilters,
  LIMIT_QUERY_PARAM,
} from '@/components/custom/data-table';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { projectCollectionUtils } from '@/features/projects';
import { userHooks } from '@/hooks/user-hooks';

import { mcpClientDisplay } from '../mcp-client-display';
import { mcpGrantsMutations, mcpGrantsQueries } from '../mcp-grants-hooks';
import { useMcpNav } from '../mcp-nav';
import { PageBand } from '../page-band';

import { buildGrantsColumns } from './grants-columns';

const DOCS_URL = 'https://www.activepieces.com/docs/mcp/overview';
const DEFAULT_PAGE_SIZE = 10;

export function GrantsTab() {
  const nav = useMcpNav();
  const [searchParams] = useSearchParams();
  const { data: currentUser } = userHooks.useCurrentUser();
  const { data: projects = [] } = projectCollectionUtils.useAll();
  const { data: users } = platformUserHooks.useUsers();
  const request = useMemo(
    () => ({
      cursor: searchParams.get(CURSOR_QUERY_PARAM) ?? undefined,
      limit: Number(searchParams.get(LIMIT_QUERY_PARAM)) || DEFAULT_PAGE_SIZE,
      projectIds: undefinedIfEmpty(searchParams.getAll('project')),
      memberIds: undefinedIfEmpty(searchParams.getAll('member')),
      clientKeys: undefinedIfEmpty(
        searchParams.getAll('client').filter(isClientKey),
      ),
    }),
    [searchParams],
  );
  const isLaterPage = request.cursor !== undefined;
  const isFiltered =
    request.projectIds !== undefined ||
    request.memberIds !== undefined ||
    request.clientKeys !== undefined;
  const hasActiveFilters = isLaterPage || isFiltered;

  const { data, isLoading, isError, refetch } = mcpGrantsQueries.useGrants({
    request,
  });
  const { mutateAsync: revokeGrants } = mcpGrantsMutations.useRevoke();

  const columns = useMemo(
    () =>
      buildGrantsColumns({
        currentUserId: currentUser?.id,
        onRevoke: async (ids) => {
          await revokeGrants(ids);
        },
      }),
    [currentUser?.id, revokeGrants],
  );

  if (
    !isLoading &&
    !isError &&
    !hasActiveFilters &&
    (data?.data.length ?? 0) === 0
  ) {
    return (
      <PageBand className="py-8">
        <Empty
          className="border border-dashed py-20"
          data-testid="mcp-grants-empty"
        >
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Plug />
            </EmptyMedia>
            <EmptyTitle>{t('Nothing has connected yet')}</EmptyTitle>
            <EmptyDescription>
              {t(
                'When a client signs in with the link, it appears here with what it can reach.',
              )}
            </EmptyDescription>
            <Button className="mt-4" onClick={() => nav.showTab('connect')}>
              {t('Set it up in your client')} →
            </Button>
          </EmptyHeader>
        </Empty>
      </PageBand>
    );
  }

  return (
    <PageBand className="flex flex-col gap-2 py-8">
      <DataTable
        columns={columns}
        page={data}
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('connected clients')}
        onRetry={refetch}
        filters={buildFilters({ projects, members: users?.data ?? [] })}
        selectColumn={true}
        bordered={true}
        frameClassName="[&_table]:min-w-[720px]"
        bulkActions={[
          {
            render: (rows, resetSelection) => (
              <ConfirmationDeleteDialog
                errorTitle={t("Couldn't revoke access")}
                title={t('Revoke access')}
                message={t(
                  'Revoking {entityName}. Access ends immediately. The client will ask to sign in again.',
                  { entityName: t('revokedGrants', { count: rows.length }) },
                )}
                entityName={t('revokedGrants', { count: rows.length })}
                buttonText={t('Revoke')}
                isDanger
                showToast={false}
                mutationFn={async () => {
                  await revokeGrants(rows.map((row) => row.id));
                  resetSelection();
                }}
              >
                <Button variant="destructive" size="sm">
                  {t('revokeSelectedCount', { count: rows.length })}
                </Button>
              </ConfirmationDeleteDialog>
            ),
          },
        ]}
        emptyStateTextTitle={
          isFiltered
            ? t('No connections match these filters')
            : t('No more connections')
        }
        emptyStateTextDescription={
          isFiltered
            ? t('Clear a filter to see more.')
            : t('This page is past the last connection. Go back to see them.')
        }
        emptyStateIcon={<Plug className="size-10" />}
      />

      <div className="flex flex-col gap-x-4 gap-y-2 text-sm text-gray-11 sm:flex-row sm:items-start sm:justify-between">
        <span className="max-w-prose">
          {t('Connections expire 30 days after sign-in.')}
          {hasRepeatedClient(data?.data ?? []) && (
            <>
              {' '}
              {t(
                'Two rows for one client is normal: signing in again creates a second connection, and revoking one leaves the other working.',
              )}
            </>
          )}
        </span>
        <a
          href={DOCS_URL}
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-accent-11 hover:underline"
        >
          {t('How connecting works')} ↗
        </a>
      </div>
    </PageBand>
  );
}

function hasRepeatedClient(grants: McpOAuthGrant[]): boolean {
  const keys = grants.map(
    (grant) => `${repeatKey(grant)}:${grant.member?.id ?? ''}`,
  );
  return new Set(keys).size < keys.length;
}

function repeatKey(grant: McpOAuthGrant): string {
  return grant.clientKey === 'unknown'
    ? `unknown:${grant.clientName ?? ''}`
    : grant.clientKey;
}

function undefinedIfEmpty<T>(values: T[]): T[] | undefined {
  return values.length === 0 ? undefined : values;
}

function isClientKey(value: string): value is McpOAuthClientKey {
  return McpOAuthClientKey.safeParse(value).success;
}

function buildFilters({
  projects,
  members,
}: {
  projects: { id: string; displayName: string }[];
  members: { id: string; email: string; firstName: string; lastName: string }[];
}): DataTableFilters<string>[] {
  const filters: DataTableFilters<string>[] = [];

  if (projects.length > 1) {
    filters.push({
      type: 'select',
      title: t('Project'),
      accessorKey: 'project',
      icon: FolderOpen,
      options: [
        ...projects.map((project) => ({
          label: project.displayName,
          value: project.id,
        })),
        {
          label: t('All projects'),
          value: PLATFORM_WIDE_PROJECT_FILTER_VALUE,
        },
      ],
    });
  }

  if (members.length > 1) {
    filters.push({
      type: 'select',
      title: t('Member'),
      accessorKey: 'member',
      icon: User,
      options: members.map((member) => ({
        label: `${member.firstName} ${member.lastName}`.trim() || member.email,
        value: member.id,
      })),
    });
  }

  filters.push({
    type: 'select',
    title: t('Client'),
    accessorKey: 'client',
    icon: CheckIcon,
    options: McpOAuthClientKey.options.map((clientKey) => ({
      label: mcpClientDisplay.label({ key: clientKey, clientName: null }),
      value: clientKey,
      icon: mcpClientDisplay.icon(clientKey),
    })),
  });

  return filters;
}
