import { ProjectRelease, ProjectReleaseType } from '@activepieces/shared';
import { t } from 'i18next';
import { FolderOpenDot, GitBranch, RotateCcw } from 'lucide-react';

export function ReleaseSource({ type }: { type: ProjectReleaseType }) {
  const { Icon, label } = sourceLook(type);
  return (
    <span className="flex min-w-0 items-center gap-2 text-gray-12">
      <Icon className="size-4 shrink-0 text-gray-11" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function sourceLook(type: ProjectReleaseType) {
  switch (type) {
    case ProjectReleaseType.GIT:
      return { Icon: GitBranch, label: t('Git') };
    case ProjectReleaseType.PROJECT:
      return { Icon: FolderOpenDot, label: t('Another project') };
    case ProjectReleaseType.ROLLBACK:
      return { Icon: RotateCcw, label: t('Rollback') };
  }
}

function authorName(release: ProjectRelease): string {
  const user = release.importedByUser;
  if (!user) {
    return t('Unknown member');
  }
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ');
  return fullName || user.email;
}

function sourceLabel(type: ProjectReleaseType): string {
  return sourceLook(type).label;
}

export const releaseUtils = { authorName, sourceLabel };
