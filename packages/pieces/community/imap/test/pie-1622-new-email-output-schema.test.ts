import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeImapFlow, addMessage, buildAuth, rawEmail, resetFakeServer } from './fake-imap';

vi.mock('imapflow', () => ({ ImapFlow: FakeImapFlow }));

const { newEmailTriggerOutputSchema } = await import('../src/lib/output-schemas');
const { newEmail } = await import('../src/lib/triggers/new-email');
const { fetchEmails } = await import('../src/lib/common');

beforeEach(() => {
  resetFakeServer();
});

function fieldFor({ key }: { key: string }) {
  return newEmailTriggerOutputSchema.fields.find((field) => field.key === key);
}

describe('PIE-1622 New Email output schema covers cc, bcc, inReplyTo and references', () => {
  it.each(['cc', 'bcc'])('declares %s as an address object with a value list', (key) => {
    const field = fieldFor({ key });
    expect(field).toBeDefined();
    const valueChild = field?.children?.find((child) => child.key === 'value');
    expect(valueChild?.listItems?.map((item) => item.key)).toEqual(['address', 'name']);
    expect(field?.children?.map((child) => child.key)).toContain('text');
  });

  it.each(['inReplyTo', 'references'])('declares %s', (key) => {
    expect(fieldFor({ key })).toBeDefined();
  });

  it('declares every sampleData key', () => {
    const declared = newEmailTriggerOutputSchema.fields.map((field) => field.key);
    const missing = Object.keys(newEmail.sampleData ?? {}).filter((key) => !declared.includes(key));
    expect(missing).toEqual([]);
  });

  it('declares the cc, inReplyTo and references keys a real parsed email carries', async () => {
    addMessage({
      uid: 3,
      source: rawEmail({ subject: 'Reply', body: 'body', cc: 'Copy <copy@example.com>' }),
    });
    const [message] = await fetchEmails({
      auth: buildAuth({ host: 'imap.example.com', username: 'user@example.com', password: 'secret' }),
      lastPoll: 0,
      lastPollUids: [],
      mailbox: 'INBOX',
    });

    const declared = newEmailTriggerOutputSchema.fields.map((field) => field.key);
    for (const key of ['cc', 'inReplyTo', 'references']) {
      expect(Object.keys(message.data)).toContain(key);
      expect(declared).toContain(key);
    }
  });

  it('declares the address html strings and headers a real parsed email carries', async () => {
    addMessage({
      uid: 4,
      source: rawEmail({ subject: 'Html', body: 'body', cc: 'Copy <copy@example.com>' }),
    });
    const [message] = await fetchEmails({
      auth: buildAuth({ host: 'imap.example.com', username: 'user@example.com', password: 'secret' }),
      lastPoll: 0,
      lastPollUids: [],
      mailbox: 'INBOX',
    });
    const data = JSON.parse(JSON.stringify(message.data));

    for (const key of ['from', 'to', 'cc']) {
      expect(typeof data[key].html).toBe('string');
      expect(fieldFor({ key })?.children?.find((child) => child.key === 'html')?.format).toBe('html');
    }
    expect(fieldFor({ key: 'bcc' })?.children?.map((child) => child.key)).toContain('html');
    expect(data.headers).toEqual({});
    expect(fieldFor({ key: 'headers' })).toBeDefined();
  });
});
