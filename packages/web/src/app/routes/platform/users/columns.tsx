import {
  INVITED_USER_STATUS,
  PlatformRole,
  PlatformUserListStatus,
  UserStatus,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import {
  Tag,
  Fingerprint,
  Shield,
  Clock,
  Activity,
  Info,
  Mail,
  Hash,
} from 'lucide-react';

import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { TruncatedColumnTextValue } from '@/components/custom/data-table/truncated-column-text-value';
import { FormattedDate } from '@/components/custom/formatted-date';
import { StatusBadge } from '@/components/custom/status-badge';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { MemberStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { UserRowData } from './index';

type ColumnDefWithAccessorKey = ColumnDef<RowDataWithActions<UserRowData>> & {
  accessorKey: string;
};

export const createUsersTableColumns = (): ColumnDefWithAccessorKey[] => [
  {
    accessorKey: 'identity',
    size: 260,
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Identity')}
        icon={Fingerprint}
      />
    ),
    cell: ({ row }) => {
      const isInvitation = row.original.type === 'invitation';
      const externalId =
        row.original.type === 'user' ? row.original.data.externalId : undefined;
      const email = row.original.data.email;
      const showEmail = email?.includes('@');

      return (
        <div className="flex items-center gap-2">
          {isInvitation && (
            <Tooltip>
              <TooltipTrigger>
                <Info className="size-4 text-gray-11" />
              </TooltipTrigger>
              <TooltipContent>
                <p>{t('Invited')}</p>
              </TooltipContent>
            </Tooltip>
          )}
          <div
            className={cn(
              'flex flex-col gap-0.5',
              isInvitation && 'text-gray-11',
            )}
          >
            {showEmail && (
              <div className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 shrink-0 text-gray-11" />
                <TruncatedColumnTextValue
                  value={email}
                  className="max-w-[200px] 2xl:max-w-[280px]"
                />
              </div>
            )}
            {externalId && (
              <div className="flex items-center gap-1.5">
                <Hash className="h-3.5 w-3.5 shrink-0 text-gray-11" />
                <TruncatedColumnTextValue
                  value={externalId}
                  className="max-w-[200px] 2xl:max-w-[280px]"
                />
              </div>
            )}
            {!showEmail && !externalId && (
              <span className="text-gray-11">-</span>
            )}
          </div>
        </div>
      );
    },
  },
  {
    accessorKey: 'name',
    size: 170,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('Name')} icon={Tag} />
    ),
    cell: ({ row }) => {
      if (row.original.type === 'invitation') {
        return <div className="text-gray-11">-</div>;
      }
      return (
        <TruncatedColumnTextValue
          value={row.original.data.firstName + ' ' + row.original.data.lastName}
          className="max-w-[160px] 2xl:max-w-[200px]"
        />
      );
    },
  },
  {
    accessorKey: 'role',
    size: 90,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('Role')} icon={Shield} />
    ),
    cell: ({ row }) => {
      const platformRole = row.original.data.platformRole;
      return (
        <div className="text-left">
          {platformRole === PlatformRole.ADMIN
            ? t('Admin')
            : platformRole === PlatformRole.OPERATOR
            ? t('Operator')
            : t('Member')}
        </div>
      );
    },
  },
  {
    accessorKey: 'createdAt',
    size: 130,
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Created')}
        icon={Clock}
      />
    ),
    cell: ({ row }) => {
      return (
        <div className="text-left">
          <FormattedDate date={new Date(row.original.data.created)} />
        </div>
      );
    },
  },
  {
    accessorKey: 'lastActiveDate',
    size: 130,
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Last active')}
        icon={Clock}
      />
    ),
    cell: ({ row }) => {
      if (row.original.type === 'invitation') {
        return <div className="text-gray-11">-</div>;
      }
      return row.original.data.lastActiveDate ? (
        <div className="text-left">
          <FormattedDate date={new Date(row.original.data.lastActiveDate)} />
        </div>
      ) : (
        '-'
      );
    },
  },
  {
    accessorKey: 'status',
    size: 100,
    header: ({ column }) => (
      <DataTableColumnHeader
        column={column}
        title={t('Status')}
        icon={Activity}
      />
    ),
    cell: ({ row }) => {
      const status = getUserRowStatus(row.original);
      if (status === INVITED_USER_STATUS) {
        return (
          <StatusBadge
            status={MemberStatus.INVITED}
            icon="auto"
            text={t('Invited')}
          />
        );
      }
      return (
        <StatusBadge
          status={status}
          icon="auto"
          text={
            status === UserStatus.ACTIVE ? t('Activated') : t('Deactivated')
          }
        />
      );
    },
  },
];

function getUserRowStatus(row: UserRowData): PlatformUserListStatus {
  return row.type === 'invitation' ? INVITED_USER_STATUS : row.data.status;
}
