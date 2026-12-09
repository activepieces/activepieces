import { expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { test as accessTest } from './access';
import { e2eApi, E2eSession } from './api';
import webhookEcho from './templates/webhook-echo.json';

export const test = accessTest.extend<FlowApprovalFixtures>({
  sensitiveProject: async ({ request, secondProject }, use) => {
    await e2eApi.callApi({
      request,
      session: secondProject.session,
      method: 'POST',
      path: `/api/v1/projects/${secondProject.id}`,
      data: { sensitive: true },
    });
    await use(secondProject);
  },

  editor: async ({ request, sensitiveProject, viewer }, use) => {
    const members = await e2eApi.callApi<{ data: { id: string; userId: string }[] }>({
      request,
      session: sensitiveProject.session,
      method: 'GET',
      path: '/api/v1/project-members',
      params: { projectId: sensitiveProject.id },
    });
    const membership = members.data.find((member) => member.userId === viewer.userId);
    if (membership === undefined) {
      throw new Error(`The invited user ${viewer.userId} is not a member of project ${sensitiveProject.id}`);
    }
    await e2eApi.callApi({
      request,
      session: sensitiveProject.session,
      method: 'POST',
      path: `/api/v1/project-members/${membership.id}`,
      data: { role: 'Editor' },
    });
    await use(viewer);
  },

  flowApprovals: async ({ request, session }, use) => {
    await use({
      requestPublish: async ({ flowId, editorSession }) => {
        await e2eApi.callApi({ request, session: editorSession, method: 'POST', path: `/api/v1/flows/${flowId}`, data: { type: 'LOCK_AND_PUBLISH', request: {} } });
      },
      changeDraft: async ({ flowId, editorSession }) => {
        const flow = await e2eApi.callApi<SeededFlow>({ request, session: editorSession, method: 'GET', path: `/api/v1/flows/${flowId}` });
        const { pieceVersion } = flow.version.trigger.nextAction.settings;
        await e2eApi.callApi({ request, session: editorSession, method: 'POST', path: `/api/v1/flows/${flowId}`, data: { type: 'UPDATE_ACTION', request: draftStep({ pieceVersion }) } });
      },
      list: ({ projectId, state }) => listRequests({ request, session, projectId, state }),
      pendingRequestOf: async ({ projectId, flowId }) => {
        const pending = await listRequests({ request, session, projectId, state: 'PENDING' });
        const found = pending.filter((approval) => approval.flowId === flowId);
        expect(found, `Flow ${flowId} must have exactly one pending approval request`).toHaveLength(1);
        return found[0];
      },
      readFlow: ({ flowId }) => e2eApi.callApi<FlowState>({ request, session, method: 'GET', path: `/api/v1/flows/${flowId}` }),
      expectAuditEvents: async ({ projectId, approvalRequestId, actions }) => {
        await expect.poll(async () => {
          const page = await e2eApi.callApi<{ data: { action: string; data: { approvalRequestId?: string } }[] }>({
            request,
            session,
            method: 'GET',
            path: '/api/v1/audit-events',
            params: { projectId, limit: '100' },
          });
          return page.data.filter((event) => event.data.approvalRequestId === approvalRequestId).map((event) => event.action).sort();
        }, { message: `The audit log did not record ${actions.join(', ')} for approval request ${approvalRequestId}` }).toEqual([...actions].sort());
      },
    });
  },
});

export { expect } from '@playwright/test';

async function listRequests({ request, session, projectId, state }: {
  request: APIRequestContext;
  session: E2eSession;
  projectId: string;
  state: ApprovalState | undefined;
}): Promise<ApprovalRequest[]> {
  const page = await e2eApi.callApi<{ data: ApprovalRequest[] }>({
    request,
    session,
    method: 'GET',
    path: '/api/v1/flow-approval-requests',
    params: { projectId, limit: '100', ...(state ? { state } : {}) },
  }).catch(explainPlanRefusal);
  return page.data;
}

function explainPlanRefusal(error: unknown): never {
  if (!(error instanceof Error) || !error.message.includes(' failed with 402:')) {
    throw error;
  }
  throw new Error(`${error.message}\nThe plan has no environmentsEnabled. Flow Approvals needs it: check the plan of E2E_LICENSE_KEY.`);
}

function draftStep({ pieceVersion }: { pieceVersion: string }) {
  const [{ trigger }] = webhookEcho.flows;
  const { lastUpdatedDate: _lastUpdatedDate, ...step } = trigger.nextAction;
  const { fields } = step.settings.input;
  return { ...step, settings: { ...step.settings, pieceVersion, input: { ...step.settings.input, fields: { ...fields, body: fields.body.replace('"value"', '"draft"') } } } };
}

type ApprovalState = 'PENDING' | 'APPROVED' | 'REJECTED';

type ApprovalRequest = { id: string; flowId: string; flowVersionId: string; state: ApprovalState; rejectionReason: string | null };

type FlowState = { status: string; publishedVersionId: string | null; version: { id: string; state: string } };

type SeededFlow = { version: { trigger: { nextAction: { settings: { pieceVersion: string } } } } };

type Member = { userId: string; email: string; session: E2eSession };

type FlowApprovals = {
  requestPublish: (params: { flowId: string; editorSession: E2eSession }) => Promise<void>;
  changeDraft: (params: { flowId: string; editorSession: E2eSession }) => Promise<void>;
  list: (params: { projectId: string; state?: ApprovalState }) => Promise<ApprovalRequest[]>;
  pendingRequestOf: (params: { projectId: string; flowId: string }) => Promise<ApprovalRequest>;
  readFlow: (params: { flowId: string }) => Promise<FlowState>;
  expectAuditEvents: (params: { projectId: string; approvalRequestId: string; actions: string[] }) => Promise<void>;
};

type FlowApprovalFixtures = {
  sensitiveProject: { id: string; session: E2eSession };
  editor: Member;
  flowApprovals: FlowApprovals;
};
