import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, httpClient } from '@activepieces/pieces-common';
import { createBill } from '../src/lib/actions/create-bill';
import { getBill } from '../src/lib/actions/get-bill';

const rateLimitBody = { error: { type: 'RateLimit', message: ['Too many requests'] } };
const auth = { type: 'SECRET_TEXT', secret_text: 'live-secret-key' };

async function runAndCatch(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('expected the step to fail');
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Billplz failed steps keep the vendor HTTP status', () => {
  it('Create Bill rethrows the HttpError with its status and body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 429, responseBody: rateLimitBody }),
    );
    const error = await runAndCatch(() =>
      createBill.run({
        auth,
        propsValue: {
          collection_id: 'inbmmepb',
          email: 'api@billplz.com',
          name: 'Sara',
          amount: 2,
          description: 'Maecenas eu placerat ante.',
          callback_url: 'http://example.com/webhook/',
          deliver: false,
        },
      } as never),
    );
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).response).toEqual({ status: 429, body: rateLimitBody });
  });

  it('Get Bill rethrows the HttpError with its status and body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(undefined, { status: 429, responseBody: rateLimitBody }),
    );
    const error = await runAndCatch(() =>
      getBill.run({ auth, propsValue: { bill_id: '8X0Iyzaw' } } as never),
    );
    expect(error).toBeInstanceOf(HttpError);
    expect((error as HttpError).response).toEqual({ status: 429, body: rateLimitBody });
  });
});
