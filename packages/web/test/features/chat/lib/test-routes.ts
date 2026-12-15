import { routeLocation } from '@/lib/route-location';

export function trackTestRoutes(): void {
  routeLocation.track({
    routes: TEST_ROUTES,
    subscribe: () => () => undefined,
  });
}

const RUN_FILTERS = ['status', 'flowId', 'createdAfter', 'createdBefore'];

const TEST_ROUTES = [
  {
    path: '/projects/:projectId/runs/:runId',
    handle: { shell: 'builder', page: { name: () => 'Run' } },
  },
  {
    path: '/projects/:projectId/runs',
    handle: {
      shell: 'project',
      page: { name: () => 'Runs', filters: RUN_FILTERS },
    },
  },
  {
    path: '/projects/:projectId/connections',
    handle: {
      shell: 'project',
      page: { name: () => 'Connections', filters: ['status'] },
    },
  },
  { path: '/projects/:projectId/variables', handle: { shell: 'project' } },
  {
    path: '/agents',
    handle: { shell: 'project', page: { name: () => 'Agents' } },
  },
  { path: '/chat', handle: { shell: 'project', chat: 'full' } },
];

export const TEST_IDS = {
  project: 'projectAAAAAAAAAAAAAA',
  otherProject: 'projectBBBBBBBBBBBBBB',
  run: 'runAAAAAAAAAAAAAAAAAA',
  otherRun: 'runBBBBBBBBBBBBBBBBBB',
};
