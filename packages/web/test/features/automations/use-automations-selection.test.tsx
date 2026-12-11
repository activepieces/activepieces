// @vitest-environment jsdom
import { PopulatedFlow } from '@activepieces/shared';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useAutomationsSelection } from '@/features/automations/hooks/use-automations-selection';
import { ListItem } from '@/features/automations/lib/types';
import { automationsUtils } from '@/features/automations/lib/utils';

function flow(id: string, projectId: string): ListItem {
  return automationsUtils.flowToItem({
    id,
    projectId,
    folderId: null,
    updated: '2026-01-01',
    version: { displayName: id },
  } as unknown as PopulatedFlow);
}

const items = [flow('a', 'here'), flow('b', 'here'), flow('c', 'elsewhere')];
const isSelectable = (item: ListItem) => item.data.projectId === 'here';

describe('useAutomationsSelection', () => {
  it('select all leaves out rows that cannot be selected', () => {
    const { result } = renderHook(() =>
      useAutomationsSelection({ visibleItems: items, isSelectable }),
    );
    act(() => result.current.toggleAllSelection());
    expect([...result.current.selectedItems.keys()]).toEqual(['a', 'b']);
    expect(result.current.headerState).toBe(true);
  });

  it('ignores a toggle on a row that cannot be selected', () => {
    const { result } = renderHook(() =>
      useAutomationsSelection({ visibleItems: items, isSelectable }),
    );
    act(() => result.current.toggleItemSelection(items[2]));
    expect(result.current.selectedItems.size).toBe(0);
  });
});
