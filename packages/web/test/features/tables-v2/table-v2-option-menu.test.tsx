// @vitest-environment jsdom
import { ColorName, TableV2FieldOptionResponse } from '@activepieces/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('i18next', () => ({ t: (key: string) => key }));

import { TableV2OptionMenu } from '@/features/tables-v2/components/table-v2-option-menu';
import { TableV2ViewStoreProvider } from '@/features/tables-v2/components/table-v2-view-store-provider';

describe('Tables v2 option menu', () => {
  it('changes the option colour without passing the click to the row that holds the menu', async () => {
    const onUpdate = vi.fn();
    const onRowClick = vi.fn();
    renderMenu({ onUpdate, onRowClick });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Open option menu' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Red' }));

    expect(onUpdate).toHaveBeenCalledWith({ ...OPTION, color: ColorName.RED });
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('keeps a click in the name input inside the menu', async () => {
    const onRowClick = vi.fn();
    renderMenu({ onUpdate: vi.fn(), onRowClick });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Open option menu' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('textbox', { name: 'Option name' }));

    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('checks Orange for an option stored as DEEP_ORANGE', async () => {
    renderMenu({
      onUpdate: vi.fn(),
      onRowClick: vi.fn(),
      option: { ...OPTION, color: ColorName.DEEP_ORANGE },
    });

    fireEvent.keyDown(screen.getByRole('button', { name: 'Open option menu' }), { key: 'Enter' });

    expect(countIcons(await screen.findByRole('menuitem', { name: 'Orange' }))).toBe(1);
    expect(countIcons(screen.getByRole('menuitem', { name: 'Default' }))).toBe(0);
  });
});

function renderMenu({ onUpdate, onRowClick, option = OPTION }: RenderMenuParams) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TableV2ViewStoreProvider tableExternalId="orders">
        <div role="option" aria-selected={false} onClick={onRowClick}>
          <TableV2OptionMenu
            fieldExternalId="status"
            option={option}
            optionValues={[option.value]}
            onUpdate={onUpdate}
          >
            <button type="button" aria-label="Open option menu" />
          </TableV2OptionMenu>
        </div>
      </TableV2ViewStoreProvider>
    </QueryClientProvider>,
  );
}

function countIcons(element: HTMLElement): number {
  return element.querySelectorAll('svg').length;
}

const OPTION: TableV2FieldOptionResponse = { id: 'opt_open', value: 'Open', color: null };

type RenderMenuParams = {
  onUpdate: (option: TableV2FieldOptionResponse) => void;
  onRowClick: () => void;
  option?: TableV2FieldOptionResponse;
};
