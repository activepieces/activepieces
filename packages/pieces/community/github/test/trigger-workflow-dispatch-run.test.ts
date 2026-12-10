import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  AppConnectionType,
  createMockActionContext,
  InputPropertyMap,
} from '@activepieces/pieces-framework';
import { githubTriggerWorkflowDispatchAction } from '../src/lib/actions/trigger-workflow-dispatch';
import { GithubAuthValue } from '../src/lib/common/auth-helpers';

const auth: GithubAuthValue = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'ghp_test',
};

const dispatchBody = {
  workflow_run_id: 42,
  run_url: 'https://api.github.com/repos/o/r/actions/runs/42',
  html_url: 'https://github.com/o/r/actions/runs/42',
};

const dispatchedRun = {
  id: 42,
  url: dispatchBody.run_url,
  html_url: dispatchBody.html_url,
};

function stubGithub({
  runGet,
  dispatchHasBody = true,
}: {
  runGet: number | Record<string, unknown>;
  dispatchHasBody?: boolean;
}) {
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push(`${method} ${new URL(url).pathname}`);
      if (method === 'POST') {
        return dispatchHasBody
          ? json({ status: 200, body: dispatchBody })
          : new Response(null, { status: 204 });
      }
      return typeof runGet === 'number'
        ? json({ status: runGet, body: { message: 'Not Found' } })
        : json({ status: 200, body: runGet });
    })
  );
  return calls;
}

function json({ status, body }: { status: number; body: unknown }) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function buildContext({
  waitForCompletion,
  resume,
  storedState,
}: {
  waitForCompletion: boolean;
  resume?: boolean;
  storedState?: { runId: number; deadline: number };
}) {
  const propsValue = {
    workflowDispatchNote: undefined,
    repository: { owner: 'o', repo: 'r' },
    workflow: { id: 7, path: '.github/workflows/ci.yml' },
    ref: 'main',
    inputs: {},
    waitForCompletion,
    waitSettings: {},
  };
  const waitpoints: string[] = [];
  const stored: Record<string, unknown> = {};
  const base = createMockActionContext<InputPropertyMap>({
    propsValue,
    resumePayload: resume
      ? { body: {}, headers: {}, queryParams: {} }
      : undefined,
    onWaitForWaitpoint: (id) => waitpoints.push(id),
  });
  const context = {
    ...base,
    auth,
    propsValue,
    store: {
      ...base.store,
      put: async <T>(key: string, value: T) => {
        stored[key] = value;
        return value;
      },
      get: vi.fn().mockResolvedValue(storedState ?? null),
    },
  };
  return { context, waitpoints, stored };
}

describe('githubTriggerWorkflowDispatchAction after an accepted dispatch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('returns the run when it is readable', async () => {
    const calls = stubGithub({ runGet: { id: 42, status: 'queued' } });
    const { context } = buildContext({ waitForCompletion: false });

    await expect(
      githubTriggerWorkflowDispatchAction.run(context)
    ).resolves.toEqual({ id: 42, status: 'queued' });
    expect(calls).toEqual([
      'POST /repos/o/r/actions/workflows/7/dispatches',
      'GET /repos/o/r/actions/runs/42',
    ]);
  });

  test.each([404, 500])(
    'returns the dispatched run when reading the run answers %i',
    async (status) => {
      stubGithub({ runGet: status });
      const { context } = buildContext({ waitForCompletion: false });

      await expect(
        githubTriggerWorkflowDispatchAction.run(context)
      ).resolves.toEqual(dispatchedRun);
    }
  );

  test('waiting starts from the dispatched run id when the run is not readable yet', async () => {
    stubGithub({ runGet: 404 });
    const { context, waitpoints, stored } = buildContext({
      waitForCompletion: true,
    });

    await expect(
      githubTriggerWorkflowDispatchAction.run(context)
    ).resolves.toEqual(dispatchedRun);
    expect(Object.values(stored)).toEqual([
      expect.objectContaining({ runId: 42 }),
    ]);
    expect(waitpoints).toHaveLength(1);
  });

  test('resume keeps polling when the run is not visible yet', async () => {
    stubGithub({ runGet: 404 });
    const { context, waitpoints } = buildContext({
      waitForCompletion: true,
      resume: true,
      storedState: { runId: 42, deadline: Date.now() + 60_000 },
    });

    await expect(
      githubTriggerWorkflowDispatchAction.run(context)
    ).resolves.toEqual({ id: 42 });
    expect(waitpoints).toHaveLength(1);
  });

  test('resume times out when the run is still not visible at the deadline', async () => {
    stubGithub({ runGet: 404 });
    const { context } = buildContext({
      waitForCompletion: true,
      resume: true,
      storedState: { runId: 42, deadline: Date.now() - 1 },
    });

    await expect(
      githubTriggerWorkflowDispatchAction.run(context)
    ).rejects.toThrow('Timed out waiting for workflow run 42');
  });

  test('resume still fails on errors other than not found', async () => {
    stubGithub({ runGet: 401 });
    const { context } = buildContext({
      waitForCompletion: true,
      resume: true,
      storedState: { runId: 42, deadline: Date.now() + 60_000 },
    });

    await expect(
      githubTriggerWorkflowDispatchAction.run(context)
    ).rejects.toThrow('401');
  });

  test('waiting fails clearly when GitHub returns no run id', async () => {
    const calls = stubGithub({ runGet: 404, dispatchHasBody: false });
    const { context, waitpoints } = buildContext({ waitForCompletion: true });

    await expect(
      githubTriggerWorkflowDispatchAction.run(context)
    ).rejects.toThrow('did not return its run ID');
    expect(calls).toEqual(['POST /repos/o/r/actions/workflows/7/dispatches']);
    expect(waitpoints).toHaveLength(0);
  });
});
