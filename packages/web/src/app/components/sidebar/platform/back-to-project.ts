import { t } from 'i18next';

import { projectCollectionUtils } from '@/features/projects';

export function useBackToProjectLabel(): string {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  return project
    ? t('Back to {project}', { project: project.displayName })
    : t('Back to app');
}
