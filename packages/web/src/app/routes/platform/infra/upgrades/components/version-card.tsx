import {
  isNil,
  ReleaseKind,
  UpgradeInstallMethod,
  UpgradeReport,
  UpgradeReportItem,
} from '@activepieces/shared';
import { HttpStatusCode } from 'axios';
import { t } from 'i18next';
import { Box, CircleCheck, CircleHelp, RefreshCw } from 'lucide-react';

import { adminSurface } from '@/app/components/admin';
import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { upgradesMutations } from '../lib/upgrades-hooks';
import { upgradesUtils } from '../lib/upgrades-utils';

import { CopyForSupportButton } from './copy-for-support-button';

export function VersionCard({
  report,
  breakingChanges,
  selectedTarget,
  onTargetChange,
}: VersionCardProps) {
  const hasNewer = report.target !== report.runningTag;
  return (
    <section
      aria-label={t('Version')}
      data-testid="upgrades-version-card"
      className={cn(adminSurface.card, 'flex flex-col')}
    >
      <div className="flex flex-col gap-5 px-4 pt-5 pb-5 sm:px-6 sm:pt-6">
        {hasNewer ? (
          <UpgradePath report={report} />
        ) : (
          <CurrentVersion report={report} />
        )}
        {hasNewer && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p
              data-testid="upgrades-path"
              className="max-w-[76ch] flex-1 basis-72 text-sm text-gray-12 text-pretty"
            >
              {t(
                '{count, plural, =1 {One upgrade, straight to {target}.} other {One upgrade, straight to {target}. Every release in between comes with it, and the list below covers them all.}}',
                {
                  count: upgradesUtils.releasesInRange({ report }).length,
                  target: report.target,
                },
              )}
            </p>
            <TargetPicker report={report} onTargetChange={onTargetChange} />
          </div>
        )}
      </div>
      <CardFooter
        report={report}
        breakingChanges={breakingChanges}
        selectedTarget={selectedTarget}
      />
    </section>
  );
}

function UpgradePath({ report }: { report: UpgradeReport }) {
  const target = report.releases.find(
    (release) => release.tag === report.target,
  );
  const gap = upgradesUtils.releasesInRange({ report }).length;
  return (
    <div className="relative">
      <div
        aria-hidden
        className="absolute inset-x-1.5 top-1.25 border-t-2 border-dashed border-gray-7"
      />
      <span
        aria-hidden
        className="absolute -top-0.75 left-1/2 -translate-x-1/2 bg-(--admin-surface) px-2 text-xs leading-4.5 whitespace-nowrap text-gray-11"
      >
        {t('{count, plural, =1 {# release} other {# releases}}', {
          count: gap,
        })}
      </span>
      <ol aria-label={t('Upgrade path')} className="grid grid-cols-2 gap-3">
        <PathNode
          testId="upgrades-running-version"
          tag={report.runningTag}
          role={t('You run')}
          meta={
            report.hotfixTag
              ? t('Hotfix available: {tag}', { tag: report.hotfixTag })
              : undefined
          }
          metaTone="warning"
          dot="current"
        />
        <PathNode
          testId="upgrades-newest-release"
          tag={report.target}
          role={
            report.target === report.latestTag
              ? t('Newest release')
              : t('Target')
          }
          meta={
            target?.avoid
              ? t('Avoid this release: {reason}', {
                  reason: target.avoid.reason,
                })
              : target &&
                t('Released {date}', {
                  date: formatUtils.formatDate(new Date(target.releasedAt)),
                })
          }
          metaTone={target?.avoid ? 'warning' : 'muted'}
          dot="target"
          end
        />
      </ol>
    </div>
  );
}

function PathNode({
  testId,
  tag,
  role,
  meta,
  metaTone,
  dot,
  end = false,
}: PathNodeProps) {
  return (
    <li
      data-testid={testId}
      className={cn(
        'flex min-w-0 flex-col gap-0.5',
        end ? 'items-end text-right' : 'items-start',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'relative mb-3 size-3 rounded-full border-2',
          dot === 'current'
            ? 'border-gray-12 bg-gray-12 ring-4 ring-gray-4'
            : 'border-accent-9 bg-(--admin-surface)',
        )}
      />
      <span className="max-w-full text-lg font-semibold tracking-tight tabular-nums break-words text-gray-12 sm:text-xl">
        {tag}
      </span>
      <span
        className={cn(
          'text-sm font-medium',
          dot === 'target' ? 'text-accent-11' : 'text-gray-12',
        )}
      >
        {role}
      </span>
      {meta && (
        <span
          className={cn(
            'text-xs text-pretty',
            metaTone === 'warning' ? 'text-warning-11' : 'text-gray-11',
          )}
        >
          {meta}
        </span>
      )}
    </li>
  );
}

