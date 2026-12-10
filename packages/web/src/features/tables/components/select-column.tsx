import { t } from 'i18next';
import { useHeaderRowSelection, useRowSelection } from 'react-data-grid';

import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';

import { Row } from '../types/types';

export function SelectHeaderCell() {
  const { isRowSelected, isIndeterminate, onRowSelectionChange } =
    useHeaderRowSelection();

  return (
    <div className={cn('flex items-center justify-start h-full pl-4')}>
      <Checkbox
        aria-label={t('Select all records')}
        checked={
          isRowSelected ? true : isIndeterminate ? 'indeterminate' : false
        }
        onCheckedChange={(checked) => {
          onRowSelectionChange({ checked: checked === true });
        }}
      />
    </div>
  );
}

export function SelectCell({
  row,
  rowIndex,
  onClick,
}: {
  row: Row;
  rowIndex: number;
  onClick?: () => void;
}) {
  const { isRowSelected, onRowSelectionChange } = useRowSelection();
  return (
    <div
      className={cn('flex items-center justify-start h-full pl-4 group')}
      onClick={onClick}
    >
      <div
        className={cn('group-hover:block hidden', isRowSelected && '!block')}
      >
        <Checkbox
          aria-label={t('Select record')}
          checked={Boolean(isRowSelected)}
          onCheckedChange={(checked) => {
            onRowSelectionChange({
              row,
              checked: Boolean(checked),
              isShiftClick: false,
            });
          }}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
      <div
        className={cn(
          'group-hover:hidden block select-none text-xs text-gray-11 tabular-nums',
          isRowSelected && '!hidden',
        )}
      >
        {rowIndex}
      </div>
    </div>
  );
}
