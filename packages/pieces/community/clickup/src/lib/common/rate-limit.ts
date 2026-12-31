import { HttpError } from '@activepieces/pieces-common';

async function retry<T>({ request }: { request: () => Promise<T> }): Promise<T> {
  for (const delay of RATE_LIMIT_DELAYS_MS) {
    try {
      return await request();
    } catch (error) {
      if (!isRateLimited(error)) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return request();
}

function isRateLimited(error: unknown): boolean {
  return error instanceof HttpError && error.response.status === 429;
}

const RATE_LIMIT_DELAYS_MS = [5_000, 10_000, 20_000, 25_000];

export const clickUpRateLimit = { retry, isRateLimited };
