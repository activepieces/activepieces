import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeImapFlow, buildAuth, fakeServer, resetFakeServer } from './fake-imap';

vi.mock('imapflow', () => ({ ImapFlow: FakeImapFlow }));

const { fetchEmails } = await import('../src/lib/common');

beforeEach(() => {
  resetFakeServer();
});

describe('PIE-1624 host and username are trimmed before connecting', () => {
  it('connects with trimmed host and username and keeps the password as entered', async () => {
    await fetchEmails({
      auth: buildAuth({ host: '  imap.example.com \n', username: ' user@example.com  ', password: ' p@ss ' }),
      lastPoll: 0,
      lastPollUids: [],
      mailbox: 'INBOX',
    });

    expect(fakeServer.constructed).toHaveLength(1);
    expect(fakeServer.constructed[0].host).toBe('imap.example.com');
    expect(fakeServer.constructed[0].auth.user).toBe('user@example.com');
    expect(fakeServer.constructed[0].auth.pass).toBe(' p@ss ');
  });
});
