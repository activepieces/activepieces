/**
 * @vitest-environment jsdom
 */
import {
  AxiosError,
  AxiosResponse,
  CanceledError,
  InternalAxiosRequestConfig,
} from 'axios';
import { beforeEach, expect, it, vi } from 'vitest';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('i18next')>()),
  t: (key: string) => key,
}));

vi.mock('sonner', async (importOriginal) => ({
  ...(await importOriginal<typeof import('sonner')>()),
  toast: { error: toastError },
}));

import { queryClient } from '@/app/query-client';

beforeEach(() => {
  toastError.mockClear();
});

it('toasts the reason of a failed mutation under its title', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const forbidden = new AxiosError(
    'Request failed',
    undefined,
    undefined,
    undefined,
    {
      status: 403,
      data: {
        code: 'AUTHORIZATION',
        params: { message: 'not owned by current project' },
      },
    } as AxiosResponse,
  );
  await queryClient
    .getMutationCache()
    .build(queryClient, {
      mutationFn: () => Promise.reject(forbidden),
      meta: { errorTitle: "Couldn't remove the key" },
    })
    .execute(undefined)
    .catch(() => undefined);

  expect(toastError).toHaveBeenCalledTimes(1);
  expect(toastError).toHaveBeenCalledWith(
    "Couldn't remove the key",
    expect.objectContaining({
      description: "You don't have permission to do this.",
    }),
  );
});

it('does not toast a cancelled request', async () => {
  await queryClient
    .getMutationCache()
    .build(queryClient, {
      mutationFn: () => Promise.reject(new CanceledError()),
    })
    .execute(undefined)
    .catch(() => undefined);

  expect(toastError).not.toHaveBeenCalled();
});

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
  expect(toastError).toHaveBeenCalledWith(
    'Something went wrong',
    expect.objectContaining({
      description: 'Something went wrong on our side.',
    }),
  );
});
