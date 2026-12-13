import { createServer, IncomingMessage, Server, ServerResponse } from 'http';
import { AddressInfo } from 'net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { listTopicsAction } from '../src/lib/actions/list-topics';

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
});
