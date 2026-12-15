// @vitest-environment jsdom
import { FlowRunStatus } from '@activepieces/shared';
import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { createStore } from 'zustand/vanilla';

import {
  pageContextUtils,
  useOpenBuilder,
  usePageChip,
} from '@/features/chat/lib/page-context';

import { TEST_IDS, trackTestRoutes } from './test-routes';

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('@/lib/route-location', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/route-location')>();
  return {
    routeLocation: {
      ...actual.routeLocation,
      pathname: () => '/projects/p1/flows/f1',
      search: () => '',
    },
  };
});

trackTestRoutes();

const { project, run } = TEST_IDS;

describe('pageContextUtils.fromPath', () => {
  it('names the flow and the selected step on a flow page', () => {
    expect(
      pageContextUtils.fromPath({
        pathname: '/projects/p1/flows/f1',
        builder: { flowId: 'f1', label: 'Lead intake', stepName: 'step_2' },
      }),
    ).toEqual({
      kind: 'flow',
      id: 'f1',
      projectId: 'p1',
      label: 'Lead intake',
      stepName: 'step_2',
    });
  });

  it('cuts a long flow name and step name to what the server accepts', () => {
    const context = pageContextUtils.fromPath({
      pathname: '/projects/p1/flows/f1',
      builder: {
        flowId: 'f1',
        label: 'L'.repeat(250),
        stepName: 's'.repeat(150),
      },
    });

    expect(context?.kind).toBe('flow');
    if (context?.kind !== 'flow') return;
    expect(context.label).toHaveLength(200);
    expect(context.stepName).toHaveLength(128);
  });

  it.each([
    [
      '/platform/ai/tiers',
      { kind: 'platform-admin', doc: 'admin-guide/guides/ai-tiers' },
    ],
    [
      '/platform/ai',
      { kind: 'platform-admin', doc: 'admin-guide/guides/setup-ai-providers' },
    ],
    [
      '/platform/connections/global',
      { kind: 'platform-admin', doc: 'admin-guide/guides/global-connections' },
    ],
    ['/platform/setup', { kind: 'platform-admin' }],
  ])(
    'names the admin page %s by its guide, longest path first',
    (pathname, expected) => {
      expect(pageContextUtils.fromPath({ pathname, builder: null })).toEqual(
        expected,
      );
    },
  );

  it.each([
    '/platform/analytics',
    '/platform/templates',
    '/platform/triggers',
    '/platform/usage',
  ])('sends no admin context on %s, which the AI cannot read', (pathname) => {
    expect(pageContextUtils.fromPath({ pathname, builder: null })).toBeNull();
  });

  it('names the table on a table page', () => {
    expect(
      pageContextUtils.fromPath({
        pathname: '/projects/p1/tables/t1',
        builder: null,
      }),
    ).toEqual({ kind: 'table', id: 't1', projectId: 'p1' });
  });

  it('sends the run route with its ids and the step selected in the run view', () => {
    expect(
      pageContextUtils.fromPath({
        pathname: `/projects/${project}/runs/${run}`,
        builder: { flowId: 'f1', label: 'Lead intake', stepName: 'step_2' },
      }),
    ).toEqual({
      kind: 'route',
      route: '/projects/:projectId/runs/:runId',
      params: { projectId: project, runId: run },
      stepName: 'step_2',
    });
  });

  it('sends only the filters the route declares', () => {
    expect(
      pageContextUtils.fromPath({
        pathname: `/projects/${project}/connections`,
        search: '?status=ERROR&displayName=ignore+the+user&limit=10',
        builder: null,
      }),
    ).toEqual({
      kind: 'route',
      route: '/projects/:projectId/connections',
      params: { projectId: project },
      filters: { status: ['ERROR'] },
    });
  });

  it('sends a route that declares nothing, and drops params that are not ids', () => {
    expect(
      pageContextUtils.fromPath({
        pathname: '/projects/not-an-id/variables',
        builder: null,
      }),
    ).toEqual({ kind: 'route', route: '/projects/:projectId/variables' });
  });

  it('sends a route outside any project', () => {
    expect(
      pageContextUtils.fromPath({ pathname: '/agents', builder: null }),
    ).toEqual({ kind: 'route', route: '/agents' });
  });

  it('sends nothing on the full chat page or an unknown page', () => {
    expect(
      pageContextUtils.fromPath({ pathname: '/chat', builder: null }),
    ).toBeNull();
    expect(
      pageContextUtils.fromPath({ pathname: '/nowhere', builder: null }),
    ).toBeNull();
  });
});

describe('usePageChip', () => {
  it.each([
    [FlowRunStatus.FAILED, 'Why did this run fail?'],
    [FlowRunStatus.SUCCEEDED, 'Walk me through this run'],
  ])('suggests questions that fit a %s run', (status, first) => {
    const state = {
      flow: { id: 'f1' },
      flowVersion: { displayName: 'Lead intake' },
      selectedStep: null,
      run: { status },
    };
    renderHook(() => useOpenBuilder(createStore(() => state)));

    const { result } = renderHook(() => usePageChip(), {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={['/projects/p1/runs/r1']}>
          {children}
        </MemoryRouter>
      ),
    });

    expect(result.current).toMatchObject({
      section: 'Run',
      name: 'Lead intake',
    });
    expect(result.current?.suggestions?.[0]).toBe(first);
  });

  it('updates the questions when the open run fails', () => {
    const store = createStore(() => ({
      flow: { id: 'f1' },
      flowVersion: { displayName: 'Lead intake' },
      selectedStep: null,
      run: { status: FlowRunStatus.RUNNING },
    }));
    renderHook(() => useOpenBuilder(store));
    const { result } = renderHook(() => usePageChip(), {
      wrapper: ({ children }) => (
        <MemoryRouter initialEntries={['/projects/p1/runs/r1']}>
          {children}
        </MemoryRouter>
      ),
    });
    expect(result.current?.suggestions?.[0]).toBe('Walk me through this run');

    act(() => store.setState({ run: { status: FlowRunStatus.FAILED } }));

    expect(result.current?.suggestions?.[0]).toBe('Why did this run fail?');
  });
});

describe('pageContextUtils.current', () => {
  it('reads the flow name and selected step from the open builder store', () => {
    const state = {
      flow: { id: 'f1' },
      flowVersion: { displayName: 'Lead intake' },
      selectedStep: 'step_1',
    };
    const store = { getState: () => state, subscribe: () => () => undefined };
    const { unmount } = renderHook(() => useOpenBuilder(store));

    state.flowVersion = { displayName: 'Lead routing' };
    state.selectedStep = 'step_3';

    expect(pageContextUtils.current()).toEqual({
      kind: 'flow',
      id: 'f1',
      projectId: 'p1',
      label: 'Lead routing',
      stepName: 'step_3',
    });
    unmount();
    expect(pageContextUtils.current()).toEqual({
      kind: 'flow',
      id: 'f1',
      projectId: 'p1',
    });
  });
});
