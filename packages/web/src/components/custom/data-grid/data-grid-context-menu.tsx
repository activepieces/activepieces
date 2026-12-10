'use client';

import {
  type ReactTable,
  type RowData,
  Subscribe,
} from '@tanstack/react-table';
import { t } from 'i18next';
import {
  ClipboardPasteIcon,
  CopyIcon,
  EraserIcon,
  ScissorsIcon,
} from 'lucide-react';
import * as React from 'react';
import { createPortal } from 'react-dom';

import type { DataGridFeatures } from '@/components/custom/data-grid/lib/data-grid-features';
import type { ContextMenuState } from '@/components/custom/data-grid/lib/data-grid-types';
import { Shortcut } from '@/components/custom/shortcut';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface DataGridContextMenuProps<TData extends RowData> {
  table: ReactTable<DataGridFeatures, TData, unknown>;
  dataGridRef: React.RefObject<HTMLDivElement | null>;
}

export function DataGridContextMenu<TData extends RowData>(
  props: DataGridContextMenuProps<TData>,
) {
  return (
    <Subscribe source={props.table.atoms.contextMenu}>
      {(contextMenu) =>
        contextMenu.open ? (
          <ContextMenu {...props} contextMenu={contextMenu} />
        ) : null
      }
    </Subscribe>
  );
}

interface ContextMenuProps<TData extends RowData>
  extends DataGridContextMenuProps<TData> {
  contextMenu: ContextMenuState;
}

const ContextMenu = React.memo(ContextMenuImpl, (prev, next) => {
  if (prev.contextMenu.open !== next.contextMenu.open) return false;
  if (!next.contextMenu.open) return true;
  return (
    prev.contextMenu.x === next.contextMenu.x &&
    prev.contextMenu.y === next.contextMenu.y
  );
}) as typeof ContextMenuImpl;

function ContextMenuImpl<TData extends RowData>({
  table,
  dataGridRef,
  contextMenu,
}: ContextMenuProps<TData>) {
  const triggerStyle = React.useMemo<React.CSSProperties>(
    () => ({
      position: 'fixed',
      left: `${contextMenu.x}px`,
      top: `${contextMenu.y}px`,
      width: '1px',
      height: '1px',
      padding: 0,
      margin: 0,
      border: 'none',
      background: 'transparent',
      pointerEvents: 'none',
      opacity: 0,
    }),
    [contextMenu.x, contextMenu.y],
  );

  const onCloseAutoFocus = React.useCallback(
    (event: Event) => {
      event.preventDefault();
      const focusedCell = table.getFocusedCell();
      if (focusedCell && table.options.onCellFocus) {
        table.options.onCellFocus({
          rowId: focusedCell.row.id,
          columnId: focusedCell.column.id,
        });
        return;
      }
      dataGridRef.current?.focus();
    },
    [table, dataGridRef],
  );

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) table.closeContextMenu();
    },
    [table],
  );

  const readOnly = !!table.options.readOnly;

  const onCopy = React.useCallback(() => {
    table.copySelectedCells().catch(() => undefined);
  }, [table]);

  const onCut = React.useCallback(() => {
    table.cutSelectedCells().catch(() => undefined);
  }, [table]);

  const onPaste = React.useCallback(() => {
    table.pasteCells().catch(() => undefined);
  }, [table]);

  const onClear = React.useCallback(() => {
    const cells = table.getSelectedCells();
    if (cells.length === 0) return;

    table.clearCells(cells);
  }, [table]);

  return (
    <DropdownMenu open={contextMenu.open} onOpenChange={onOpenChange}>
      {createPortal(
        <DropdownMenuTrigger style={triggerStyle} />,
        document.body,
      )}
      <DropdownMenuContent
        data-grid-popover=""
        align="start"
        className="w-48"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DropdownMenuItem onSelect={onCopy}>
          <CopyIcon />
          {t('Copy')}
          <Shortcut
            variant="compact"
            shortcutKey="C"
            withCtrl
            className="ms-auto"
          />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCut} disabled={readOnly}>
          <ScissorsIcon />
          {t('Cut')}
          <Shortcut
            variant="compact"
            shortcutKey="X"
            withCtrl
            className="ms-auto"
          />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onPaste} disabled={readOnly}>
          <ClipboardPasteIcon />
          {t('Paste')}
          <Shortcut
            variant="compact"
            shortcutKey="V"
            withCtrl
            className="ms-auto"
          />
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onClear} disabled={readOnly}>
          <EraserIcon />
          {t('Clear')}
          <Shortcut
            variant="compact"
            shortcutKey={t('Delete')}
            className="ms-auto"
          />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
