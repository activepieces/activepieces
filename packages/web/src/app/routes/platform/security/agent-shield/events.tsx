import {
  ShieldCheck,
  ShieldEvent,
  ShieldStage,
} from '@activepieces/core-guardrails';
import { t } from 'i18next';
import { Clock, Layers, ShieldAlert, Tag, Zap } from 'lucide-react';

import {
  AdminDataTable,
  AdminPage,
  AdminPageHeader,
} from '@/app/components/admin';
import { DataTableFilters } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { FormattedDate } from '@/components/custom/formatted-date';
import { Badge } from '@/components/ui/badge';
import { agentShieldHooks, agentShieldLabels } from '@/features/agent-shield';

export default function AgentShieldEventsPage() {
  const { data, isLoading, isError, refetch } = agentShieldHooks.useEvents();
  const checkLabels = agentShieldLabels.checks();
  const stageLabels = agentShieldLabels.stages();
  const actionLabels = agentShieldLabels.actions();

  const filters: DataTableFilters<keyof ShieldEvent>[] = [
    {
      type: 'select',
      title: t('Stage'),
      accessorKey: 'stage',
      options: Object.values(ShieldStage).map((stage) => ({
        label: stageLabels[stage],
        value: stage,
      })),
      icon: Layers,
    },
    {
      type: 'select',
      title: t('Check'),
      accessorKey: 'check',
      options: Object.values(ShieldCheck).map((check) => ({
        label: checkLabels[check],
        value: check,
      })),
      icon: ShieldAlert,
    },
  ];

  return (
    <AdminPage>
      <AdminPageHeader
        title={t('Agent Shield events')}
        description={t(
          'Every detection, with the rule and what it found. The checked text is never stored.',
        )}
      />
      <AdminDataTable
        emptyStateTextTitle={t('No detections yet')}
        emptyStateTextDescription={t(
          'Detections from agent runs and tests appear here',
        )}
        emptyStateIcon={<ShieldAlert />}
        filters={filters}
        page={data}
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('Agent Shield events')}
        onRetry={refetch}
        columns={[
          {
            accessorKey: 'created',
            size: 180,
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={t('Time')}
                icon={Clock}
              />
            ),
            cell: ({ row }) => (
              <FormattedDate
                date={new Date(row.original.created)}
                includeTime={true}
                className="text-left"
              />
            ),
          },
          {
            accessorKey: 'ruleName',
            size: 240,
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={t('Rule')}
                icon={ShieldAlert}
              />
            ),
            cell: ({ row }) => (
              <div className="flex flex-col">
                <span>{row.original.ruleName}</span>
                <span className="text-xs text-gray-11">
                  {checkLabels[row.original.check]}
                </span>
              </div>
            ),
          },
          {
            accessorKey: 'stage',
            size: 200,
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={t('Stage')}
                icon={Layers}
              />
            ),
            cell: ({ row }) => (
              <div className="flex flex-col">
                <span>{stageLabels[row.original.stage]}</span>
                {row.original.toolName && (
                  <span className="text-xs text-gray-11">
                    {row.original.toolName}
                  </span>
                )}
              </div>
            ),
          },
          {
            accessorKey: 'labels',
            size: 240,
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={t('Found')}
                icon={Tag}
              />
            ),
            cell: ({ row }) => (
              <div className="flex flex-wrap gap-1">
                {row.original.labels.map((label) => (
                  <Badge key={label} variant="outline">
                    {label}
                  </Badge>
                ))}
              </div>
            ),
          },
          {
            accessorKey: 'action',
            size: 200,
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={t('Action')}
                icon={Zap}
              />
            ),
            cell: ({ row }) => (
              <div className="flex flex-wrap items-center gap-1">
                <Badge
                  variant={agentShieldLabels.actionVariant(row.original.action)}
                >
                  {actionLabels[row.original.action]}
                </Badge>
                {!row.original.enforced && (
                  <Badge variant="secondary">{t('Monitor only')}</Badge>
                )}
                {row.original.eventSource === 'TEST' && (
                  <Badge variant="outline">{t('Test')}</Badge>
                )}
              </div>
            ),
          },
        ]}
      />
    </AdminPage>
  );
}
