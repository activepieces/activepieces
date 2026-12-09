import { PieceSelectorTabConfig } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { pieceSelectorEditUtils } from '@/features/pieces/utils/piece-selector-edit-utils';

const tab: PieceSelectorTabConfig = {
  id: 'tab',
  kind: 'CUSTOM',
  title: 'Finance',
  hidden: false,
  pieceNames: ['loose'],
  sections: [
    { id: 'a', title: 'Accounting', pieceNames: ['quickbooks', 'sheets'] },
    { id: 'b', title: 'Payments', pieceNames: ['stripe'] },
  ],
};

const groups = (value: PieceSelectorTabConfig) => [
  value.pieceNames,
  ...(value.sections ?? []).map((section) => [section.id, section.pieceNames]),
];

describe('pieceSelectorEditUtils.addPiece', () => {
  it('appends a new piece to the group', () => {
    const result = pieceSelectorEditUtils.addPiece({
      tab,
      groupId: 'b',
      pieceName: 'paypal',
    });
    expect(result.sections?.[1].pieceNames).toEqual(['stripe', 'paypal']);
  });

  it('moves a piece that is already in another group of the tab', () => {
    const result = pieceSelectorEditUtils.addPiece({
      tab,
      groupId: 'a',
      pieceName: 'stripe',
    });
    expect(groups(result)).toEqual([
      ['loose'],
      ['a', ['quickbooks', 'sheets', 'stripe']],
      ['b', []],
    ]);
  });
});

describe('pieceSelectorEditUtils.moveRow', () => {
  it('moves a piece across a section heading into the next section', () => {
    const rows = pieceSelectorEditUtils.toRows(tab);
    const from = rows.findIndex((row) => row.id === 'piece:a:sheets');
    const to = rows.findIndex((row) => row.id === 'section:b');
    expect(
      groups(
        pieceSelectorEditUtils.moveRow({
          tab,
          activeIndex: from,
          overIndex: to,
        }),
      ),
    ).toEqual([['loose'], ['a', ['quickbooks']], ['b', ['sheets', 'stripe']]]);
  });

  it('makes a piece loose when it lands above the first section', () => {
    const rows = pieceSelectorEditUtils.toRows(tab);
    const from = rows.findIndex((row) => row.id === 'piece:b:stripe');
    expect(
      groups(
        pieceSelectorEditUtils.moveRow({
          tab,
          activeIndex: from,
          overIndex: 0,
        }),
      ),
    ).toEqual([
      ['stripe', 'loose'],
      ['a', ['quickbooks', 'sheets']],
      ['b', []],
    ]);
  });

  it('moves a whole section when its heading is dragged', () => {
    const rows = pieceSelectorEditUtils.toRows(tab);
    const from = rows.findIndex((row) => row.id === 'section:b');
    const to = rows.findIndex((row) => row.id === 'piece:a:quickbooks');
    expect(
      groups(
        pieceSelectorEditUtils.moveRow({
          tab,
          activeIndex: from,
          overIndex: to,
        }),
      ),
    ).toEqual([['loose'], ['b', ['stripe']], ['a', ['quickbooks', 'sheets']]]);
  });

  it('keeps the tab when an index is out of range', () => {
    expect(
      pieceSelectorEditUtils.moveRow({ tab, activeIndex: 0, overIndex: 99 }),
    ).toBe(tab);
  });
});
