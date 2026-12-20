import {
  BuiltInUpgradeCheckId,
  isNil,
  upgradeBuiltInItemId,
  UpgradeReport,
  UpgradeReportItem,
  UpgradeReportItemStatus,
} from '@activepieces/shared';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';

import { adminSurface } from '@/app/components/admin';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

import { upgradesMutations } from '../lib/upgrades-hooks';
import {
  BeforeRow,
  BeforeRowKind,
  GoingBackKind,
  upgradesUtils,
} from '../lib/upgrades-utils';

import { PieceMigrationsRow } from './piece-migrations-row';
import {
  BreakingChangeRow,
  ItemActions,
  ReportRow,
  rowLook,
  SubjectList,
  WhatToDo,
} from './report-row';

export function BeforeCard({
  report,
  rows,
  selectedTarget,
  openRowId,
  onOpenRowChange,
}: BeforeCardProps) {
  const releases = upgradesUtils.releasesInRange({ report });
  const actions = rows.filter((row) => upgradesUtils.isOpenAction({ row }));
  return (
    <section
      aria-labelledby="upgrades-before-title"
      data-testid="upgrades-before"
      className={cn(adminSurface.card, 'flex flex-col')}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b px-4 py-4 sm:px-5">
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
          <h2
            id="upgrades-before-title"
            className="text-sm font-semibold text-gray-12"
          >
            {t('Before you upgrade')}
          </h2>
          <p
            data-testid="upgrades-before-summary"
            className="text-sm text-gray-11 text-pretty"
          >
            {actions.length > 0
              ? t(
                  '{count, plural, =1 {# action to take first.} other {# actions to take first.}}',
                  { count: actions.length },
                )
              : t('Nothing blocks the upgrade.')}{' '}
            {releases.length > 1
              ? t('Covers {count} releases, {from} to {to}.', {
                  count: releases.length,
                  from: releases.at(-1)?.tag,
                  to: report.target,
                })
              : t('Covers {target}.', { target: report.target })}{' '}
            {t('Checked {when}.', {
              when: upgradesUtils.checkedAgo({ checkedAt: report.checkedAt }),
            })}
          </p>
        </div>
        <RecheckButton report={report} selectedTarget={selectedTarget} />
      </header>
      {rows.length === 0 ? (
        <p
          data-testid="upgrades-before-empty"
          className="px-4 py-4 text-sm text-gray-11 sm:px-5"
        >
          {t('No check found anything to change on this instance.')}
        </p>
      ) : (
        <div className={cn('flex flex-col divide-y', adminSurface.divider)}>
          {rows.map((row) => {
            const id = rowId({ row });
            const open = openRowId === id;
            const onOpenChange = (next: boolean) =>
              onOpenRowChange(next ? id : null);
            switch (row.kind) {
              case BeforeRowKind.BREAKING_CHANGE:
                return (
                  <BreakingChangeRow
                    key={id}
                    breakingChange={row.item}
                    open={open}
                    onOpenChange={onOpenChange}
                  />
                );
              case BeforeRowKind.MIGRATIONS:
                return (
                  <MigrationsRow
                    key={id}
                    report={report}
                    items={row.items}
                    open={open}
                    onOpenChange={onOpenChange}
                  />
                );
              case BeforeRowKind.STATEMENT_TIMEOUT:
                return (
                  <StatementTimeoutRow
                    key={id}
                    item={row.item}
                    open={open}
                    onOpenChange={onOpenChange}
                  />
                );
              case BeforeRowKind.PIECE_MIGRATIONS:
                return (
                  <PieceMigrationsRow
                    key={id}
                    item={row.item}
                    open={open}
                    onOpenChange={onOpenChange}
                  />
                );
            }
          })}
        </div>
      )}
    </section>
  );
}

export function RecheckButton({
  report,
  selectedTarget,
}: {
  report: UpgradeReport;
  selectedTarget: string | undefined;
}) {
  const {
    mutate: recheck,
    isPending,
    data,
    error,
  } = upgradesMutations.useRefreshReport({ target: selectedTarget });
  const message = isPending
    ? null
    : recheckMessage({ tooSoon: data?.tooSoon, error });
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      {message && (
        <span
          role="status"
          data-testid="upgrades-refresh-message"
          className="text-xs text-gray-11"
        >
          {message}
        </span>
      )}
      <Button
        {...adminControl(AdminControl.UPGRADES_REPORT_REFRESH_RUN)}
        data-testid="upgrades-recheck"
        variant="outline"
        size="sm"
        disabled={isPending}
        onClick={() => recheck({ previous: report })}
      >
        {isPending ? (
          <LoadingSpinner className="size-4 stroke-gray-12" />
        ) : (
          <RefreshCw aria-hidden />
        )}
        {isPending ? t('Checking') : t('Re-check')}
      </Button>
    </div>
  );
}

