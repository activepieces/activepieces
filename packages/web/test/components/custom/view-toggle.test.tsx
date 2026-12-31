/**
 * @vitest-environment jsdom
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { LayoutGrid, List } from 'lucide-react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ViewToggle } from '@/components/custom/view-toggle';

describe('ViewToggle', () => {
  it('marks the current view and reports a new pick', () => {
    const onChange = vi.fn();
    render(
      <ViewToggle
        value="table"
        onChange={onChange}
        options={[
          { value: 'table', label: 'Table view', icon: List },
          { value: 'cards', label: 'Card view', icon: LayoutGrid },
        ]}
        testIdPrefix="list-view"
      />,
    );

    expect(
      screen
        .getAllByRole('button')
        .map((button) => [
          button.getAttribute('aria-label'),
          button.getAttribute('aria-pressed'),
          button.getAttribute('data-testid'),
        ]),
    ).toEqual([
      ['Table view', 'true', 'list-view-table'],
      ['Card view', 'false', 'list-view-cards'],
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Card view' }));
    expect(onChange).toHaveBeenCalledWith('cards');
  });
});
