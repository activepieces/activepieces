import {
  isNil,
  ReleaseKind,
  UpgradeInstallMethod,
  UpgradeReport,
} from '@activepieces/shared';
import { t } from 'i18next';
import { CircleArrowUp, Package, Route } from 'lucide-react';

import { SettingsPanel, SettingsRow } from '@/app/components/admin';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatUtils } from '@/lib/format-utils';

import { upgradesUtils } from '../lib/upgrades-utils';

export function VersionCard({ report, onTargetChange }: VersionCardProps) {
  const avoid = report.releases.find(
    (release) => release.tag === report.target,
  )?.avoid;
  return (
    <SettingsPanel title={t('Version')} flush>
      <SettingsRow
        data-testid="upgrades-running-version"
        icon={<Package />}
        title={t('You run {tag}', { tag: report.runningTag })}
        description={
          isNil(report.runningImageDigest) ? (
            t('Image digest unknown: this version is not in the release feed')
          ) : (
            <TextWithTooltip tooltipMessage={report.runningImageDigest}>
              <p className="truncate font-mono text-xs">
                {report.runningImageDigest}
              </p>
            </TextWithTooltip>
          )
        }
      >
        <Badge variant="outline">
          {INSTALL_METHOD_LABEL[report.installMethod]()}
        </Badge>
      </SettingsRow>
      <SettingsRow
        data-testid="upgrades-newest-release"
        icon={<CircleArrowUp />}
        title={t('Newest release {tag}', {
          tag: report.latestTag ?? t('Unknown'),
        })}
        description={
          <span className="flex flex-col gap-1">
            {report.hotfixTag && (
              <span>
                {t('Hotfix {tag} is available on your line', {
                  tag: report.hotfixTag,
                })}
              </span>
            )}
            <span>
              {isNil(report.feedFreshness.fetchedAt)
                ? t('Release feed never reached')
                : t('Release feed fetched {when}', {
                    when: formatUtils.formatDateToAgo(
                      new Date(report.feedFreshness.fetchedAt),
                    ),
                  })}
            </span>
          </span>
        }
      />
      <SettingsRow
        data-testid="upgrades-path"
        icon={<Route />}
        title={pathTitle({ report })}
        description={
          avoid && (
            <span className="text-warning-11">
              {t('Avoid this release: {reason}', { reason: avoid.reason })}
            </span>
          )
        }
      >
        {report.releases.length > 0 && (
          <Select value={report.target} onValueChange={onTargetChange}>
            <SelectTrigger
              size="sm"
              className="w-full sm:w-auto"
              aria-label={t('Target version')}
              data-testid="upgrades-target-picker"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="bottom" align="end">
              {report.releases.map((release) => (
                <SelectItem key={release.tag} value={release.tag}>
                  {release.tag}
                  {release.kind === ReleaseKind.RC && (
                    <span className="text-gray-11">
                      {t('release candidate')}
                    </span>
                  )}
                  {release.avoid && (
                    <span className="text-warning-11">{t('avoid')}</span>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </SettingsRow>
    </SettingsPanel>
  );
}

function pathTitle({ report }: { report: UpgradeReport }): string {
  if (report.target === report.runningTag) {
    return upgradesUtils.isUpToDate({ report })
      ? t('You run the newest release')
      : t('No newer release in the last copy of the release feed');
  }
  return t(
    '{count, plural, =0 {One upgrade, straight to {target}} =1 {One upgrade, straight to {target}, # release in between} other {One upgrade, straight to {target}, # releases in between}}',
    {
      count: Math.max(0, upgradesUtils.releasesInRange({ report }).length - 1),
      target: report.target,
    },
  );
}

const INSTALL_METHOD_LABEL: Record<UpgradeInstallMethod, () => string> = {
  [UpgradeInstallMethod.KUBERNETES]: () => t('Kubernetes, detected'),
  [UpgradeInstallMethod.ECS]: () => t('Amazon ECS, detected'),
  [UpgradeInstallMethod.NOMAD]: () => t('Nomad, detected'),
  [UpgradeInstallMethod.COMPOSE]: () => t('Docker Compose, detected'),
  [UpgradeInstallMethod.OTHER]: () => t('Install method not detected'),
};

type VersionCardProps = {
  report: UpgradeReport;
  onTargetChange: (target: string) => void;
};
