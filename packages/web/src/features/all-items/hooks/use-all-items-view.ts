import { ProjectWithLimits } from '@activepieces/shared';
import { useDeferredValue, useMemo, useState } from 'react';

import { ALL_PROJECTS } from '@/components/custom/project-filter';

import { AllItemsView } from '../components/all-items-toolbar';
import { AllItemsSort } from '../lib/all-items-entries';
import { projectLook } from '../lib/project-look';

export function useAllItemsView<Item>({
  items,
  projects,
  nameOf,
  projectIdOf,
}: {
  items: Item[];
  projects: ProjectWithLimits[];
  nameOf: (item: Item) => string;
  projectIdOf: (item: Item) => string;
}) {
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState(ALL_PROJECTS);
  const [sort, setSort] = useState<AllItemsSort>('updated');
  const [view, setView] = useState<AllItemsView>('table');
  const renderedView = useDeferredValue(view);
  const matching = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter(
      (item) =>
        nameOf(item).toLowerCase().includes(term) &&
        (projectId === ALL_PROJECTS || projectId === projectIdOf(item)),
    );
  }, [items, search, projectId, nameOf, projectIdOf]);
  const projectOptions = useMemo(
    () =>
      projects.map((project) => ({
        id: project.id,
        name: projectLook.name(project),
      })),
    [projects],
  );
  return {
    search,
    setSearch,
    projectId,
    setProjectId,
    sort,
    setSort,
    view,
    setView,
    renderedView,
    isSwitchingView: renderedView !== view,
    matching,
    projectOptions,
    listKey: [search, projectId, sort].join('|'),
  };
}
