import {
  PieceUpgradeFlowOutcome,
  PieceUpgradeFlowPlan,
  PieceUpgradeFlowVerdict,
} from '@activepieces/shared';
import { ColumnDef } from '@tanstack/react-table';
import { t } from 'i18next';
import { ArrowUpCircle, CheckIcon, Folder, Workflow } from 'lucide-react';
import { useMemo, useState } from 'react';

import { AdminDataTable, StatusDot } from '@/app/components/admin';
import { RowDataWithActions } from '@/components/custom/data-table';
import { DataTableColumnHeader } from '@/components/custom/data-table/data-table-column-header';
import { DataTableInputPopover } from '@/components/custom/data-table/data-table-input-popover';
import { DataTableSelectPopover } from '@/components/custom/data-table/data-table-select-popover';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  pieceUpgradeRunMutations,
  pieceUpgradeRunQueries,
} from '@/features/piece-upgrade-runs';
import { piecesHooks } from '@/features/pieces';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { FlowLink } from './flow-link';
import { pieceUpgradeRunUtils } from './piece-upgrade-run-utils';
import { UpgradeReasons } from './upgrade-reasons';

export const UpgradeTab = ({
  pieceName,
  latestVersion,
  onStarted,
}: UpgradeTabProps) => {
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const targetVersion = selectedVersion ?? latestVersion;
  const { pieceVersions } = piecesHooks.usePieceVersions(pieceName);
  const [selectedProjects, setSelectedProjects] = useState<Set<string>>(
    new Set(),
  );
  const [selectedVerdicts, setSelectedVerdicts] = useState<Set<string>>(
    new Set(),
  );
  const [flowNameSearch, setFlowNameSearch] = useState('');
  const [flowsToUpgrade, setFlowsToUpgrade] = useState<
    PieceUpgradeFlowPlan[] | null
  >(null);
  const { data, isLoading, isError, refetch } =
    pieceUpgradeRunQueries.usePreview({
      pieceName,
      targetVersion,
      enabled: true,
    });
  const { mutate: start, isPending } = pieceUpgradeRunMutations.useStartRun({
    onSuccess: (run) => {
      setFlowsToUpgrade(null);
      onStarted(run.id);
    },
  });

  const flows = useMemo(
    () =>
      (data?.flows ?? [])
        .filter(
          (flow) =>
            (selectedProjects.size === 0 ||
              selectedProjects.has(flow.projectId)) &&
            (selectedVerdicts.size === 0 ||
              selectedVerdicts.has(flow.verdict)) &&
            flow.flowName.toLowerCase().includes(flowNameSearch.toLowerCase()),
        )
        .map((flow): FlowRow => ({ ...flow, id: flow.flowId })),
    [data, selectedProjects, selectedVerdicts, flowNameSearch],
  );
  const projectOptions = useMemo(
    () =>
      [
        ...new Map(
          (data?.flows ?? []).map((flow) => [flow.projectId, flow.projectName]),
        ),
      ].map(([value, label]) => ({ value, label })),
    [data],
  );

  const columns: ColumnDef<RowDataWithActions<FlowRow>>[] = useMemo(
    () => [
      {
        accessorKey: 'flowName',
        size: 240,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Flow')}
            icon={Workflow}
          />
        ),
        cell: ({ row }) => (
          <div className="flex flex-col">
            <FlowLink
              projectId={row.original.projectId}
              flowId={row.original.flowId}
              flowName={row.original.flowName}
            />
            <span className="text-xs text-gray-11">
              {row.original.published ? t('Published') : t('Draft only')}
            </span>
          </div>
        ),
      },
      {
        accessorKey: 'projectName',
        size: 160,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Project')}
            icon={Folder}
          />
        ),
        cell: ({ row }) => <span>{row.original.projectName}</span>,
      },
      {
        id: 'versions',
        size: 200,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Version change')}
            icon={ArrowUpCircle}
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="whitespace-nowrap">
              {pieceUpgradeRunUtils.versionChange({
                from: row.original.steps.map((step) => step.fromVersion),
                to: [targetVersion],
              })}
            </span>
            {row.original.crossesMinorOrMajor && (
              <Badge variant="outline">{t('Minor or major')}</Badge>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'verdict',
        size: 300,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('Result')}
            icon={CheckIcon}
          />
        ),
        cell: ({ row }) =>
          row.original.verdict === PieceUpgradeFlowVerdict.UPGRADE ? (
            <StatusDot status={PieceUpgradeFlowOutcome.UPGRADED}>
              {t('Ready to upgrade')}
            </StatusDot>
          ) : (
            <div className="flex flex-col gap-1">
              <StatusDot status={PieceUpgradeFlowOutcome.SKIPPED}>
                {t('Would break')}
              </StatusDot>
              <UpgradeReasons reasons={row.original.reasons} />
            </div>
          ),
      },
    ],
    [targetVersion],
  );

  return (
    <>
      <AdminDataTable
        emptyStateTextTitle={t('No flows to upgrade')}
        emptyStateTextDescription={
          data && data.alreadyUpToDate > 0
            ? t(
                'All {count} flows that use this piece are already on {version} or newer.',
                {
                  count: data.alreadyUpToDate,
                  version: targetVersion,
                },
              )
            : t('No flow uses an older version of this piece.')
        }
        emptyStateIcon={<Workflow />}
        columns={columns}
        customFilters={[
          <Select
            key="target-version"
            value={targetVersion}
            onValueChange={setSelectedVersion}
          >
            <SelectTrigger className="w-48" aria-label={t('Target version')}>
              <span className="text-gray-11">{t('Target version')}</span>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(pieceVersions ?? [{ version: latestVersion }]).map(
                ({ version }) => (
                  <SelectItem key={version} value={version}>
                    {version}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>,
          <DataTableInputPopover
            key="flow-name-filter"
            title={t('Flow name')}
            filterValue={flowNameSearch}
            handleFilterChange={setFlowNameSearch}
          />,
          <DataTableSelectPopover
            key="project-filter"
            title={t('Project')}
            selectedValues={selectedProjects}
            options={projectOptions}
            handleFilterChange={(values) =>
              setSelectedProjects(new Set(values))
            }
          />,
          <DataTableSelectPopover
            key="result-filter"
            title={t('Result')}
            selectedValues={selectedVerdicts}
            options={[
              {
                value: PieceUpgradeFlowVerdict.UPGRADE,
                label: t('Ready to upgrade'),
              },
              {
                value: PieceUpgradeFlowVerdict.SKIP,
                label: t('Would break'),
              },
            ]}
            handleFilterChange={(values) =>
              setSelectedVerdicts(new Set(values))
            }
          />,
        ]}
        page={{ data: flows, next: null, previous: null }}
        isLoading={isLoading}
        isError={isError}
        errorStateEntity={t('flows')}
        onRetry={refetch}
        clientFiltering={true}
        selectColumn={true}
        isRowSelectionDisabled={(flow) =>
          flow.verdict !== PieceUpgradeFlowVerdict.UPGRADE
        }
        bulkActions={[
          {
            render: (selectedRows) => (
              <Button
                {...adminControl(AdminControl.PIECES_UPGRADE_OPEN)}
                size="sm"
                disabled={selectedRows.length === 0}
                onClick={() => setFlowsToUpgrade(selectedRows)}
              >
                <ArrowUpCircle className="size-4" />
                {t('Upgrade')}
              </Button>
            ),
          },
        ]}
        virtualizeRows={true}
        hidePagination={true}
      />
      <Dialog
        open={flowsToUpgrade !== null}
        onOpenChange={(open) => !open && setFlowsToUpgrade(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('Upgrade {count} selected to {version}?', {
                count: flowsToUpgrade?.length ?? 0,
                version: targetVersion,
              })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'Published flows are republished on the new version and keep their on or off status. You can revert this upgrade from Past Upgrades.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFlowsToUpgrade(null)}>
              {t('Cancel')}
            </Button>
            <Button
              {...adminControl(AdminControl.PIECES_UPGRADE_SUBMIT)}
              loading={isPending}
              onClick={() =>
                start({
                  pieceName,
                  targetVersion,
                  flowIds: (flowsToUpgrade ?? []).map((flow) => flow.flowId),
                })
              }
            >
              {t('Upgrade')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

type FlowRow = PieceUpgradeFlowPlan & { id: string };

type UpgradeTabProps = {
  pieceName: string;
  latestVersion: string;
  onStarted: (runId: string) => void;
};
