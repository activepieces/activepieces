// @vitest-environment jsdom
import { FieldType, TableV2FieldResponse } from '@activepieces/shared';
import { fireEvent, render, screen, within } from '@testing-library/react';
import i18next from 'i18next';
import ICU from 'i18next-icu';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { TableV2Grid } from '@/features/tables-v2/components/table-v2-grid';

const fetchNextPage = vi.fn(() => Promise.resolve());

vi.mock('@/features/tables-v2/hooks/tables-v2-hooks', () => ({
  tablesV2Hooks: {
    useRecordPages: () => ({
      data: {
        pages: [
          {
            data: [
              {
                id: 'r1',
                created: '2026-12-01T00:00:00.000Z',
                updated: '2026-12-01T00:00:00.000Z',
                fields: {},
              },
            ],
            next: 'cursor-1',
            previous: null,
          },
        ],
        pageParams: [undefined],
      },
      isError: true,
      isPending: false,
      hasNextPage: true,
      isFetchingNextPage: false,
      isFetchNextPageError: true,
      fetchNextPage,
      refetch: vi.fn(),
    }),
  },
}));

describe('TableV2Grid', () => {
  beforeAll(async () => {
    await i18next.use(ICU).init({
      lng: 'en',
      keySeparator: false,
      nsSeparator: false,
      resources: {},
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {
          return undefined;
        }
        unobserve() {
          return undefined;
        }
        disconnect() {
          return undefined;
        }
      },
    );
  });

  it('offers a retry below the loaded records when the next page fails', () => {
    render(<TableV2Grid tableExternalId="table-1" fields={FIELDS} />);

    const alert = screen.getByRole('alert');
    expect(readText(alert)).toBe("Couldn't load more recordsTry again");

    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });
});

function readText(element: HTMLElement): string | null {
  return element.textContent;
}

const FIELDS: TableV2FieldResponse[] = [
  {
    id: 'f1',
    created: '2026-12-01T00:00:00.000Z',
    updated: '2026-12-01T00:00:00.000Z',
    tableId: 'table-1',
    externalId: 'name',
    name: 'Name',
    type: FieldType.TEXT,
    description: null,
    position: 0,
  },
];
