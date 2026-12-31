import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeImapFlow, addMessage, buildAuth, rawEmail, resetFakeServer } from './fake-imap';

vi.mock('imapflow', () => ({ ImapFlow: FakeImapFlow }));

const { fetchEmails } = await import('../src/lib/common');

const auth = buildAuth({ host: 'imap.example.com', username: 'user@example.com', password: 'secret' });

beforeEach(() => {
  resetFakeServer();
});

describe('PIE-1623 plain-text emails give html null, never false', () => {
  it('maps a missing HTML body to null', async () => {
    addMessage({ uid: 7, source: rawEmail({ subject: 'Plain', body: 'Just text' }) });

    const messages = await fetchEmails({ auth, lastPoll: 0, lastPollUids: [], mailbox: 'INBOX' });

    expect(messages).toHaveLength(1);
    expect(messages[0].data.html).toBeNull();
    expect(messages[0].data.text?.trim()).toBe('Just text');
  });

  it('keeps the HTML body when the email has one', async () => {
    addMessage({ uid: 8, source: rawEmail({ subject: 'Rich', body: 'Text', html: '<p>Rich</p>' }) });

    const messages = await fetchEmails({ auth, lastPoll: 0, lastPollUids: [], mailbox: 'INBOX' });

    expect(messages[0].data.html).toContain('<p>Rich</p>');
  });

  it('keeps html null on every poll that returns a plain-text email', async () => {
    addMessage({ uid: 9, source: rawEmail({ subject: 'First', body: 'one' }) });
    const first = await fetchEmails({ auth, lastPoll: 0, lastPollUids: [], mailbox: 'INBOX' });
    addMessage({ uid: 10, source: rawEmail({ subject: 'Second', body: 'two' }) });
    const second = await fetchEmails({
      auth,
      lastPoll: first[0].epochMilliSeconds,
      lastPollUids: [9],
      mailbox: 'INBOX',
    });

    expect(first.map((message) => message.data.html)).toEqual([null]);
    expect(second.map((message) => message.data.uid)).toEqual([10]);
    expect(second[0].data.html).toBeNull();
  });
});
