import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClickupChannelInSpaceFolderOrList } from '../src/lib/actions/chat/create-channel-in-space-folder-list';
import { aiText, mockClickUp, reply, runAction } from './clickup-test-helpers';

const CHANNEL = { data: { id: 'c1', name: 'Demo', topic: 'Old' } };

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1947: an existing channel is reported as such', () => {
  it('gives a different output for 200 (existing) and 201 (created)', async () => {
    const existing = await createWithStatus(200);
    const created = await createWithStatus(201);
    expect(existing).toMatchObject(CHANNEL);
    expect(created).toMatchObject(CHANNEL);
    expect(existing).not.toEqual(created);
  });

  it('does not promise a new channel on every call', () => {
    expect(aiText(createClickupChannelInSpaceFolderOrList)).not.toMatch(/each call creates a new channel/i);
  });
});

async function createWithStatus(status: number): Promise<unknown> {
  mockClickUp(() => reply(status, CHANNEL));
  const output = await runAction(createClickupChannelInSpaceFolderOrList, {
    workspace_id: 'w1',
    space_id: 's1',
    list_id: 'l1',
    topic: 'New',
    description: '',
    visibility: 'PUBLIC',
  });
  vi.restoreAllMocks();
  return output;
}
