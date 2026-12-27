import {
  PROJECT_COLOR_PALETTE,
  ProjectType,
  ProjectWithLimits,
} from '@activepieces/shared';

import { getProjectName } from '@/features/projects';

function color(project: ProjectWithLimits): string {
  if (project.type === ProjectType.PERSONAL) return PERSONAL_COLOR;
  return PROJECT_COLOR_PALETTE[project.icon.color].color;
}

function onColor(project: ProjectWithLimits): string {
  if (project.type === ProjectType.PERSONAL) return PERSONAL_ON_COLOR;
  return PROJECT_COLOR_PALETTE[project.icon.color].textColor;
}

const PERSONAL_COLOR = 'var(--gray-11)';
const PERSONAL_ON_COLOR = 'var(--gray-1)';

export const projectLook = { color, onColor, name: getProjectName };
