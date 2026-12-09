/// <reference types="vitest/globals" />

import { GmailMime } from '../src/lib/common/mime';

const listMock = vi.fn();
const getMock = vi.fn();

vi.mock('@googleapis/gmail', () => ({
  gmail: () => ({
    users: {
      messages: { list: listMock, get: getMock },
      threads: { get: async () => ({ data: { id: 'thread-1', messages: [] } }) },
    },
  }),
}));

vi.mock('../src/lib/auth', () => ({
  gmailAuth: {},
  createGoogleClient: vi.fn().mockResolvedValue({}),
}));

import { gmailNewEmailTrigger } from '../src/lib/triggers/new-email';
import { gmailNewAttachmentTrigger } from '../src/lib/triggers/new-attachment';
import { gmailSearchMailAction } from '../src/lib/actions/search-email-action';

describe('Gmail label filter', () => {
  beforeEach(() => {
    listMock.mockReset();
    listMock.mockResolvedValue({ data: { messages: [] } });
  });

  it.each(POLLING_TRIGGERS)('%s filters by the label id, not its saved name', async (_name, trigger) => {
    await trigger.run(triggerContext({ label: RENAMED_LABEL }));

    const request = listMock.mock.calls[0][0];
    expect(request.labelIds).toEqual([RENAMED_LABEL.id]);
    expect(request.q).not.toContain('label:');
  });

  it('Find Email filters by the label id, not its saved name', async () => {
    await gmailSearchMailAction.run(actionContext({ label: RENAMED_LABEL }));

    const request = listMock.mock.calls[0][0];
    expect(request.labelIds).toEqual([RENAMED_LABEL.id]);
    expect(request.q ?? '').not.toContain('label:');
  });
});

describe('Gmail New Attachment file extension', () => {
  beforeEach(async () => {
    listMock.mockReset();
    listMock.mockResolvedValue({ data: { messages: [{ id: 'msg-1', threadId: 'thread-1' }] } });
    getMock.mockReset();
    getMock.mockResolvedValue({
      data: { id: 'msg-1', threadId: 'thread-1', internalDate: String(Date.now()), raw: await rawEmailWithInvoiceAndLogo() },
    });
  });

  it.each(['pdf', '.PDF', ' Pdf '])('emits only matching attachments for extension %j', async (extension) => {
    const events = await gmailNewAttachmentTrigger.run(triggerContext({ filenameExtension: extension }));

    expect(fileNames(events)).toEqual(['invoice.pdf']);
  });

  it('emits every attachment when no extension is set', async () => {
    const events = await gmailNewAttachmentTrigger.run(triggerContext({}));

    expect(fileNames(events)).toEqual(['invoice.pdf', 'logo.png']);
  });
});

describe('Gmail drafts', () => {
  beforeEach(async () => {
    const raw = await rawEmailWithInvoiceAndLogo();
    listMock.mockReset();
    listMock.mockImplementation(async ({ q, labelIds }: { q: string; labelIds?: string[] }) => ({
      data: {
        messages: MAILBOX.filter(
          (message) =>
            !(q.includes('-in:drafts') && message.labelIds.includes('DRAFT')) &&
            (labelIds ?? []).every((id) => message.labelIds.includes(id)),
        ).map(({ id }) => ({ id, threadId: `thread-${id}` })),
      },
    }));
    getMock.mockReset();
    getMock.mockImplementation(async ({ id }: { id: string }) => ({
      data: { id, threadId: `thread-${id}`, internalDate: String(Date.now()), raw },
    }));
  });

  it.each(POLLING_TRIGGERS)('%s ignores unsent drafts', async (_name, trigger) => {
    const events = await trigger.run(triggerContext({}));

    expect([...new Set(messageIds(events))]).toEqual(['received']);
  });

  it.each(POLLING_TRIGGERS)('%s still returns drafts when filtered by the Drafts label', async (_name, trigger) => {
    const events = await trigger.run(triggerContext({ label: DRAFT_LABEL }));

    expect([...new Set(messageIds(events))]).toEqual(['draft']);
  });
});

function messageIds(events: unknown[]): unknown[] {
  return events.map((event) => Reflect.get(Object(Reflect.get(Object(event), 'message')), 'id'));
}

function fileNames(events: unknown[]): unknown[] {
  return events.map((event) => Reflect.get(Object(Reflect.get(Object(event), 'attachment')), 'fileName'));
}

async function rawEmailWithInvoiceAndLogo(): Promise<string> {
  return GmailMime.buildRawMessage({
    to: ['me@example.com'],
    from: 'a@example.com',
    subject: 'Invoice',
    bodyType: 'plain_text',
    body: 'attached',
    attachments: [
      { filename: 'invoice.pdf', content: Buffer.from('pdf'), contentType: 'application/pdf' },
      { filename: 'logo.png', content: Buffer.from('png'), contentType: 'image/png' },
    ],
  });
}

function triggerContext(propsValue: Record<string, unknown>): Parameters<typeof gmailNewEmailTrigger.run>[0] {
  return {
    auth: {},
    propsValue,
    store: memoryStore({ lastPoll: 1 }),
    files: { write: async ({ fileName }: { fileName: string }) => `https://files.test/${fileName}` },
  } as unknown as Parameters<typeof gmailNewEmailTrigger.run>[0];
}

function actionContext(propsValue: Record<string, unknown>): Parameters<typeof gmailSearchMailAction.run>[0] {
  return {
    auth: {},
    propsValue,
    files: { write: async () => 'https://files.test/x' },
  } as unknown as Parameters<typeof gmailSearchMailAction.run>[0];
}

function memoryStore(initial: Record<string, unknown>) {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    put: async <T>(key: string, value: T): Promise<T> => {
      data.set(key, value);
      return value;
    },
    get: async <T>(key: string): Promise<T | null> => (data.get(key) as T) ?? null,
    delete: async (key: string): Promise<void> => {
      data.delete(key);
    },
  };
}

const RENAMED_LABEL = { id: 'Label_42', name: 'Old Name' };
const DRAFT_LABEL = { id: 'DRAFT', name: 'DRAFT' };
const POLLING_TRIGGERS = [
  ['New Email', gmailNewEmailTrigger],
  ['New Attachment', gmailNewAttachmentTrigger],
] as const;
const MAILBOX = [
  { id: 'draft', labelIds: ['DRAFT'] },
  { id: 'received', labelIds: ['INBOX', 'UNREAD'] },
];