function MigrationsRow({
  report,
  items,
  open,
  onOpenChange,
}: {
  report: UpgradeReport;
  items: UpgradeReportItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const withCounts = items.filter((item) => !isNil(item.migrations));
  const failed = items.filter(
    (item) => item.status === UpgradeReportItemStatus.ERROR,
  );
  const startup = withCounts.reduce(
    (total, item) => total + (item.migrations?.blocking ?? 0),
    0,
  );
  const background = withCounts.reduce(
    (total, item) => total + (item.migrations?.background ?? 0),
    0,
  );
  const back = upgradesUtils.goingBack({ migrations: withCounts });
  const backup = upgradesUtils.backupSuggested({ items });
  const itemStatus = upgradesUtils.rowItemStatus({
    row: { kind: BeforeRowKind.MIGRATIONS, items },
  });
  return (
    <ReportRow
      testId="upgrades-migrations-row"
      title={t(
        'Database changes: {startup, plural, =1 {# migration} other {# migrations}} at startup, {background} in the background',
        { startup, background },
      )}
      summary={[
        t('{count, plural, =1 {# release} other {# releases}}', {
          count: withCounts.length,
        }),
        backup ? t("Includes a migration that can't be undone") : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      look={rowLook({
        impact: upgradesUtils.beforeRowImpact({
          row: { kind: BeforeRowKind.MIGRATIONS, items },
        }),
        itemStatus: itemStatus?.status,
        backupSuggested: backup,
      })}
      open={open}
      onOpenChange={onOpenChange}
    >
      {withCounts.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-sm tabular-nums">
            <TableHeader>
              <TableRow>
                <TableHead>{t('Release')}</TableHead>
                <TableHead>{t('At startup')}</TableHead>
                <TableHead>{t('In the background')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {withCounts.map((item) => (
                <TableRow key={item.itemId}>
                  <TableCell className="whitespace-nowrap">
                    {item.release}
                  </TableCell>
                  <TableCell>{item.migrations?.blocking ?? 0}</TableCell>
                  <TableCell>{item.migrations?.background ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {failed.length > 0 && (
        <p className="text-sm text-warning-11">
          {t('The migration check could not run. Re-check to try again.')}
        </p>
      )}
      <p className="max-w-[72ch] text-sm text-gray-12">
        {t(
          'Startup migrations run before the app starts serving. Background migrations run after it starts, while flows keep running.',
        )}
      </p>
      {backup && (
        <p
          data-testid="upgrades-backup-suggested"
          className="max-w-[72ch] text-sm text-warning-11"
        >
          {t(
            "Includes a migration that can't be undone, so if you need to roll back you'll need a backup taken before upgrading.",
          )}
        </p>
      )}
      <p data-testid="upgrades-going-back" className="max-w-[72ch] text-sm">
        <span className="font-medium text-gray-12">{t('Going back:')}</span>{' '}
        <span className="text-gray-12">
          {goingBackText({ kind: back.kind, running: report.runningTag })}
        </span>
      </p>
      <ItemActions
        itemId={upgradeBuiltInItemId.databaseChanges({ target: report.target })}
        itemStatus={itemStatus}
      />
    </ReportRow>
  );
}

function StatementTimeoutRow({
  item,
  open,
  onOpenChange,
}: {
  item: UpgradeReportItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const passed = item.status === UpgradeReportItemStatus.PASS;
  const failed = item.status === UpgradeReportItemStatus.ERROR;
  return (
    <ReportRow
      testId="upgrades-statement-timeout-row"
      title={t('statement_timeout must not cancel the upgrade migrations')}
      version={item.release}
      summary={t('Postgres setting')}
      look={rowLook({
        impact: upgradesUtils.beforeRowImpact({
          row: { kind: BeforeRowKind.STATEMENT_TIMEOUT, item },
        }),
        itemStatus: item.itemStatus?.status,
        passed,
      })}
      open={open}
      onOpenChange={onOpenChange}
    >
      {passed ? (
        <p className="max-w-[72ch] text-sm text-gray-12">
          {t(
            'statement_timeout is off for the database connections that run the migrations.',
          )}
        </p>
      ) : failed ? (
        <p className="text-sm text-warning-11">
          {t('This check could not run. Re-check to try again.')}
        </p>
      ) : (
        <>
          <SubjectList findings={item.findings} />
          <WhatToDo
            steps={t(
              'Set statement_timeout to 0 for the database role that runs the migrations, then re-check.',
            )}
          />
        </>
      )}
      {!passed && (
        <ItemActions itemId={item.itemId} itemStatus={item.itemStatus} />
      )}
    </ReportRow>
  );
}

function goingBackText({
  kind,
  running,
}: {
  kind: GoingBackKind;
  running: string;
}): string {
  switch (kind) {
    case GoingBackKind.RESTORE:
      return t(
        'Restore the database backup you took before upgrading, then deploy {running}.',
        { running },
      );
    case GoingBackKind.ROLLBACK:
      return t(
        "Run the rollback command to undo this upgrade's migrations, then deploy {running}.",
        { running },
      );
  }
}

function recheckMessage({
  tooSoon,
  error,
}: {
  tooSoon: boolean | undefined;
  error: Error | null;
}): string | null {
  if (
    tooSoon ||
    (api.isError(error) &&
      error.response?.status === HttpStatusCode.TooManyRequests)
  ) {
    return t('Checked less than a minute ago');
  }
  return isNil(error) ? null : t('Could not check again. Try in a minute.');
}

export function rowId({ row }: { row: BeforeRow }): string {
  switch (row.kind) {
    case BeforeRowKind.BREAKING_CHANGE:
    case BeforeRowKind.STATEMENT_TIMEOUT:
    case BeforeRowKind.PIECE_MIGRATIONS:
      return row.item.itemId;
    case BeforeRowKind.MIGRATIONS:
      return BuiltInUpgradeCheckId.MIGRATIONS;
  }
}

type BeforeCardProps = {
  report: UpgradeReport;
  rows: BeforeRow[];
  selectedTarget: string | undefined;
  openRowId: string | null;
  onOpenRowChange: (rowId: string | null) => void;
};
