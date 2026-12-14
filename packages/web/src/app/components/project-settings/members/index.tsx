import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Users } from 'lucide-react';
import { useMemo, useState } from 'react';

import { AnimatedIconButton } from '@/components/custom/animated-icon-button';
import { DataTable } from '@/components/custom/data-table';
import { DataTableInputPopover } from '@/components/custom/data-table/data-table-input-popover';
import { UserRoundPlusIcon } from '@/components/icons/user-round-plus';
import { InviteUserDialog, membersProject } from '@/features/members';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { membersTableColumns } from './columns';
import { useMemberRows } from './use-member-rows';

export const MembersSettings = () => {
  const { rows: combinedData, isLoading, isError, refetch } = useMemberRows();
  const currentProjectId = membersProject.useProjectId();
  const [filterValue, setFilterValue] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);

  const { checkAccess } = useAuthorization(currentProjectId ?? undefined);
  const userHasPermissionToInviteUser = checkAccess(
    Permission.WRITE_INVITATION,
  );

  const filteredData = useMemo(() => {
    if (!filterValue) {
      return combinedData;
    }
    const searchValue = filterValue.toLowerCase();
    return combinedData.filter((row) => {
      if (row.type === 'member') {
        const fullName =
          `${row.data.user.firstName} ${row.data.user.lastName}`.toLowerCase();
        const email = row.data.user.email.toLowerCase();
        return fullName.includes(searchValue) || email.includes(searchValue);
      } else if (row.type === 'platform-admin-operator') {
        const fullName =
          `${row.data.firstName} ${row.data.lastName}`.toLowerCase();
        const email = row.data.email.toLowerCase();
        return fullName.includes(searchValue) || email.includes(searchValue);
      } else {
        const email = row.data.email.toLowerCase();
        return email.includes(searchValue);
      }
    });
  }, [combinedData, filterValue]);

  const columns = useMemo(
    () =>
      membersTableColumns({
        refetch,
      }),
    [refetch],
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 justify-between">
        <DataTableInputPopover
          title={t('Search')}
          filterValue={filterValue}
          handleFilterChange={setFilterValue}
        />
        {userHasPermissionToInviteUser && (
          <AnimatedIconButton
            icon={UserRoundPlusIcon}
            iconSize={16}
            onClick={() => setInviteOpen(true)}
            data-testid="project-members-add-button"
          >
            {t('Add Members')}
          </AnimatedIconButton>
        )}
      </div>
      <DataTable
        columns={columns}
        getRowId={(row) => `${row.type}-${row.id}`}
        page={{
          data: filteredData,
          next: null,
          previous: null,
        }}
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('members')}
        onRetry={refetch}
        hidePagination={true}
        emptyStateTextTitle={t('No members found')}
        emptyStateTextDescription={t(
          'Start by inviting team members to collaborate.',
        )}
        emptyStateIcon={<Users className="size-14" />}
      />
      <InviteUserDialog
        open={inviteOpen}
        setOpen={setInviteOpen}
        onInviteSuccess={refetch}
      />
    </div>
  );
};
