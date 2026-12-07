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
