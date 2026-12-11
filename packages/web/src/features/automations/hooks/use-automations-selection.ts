import { useCallback, useMemo, useState } from 'react';

import { ListItem, SelectedItemsMap } from '../lib/types';

export function useAutomationsSelection({
  visibleItems,
  isSelectable,
}: {
  visibleItems: ListItem[];
  isSelectable: (item: ListItem) => boolean;
}) {
  const selectableItems = useMemo(
    () => visibleItems.filter(isSelectable),
    [visibleItems, isSelectable],
  );
  const [rawSelection, setSelectedItems] = useState<SelectedItemsMap>(
    new Map(),
  );
  const selectedItems = useMemo(() => {
    const selectableIds = new Set(selectableItems.map((item) => item.id));
    return new Map([...rawSelection].filter(([id]) => selectableIds.has(id)));
  }, [rawSelection, selectableItems]);

  const toggleItemSelection = useCallback(
    (item: ListItem) => {
      if (!isSelectable(item)) return;
      setSelectedItems((prev) => {
        const next = new Map(prev);
        if (next.has(item.id)) {
          next.delete(item.id);
        } else {
          next.set(item.id, item);
        }
        return next;
      });
    },
    [isSelectable],
  );

  const allSelected =
    selectableItems.length > 0 &&
    selectableItems.every((item) => selectedItems.has(item.id));

  const toggleAllSelection = useCallback(() => {
    setSelectedItems(
      allSelected
        ? new Map()
        : new Map(selectableItems.map((item) => [item.id, item])),
    );
  }, [allSelected, selectableItems]);

  const clearSelection = useCallback(() => setSelectedItems(new Map()), []);

  const headerState: boolean | 'indeterminate' = allSelected
    ? true
    : selectedItems.size > 0
    ? 'indeterminate'
    : false;

  return {
    selectedItems,
    toggleItemSelection,
    toggleAllSelection,
    clearSelection,
    headerState,
  };
}

export function getSelectedIdsByType(selected: SelectedItemsMap) {
  const items = [...selected.values()];
  return {
    flowIds: items.filter((item) => item.type === 'flow').map((i) => i.id),
    tableIds: items.filter((item) => item.type === 'table').map((i) => i.id),
    agentIds: items.filter((item) => item.type === 'agent').map((i) => i.id),
  };
}
