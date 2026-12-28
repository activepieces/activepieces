import { afterEach, describe, expect, it, vi } from 'vitest';
import { getClickupChannel } from '../src/lib/actions/chat/get-channel';
import { getClickupChannelMessages } from '../src/lib/actions/chat/get-channel-messages';
import { getClickupChannels } from '../src/lib/actions/chat/get-channels';
import { loadOptions, mockClickUp, propsOf, runAction } from './clickup-test-helpers';

const READ_STEPS = [
  ['Get Channels', getClickupChannels],
  ['Get Channel Messages', getClickupChannelMessages],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1924: Max Results may be left out', () => {
  it.each(READ_STEPS)('%s', async (_name, action) => {
    const calls = mockClickUp(() => ({ data: [] }));
    await runAction(action, {
      workspace_id: 'w1',
      channel_id: 'c1',
      content_format: 'text/md',
      include_hidden: false,
    });
    expect(calls).toHaveLength(1);
    expect(unsetKeys(calls[0].query)).not.toContain('limit');
  });
});

describe('PIE-1935: Content Format may be left out', () => {
  it('does not send an unset content_format', async () => {
    const calls = mockClickUp(() => ({ data: [] }));
    await runAction(getClickupChannelMessages, { workspace_id: 'w1', channel_id: 'c1', limit: 5 });
    expect(calls).toHaveLength(1);
    expect(unsetKeys(calls[0].query)).not.toContain('content_format');
  });
});

describe('PIE-1987: results past the first page can be reached', () => {
  it.each(READ_STEPS)('%s takes a cursor', async (_name, action) => {
    const cursorProp = Object.entries(propsOf(action)).find(([, prop]) =>
      /cursor|next page/i.test(prop.displayName)
    )?.[0];
    expect(cursorProp).toBeDefined();
    const calls = mockClickUp(() => ({ data: [] }));
    await runAction(action, {
      workspace_id: 'w1',
      channel_id: 'c1',
      limit: 5,
      content_format: 'text/md',
      [cursorProp ?? '']: 'next-1',
    });
    expect(calls[0].query['cursor']).toBe('next-1');
  });
});

describe('PIE-1940: the Channel picker loads every page', () => {
  it('follows next_cursor', async () => {
    mockClickUp((call) =>
      call.query['cursor'] === 'next-1'
        ? { data: [{ id: 'c2', name: 'Second' }], next_cursor: '' }
        : { data: [{ id: 'c1', name: 'First' }], next_cursor: 'next-1' }
    );
    const options = await loadOptions(propsOf(getClickupChannel)['channel_id'], { workspace_id: 'w1' });
    expect(options.map((option) => option.value)).toEqual(['c1', 'c2']);
  });
});

function unsetKeys(query: Record<string, unknown>): string[] {
  return Object.keys(query).filter((key) => query[key] === undefined || query[key] === 'undefined');
}
