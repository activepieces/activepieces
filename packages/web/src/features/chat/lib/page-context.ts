import { ApResourceKind } from '@activepieces/core-utils';
import {
  AgentPageContext,
  PLATFORM_ADMIN_PAGE_KIND,
  ProjectPage,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { create } from 'zustand';

import { routeLocation } from '@/lib/route-location';
import { routesThatRequireProjectId } from '@/lib/route-utils';

import { adminPageUtils } from './admin-pages';
import { pageDismissal } from './page-dismissal';
import { projectPageUtils } from './project-pages';

export function useOpenBuilder(store: OpenBuilderStore): void {
  useEffect(() => {
    useOpenBuilderStore.setState({ store });
    return () => {
      if (useOpenBuilderStore.getState().store === store) {
        useOpenBuilderStore.setState({ store: null });
      }
    };
  }, [store]);
}

export function usePageChip(): PageChip | null {
  const { pathname, search } = useLocation();
  const store = useOpenBuilderStore((state) => state.store);
  const page = resolve({
    pathname,
    search,
    builder: openBuilder(store),
  });
  const dismissed = pageDismissal.useIsDismissed(page?.chip.key);
  return page && !dismissed ? page.chip : null;
}

function current(): AgentPageContext | null {
  const { store } = useOpenBuilderStore.getState();
  const page = resolve({
    pathname: routeLocation.pathname(),
    search: routeLocation.search(),
    builder: openBuilder(store),
  });
  if (!page || pageDismissal.isDismissed(page.chip.key)) {
    return null;
  }
  return page.context;
}

function openBuilder(store: OpenBuilderStore | null): OpenBuilder | null {
  if (!store) {
    return null;
  }
  const state = store.getState();
  return {
    flowId: state.flow.id,
    label: state.flowVersion.displayName,
    stepName: state.selectedStep,
  };
}

function fromPath(params: ResolveParams): AgentPageContext | null {
  return resolve(params)?.context ?? null;
}

function resolve({
  pathname,
  search = '',
  builder,
}: ResolveParams): ResolvedPage | null {
  const flow = matchPath(
    { path: inProject(routesThatRequireProjectId.singleFlow), end: false },
    pathname,
  );
  if (flow?.params.projectId && flow.params.flowId) {
    const openFlow = builder?.flowId === flow.params.flowId ? builder : null;
    return {
      chip: {
        key: `${ApResourceKind.FLOW}:${flow.params.flowId}`,
        ...(openFlow?.label
          ? { section: t('Flow'), name: openFlow.label }
          : { name: t('Flow') }),
      },
      context: {
        kind: ApResourceKind.FLOW,
        id: flow.params.flowId,
        projectId: flow.params.projectId,
        ...(openFlow?.label
          ? { label: openFlow.label.slice(0, MAX_LABEL_LENGTH) }
          : {}),
        ...(openFlow?.stepName
          ? { stepName: openFlow.stepName.slice(0, MAX_STEP_NAME_LENGTH) }
          : {}),
      },
    };
  }
  const table = matchPath(
    { path: inProject(routesThatRequireProjectId.singleTable), end: false },
    pathname,
  );
  if (table?.params.projectId && table.params.tableId) {
    return {
      chip: {
        key: `${ApResourceKind.TABLE}:${table.params.tableId}`,
        name: t('Table'),
      },
      context: {
        kind: ApResourceKind.TABLE,
        id: table.params.tableId,
        projectId: table.params.projectId,
      },
    };
  }
  const projectPage = projectPageUtils.match({ pathname, search });
  if (projectPage) {
    const { context, name } = projectPage;
    const openRun = context.page === ProjectPage.RUN ? builder : null;
    return {
      chip: {
        key: [context.page, context.projectId, context.id]
          .filter(Boolean)
          .join(':'),
        ...(openRun?.label ? { section: name, name: openRun.label } : { name }),
      },
      context: {
        ...context,
        ...(openRun?.stepName
          ? { stepName: openRun.stepName.slice(0, MAX_STEP_NAME_LENGTH) }
          : {}),
      },
    };
  }
  const adminPage = adminPageUtils.match(pathname);
  if (adminPage?.readable) {
    return {
      chip: {
        key: adminPage.key,
        section: t('Platform Admin'),
        name: adminPage.name,
        admin: true,
      },
      context: {
        kind: PLATFORM_ADMIN_PAGE_KIND,
        ...(adminPage.doc ? { doc: adminPage.doc } : {}),
      },
    };
  }
  return null;
}

const inProject = projectPageUtils.inProject;

const MAX_LABEL_LENGTH = 200;
const MAX_STEP_NAME_LENGTH = 128;

export const pageContextUtils = { current, fromPath };

const useOpenBuilderStore = create<{ store: OpenBuilderStore | null }>(() => ({
  store: null,
}));

type ResolveParams = {
  pathname: string;
  search?: string;
  builder: OpenBuilder | null;
};

type ResolvedPage = {
  chip: PageChip;
  context: AgentPageContext;
};

export type PageChip = {
  key: string;
  name: string;
  section?: string;
  admin?: true;
};

type OpenBuilder = {
  flowId: string;
  label: string | null;
  stepName: string | null;
};

type OpenBuilderState = {
  flow: { id: string };
  flowVersion: { displayName: string };
  selectedStep: string | null;
};

type OpenBuilderStore = { getState: () => OpenBuilderState };
