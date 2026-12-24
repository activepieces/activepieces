import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeImapFlow, addMessage, buildAuth, fakeServer, rawEmail, resetFakeServer } from './fake-imap';

vi.mock('imapflow', () => ({ ImapFlow: FakeImapFlow }));

const { newEmail } = await import('../src/lib/triggers/new-email');

function buildContext({ host, username, password }: { host: string; username: string; password: string }) {
  const store = new Map<string, unknown>();
  return {
    auth: buildAuth({ host, username, password }),
    propsValue: { mailbox: 'INBOX' },
    files: { write: async () => 'file://x' },
    store: {
      get: async (key: string) => store.get(key) ?? null,
      put: async (key: string, value: unknown) => {
        store.set(key, value);
        return value;
      },
      delete: async (key: string) => {
        store.delete(key);
      },
    },
    isRepublish: undefined,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function callHook({ hook, ctx }: { hook: (...args: never[]) => unknown; ctx: unknown }): Promise<Record<string, unknown>[]> {
  const result: unknown = await Reflect.apply(hook, newEmail, [ctx]);
  return Array.isArray(result) ? result.filter(isRecord) : [];
}

beforeEach(() => {
  resetFakeServer();
});

describe('QA: new_email trigger edges across polls', () => {
  it('emits each mail once across polls with html null, references array, cc absent', async () => {
    const ctx = buildContext({ host: '\t imap.example.com  ', username: ' u@example.com ', password: 'pw ' });
    await callHook({ hook: newEmail.onEnable, ctx });
    await new Promise((resolve) => setTimeout(resolve, 5));
    addMessage({ uid: 1, source: rawEmail({ subject: 'one', body: 'a' }) });
    const first = await callHook({ hook: newEmail.run, ctx });
    expect(first.map((item) => item['uid'])).toEqual([1]);
    expect(first[0]['html']).toBeNull();
    expect(first[0]['cc']).toBeUndefined();
    expect(first[0]['references']).toEqual(['<root@example.com>', '<parent@example.com>']);
    expect(first[0]['inReplyTo']).toBe('<parent@example.com>');

    const again = await callHook({ hook: newEmail.run, ctx });
    expect(again).toEqual([]);

    await new Promise((resolve) => setTimeout(resolve, 5));
    addMessage({ uid: 2, source: rawEmail({ subject: 'two', body: 'b', cc: 'C <c@example.com>' }) });
    const second = await callHook({ hook: newEmail.run, ctx });
    expect(second.map((item) => item['uid'])).toEqual([2]);
    expect(second[0]).toMatchObject({ cc: { value: [{ address: 'c@example.com' }] } });

    for (const options of fakeServer.constructed) {
      expect(options.host).toBe('imap.example.com');
      expect(options.auth.user).toBe('u@example.com');
      expect(options.auth.pass).toBe('pw ');
    }
  });

  it('references with a single id is a string', async () => {
    const ctx = buildContext({ host: 'h', username: 'u', password: 'p' });
    addMessage({
      uid: 5,
      source: rawEmail({ subject: 's', body: 'b' }).replace(
        'References: <root@example.com> <parent@example.com>',
        'References: <only@example.com>'
      ),
    });
    const items = await callHook({ hook: newEmail.test, ctx });
    expect(items[0]['references']).toBe('<only@example.com>');
    expect(items[0]['html']).toBeNull();
  });
});
