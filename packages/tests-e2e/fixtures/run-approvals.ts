import { APIRequestContext, expect } from '@playwright/test';
import { e2eApi, E2eSession } from './api';
import { test as base } from './core-steps';

export const test = base.extend<{ runApprovals: RunApprovals }>({
  runApprovals: async ({ request, session }, use) => {
    await use({
      startPausedRun: async ({ flowId, webhookUrl }) => {
        const started = await request.get(webhookUrl);
        expect(started.ok(), `The webhook call failed with ${started.status()}`).toBe(true);
        await expect.poll(async () => (await listRuns({ request, session, flowId })).map((run) => run.status), { timeout: 90000 }).toEqual(['PAUSED']);
        const [paused] = await listRuns({ request, session, flowId });
        const run = await e2eApi.callApi<PausedRun>({ request, session, method: 'GET', path: `/api/v1/flow-runs/${paused.id}` });
        return { approvalLink: run.steps.step_1.output.approvalLink };
      },
    });
  },
});

async function listRuns({ request, session, flowId }: { request: APIRequestContext; session: E2eSession; flowId: string }) {
  const page = await e2eApi.callApi<{ data: { id: string; status: string }[] }>({
    request,
    session,
    method: 'GET',
    path: '/api/v1/flow-runs',
    params: { projectId: session.projectId, flowId, limit: '10' },
  });
  return page.data;
}

export { expect } from '@playwright/test';

type PausedRun = { steps: { step_1: { output: { approvalLink: string } } } };
type RunApprovals = {
  startPausedRun: (params: { flowId: string; webhookUrl: string }) => Promise<{ approvalLink: string }>;
};
