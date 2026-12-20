import {
  MarkdownVariant,
  UpgradeReport,
  UpgradeReportItem,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ExternalLink } from 'lucide-react';

import { adminLayout } from '@/app/components/admin';
import { ApMarkdown } from '@/components/custom/markdown';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { upgradesUtils } from '../lib/upgrades-utils';

export function ReleaseNotesSheet({
  report,
  breakingChanges,
  open,
  onOpenChange,
  onSelectItem,
}: ReleaseNotesSheetProps) {
  const releases = upgradesUtils.releasesInRange({ report });
  const reviewIds = new Set(
    breakingChanges.map((breakingChange) => breakingChange.itemId),
  );
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        data-testid="upgrades-release-notes"
        className={cn(adminLayout.sheet.md, 'flex flex-col gap-0 p-0')}
      >
        <SheetHeader className="shrink-0 border-b px-6 py-4">
          <SheetTitle className="text-base">{t('Release notes')}</SheetTitle>
          <SheetDescription>
            {t(
              '{running} to {target}: {count, plural, =1 {# release} other {# releases}}',
              {
                running: report.runningTag,
                target: report.target,
                count: releases.length,
              },
            )}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col divide-y overflow-y-auto">
          {releases.map((release) => (
            <section
              key={release.tag}
              data-testid="upgrades-release-section"
              className="flex flex-col gap-3 px-6 py-5"
            >
              <h3 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold text-gray-12">
                {release.tag}
                <span className="text-xs font-normal text-gray-11">
                  {formatUtils.formatDateOnly(new Date(release.releasedAt))}
                </span>
              </h3>
              {release.releaseNotes ? (
                <div className="min-w-0 overflow-x-auto">
                  <ApMarkdown
                    markdown={release.releaseNotes}
                    variant={MarkdownVariant.BORDERLESS}
                    literal
                  />
                </div>
              ) : (
                <p className="text-sm text-gray-11">
                  {t('No written notes.')}{' '}
                  <a
                    {...adminControl(AdminControl.UPGRADES_GITHUB_RELEASE_LINK)}
                    href={upgradesUtils.githubReleaseUrl({ tag: release.tag })}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-gray-12 underline underline-offset-4"
                  >
                    {t('See every change in the GitHub Release')}
                    <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                </p>
              )}
              {release.breakingChanges.length > 0 && (
                <div className="flex flex-col gap-1">
                  <p className="text-xs font-semibold text-gray-11">
                    {t('Breaking changes')}
                  </p>
                  <ul className="flex flex-col gap-1">
                    {release.breakingChanges.map((breakingChange) => (
                      <li key={breakingChange.id} className="text-sm">
                        {reviewIds.has(breakingChange.id) ? (
                          <button
                            type="button"
                            className="text-left text-gray-12 underline underline-offset-4"
                            onClick={() => onSelectItem(breakingChange.id)}
                          >
                            {breakingChange.title}
                          </button>
                        ) : (
                          <span className="text-gray-11">
                            {t('{title} (does not apply to this instance)', {
                              title: breakingChange.title,
                            })}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

type ReleaseNotesSheetProps = {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectItem: (itemId: string) => void;
};
