/// <reference types="vitest/globals" />

import { newEmailTrigger } from '../src/lib/triggers/new-email';
import { newEmailInFolderTrigger } from '../src/lib/triggers/new-email-in-folder';
import { newAttachmentTrigger } from '../src/lib/triggers/new-attachment';

type Msg = { id: string; at: string; folder: string; attachments: { id: string; name: string }[] };

const auth = { access_token: 'token', props: {} } as never;
const files = { write: async ({ fileName }: { fileName: string }) => `file://${fileName}` } as never;
let mailbox: Msg[];

function json(body: unknown): Response {
  return respond({ body, status: 200 });
}

function notFound(body: unknown): Response {
  return respond({ body, status: 404 });
}

function respond({ body, status }: { body: unknown; status: number }): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function toGraph(m: Msg) {
  return {
    id: m.id,
    subject: `subject ${m.id}`,
    receivedDateTime: m.at,
    createdDateTime: m.at,
    parentFolderId: m.folder,
    hasAttachments: m.attachments.length > 0,
    from: { emailAddress: { address: 'sender@example.com' } },
    sender: { emailAddress: { address: 'sender@example.com' } },
    toRecipients: [{ emailAddress: { address: 'me@example.com' } }],
  };
}

function applyFilter({ list, filter }: { list: Msg[]; filter: string | null }): Msg[] {
  if (!filter) return list;
  let out = list;
  const time = /(receivedDateTime|createdDateTime) (gt|ge) (\S+)/.exec(filter);
  if (time) {
    const bound = Date.parse(time[3]);
    out = out.filter((m) => (time[2] === 'gt' ? Date.parse(m.at) > bound : Date.parse(m.at) >= bound));
  }
  if (/hasAttachments eq true/.test(filter)) out = out.filter((m) => m.attachments.length > 0);
  return out;
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-10-01T10:00:00.000Z'));
  vi.stubGlobal('fetch', async (input: unknown) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    const url = new URL(href);
    const path = decodeURIComponent(url.pathname);
    const newestFirst = (l: Msg[]) => [...l].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
    let m = /^\/v1\.0\/me\/mailFolders\/([^/]+)\/messages$/.exec(path);
    if (m) {
      const folder = m[1] === 'inbox' ? 'INBOX' : m[1];
      return json({ value: newestFirst(applyFilter({ list: mailbox.filter((x) => x.folder === folder), filter: url.searchParams.get('$filter') })).map(toGraph) });
    }
    if (path === '/v1.0/me/messages') {
      return json({ value: newestFirst(applyFilter({ list: mailbox, filter: url.searchParams.get('$filter') })).map(toGraph) });
    }
    m = /^\/v1\.0\/me\/messages\/([^/]+)\/attachments$/.exec(path);
    if (m) {
      const msg = mailbox.find((x) => x.id === m![1]);
      return json({
        value: (msg?.attachments ?? []).map((a) => ({
          '@odata.type': '#microsoft.graph.fileAttachment', id: a.id, name: a.name, contentType: 'application/pdf',
          size: 3, isInline: false, contentBytes: Buffer.from('pdf').toString('base64'),
        })),
      });
    }
    return notFound({ error: { code: 'ErrorItemNotFound', message: `unexpected ${path}` } });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function memoryStore() {
  const data = new Map<string, string>();
  return {
    async put<T>(key: string, value: T): Promise<T> { data.set(key, JSON.stringify(value)); return value; },
    async get<T>(key: string): Promise<T | null> { const v = data.get(key); return v === undefined ? null : (JSON.parse(v) as T); },
    async delete(key: string): Promise<void> { data.delete(key); },
  };
}

type TriggerUnderTest = { onEnable: (ctx: never) => Promise<unknown>; run: (ctx: never) => Promise<unknown[]> };
const cases: { name: string; trigger: TriggerUnderTest; propsValue: Record<string, unknown>; folder: string; ids: (out: unknown[]) => string[] }[] = [
  { name: 'New Email', trigger: newEmailTrigger as never, propsValue: {}, folder: 'INBOX', ids: (o) => (o as { id: string }[]).map((x) => x.id) },
  { name: 'New Email in Folder', trigger: newEmailInFolderTrigger as never, propsValue: { folderId: 'F1' }, folder: 'F1', ids: (o) => (o as { id: string }[]).map((x) => x.id) },
  { name: 'New Attachment', trigger: newAttachmentTrigger as never, propsValue: { folderId: 'F1' }, folder: 'F1', ids: (o) => (o as { messageId: string }[]).map((x) => x.messageId) },
];

describe.each(cases)('C0906 Outlook "$name": two emails received in the same second', ({ trigger, propsValue, folder, ids }) => {
  const msg = ({ id, at }: { id: string; at: string }): Msg => ({ id, at, folder, attachments: [{ id: `att-${id}`, name: `${id}.pdf` }] });

  async function poll(store: ReturnType<typeof memoryStore>): Promise<string[]> {
    return ids(await trigger.run({ auth, propsValue, store, files } as never));
  }

  it('delivers the second email of a second when it becomes visible after the poll that saw the first', async () => {
    const store = memoryStore();
    mailbox = [];
    await trigger.onEnable({ auth, propsValue, store } as never);

    mailbox.push(msg({ id: 'm1', at: '2026-10-01T10:00:05Z' }));
    const poll1 = await poll(store);
    mailbox.push(msg({ id: 'm2', at: '2026-10-01T10:00:05Z' }));
    const poll2 = await poll(store);
    const poll3 = await poll(store);

    expect({ poll1, poll2, poll3 }).toEqual({ poll1: ['m1'], poll2: ['m2'], poll3: [] });
  });

  it('control: an email one second later is delivered once', async () => {
    const store = memoryStore();
    mailbox = [];
    await trigger.onEnable({ auth, propsValue, store } as never);

    mailbox.push(msg({ id: 'm1', at: '2026-10-01T10:00:05Z' }));
    const poll1 = await poll(store);
    mailbox.push(msg({ id: 'm2', at: '2026-10-01T10:00:06Z' }));
    const poll2 = await poll(store);
    const poll3 = await poll(store);

    expect({ poll1, poll2, poll3 }).toEqual({ poll1: ['m1'], poll2: ['m2'], poll3: [] });
  });
});
