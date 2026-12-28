import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listTopicsAction } from '../src/lib/actions/list-topics';
import { sendMessageAction } from '../src/lib/actions/send-message';
import { amazonSnsAuth } from '../src/lib/auth';
import { topicDropdown } from '../src/lib/common/props';

function startStalledServer(): Promise<{ server: Server; port: number; received: () => number }> {
  let count = 0;
  const server = createServer((request: IncomingMessage, _response: ServerResponse) => {
    count++;
    request.resume();
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address: AddressInfo | string | null = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      resolve({ server, port, received: () => count });
    });
  });
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function driveUntilSettled({
  received,
  outcome,
}: {
  received: () => number;
  outcome: Promise<string>;
}): Promise<{ message: string; elapsedMs: number }> {
  let settled = false;
  const tracked = outcome.finally(() => {
    settled = true;
  });
  let elapsedMs = 0;
  let timedOutRequests = 0;
  for (let step = 0; step < 2000 && !settled; step++) {
    await nextTick();
    const advance = received() > timedOutRequests ? 30000 : 20;
    timedOutRequests = received();
    elapsedMs += advance;
    await vi.advanceTimersByTimeAsync(advance);
  }
  expect(settled).toBe(true);
  return { message: await tracked, elapsedMs };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function stalledAuth({ port }: { port: number }) {
  return { accessKeyId: 'AKIA', secretAccessKey: 'secret', region: 'us-east-1', endpoint: `localhost:${port}` };
}

let openServer: Server | undefined;

afterEach(() => {
  vi.useRealTimers();
  openServer?.closeAllConnections();
  openServer?.close();
  openServer = undefined;
});

describe('request timeout', () => {
  it('ends a stalled SNS request with the piece timeout message', async () => {
    const { server, port, received } = await startStalledServer();
    openServer = server;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let settled = false;
    const outcome = listTopicsAction
      .run({
        auth: {
          props: { accessKeyId: 'AKIA', secretAccessKey: 'secret', region: 'us-east-1', endpoint: `localhost:${port}` },
        },
        propsValue: {},
      })
      .then(
        () => 'resolved',
        (error: unknown) => (error instanceof Error ? error.message : String(error))
      )
      .finally(() => {
        settled = true;
      });
    let timedOutRequests = 0;
    for (let step = 0; step < 2000 && !settled; step++) {
      await nextTick();
      if (received() > timedOutRequests) {
        timedOutRequests = received();
        await vi.advanceTimersByTimeAsync(30000);
      } else {
        await vi.advanceTimersByTimeAsync(20);
      }
    }
    expect(settled).toBe(true);
    expect(received()).toBeGreaterThanOrEqual(1);
    expect(await outcome).toMatch(
      /^Amazon SNS list topics failed: the request timed out \(.*30000 ms requestTimeout.*\)\. Try again\.$/
    );
  });

  it('sends a timed-out Publish exactly once and warns it may have been sent', async () => {
    const { server, port, received } = await startStalledServer();
    openServer = server;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const outcome = sendMessageAction
      .run({
        auth: { props: stalledAuth({ port }) },
        propsValue: { topic: 'arn:aws:sns:us-east-1:123456789012:orders', message: 'hi' },
      })
      .then(() => 'resolved', errorText);
    const { message } = await driveUntilSettled({ received, outcome });
    await vi.advanceTimersByTimeAsync(120000);
    await nextTick();
    expect(received()).toBe(1);
    expect(message).toMatch(
      /^Amazon SNS publish failed: the request timed out \(.*30000 ms requestTimeout.*\)\. The message may already have been sent; check before sending again\.$/
    );
  });

  it('ends the connection check on a stalled endpoint well inside 60 s', async () => {
    const { server, port, received } = await startStalledServer();
    openServer = server;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const outcome = Promise.resolve(
      amazonSnsAuth.validate?.({ auth: stalledAuth({ port }), server: { apiUrl: '', publicUrl: '', token: '' } })
    ).then((result) => (result?.valid === false ? result.error : 'valid'), errorText);
    const { message, elapsedMs } = await driveUntilSettled({ received, outcome });
    expect(received()).toBe(1);
    expect(elapsedMs).toBeLessThan(40000);
    expect(message).toMatch(/^Amazon SNS connection check failed: the request timed out \(.*\)\. Try again\.$/);
  });

  it('ends the topic dropdown on a stalled endpoint well inside 60 s', async () => {
    const { server, port, received } = await startStalledServer();
    openServer = server;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const topic = topicDropdown({ displayName: 'Topic', description: 'd', required: true });
    const outcome = topic
      .options(
        { auth: { props: stalledAuth({ port }) } },
        {
          searchValue: 'billing',
          server: { apiUrl: '', publicUrl: '', token: '' },
          project: { id: 'p', externalId: async () => undefined },
          flows: { current: { id: 'f', version: { id: 'v' } }, list: async () => ({ data: [], next: null, previous: null }) },
          connections: { get: async () => null },
          files: { write: async () => '' },
          store: {},
        }
      )
      .then((result) => result.placeholder ?? 'no placeholder', errorText);
    const { message, elapsedMs } = await driveUntilSettled({ received, outcome });
    expect(received()).toBe(1);
    expect(elapsedMs).toBeLessThan(40000);
    expect(message).toMatch(/^Amazon SNS list topics failed: the request timed out \(.*\)\. Try again\.$/);
  });
});
