import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError, HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { vadooAi } from '../src';
import { vadooAiAuth } from '../src/lib/auth';
import { vadooCommon } from '../src/lib/common';

const auth: AppConnectionValueForAuthProperty<typeof vadooAiAuth> = {
  type: AppConnectionType.SECRET_TEXT,
  secret_text: 'test-key',
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('status checks', () => {
  it.each([
    ['a server error', httpError({ status: 502 })],
    ['a rate limit', httpError({ status: 429 })],
    ['a network error', new TypeError('fetch failed')],
    ['an empty answer', undefined],
  ])('keeps waiting after %s', async (_name, failure) => {
    const done = { status: 'completed', url: 'https://cdn.vadoo.tv/v.mp4' };
    const spy = mockResponses([failure, { status: 'processing' }, done]);
    expect(await settle(waitForVideo())).toEqual({ value: done });
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it.each([401, 403, 404])('stops at once on HTTP %i', async (status) => {
    const failure = httpError({ status });
    const spy = mockResponses([failure]);
    expect(await settle(waitForVideo())).toEqual({ error: failure });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('stops at once when Vadoo reports a failed job', async () => {
    mockResponses([{ status: 'failed', error: 'No credits' }]);
    expect(await settle(waitForVideo())).toEqual({
      error: new Error('Video failed in Vadoo: No credits'),
    });
  });

  it('gives the Vadoo ID when the wait runs out', async () => {
    mockResponses([{ status: 'processing' }]);
    expect(await settle(waitForVideo())).toEqual({
      error: new Error('Video is still processing after 5 minutes. Vadoo ID: 42'),
    });
  });

  it('does not claim the job is processing when the last check failed', async () => {
    mockResponses([httpError({ status: 503 })]);
    expect(await settle(waitForVideo())).toEqual({
      error: new Error(
        'Video did not finish within 5 minutes, and the last status check failed. Vadoo ID: 42'
      ),
    });
  });
});

describe('list errors', () => {
  it.each([
    [httpError({ status: 401 }), 'Failed to load themes. Check your connection.'],
    [httpError({ status: 403 }), 'Failed to load themes. Check your connection.'],
    [
      httpError({ status: 429 }),
      'Failed to load themes. Too many requests. Wait a minute and try again.',
    ],
    [
      httpError({ status: 500, body: { message: 'Down for maintenance' } }),
      'Failed to load themes. Vadoo says: Down for maintenance',
    ],
    [new TypeError('fetch failed'), 'Failed to load themes. Try again later.'],
    [{ error: 'Plan expired' }, 'Failed to load themes. Vadoo says: Plan expired'],
  ])('explains the failure (%#)', async (response, placeholder) => {
    mockResponses([response]);
    const state = await vadooCommon
      .themeDropdown({ width: 'half' })
      .options({ auth }, createMockActionContext({ propsValue: {} }));
    expect(state).toEqual({ disabled: true, options: [], placeholder });
  });

  it('uses the same messages for characters', async () => {
    mockResponses([httpError({ status: 429 })]);
    const state = await vadooAi
      .actions()
      ['generate_ai_image'].props['id'].options(
        { auth },
        createMockActionContext({ propsValue: {} })
      );
    expect(state.placeholder).toBe(
      'Failed to load characters. Too many requests. Wait a minute and try again.'
    );
  });
});

describe('Generate Video', () => {
  it('sends Custom Instructions under the documented name and the old one', async () => {
    const spy = mockResponses([{ vid: '42' }, { status: 'completed', url: 'u' }]);
    await settle(
      vadooAi.actions()['generate_video'].run({
        ...createMockActionContext({
          propsValue: { custom_instruction: 'Stormy sea', use_ai: '0' },
        }),
        auth,
      })
    );
    const request = spy.mock.calls[0][0];
    expect(request.method).toBe(HttpMethod.POST);
    expect(request.body).toEqual({
      custom_instruction: 'Stormy sea',
      custom_instructions: 'Stormy sea',
      use_ai: '0',
    });
  });
});

function waitForVideo() {
  return vadooCommon.waitForResult({
    apiKey: 'test-key',
    path: 'get_video_url',
    id: 42,
    label: 'Video',
  });
}

async function settle(
  promise: Promise<unknown>
): Promise<{ value: unknown } | { error: unknown }> {
  const settled = promise.then(
    (value) => ({ value }),
    (error: unknown) => ({ error })
  );
  await vi.advanceTimersByTimeAsync(6 * 60 * 1000);
  return settled;
}

function httpError({ status, body }: { status: number; body?: unknown }): HttpError {
  return new HttpError({}, { status, responseBody: body });
}

function mockResponses(responses: unknown[]) {
  let index = 0;
  return vi
    .spyOn(httpClient, 'sendRequest')
    .mockImplementation(async (_request: HttpRequest) => {
      const response = responses[Math.min(index, responses.length - 1)];
      index += 1;
      if (response instanceof Error) {
        throw response;
      }
      return { status: 200, headers: {}, body: response };
    });
}
