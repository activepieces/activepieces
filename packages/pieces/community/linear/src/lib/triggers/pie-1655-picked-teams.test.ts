/// <reference types="vitest/globals" />

import { vi } from 'vitest';

const rawRequest = vi.fn();
const deleteWebhook = vi.fn();

vi.mock('@linear/sdk', () => ({
  LinearClient: class {
    client = { rawRequest };
    deleteWebhook = deleteWebhook;
  },
  LinearDocument: {},
}));

import { DEDUPE_KEY_PROPERTY } from '@activepieces/pieces-framework';
import '../../index';
import { linearNewComment } from './new-comment';
import { linearUpdatedProject } from './updated-project';

const PRIVATE_TEAM = 'team-private';
const PUBLIC_TEAM = 'team-public';

function flow({ teamIds, stored }: { teamIds?: string[]; stored?: Record<string, unknown> }) {
  const values = new Map<string, unknown>(Object.entries(stored ?? {}));
  const base = {
    auth: { type: 'SECRET_TEXT', secret_text: 'lin_api_test' },
    webhookUrl: 'https://example.com/hook',
    propsValue: { team_ids: teamIds },
    store: {
      put: vi.fn(async (key: string, value: unknown) => {
        values.set(key, value);
      }),
      get: vi.fn(async (key: string) => values.get(key) ?? null),
      delete: vi.fn(async (key: string) => {
        values.delete(key);
      }),
    },
  };
  return {
    values,
    context: base,
    event: (body: unknown) => ({ ...base, payload: { body, headers: {}, queryParams: {} } }),
  };
}

const createdInputs = () => rawRequest.mock.calls.map(([, variables]) => variables.input);

const projectEvent = ({ teamIds, webhookId, updatedAt = '2026-12-30T10:00:00.000Z' }: { teamIds: string[]; webhookId?: string; updatedAt?: string }) => ({
  action: 'update',
  data: { id: 'project-1', updatedAt, teamIds, status: { id: 's2', name: 'Started' } },
  updatedFrom: { statusId: 's1' },
  webhookId,
});

const commentEvent = (teamId: string) => ({
  action: 'create',
  data: { id: 'comment-1', userId: 'user-1', issue: { team: { id: teamId } } },
  webhookId: 'wh-1',
});

beforeEach(() => {
  rawRequest.mockReset();
  deleteWebhook.mockReset();
  deleteWebhook.mockResolvedValue({ success: true });
  let count = 0;
  rawRequest.mockImplementation(async () => {
    count += 1;
    return { data: { webhookCreate: { success: true, webhook: { id: `wh-${count}` } } } };
  });
});

describe.each([
  ['New Comment', linearNewComment, 'Comment', '_new_comment_trigger'],
  ['Project Status Updated', linearUpdatedProject, 'Project', '_updated_project_trigger'],
])('%s webhooks', (_name, trigger, resourceType, storeKey) => {
  test('creates one webhook for each picked team, so a private team is covered', async () => {
    const { context } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM, PRIVATE_TEAM] });
    await trigger.onEnable(context);
    expect(createdInputs()).toEqual(
      [PRIVATE_TEAM, PUBLIC_TEAM].map((teamId) =>
        expect.objectContaining({ teamId, resourceTypes: [resourceType], url: 'https://example.com/hook' })
      )
    );
    expect(createdInputs().some((input) => 'allPublicTeams' in input)).toBe(false);
  });

  test.each([[undefined], [[]]])('covers every public team with one webhook when no team is picked (%j)', async (teamIds) => {
    const { context } = flow({ teamIds });
    await trigger.onEnable(context);
    expect(createdInputs()).toEqual([expect.objectContaining({ allPublicTeams: true })]);
  });

  test('deletes every webhook when the flow is turned off', async () => {
    const { context, values } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    await trigger.onEnable(context);
    await trigger.onDisable(context);
    expect(deleteWebhook.mock.calls).toEqual([['wh-1'], ['wh-2']]);
    expect(values.size).toBe(0);
  });

  test('leaves no webhook behind when a later team is refused', async () => {
    rawRequest.mockResolvedValueOnce({ data: { webhookCreate: { success: true, webhook: { id: 'wh-1' } } } });
    rawRequest.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { type: 'Forbidden' }));
    const { context, values } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    rawRequest.mockResolvedValueOnce({ data: { team: { name: 'Design' } } });
    await expect(trigger.onEnable(context)).rejects.toThrow(/team "Design".*manage this team.*workspace admin.*Linear said: Forbidden/);
    expect(deleteWebhook.mock.calls).toEqual([['wh-1']]);
    expect(values.size).toBe(0);
  });

  test('tries every webhook when one cannot be deleted, and can be turned off again', async () => {
    const { context, values } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    await trigger.onEnable(context);
    deleteWebhook.mockRejectedValueOnce(new Error('Linear rate limit reached.'));
    await expect(trigger.onDisable(context)).rejects.toThrow('rate limit');
    expect(deleteWebhook.mock.calls).toEqual([['wh-1'], ['wh-2']]);
    expect(values.has(storeKey)).toBe(true);
    await trigger.onDisable(context);
    expect(values.size).toBe(0);
  });

  test('still removes the single webhook of a flow published before this version', async () => {
    const { context, values } = flow({ teamIds: [PUBLIC_TEAM], stored: { [storeKey]: { webhookId: 'wh-old' } } });
    await trigger.onDisable(context);
    expect(deleteWebhook.mock.calls).toEqual([['wh-old']]);
    expect(values.size).toBe(0);
  });
});

