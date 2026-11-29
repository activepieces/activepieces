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
  it('uses the title as given and shows a shared reason', () => {
    const [title, { description }] = showToast([
      new Error('In use'),
      new Error('In use'),
    ]);
    expect(title).toBe("Couldn't delete 2 of 3 templates");
    expect(description).toBe('In use');
  });

  it('falls back to the generic reason for server errors', () => {
    const [, { description }] = showToast([serverError(), serverError()]);
    expect(description).toBe('Something went wrong on our side.');
  });

  it('drops the reason when failures have different reasons', () => {
    const [, { description }] = showToast([
      new Error('In use'),
      new Error('Not found'),
    ]);
    expect(description).toBeUndefined();
  });
});
