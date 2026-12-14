/**
 * @vitest-environment jsdom
 */
import { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { expect, it, vi } from 'vitest';

vi.mock('i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('i18next')>()),
  t: (key: string) => key,
}));

import { queryClient } from '@/app/query-client';

it('logs only the status, code and url of a failed request', async () => {
  const consoleError = vi
    .spyOn(console, 'error')
    .mockImplementation(() => undefined);
  const failed = new AxiosError(
    'Request failed',
    'ERR_BAD_RESPONSE',
    {
      url: '/v1/platforms',
      headers: { Authorization: 'Bearer secret' },
    } as unknown as InternalAxiosRequestConfig,
    undefined,
    { status: 500, data: { message: 'db exploded' } } as AxiosResponse,
  );
  await queryClient
    .getMutationCache()
    .build(queryClient, { mutationFn: () => Promise.reject(failed) })
    .execute(undefined)
    .catch(() => undefined);

  expect(consoleError).toHaveBeenCalledWith('internalErrorToast', {
    status: 500,
    code: 'ERR_BAD_RESPONSE',
    url: '/v1/platforms',
  });
  expect(JSON.stringify(consoleError.mock.calls)).not.toContain('secret');
});
