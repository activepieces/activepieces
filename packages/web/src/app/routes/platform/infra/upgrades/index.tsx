import {
  ApEdition,
  ApFlagId,
  BreakingChangeEdition,
  UpgradeReport,
} from '@activepieces/shared';
import { t } from 'i18next';
import { FileText, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';

import {
  AdminPage,
  AdminPageHeader,
  adminPageResources,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { flagsHooks } from '@/hooks/flags-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { formatUtils } from '@/lib/format-utils';

import { BeforeCard, RecheckButton } from './components/before-card';
import { ReleaseNotesSheet } from './components/release-notes-sheet';
import {
  NeedsReviewCard,
  NoNewerPanel,
  NotFoundSection,
} from './components/review-list';
import { VersionCard } from './components/version-card';
import { upgradesQueries } from './lib/upgrades-hooks';
import { FeedProblem, upgradesUtils } from './lib/upgrades-utils';

export default function UpgradesPage() {
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isEnterprise = edition === ApEdition.ENTERPRISE;
  const [target, setTarget] = useState<string | undefined>(undefined);
  const [openItemId, setOpenItemId] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const {
    data: report,
    isPending,
    isError,
    refetch,
  } = upgradesQueries.useReport({ target, enabled: isEnterprise });

  if (!isEnterprise) {
    return <Navigate to="/platform/health" replace />;
  }

  const breakingChanges = report
    ? upgradesUtils.breakingChangesForReview({
        report,
        edition: BreakingChangeEdition.EE,
      })
    : [];
  const sections = report
    ? upgradesUtils.reportSections({ report, breakingChanges })
    : null;

  const selectItem = (itemId: string) => {
    setNotesOpen(false);
    setOpenItemId(itemId);
    requestAnimationFrame(() =>
      document
        .getElementById(upgradesUtils.itemElementId({ itemId }))
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
    );
  };

  return (
    <AdminPage width="content">
      <AdminPageHeader
        title={t('Upgrades')}
        description={t(
          'Your version, the newest release, and what changes for this instance on the way there.',
        )}
        resources={adminPageResources.upgrades}
      >
        {report && (
          <Button
            {...adminControl(AdminControl.UPGRADES_RELEASE_NOTES_OPEN)}
            data-testid="upgrades-release-notes-open"
            variant="outline"
            size="sm"
            disabled={report.target === report.runningTag}
            onClick={() => setNotesOpen(true)}
          >
            <FileText className="size-4" />
            {t('Release notes')}
          </Button>
        )}
      </AdminPageHeader>
      {isError && !report ? (
        <DataFetchErrorState
          entity={t('the upgrade report')}
          onRetry={refetch}
        />
      ) : isPending || !report ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <>
          <FeedBanner report={report} />
          <VersionCard
            report={report}
            breakingChanges={breakingChanges}
            onTargetChange={setTarget}
          />
          {report.target === report.runningTag || !sections ? (
            <NoNewerPanel
              action={
                <RecheckButton report={report} selectedTarget={target} />
              }
            />
          ) : (
            <>
              <BeforeCard
                report={report}
                rows={sections.before}
                selectedTarget={target}
                openRowId={openItemId}
                onOpenRowChange={setOpenItemId}
              />
              <NeedsReviewCard
                breakingChanges={sections.review}
                openItemId={openItemId}
                onOpenItemChange={setOpenItemId}
              />
              <NotFoundSection
                report={report}
                breakingChanges={sections.notFound}
                openItemId={openItemId}
                onOpenItemChange={setOpenItemId}
              />
            </>
          )}
          <ReleaseNotesSheet
            report={report}
            breakingChanges={breakingChanges}
            open={notesOpen}
            onOpenChange={setNotesOpen}
            onSelectItem={selectItem}
          />
        </>
      )}
    </AdminPage>
  );
}

function FeedBanner({ report }: { report: UpgradeReport }) {
  const problem = upgradesUtils.feedProblem({ report });
  if (problem === null) {
    return null;
  }
  const since = report.feedFreshness.fetchedAt
    ? formatUtils.formatDateTime(new Date(report.feedFreshness.fetchedAt))
    : '';
  return (
    <Alert variant="warning" data-testid="upgrades-feed-banner">
      <TriangleAlert />
      <AlertDescription className="text-pretty">
        {feedProblemText({ problem, since })}
      </AlertDescription>
    </Alert>
  );
}

function feedProblemText({
  problem,
  since,
}: {
  problem: FeedProblem;
  since: string;
}): string {
  switch (problem) {
    case FeedProblem.SIGNATURE_INVALID:
      return t(
        'The release feed signature does not verify, so this page shows the last copy that did.',
      );
    case FeedProblem.NEVER_REACHED:
      return t(
        'Release feed never reached; set AP_RELEASE_FEED_URL for an air-gapped instance',
      );
    case FeedProblem.NOT_REACHED_SINCE:
      return t(
        'Release feed not reached since {date}; set AP_RELEASE_FEED_URL for an air-gapped instance',
        { date: since },
      );
    case FeedProblem.UNVERIFIED:
      return t(
        'The release feed has no matching signature, so this page shows the last verified copy, from {date}.',
        { date: since },
      );
  }
}
