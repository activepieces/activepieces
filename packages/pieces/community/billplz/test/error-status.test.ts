import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpError, httpClient } from '@activepieces/pieces-common';
import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  createMockActionContext,
  SecretTextProperty,
} from '@activepieces/pieces-framework';
import { billplz } from '../src';
import { createBill } from '../src/lib/actions/create-bill';
import { getBill } from '../src/lib/actions/get-bill';

const rateLimitBody = { error: { type: 'RateLimit', message: ['Too many requests'] } };
const auth: SecretTextConnection = { type: AppConnectionType.SECRET_TEXT, secret_text: 'live-secret-key' };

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
  it('registers Create Bill and Get Bill on the piece', () => {
    expect(billplz.getAction('create_bill')).toBe(createBill);
    expect(billplz.getAction('get_bill')).toBe(getBill);
  });

  it('Create Bill rethrows the HttpError with its status and body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError({}, { status: 429, responseBody: rateLimitBody }),
    );
    const error = await runAndCatch(() =>
      createBill.run({
        ...createMockActionContext<typeof createBill.props>({
          propsValue: {
            collection_id: 'inbmmepb',
            email: 'api@billplz.com',
            mobile: undefined,
            name: 'Sara',
            amount: 2,
            description: 'Maecenas eu placerat ante.',
            callback_url: 'http://example.com/webhook/',
            due_at: undefined,
            redirect_url: undefined,
            deliver: false,
            reference_1_label: undefined,
            reference_1: undefined,
            reference_2_label: undefined,
            reference_2: undefined,
          },
        }),
        auth,
      }),
    );
    expect(error).toBeInstanceOf(HttpError);
    expect(error instanceof HttpError ? error.response : undefined).toEqual({ status: 429, body: rateLimitBody });
  });

  it('Get Bill rethrows the HttpError with its status and body', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(undefined, { status: 429, responseBody: rateLimitBody }),
    );
    const error = await runAndCatch(() =>
      getBill.run({
        ...createMockActionContext<typeof getBill.props>({ propsValue: { bill_id: '8X0Iyzaw' } }),
        auth,
      }),
    );
    expect(error).toBeInstanceOf(HttpError);
    expect(error instanceof HttpError ? error.response : undefined).toEqual({ status: 429, body: rateLimitBody });
  });
});

type SecretTextConnection = AppConnectionValueForAuthProperty<SecretTextProperty<true>>;
