/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import {
  MutationMeta,
  QueryClientProvider,
  useMutation,
} from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError, AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { toastMock } = vi.hoisted(() => ({
  toastMock: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('sonner', () => ({ toast: toastMock }));

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, string>) =>
    Object.entries(values ?? {}).reduce(
      (text, [name, value]) => text.replace(`{${name}}`, value),
      key,
    ),
}));

import { queryClient } from '@/app/query-client';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';

const serverError = new AxiosError(
  'Request failed',
  '400',
  undefined,
  undefined,
  {
    status: 400,
    data: { code: 'VALIDATION', params: { message: 'Piece is in use' } },
  } as AxiosResponse,
);

function DialogWithInnerHook({
  request,
  innerMeta,
}: {
  request: () => Promise<void>;
  innerMeta?: MutationMeta;
}) {
  const inner = useMutation({ mutationFn: request, meta: innerMeta });
  return (
    <ConfirmationDeleteDialog
      title="Delete piece"
      message="Sure?"
      buttonText="Delete"
      cancelButtonText="Cancel"
      mutationFn={() => inner.mutateAsync()}
    >
      <button>Open</button>
    </ConfirmationDeleteDialog>
  );
}

function openAndConfirm(request: () => Promise<void>) {
  open(request);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
}

function open(request: () => Promise<void>) {
  render(
    <QueryClientProvider client={queryClient}>
      <DialogWithInnerHook
        request={request}
        innerMeta={{ inlineError: true }}
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ConfirmationDeleteDialog', () => {
  it('keeps the dialog open with the reason inline, without a toast', async () => {
    openAndConfirm(() => Promise.reject(serverError));

    await screen.findByText('Piece is in use');
    expect(screen.queryAllByRole('dialog')).toHaveLength(1);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it('sends one request when confirm is clicked twice quickly', async () => {
    const request = vi.fn(() => new Promise<void>(() => undefined));
    open(request);

    const confirm = screen.getByRole('button', { name: 'Delete' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('cannot be closed while the request is pending', async () => {
    let finish: () => void = () => undefined;
    openAndConfirm(() => new Promise<void>((resolve) => (finish = resolve)));

    const cancel = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Cancel',
    });
    await waitFor(() => expect(cancel.disabled).toBe(true));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryAllByRole('dialog')).toHaveLength(1);

    finish();
    await waitFor(() =>
      expect(screen.queryAllByRole('dialog')).toHaveLength(0),
    );
  });
});
