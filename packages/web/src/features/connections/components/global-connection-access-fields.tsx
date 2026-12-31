import { ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import { ReactNode, useState } from 'react';

import { MultiSelectPieceProperty } from '@/components/custom/multi-select-piece-property';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { getProjectName, projectCollectionUtils } from '@/features/projects';

export function GlobalConnectionAccessFields({
  projectIds,
  preSelectForNewProjects,
  onChange,
  disabled = false,
  placeholder,
  error,
  hint,
}: GlobalConnectionAccessFieldsProps) {
  const { data: projects } = projectCollectionUtils.useAll();
  const allProjectIds = teamProjectIds(projects ?? []);
  const [scope, setScope] = useState<AccessScope>(
    isSharedWithAllProjects({
      projectIds,
      preSelectForNewProjects,
      allProjectIds,
    })
      ? 'all'
      : 'some',
  );

  return (
    <div className="flex flex-col gap-3">
      <RadioGroup
        className="flex items-center gap-6"
        value={scope}
        disabled={disabled}
        onValueChange={(value) => {
          if (value === 'all') {
            setScope('all');
            onChange({
              projectIds: allProjectIds,
              preSelectForNewProjects: true,
            });
            return;
          }
          if (value === 'some') {
            setScope('some');
            onChange({ projectIds, preSelectForNewProjects: false });
          }
        }}
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem id="connection-access-all" value="all" />
          <Label htmlFor="connection-access-all" className="font-normal">
            {t('All projects')}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem id="connection-access-some" value="some" />
          <Label htmlFor="connection-access-some" className="font-normal">
            {t('Some projects')}
          </Label>
        </div>
      </RadioGroup>
      {scope === 'some' && (
        <>
          <div data-testid="project-selector">
            <MultiSelectPieceProperty
              placeholder={placeholder}
              options={(projects ?? []).map((project) => ({
                value: project.id,
                label: getProjectName(project),
              }))}
              loading={!projects}
              disabled={disabled}
              onChange={(value) =>
                onChange({
                  projectIds: (value ?? []).filter(
                    (id): id is string => typeof id === 'string',
                  ),
                  preSelectForNewProjects,
                })
              }
              initialValues={projectIds}
              showDeselect={!disabled && projectIds.length > 0}
            />
          </div>
          {error}
          {hint}
          <div className="flex items-center gap-2">
            <Checkbox
              id="connection-access-new-projects"
              checked={preSelectForNewProjects}
              disabled={disabled}
              onCheckedChange={(checked) =>
                onChange({
                  projectIds,
                  preSelectForNewProjects: checked === true,
                })
              }
            />
            <Label
              htmlFor="connection-access-new-projects"
              className="font-normal"
            >
              {t('Include by default in new projects')}
            </Label>
          </div>
        </>
      )}
      {scope === 'all' && error}
    </div>
  );
}

function isSharedWithAllProjects({
  projectIds,
  preSelectForNewProjects,
  allProjectIds,
}: {
  projectIds: string[];
  preSelectForNewProjects: boolean;
  allProjectIds: string[];
}) {
  return (
    preSelectForNewProjects &&
    allProjectIds.length > 0 &&
    allProjectIds.every((id) => projectIds.includes(id))
  );
}

function teamProjectIds(projects: { id: string; type: ProjectType }[]) {
  return projects
    .filter((project) => project.type === ProjectType.TEAM)
    .map((project) => project.id);
}

export const globalConnectionAccessUtils = {
  isSharedWithAllProjects,
  teamProjectIds,
};

type AccessScope = 'all' | 'some';

type GlobalConnectionAccessFieldsProps = {
  projectIds: string[];
  preSelectForNewProjects: boolean;
  onChange: (value: {
    projectIds: string[];
    preSelectForNewProjects: boolean;
  }) => void;
  disabled?: boolean;
  placeholder: string;
  error?: ReactNode;
  hint?: ReactNode;
};