describe('events', () => {
  test('a comment in the picked private team starts a run', async () => {
    const { context, event } = flow({ teamIds: [PRIVATE_TEAM] });
    await linearNewComment.onEnable(context);
    expect(await linearNewComment.run(event(commentEvent(PRIVATE_TEAM)))).toHaveLength(1);
    expect(await linearNewComment.run(event(commentEvent('team-other')))).toEqual([]);
  });

  const shared = ({ webhookId, updatedAt }: { webhookId: string; updatedAt?: string }) => projectEvent({ teamIds: [PUBLIC_TEAM, PRIVATE_TEAM], webhookId, updatedAt });

  test('a project in two picked teams starts one run when the second webhook is delivered later', async () => {
    const { context, event } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    await linearUpdatedProject.onEnable(context);
    expect(await linearUpdatedProject.run(event(shared({ webhookId: 'wh-1' })))).toHaveLength(1);
    expect(await linearUpdatedProject.run(event(shared({ webhookId: 'wh-2' })))).toEqual([]);
  });

  test('two deliveries at the same moment carry one dedupe key, so the server keeps one', async () => {
    const { event } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    const { event: otherWorker } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    const [first] = await linearUpdatedProject.run(event(shared({ webhookId: 'wh-1' })));
    const [second] = await linearUpdatedProject.run(otherWorker(shared({ webhookId: 'wh-2' })));
    expect(first).toHaveProperty(DEDUPE_KEY_PROPERTY, 'linear:project:project-1:2026-12-30T10:00:00.000Z');
    expect(second).toHaveProperty(DEDUPE_KEY_PROPERTY, 'linear:project:project-1:2026-12-30T10:00:00.000Z');
  });

  test.each(['wh-1', 'wh-2'])('a project in two picked teams starts a run when only %s delivers', async (webhookId) => {
    const { context, event } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    await linearUpdatedProject.onEnable(context);
    expect(await linearUpdatedProject.run(event(shared({ webhookId })))).toHaveLength(1);
  });

  test('two status changes of the same project start two runs', async () => {
    const { event } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    expect(await linearUpdatedProject.run(event(shared({ webhookId: 'wh-1' })))).toHaveLength(1);
    expect(await linearUpdatedProject.run(event(shared({ webhookId: 'wh-1', updatedAt: '2026-12-30T10:05:00.000Z' })))).toHaveLength(1);
  });

  test('a project in only the second picked team starts a run', async () => {
    const { context, event } = flow({ teamIds: [PRIVATE_TEAM, PUBLIC_TEAM] });
    await linearUpdatedProject.onEnable(context);
    expect(await linearUpdatedProject.run(event(projectEvent({ teamIds: [PUBLIC_TEAM], webhookId: 'wh-2' })))).toHaveLength(1);
  });

  test('a flow published before this version keeps firing for its picked teams', async () => {
    const { event } = flow({ teamIds: [PUBLIC_TEAM], stored: { _updated_project_trigger: { webhookId: 'wh-old' } } });
    expect(await linearUpdatedProject.run(event(projectEvent({ teamIds: [PUBLIC_TEAM], webhookId: 'wh-old' })))).toHaveLength(1);
    expect(await linearUpdatedProject.run(event(projectEvent({ teamIds: ['team-other'], webhookId: 'wh-old' })))).toEqual([]);
  });
});
