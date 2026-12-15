# Data grid

This folder is a copy of the Dice UI data grid, built on TanStack Table. Tables v2 (`src/features/tables-v2`) is its only user.

## Before you edit or add something here

Check the Dice UI data grid first, and do what it does:

- Docs: https://www.diceui.com/docs/components/data-grid
- Code: https://github.com/sadmann7/diceui

Dice UI already has many grid features. Copy its code and its approach; do not write a new one. A feature that is not in this folder can still be in Dice UI.

## What we removed from the Dice UI copy

We removed code that Tables v2 does not use. Each item is in Dice UI. Bring it back from there when a ticket needs it:

| Removed | Dice UI code | Ticket |
| --- | --- | --- |
| Find in the grid (Ctrl / ⌘ + F) | `data-grid-search.tsx` and the search state in `use-data-grid.ts` | ENG-1655 |
| "+N" badge for cells with many badges | `use-badge-overflow.ts` | ENG-1662 |
| Right-to-left layout | `direction.tsx` and the `dir` option of `useDataGrid` | ENG-1663 |
| Row heights medium, tall and extra tall | the row height options | none |

## What we changed from the Dice UI copy

| Changed | Dice UI | Here | Why |
| --- | --- | --- | --- |
| Undo stack | `undoStack` and `redoStack` inside the grid | Tables v2 owns the stack (`features/tables-v2/lib/table-v2-history.ts`). The grid reports each change as an entry in `onDataChange` (`historyEntry`, `mergesIntoLastEntry`), calls `onUndo` / `onRedo` for Ctrl+Z / Ctrl+Y, and replays one of its own entries with `table.applyHistoryEntry`. | Tables v2 keeps view and Field changes in the same stack, and the grid does not know them. |
| Date editor | A calendar only | `DataGridDateEditor` (`data-grid-date-inputs.tsx`): a typed date and time, a calendar with year and month buttons, and Clear. Tables v2 filters and the record sheet use it too. | One date editor everywhere, and a far date takes a few clicks, not one click per month. |
| Highlighted row | none | `DataGrid` takes `highlightedRowId`. That row gets the selected-row tint and a `data-highlighted` attribute, but it is not selected: `aria-selected` and the row selection stay as they are. | The Tables v2 record sheet marks the record it shows without opening the bulk-actions bar. |
| Write cells from outside the grid | none | `table.updateCells(updates)` writes values the same way as a cell edit (`updateEditableCells`), so `onDataChange` reports them with a history entry. | The Tables v2 record sheet saves through the grid, so the save status and undo work as for a cell edit. |
