import { ApId, ApResourceKind } from '@activepieces/core-utils';
import {
  AgentPageContext,
  FlowRunStatus,
  isFailedState,
  PLATFORM_ADMIN_PAGE_KIND,
  ROUTE_PAGE_KIND,
  RoutePageContext,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { create } from 'zustand';

import { routeLocation } from '@/lib/route-location';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { parseHandle } from '@/lib/shell-handle';

import { adminPageUtils } from './admin-pages';
import { pageDismissal } from './page-dismissal';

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
  const subscribe = useCallback(
    (onChange: () => void) => store?.subscribe(onChange) ?? (() => undefined),
    [store],
  );
  const label = useSyncExternalStore(
    subscribe,
    () => store?.getState().flowVersion.displayName ?? null,
  );
  const runFailed = useSyncExternalStore(subscribe, () => hasFailedRun(store));
  const builder = openBuilder(store);
  const page = resolve({
    pathname,
    search,
    builder: builder && { ...builder, label, runFailed },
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

function hasFailedRun(store: OpenBuilderStore | null): boolean {
  const run = store?.getState().run;
  return !!run && isFailedState(run.status);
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
  return resolveRoute({ pathname, search, builder });
}

function resolveRoute({
  pathname,
  search = '',
  builder,
}: ResolveParams): ResolvedPage | null {
  const matched = routeLocation.match(pathname);
  const handle = parseHandle(matched?.handle);
  const chatCanSee =
    !!matched &&
    !!handle &&
    handle.chat !== 'full' &&
    handle.shell !== 'platform';
  if (!chatCanSee) {
    return null;
  }
  const params = idParams(matched.params);
  const filters = readFilters({ search, keys: handle.page?.filters ?? [] });
  const parsed = RoutePageContext.safeParse({
    kind: ROUTE_PAGE_KIND,
    route: matched.route,
    ...(params ? { params } : {}),
    ...(filters ? { filters } : {}),
    ...(builder?.stepName
      ? { stepName: builder.stepName.slice(0, MAX_STEP_NAME_LENGTH) }
      : {}),
  });
  if (!parsed.success) {
    return null;
  }
  const name = handle.page?.name() ?? t('This page');
  return {
    chip: {
      key: pathname,
      ...(builder?.label ? { section: name, name: builder.label } : { name }),
      suggestions: handle.page?.suggestions?.({
        runFailed: builder?.runFailed ?? false,
      }) ?? [t('What can I do on this page?')],
    },
    context: parsed.data,
  };
}

function idParams(
  params: Record<string, string | undefined>,
): Record<string, string> | undefined {
  const ids = Object.entries(params).filter(
    (entry): entry is [string, string] => ApId.safeParse(entry[1]).success,
  );
  return ids.length > 0 ? Object.fromEntries(ids) : undefined;
}

function readFilters({
  search,
  keys,
}: {
  search: string;
  keys: string[];
}): Record<string, string[]> | undefined {
  const query = new URLSearchParams(search);
  const filters = keys.flatMap((key) => {
    const values = query
      .getAll(key)
      .filter((value) => value.length <= MAX_FILTER_LENGTH)
      .slice(0, MAX_FILTER_VALUES);
    return values.length > 0 ? [[key, values] as const] : [];
  });
  return filters.length > 0 ? Object.fromEntries(filters) : undefined;
}

function inProject(route: string): string {
  return `/projects/:projectId${route}`;
}

const MAX_LABEL_LENGTH = 200;
const MAX_STEP_NAME_LENGTH = 128;
const MAX_FILTER_LENGTH = 200;
const MAX_FILTER_VALUES = 10;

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
  suggestions?: string[];
};

type OpenBuilder = {
  flowId: string;
  label: string | null;
  stepName: string | null;
  runFailed?: boolean;
};

type OpenBuilderState = {
  flow: { id: string };
  flowVersion: { displayName: string };
  selectedStep: string | null;
  run?: { status: FlowRunStatus } | null;
};

type OpenBuilderStore = {
  getState: () => OpenBuilderState;
  subscribe: (onChange: () => void) => () => void;
};
