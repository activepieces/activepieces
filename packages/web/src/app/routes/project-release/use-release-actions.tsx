import { isNil } from '@activepieces/core-utils';
import { DiffReleaseRequest, ProjectReleaseType } from '@activepieces/shared';
import { useState } from 'react';

import { ConnectGitDialog, gitSyncHooks } from '@/features/project-releases';
import { platformHooks } from '@/hooks/platform-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { ReleaseReviewDialog } from './release-review-dialog';
import { ProjectSelectionDialog } from './selection-release-dialog/project-dialog';

export function useReleaseActions({ onApplied }: { onApplied: () => void }) {
  const projectId = authenticationSession.getProjectId()!;
  const { platform } = platformHooks.useCurrentPlatform();
  const { gitSync } = gitSyncHooks.useGitSync(
    projectId,
    platform.plan.environmentsEnabled,
  );
  const [review, setReview] = useState<ReviewState | null>(null);
  const [connectGitOpen, setConnectGitOpen] = useState(false);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);

  const startFromGit = () => {
    if (isNil(gitSync)) {
      setConnectGitOpen(true);
      return;
    }
    setReview({ request: { projectId, type: ProjectReleaseType.GIT } });
  };

  const startFromProject = () => setProjectPickerOpen(true);

  const startRollback = (release: { id: string; name: string }) =>
    setReview({
      request: {
        projectId,
        type: ProjectReleaseType.ROLLBACK,
        projectReleaseId: release.id,
      },
      defaultName: release.name,
    });

  const dialogs = (
    <>
      {connectGitOpen && (
        <ConnectGitDialog
          open={connectGitOpen}
          setOpen={setConnectGitOpen}
          showButton={false}
        />
      )}
      <ProjectSelectionDialog
        projectId={projectId}
        open={projectPickerOpen}
        setOpen={setProjectPickerOpen}
        onSelect={(project) =>
          setReview({
            request: {
              projectId,
              type: ProjectReleaseType.PROJECT,
              targetProjectId: project.id,
            },
            sourceName: project.displayName,
          })
        }
      />
      <ReleaseReviewDialog
        request={review?.request ?? null}
        sourceName={review?.sourceName}
        defaultName={review?.defaultName}
        onOpenChange={(open) => {
          if (!open) {
            setReview(null);
          }
        }}
        onApplied={onApplied}
      />
    </>
  );

  return { startFromGit, startFromProject, startRollback, dialogs };
}

type ReviewState = {
  request: DiffReleaseRequest;
  sourceName?: string;
  defaultName?: string;
};