function CurrentVersion({ report }: { report: UpgradeReport }) {
  const upToDate = upgradesUtils.isUpToDate({ report });
  const Icon = upToDate ? CircleCheck : CircleHelp;
  return (
    <div
      data-testid="upgrades-running-version"
      className="flex items-center gap-3.5"
    >
      <Icon
        aria-hidden
        className={cn(
          'size-6 shrink-0',
          upToDate ? 'text-success-11' : 'text-gray-11',
        )}
      />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-lg font-semibold tracking-tight tabular-nums text-gray-12 sm:text-xl">
          {report.runningTag}
        </span>
        <span data-testid="upgrades-path" className="text-sm text-gray-11">
          {upToDate
            ? t('You run the newest release')
            : t('No newer release in the last copy of the release feed')}
        </span>
      </div>
    </div>
  );
}

function TargetPicker({
  report,
  onTargetChange,
}: {
  report: UpgradeReport;
  onTargetChange: (target: string) => void;
}) {
  if (report.releases.length === 0) {
    return null;
  }
  return (
    <Select value={report.target} onValueChange={onTargetChange}>
      <SelectTrigger
        size="sm"
        className="w-auto gap-1.5 border-transparent px-2 text-gray-11 shadow-none hover:bg-gray-4 hover:text-gray-12"
        aria-label={t('Target version')}
        data-testid="upgrades-target-picker"
      >
        {t('Change target')}
      </SelectTrigger>
      <SelectContent side="bottom" align="end">
        {report.releases.map((release) => (
          <SelectItem key={release.tag} value={release.tag}>
            {release.tag}
            {release.kind === ReleaseKind.RC && (
              <span className="text-gray-11">{t('release candidate')}</span>
            )}
            {release.avoid && (
              <span className="text-warning-11">{t('avoid')}</span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CardFooter({
  report,
  breakingChanges,
  selectedTarget,
}: {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
  selectedTarget: string | undefined;
}) {
  const {
    mutate: refresh,
    isPending,
    data,
    error,
  } = upgradesMutations.useRefreshReport({ target: selectedTarget });
  const installMethod = INSTALL_METHOD_LABEL[report.installMethod];
  const message = refreshMessage({ tooSoon: data?.tooSoon, error });
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t px-4 py-3 sm:px-6">
      <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-11">
        {installMethod && (
          <span
            data-testid="upgrades-install-method"
            className="inline-flex items-center gap-2"
          >
            <Box aria-hidden className="size-3.5" />
            {installMethod()}
          </span>
        )}
        <span className="inline-flex flex-wrap items-center gap-x-1">
          <span data-testid="upgrades-feed-checked">
            {isNil(report.feedFreshness.fetchedAt)
              ? t('Release feed never reached')
              : t('Release feed checked {when}', {
                  when: formatUtils.formatDateToAgo(
                    new Date(report.feedFreshness.fetchedAt),
                  ),
                })}
          </span>
          <Button
            {...adminControl(AdminControl.UPGRADES_REPORT_REFRESH_RUN)}
            data-testid="upgrades-refresh"
            variant="ghost"
            size="xs"
            disabled={isPending}
            onClick={() => refresh({ previous: report })}
          >
            {isPending ? (
              <LoadingSpinner className="size-3.5 stroke-gray-12" />
            ) : (
              <RefreshCw aria-hidden />
            )}
            {t('Refresh')}
          </Button>
          {message && (
            <span
              role="status"
              data-testid="upgrades-refresh-message"
              className="text-xs"
            >
              {message}
            </span>
          )}
        </span>
      </div>
      <CopyForSupportButton report={report} breakingChanges={breakingChanges} />
    </div>
  );
}

function refreshMessage({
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

const INSTALL_METHOD_LABEL: Record<
  UpgradeInstallMethod,
  (() => string) | null
> = {
  [UpgradeInstallMethod.KUBERNETES]: () => t('Kubernetes, detected'),
  [UpgradeInstallMethod.ECS]: () => t('Amazon ECS, detected'),
  [UpgradeInstallMethod.NOMAD]: () => t('Nomad, detected'),
  [UpgradeInstallMethod.COMPOSE]: () => t('Docker Compose, detected'),
  [UpgradeInstallMethod.OTHER]: null,
};

type VersionCardProps = {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
  selectedTarget: string | undefined;
  onTargetChange: (target: string) => void;
};

type PathNodeProps = {
  testId: string;
  tag: string;
  role: string;
  meta: string | undefined;
  metaTone: 'warning' | 'muted';
  dot: 'current' | 'target';
  end?: boolean;
};
