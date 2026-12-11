import { readFileSync } from 'node:fs';
import path from 'node:path';
import { vi } from 'vitest';

function readFixture(fileName: string): string {
  return readFileSync(path.join(__dirname, 'fixtures', fileName), 'utf8');
}

function stubFetch({ status, bodyText, contentType }: StubFetchParams): StubbedFetch {
  const calls: RecordedCall[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        headers: new Headers(init.headers),
        body: typeof init.body === 'string' ? init.body : undefined,
      });
      return new Response(status === 204 ? null : bodyText, { status, headers: { 'content-type': contentType ?? 'application/json' } });
    }),
  );
  return { calls };
}

function stubFetchNetworkFailure(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('fetch failed');
    }),
  );
}

type StubFetchParams = {
  status: number;
  bodyText: string;
  contentType?: string;
};

type RecordedCall = {
  url: string;
  method: string;
  headers: Headers;
  body: string | undefined;
};

type StubbedFetch = {
  calls: RecordedCall[];
};

export const testHelpers = {
  readFixture,
  stubFetch,
  stubFetchNetworkFailure,
};
