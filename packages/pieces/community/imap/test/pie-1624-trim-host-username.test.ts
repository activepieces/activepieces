import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeImapFlow, buildAuth, fakeServer, resetFakeServer } from './fake-imap';

vi.mock('imapflow', () => ({ ImapFlow: FakeImapFlow }));

const { fetchEmails } = await import('../src/lib/common');
const { createDraft } = await import('../src/lib/actions/create-draft');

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

  it('fails with host not found for a host of only spaces instead of connecting to localhost', async () => {
    await expect(
      fetchEmails({
        auth: buildAuth({ host: '   ', username: 'user@example.com', password: 'p' }),
        lastPoll: 0,
        lastPollUids: [],
        mailbox: 'INBOX',
      })
    ).rejects.toThrow('Host not found');
    expect(fakeServer.constructed).toHaveLength(0);
  });

  it('create_draft uses the trimmed username as the default From', async () => {
    await Reflect.apply(createDraft.run, createDraft, [
      {
        auth: buildAuth({ host: 'imap.example.com', username: ' me@example.com  ', password: 'p' }),
        propsValue: { to: ['to@example.com'], subject: 'Hi', text: 'Body', folder: 'Drafts' },
      },
    ]);

    expect(fakeServer.appended).toHaveLength(1);
    expect(fakeServer.appended[0].raw).toMatch(/^From: me@example\.com\r$/m);
  });

  it('create_draft writes the same From whether or not the username and From are padded', async () => {
    const runDraft = async ({ username, from }: { username: string; from?: string }) => {
      resetFakeServer();
      await Reflect.apply(createDraft.run, createDraft, [
        {
          auth: buildAuth({ host: 'imap.example.com', username, password: 'p' }),
          propsValue: { from, to: ['to@example.com'], subject: 'Hi', text: 'Body', folder: 'Drafts' },
        },
      ]);
      return /^From: .*$/m.exec(fakeServer.appended[0].raw)?.[0];
    };

    expect(await runDraft({ username: ' me@example.com  ' })).toBe(
      await runDraft({ username: 'me@example.com' })
    );
    expect(await runDraft({ username: 'u', from: '  Me <me@example.com> ' })).toBe(
      await runDraft({ username: 'u', from: 'Me <me@example.com>' })
    );
  });

  it('create_draft rejects a username of only spaces as the default From', async () => {
    await expect(
      Reflect.apply(createDraft.run, createDraft, [
        {
          auth: buildAuth({ host: 'imap.example.com', username: '   ', password: 'p' }),
          propsValue: { to: ['to@example.com'], subject: 'Hi', text: 'Body', folder: 'Drafts' },
        },
      ])
    ).rejects.toThrow('Provide a From address');
    expect(fakeServer.appended).toHaveLength(0);
  });

  it('create_draft falls back to the username when From is only spaces', async () => {
    await Reflect.apply(createDraft.run, createDraft, [
      {
        auth: buildAuth({ host: 'imap.example.com', username: 'me@example.com', password: 'p' }),
        propsValue: { from: '   ', to: ['to@example.com'], subject: 'Hi', text: 'Body', folder: 'Drafts' },
      },
    ]);

    expect(fakeServer.appended[0].raw).toMatch(/^From: me@example\.com\r$/m);
  });
});
