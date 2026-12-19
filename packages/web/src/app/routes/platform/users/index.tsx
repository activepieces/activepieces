import { isNil } from '@activepieces/core-utils';
import {
  INVITED_USER_STATUS,
  PlatformRole,
  PlatformUserListItem,
  PlatformUserListStatus,
  UserStatus,
  UserWithMetaInformation,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { BookOpen, Gem, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { adminPagination } from '@/app/components/admin';
import { adminDocs } from '@/app/components/admin/admin-docs';
import {
  SettingsBadge,
  SettingsColumn,
  SettingsFilterChip,
  SettingsPage,
  SettingsPageHeader,
  SettingsSearch,
  SettingsStatus,
  SettingsTable,
  SettingsToolbar,
} from '@/app/components/settings';
import {
  CURSOR_QUERY_PARAM,
  LIMIT_QUERY_PARAM,
} from '@/components/custom/data-table';
import { dataTableFilterUtils } from '@/components/custom/data-table/data-table-filter-utils';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { FormattedDate } from '@/components/custom/formatted-date';
import { UserAvatar } from '@/components/custom/user-avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { internalErrorToast } from '@/components/ui/sonner';
import {
  billingKeys,
  billingQueries,
  billingUtils,
  seatUtils,
  ActionWhenLocked,
  LockedFeatureUsage,
  useLockedFeature,
  useSeatLimitGuard,
} from '@/features/billing';
import { InviteRewardHint, InviteUserDialog } from '@/features/members';
import {
  platformUserHooks,
  platformUserKeys,
  platformUserMutations,
} from '@/features/platform-admin/hooks/platform-user-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { cn } from '@/lib/utils';

import { UserActions } from './actions/user-actions';

export default function UsersPage() {
  const [inviteOpen, setInviteOpen] = useState(false);
  const { isOutOfSeats, canBuySeats, handleSeatLimitError, seatLimitDialog } =
    useSeatLimitGuard();

  const [searchParams] = useSearchParams();
  const selectedStatuses = STATUS_FILTER_VALUES.filter((status) =>
    dataTableFilterUtils
      .getSelectedValues({
        searchParams,
        key: STATUS_FILTER_KEY,
        allowedValues: STATUS_FILTER_VALUES,
        defaultValues: DEFAULT_STATUS_FILTER,
      })
      .includes(status)
  );
  const isFiltered =
    selectedStatuses.length > 0 &&
    selectedStatuses.length < STATUS_FILTER_VALUES.length;

  const {
    data: usersPage,
    isLoading,
    isLoadingError: isError,
    isPlaceholderData,
  } = platformUserHooks.useUsersWithInvitationsPage({
    statuses: selectedStatuses,
    cursor: searchParams.get(CURSOR_QUERY_PARAM) ?? undefined,
    limit: adminPagination.parseLimit(searchParams.get(LIMIT_QUERY_PARAM)),
  });

  const queryClient = useQueryClient();
  const refetch = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: platformUserKeys.users }),
      queryClient.invalidateQueries({
        queryKey: platformUserKeys.invitations,
      }),
    ]).catch(() => undefined);

  const { data: usersData } = platformUserHooks.useUsers();
  const { data: invitationsData } = platformUserHooks.usePlatformInvitations();

  const { platform } = platformHooks.useCurrentPlatform();
  const { data: subscription } = billingQueries.usePlatformSubscription(
    platform.id,
    true
  );
  const activeUsers =
    subscription?.usage.users ??
    seatUtils.reservedSeats({
      users: usersData?.data ?? [],
      invitations: invitationsData ?? [],
    });
  const usersLimit = isNil(subscription)
    ? platform.plan.usersLimit
    : billingUtils.resolveSeatCap(subscription).effectiveLimit;
  const usersLockedFeature = useLockedFeature({
    unlocked: isNil(usersLimit) || activeUsers < usersLimit,
    featureKey: 'USERS',
  });

  const refreshUsersAndSeats = () => {
    refetch();
    queryClient
      .invalidateQueries({
        queryKey: billingKeys.platformSubscription(platform.id),
      })
      .catch(() => undefined);
  };

  const { mutateAsync: deleteUser } = platformUserMutations.useDeleteUser({
    onSuccess: refreshUsersAndSeats,
  });

  const { mutateAsync: deleteInvitation } =
    platformUserMutations.useDeleteInvitation({
      onSuccess: refreshUsersAndSeats,
    });

  const { mutate: updateUserStatus, isPending: isUpdatingStatus } =
    platformUserMutations.useUpdateUserStatus({
      onSuccess: refreshUsersAndSeats,
      onError: (error) => {
        if (!handleSeatLimitError(error)) {
          internalErrorToast({ error });
        }
      },
    });

  const handleDelete = (row: UserRowData) =>
    row.type === 'invitation'
      ? deleteInvitation({ id: row.id, email: row.data.email })
      : deleteUser({ id: row.data.id, email: row.data.email });

  const handleToggleStatus = ({
    id,
    email,
    status,
  }: UserWithMetaInformation) => {
    updateUserStatus({
      id,
      email,
      status:
        status === UserStatus.ACTIVE ? UserStatus.INACTIVE : UserStatus.ACTIVE,
    });
  };

  const [search, setSearch] = useState('');
  const [, setSearchParams] = useSearchParams();
  const query = search.trim().toLowerCase();
  const rows = (usersPage?.data ?? []).filter((row) => {
    if (query === '') return true;
    const name =
      row.type === 'user' ? `${row.data.firstName} ${row.data.lastName}` : '';
    return `${name} ${row.data.email}`.toLowerCase().includes(query);
  });
  const setStatuses = (statuses: PlatformUserListStatus[]) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(STATUS_FILTER_KEY);
        next.delete(CURSOR_QUERY_PARAM);
        statuses.forEach((status) => next.append(STATUS_FILTER_KEY, status));
        return next;
      },
      { replace: true }
    );
  const goToCursor = (cursor: string | null | undefined) =>
    isNil(cursor)
      ? undefined
      : () =>
          setSearchParams((prev) => {
            const next = new URLSearchParams(prev);
            next.set(CURSOR_QUERY_PARAM, cursor);
            return next;
          });

  const columns: SettingsColumn<UserRowData>[] = [
    {
      id: 'member',
      header: t('Member'),
      width: '38%',
      cell: (row) => <MemberCell row={row} />,
    },
    {
      id: 'role',
      header: t('Role'),
      width: '13%',
      cell: (row) =>
        row.data.platformRole === PlatformRole.ADMIN ? (
          <SettingsBadge tone="accent">{t('Admin')}</SettingsBadge>
        ) : (
          <SettingsBadge>
            {row.data.platformRole === PlatformRole.OPERATOR
              ? t('Operator')
              : t('Member')}
          </SettingsBadge>
        ),
    },
    {
      id: 'created',
      header: t('Created'),
      width: '15%',
      cell: (row) => <FormattedDate date={new Date(row.data.created)} />,
    },
    {
      id: 'lastActive',
      header: t('Last active'),
      width: '15%',
      cell: (row) =>
        row.type === 'user' && row.data.lastActiveDate ? (
          <FormattedDate date={new Date(row.data.lastActiveDate)} />
        ) : (
          <span className="text-gray-9">—</span>
        ),
    },
    {
      id: 'status',
      header: t('Status'),
      cell: (row) =>
        row.type === 'invitation' ? (
          <SettingsStatus tone="warning">{t('Invited')}</SettingsStatus>
        ) : row.data.status === UserStatus.ACTIVE ? (
          <SettingsStatus tone="success">{t('Active')}</SettingsStatus>
        ) : (
          <SettingsStatus tone="neutral">{t('Deactivated')}</SettingsStatus>
        ),
    },
  ];

  const openInvite = () => {
    if (
      usersLockedFeature.locked &&
      usersLockedFeature.actionWhenLocked === ActionWhenLocked.START_TRIAL &&
      !canBuySeats
    ) {
      usersLockedFeature.showLockedDialog();
      return;
    }
    setInviteOpen(true);
  };

  const statusLabel = STATUS_OPTIONS.filter((option) =>
    selectedStatuses.includes(option.value)
  )
    .map((option) => option.label)
    .join(', ');

  return (
    <SettingsPage>
      <SettingsPageHeader
        title={t('Members')}
        description={t(
          'People who can sign in to {name}, and what they can do.',
          {
            name: platform.name,
          }
        )}
        actions={
          <>
            <a
              href={adminDocs.url('admin-guide/guides/permissions')}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-gray-12 hover:bg-gray-3"
            >
              <BookOpen className="size-4" />
              {t('Guide')}
            </a>
            <LockedFeatureUsage
              featureKey="USERS"
              unlocked={!usersLockedFeature.locked}
              used={activeUsers}
              limit={usersLimit}
              label={t('users')}
            >
              <Button
                size="sm"
                className="h-8 gap-1.5 rounded-lg px-3"
                {...adminControl(AdminControl.USERS_INVITE_OPEN)}
                onClick={openInvite}
              >
                {isOutOfSeats || usersLockedFeature.locked ? (
                  <Gem className="text-on-accent/90" />
                ) : (
                  <Plus className="size-4" />
                )}
                {t('Invite members')}
              </Button>
            </LockedFeatureUsage>
          </>
        }
      />
      <InviteRewardHint />
      <SettingsToolbar>
        <SettingsSearch
          value={search}
          onChange={setSearch}
          placeholder={t('Search members')}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SettingsFilterChip
              label={t('Status')}
              value={isFiltered ? statusLabel : undefined}
              onClear={() => setStatuses([...STATUS_FILTER_VALUES])}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-44">
            {STATUS_OPTIONS.map((option) => (
              <DropdownMenuCheckboxItem
                key={option.value}
                checked={selectedStatuses.includes(option.value)}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(checked) =>
                  setStatuses(
                    checked
                      ? [...selectedStatuses, option.value]
                      : selectedStatuses.filter((s) => s !== option.value)
                  )
                }
              >
                {option.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </SettingsToolbar>
      {isError ? (
        <DataFetchErrorState entity={t('members')} onRetry={refetch} />
      ) : (
        <SettingsTable
          columns={columns}
          rows={isLoading ? [] : rows}
          getRowId={(row) => row.id}
          empty={
            isLoading
              ? t('Loading…')
              : isFiltered || query !== ''
              ? t('No members match this filter')
              : t('No members yet')
          }
          rowAction={(row) => (
            <UserActions
              row={row}
              isUpdatingStatus={isUpdatingStatus}
              onDelete={handleDelete}
              onToggleStatus={handleToggleStatus}
              onUpdate={refetch}
            />
          )}
          footer={{
            from: rows.length === 0 ? 0 : 1,
            to: rows.length,
            total: rows.length,
            onPrevious: goToCursor(usersPage?.previous),
            onNext: goToCursor(usersPage?.next),
          }}
        />
      )}
      <InviteUserDialog
        open={inviteOpen}
        setOpen={setInviteOpen}
        onInviteSuccess={refreshUsersAndSeats}
      />
      {seatLimitDialog}
    </SettingsPage>
  );
}

function MemberCell({ row }: { row: UserRowData }) {
  const name =
    row.type === 'user'
      ? `${row.data.firstName} ${row.data.lastName}`.trim()
      : '';
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <UserAvatar
        name={name || row.data.email}
        email={row.data.email}
        imageUrl={row.type === 'user' ? row.data.imageUrl : undefined}
        size={28}
        disableTooltip
        className="shrink-0 rounded-full"
      />
      {name && <span className="truncate text-gray-12">{name}</span>}
      <span
        className={cn(
          'truncate',
          name ? 'text-[13px] text-gray-11' : 'text-gray-12'
        )}
      >
        {row.data.email}
      </span>
    </div>
  );
}

const STATUS_OPTIONS: { label: string; value: PlatformUserListStatus }[] = [
  { label: 'Active', value: UserStatus.ACTIVE },
  { label: 'Invited', value: INVITED_USER_STATUS },
  { label: 'Deactivated', value: UserStatus.INACTIVE },
];

const STATUS_FILTER_KEY = 'status';

const STATUS_FILTER_VALUES: PlatformUserListStatus[] = [
  UserStatus.ACTIVE,
  UserStatus.INACTIVE,
  INVITED_USER_STATUS,
];

const DEFAULT_STATUS_FILTER: PlatformUserListStatus[] = [
  UserStatus.ACTIVE,
  INVITED_USER_STATUS,
];

export type UserRowData = PlatformUserListItem;
