/**
 * @vitest-environment jsdom
 */
import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it, vi } from 'vitest';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock('i18next', () => ({
  t: (key: string) => key,
}));

vi.mock('sonner', () => ({ toast: { error: toastError } }));

vi.mock('@/components/ui/sonner', () => ({
  internalErrorMessage: () => 'Something went wrong on our side.',
}));

const { bulkDeleteFailureToast } = await import(
  '@/lib/bulk-delete-failure-toast'
);

const serverError = () =>
  new AxiosError('boom', '500', undefined, undefined, {
    status: 500,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

const showToast = (errors: unknown[]) => {
  toastError.mockClear();
  bulkDeleteFailureToast({
    title: "Couldn't delete 2 of 3 templates",
    failed: errors.map((error) => ({ error })),
  });
  return toastError.mock.calls[0];
};

describe('bulkDeleteFailureToast', () => {
  it.each([
    {
      name: 'a shared reason',
      errors: [new Error('In use'), new Error('In use')],
      expected: 'In use',
    },
    {
      name: 'the generic reason for server errors',
      errors: [serverError(), serverError()],
      expected: 'Something went wrong on our side.',
    },
    {
      name: 'no reason when failures differ',
      errors: [new Error('In use'), new Error('Not found')],
      expected: undefined,
    },
  ])('shows $name', ({ errors, expected }) => {
    const [, { description }] = showToast(errors);
    expect(description).toBe(expected);
  });
});
