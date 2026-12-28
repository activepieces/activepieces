import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickupCommon } from '../src/lib/common';
import { loadOptions, mockClickUp } from './clickup-test-helpers';

const FOLDERS = [
  { id: 'fa', name: 'Client A', lists: [{ id: 'la', name: 'Tasks' }] },
  { id: 'fb', name: 'Client B', lists: [{ id: 'lb', name: 'Tasks' }] },
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('List picker', () => {
  it('PIE-1968: needs two requests per space, however many folders there are', async () => {
    const calls = mockClickUp(answer);
    const options = await loadOptions(clickupCommon.list_id(), { space_id: 's1' });
    expect(options.map((option) => option.value).sort()).toEqual(['l0', 'la', 'lb']);
    expect(calls.map((call) => call.path).sort()).toEqual(['space/s1/folder', 'space/s1/list']);
  });

  it('PIE-1970: shows the folder of each list', async () => {
    mockClickUp(answer);
    const options = await loadOptions(clickupCommon.list_id(), { space_id: 's1' });
    expect(options.find((option) => option.value === 'la')?.label).toContain('Client A');
    expect(options.find((option) => option.value === 'lb')?.label).toContain('Client B');
  });
});

function answer({ path }: { path: string }): unknown {
  if (path === 'space/s1/folder') {
    return { folders: FOLDERS };
  }
  if (path === 'space/s1/list') {
    return { lists: [{ id: 'l0', name: 'Inbox' }] };
  }
  return { lists: FOLDERS.find((folder) => path === `folder/${folder.id}/list`)?.lists ?? [] };
}
