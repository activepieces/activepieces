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
import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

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
import {
  ConfirmationDeleteDialog,
  ConfirmationDeleteDialogProps,
} from '@/components/custom/delete-dialog';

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

function openAndConfirm(
  request: () => Promise<void>,
  innerMeta: MutationMeta = { inlineError: true },
) {
  render(
    <QueryClientProvider client={queryClient}>
      <DialogWithInnerHook request={request} innerMeta={innerMeta} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ConfirmationDeleteDialog', () => {
  it.each([
    { innerMeta: { inlineError: true }, toasts: 0 },
    { innerMeta: {}, toasts: 1 },
  ])(
    'keeps the dialog open with the reason inline; inner mutation $innerMeta toasts $toasts times',
    async ({ innerMeta, toasts }) => {
      openAndConfirm(() => Promise.reject(serverError), innerMeta);

      await screen.findByText('Piece is in use');
      expect(screen.queryAllByRole('dialog')).toHaveLength(1);
      expect(toastMock.error).toHaveBeenCalledTimes(toasts);
    },
  );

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

  it('clears the failure when the dialog is opened again', async () => {
    openAndConfirm(() => Promise.reject(serverError));
    await screen.findByText('Piece is in use');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(screen.queryAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByText('Piece is in use')).toBeNull();
  });

  it('names the removed item in the success toast', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <ConfirmationDeleteDialog
          title="Delete key"
          message="Sure?"
          buttonText="Delete"
          showToast
          entityName="Production key"
          mutationFn={() => Promise.resolve()}
        >
          <button>Open</button>
        </ConfirmationDeleteDialog>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(toastMock.success).toHaveBeenCalledWith('Removed Production key'),
    );
  });

  it('needs an entity name to show the success toast', () => {
    const base = {
      title: 'Delete key',
      message: 'Sure?',
      mutationFn: () => Promise.resolve(),
    };
    expectTypeOf({
      ...base,
      showToast: true as const,
    }).not.toExtend<ConfirmationDeleteDialogProps>();
    expectTypeOf({
      ...base,
      showToast: true as const,
      entityName: 'Production key',
    }).toExtend<ConfirmationDeleteDialogProps>();
    expectTypeOf(base).toExtend<ConfirmationDeleteDialogProps>();
    expect(base.title).toBe('Delete key');
  });
});
