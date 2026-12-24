import { e2eApi, E2eSession } from './api';
import { test as base } from './index';

export const test = base.extend<{ allItems: AllItems }>({
  allItems: async ({ request, session, cleanup }, use) => {
    await use({
      seedTable: async ({ name, session: projectSession }) => {
        const target = projectSession ?? session;
        const table = await e2eApi.callApi<{ id: string }>({
          request,
          session: target,
          method: 'POST',
          path: '/api/v1/tables',
          data: { projectId: target.projectId, name },
        });
        cleanup.track({ resource: 'tables', id: table.id });
        return { id: table.id, name };
      },
      listAcrossProjects: async ({ resource, name, session: caller }) => {
        const page = await e2eApi.callApi<{ data: ListedItem[] }>({
          request,
          session: caller ?? session,
          method: 'GET',
          path: `/api/v1/${resource}`,
          params: { name, limit: '1000' },
        });
        return page.data;
      },
      projectDisplayName: async ({ projectId }) => {
        const project = await e2eApi.callApi<{ displayName: string }>({
          request,
          session,
          method: 'GET',
          path: `/api/v1/projects/${projectId}`,
        });
        return project.displayName;
      },
    });
  },
});

type ListedItem = { id: string; projectId: string };

type AllItems = {
  seedTable: (params: { name: string; session?: E2eSession }) => Promise<{ id: string; name: string }>;
  listAcrossProjects: (params: { resource: 'flows' | 'tables'; name: string; session?: E2eSession }) => Promise<ListedItem[]>;
  projectDisplayName: (params: { projectId: string }) => Promise<string>;
};
