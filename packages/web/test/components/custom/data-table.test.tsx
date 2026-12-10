/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-enabled-disabled -- @testing-library/jest-dom is not a dependency of packages/web */
/* eslint-disable jest-dom/prefer-to-have-text-content -- @testing-library/jest-dom is not a dependency of packages/web */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useMemo, useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { queryClient } from '@/app/query-client';
import { DataTable } from '@/components/custom/data-table';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';

type Row = { id: string; name: string };

const page = {
  data: [{ id: 'row-1', name: 'First' }],
  next: null,
  previous: null,
};

function Page({
  request,
  memoizeColumns,
}: {
  request: () => Promise<void>;
  memoizeColumns: boolean;
}) {
  const [renders, setRenders] = useState(0);
  const remove = useMutation({
    mutationFn: request,
    meta: { inlineError: true },
  });
  const memoizedColumns = useMemo(() => nameColumns(), []);
  const columns = memoizeColumns ? memoizedColumns : nameColumns();
  return (
    <>
      <button onClick={() => setRenders(renders + 1)}>Re-render</button>
      <DataTable
        columns={columns}
        page={page}
        isLoading={false}
        isError={false}
        errorStateEntity="rows"
        emptyStateTextTitle="No rows"
        emptyStateTextDescription="None"
        emptyStateIcon={null}
        selectColumn
        actions={[
          (row) => (
            <ConfirmationDeleteDialog
              title={`Delete ${row.name}`}
              message="Sure?"
              buttonText="Delete"
              cancelButtonText="Cancel"
              mutationFn={() => remove.mutateAsync()}
            >
              <button>Open delete</button>
            </ConfirmationDeleteDialog>
          ),
        ]}
      />
    </>
  );
}

function nameColumns() {
  return [
    {
      accessorKey: 'name',
      cell: ({ row }: { row: { original: Row } }) => (
        <span>{row.original.name}</span>
      ),
    },
  ];
}

function mount(request: () => Promise<void>, memoizeColumns: boolean) {
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Page request={request} memoizeColumns={memoizeColumns} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DataTable', () => {
  it.each([{ memoizeColumns: true }, { memoizeColumns: false }])(
    'keeps a confirm dialog in a row open while the page re-renders during its request (memoizeColumns $memoizeColumns)',
    async ({ memoizeColumns }) => {
      let finish: () => void = () => undefined;
      mount(
        () => new Promise<void>((resolve) => (finish = resolve)),
        memoizeColumns,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Open delete' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() =>
        expect(
          screen.getByRole<HTMLButtonElement>('button', { name: 'Cancel' })
            .disabled,
        ).toBe(true),
      );
      fireEvent.click(screen.getByText('Re-render'));

      expect(screen.getByRole('dialog').textContent).toContain('Delete First');
      finish();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    },
  );
});
