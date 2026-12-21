import { t } from 'i18next';

import { SearchableSelect } from './searchable-select';

export function ProjectFilter({
  projects,
  value,
  onChange,
  testId,
}: {
  projects: ProjectFilterOption[];
  value: string;
  onChange: (value: string) => void;
  testId?: string;
}) {
  if (projects.length < 2) return null;
  return (
    <div data-testid={testId}>
      <SearchableSelect
        value={value}
        onChange={(next) => onChange(next ?? ALL_PROJECTS)}
        options={[
          { value: ALL_PROJECTS, label: t('All projects') },
          ...projects.map((project) => ({
            value: project.id,
            label: project.name,
          })),
        ]}
        placeholder={t('Search projects')}
        variant="outline"
        triggerClassName="h-8 w-[170px] rounded-md text-sm font-normal"
      />
    </div>
  );
}

export const ALL_PROJECTS = 'all';

export type ProjectFilterOption = { id: string; name: string };
