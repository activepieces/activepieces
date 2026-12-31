import { AppConnectionType } from '@activepieces/pieces-framework';

const fakeServer: FakeServer = { constructed: [], messages: [], appended: [] };

function resetFakeServer(): void {
  fakeServer.constructed = [];
  fakeServer.messages = [];
  fakeServer.appended = [];
}

function addMessage({ uid, source }: { uid: number; source: string }): void {
  fakeServer.messages.push({ uid, source, internalDate: new Date() });
}

class FakeImapFlow {
  usable = true;
  capabilities = new Map<string, boolean>();
  mailbox: { path: string; uidValidity: bigint } | false = false;
  constructor(options: FakeImapOptions) {
    fakeServer.constructed.push(options);
  }
  async connect(): Promise<void> {
    return;
  }
  async logout(): Promise<void> {
    this.usable = false;
  }
  async noop(): Promise<void> {
    return;
  }
  async getMailboxLock(path: string): Promise<{ release: () => void }> {
    this.mailbox = { path, uidValidity: BigInt(1) };
    return { release: () => undefined };
  }
  async append(path: string, raw: string | Buffer): Promise<{ uid: number; uidValidity: bigint }> {
    fakeServer.appended.push({ path, raw: raw.toString() });
    return { uid: fakeServer.appended.length, uidValidity: BigInt(1) };
  }
  async fetchAll(): Promise<{ uid: number; internalDate: Date }[]> {
    return fakeServer.messages.map(({ uid, internalDate }) => ({ uid, internalDate }));
  }
  async *fetch(range: string): AsyncGenerator<{ uid: number; internalDate: Date; source: Buffer }> {
    const wanted = range.split(',').map(Number);
    for (const message of fakeServer.messages.filter(({ uid }) => wanted.includes(uid))) {
      yield { uid: message.uid, internalDate: message.internalDate, source: Buffer.from(message.source) };
    }
  }
}

function buildAuth({ host, username, password }: { host: string; username: string; password: string }) {
  return {
    type: AppConnectionType.CUSTOM_AUTH,
    props: { host, port: 993, tls: true, validateCertificates: true, username, password },
  };
}

function rawEmail({ subject, body, html, cc }: { subject: string; body: string; html?: string; cc?: string }): string {
  const headers = [
    'From: Sender <sender@example.com>',
    'To: Receiver <receiver@example.com>',
    ...(cc ? [`Cc: ${cc}`] : []),
    `Subject: ${subject}`,
    'Message-ID: <m1@example.com>',
    'In-Reply-To: <parent@example.com>',
    'References: <root@example.com> <parent@example.com>',
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
  ];
  if (!html) {
    return [...headers, 'Content-Type: text/plain; charset=utf-8', '', body].join('\r\n');
  }
  return [
    ...headers,
    'Content-Type: multipart/alternative; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset=utf-8',
    '',
    body,
    '--b1',
    'Content-Type: text/html; charset=utf-8',
    '',
    html,
    '--b1--',
  ].join('\r\n');
}

type FakeImapOptions = {
  host: string;
  auth: { user: string; pass: string };
};

type FakeServer = {
  constructed: FakeImapOptions[];
  messages: { uid: number; source: string; internalDate: Date }[];
  appended: { path: string; raw: string }[];
};

export { FakeImapFlow, addMessage, buildAuth, fakeServer, rawEmail, resetFakeServer };
