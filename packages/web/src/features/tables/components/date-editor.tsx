import { t } from 'i18next';
import { useEffect, useRef, useState } from 'react';

import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { tableDateValueUtils } from '../utils/date-value';
import { useCellContext } from './cell-context';
import { CellEditorTrigger } from './cell-editor-trigger';

function getFormattedDate(date: string) {
  const parsed = tableDateValueUtils.parseCellValue(date);
  return parsed ? formatUtils.formatDateOnly(parsed) : '';
}
function DateEditor() {
  const { value, handleCellChange, setIsEditing, isEditing } = useCellContext();
  const initialDate = tableDateValueUtils.parseCellValue(value);
  const [date, setDate] = useState<Date | undefined>(initialDate);
  const [month, setMonth] = useState<Date | undefined>(initialDate);
  const [inputValue, setInputValue] = useState(getFormattedDate(value));
  const handleSelect = (newDate: Date | undefined) => {
    setDate(newDate);
    if (newDate) {
      setInputValue(formatUtils.formatDateOnly(newDate));
      handleCellChange(tableDateValueUtils.toCellValue(newDate));
      setIsEditing(false);
    }
  };

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isEditing) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else {
      setInputValue(getFormattedDate(value));
    }
  }, [isEditing]);
  return (
    <div className="h-full w-full" ref={containerRef}>
      <Popover
        open={isEditing}
        onOpenChange={(open) => {
          if (!open) {
            setIsEditing(false);
          }
        }}
      >
        <CellEditorTrigger isEditing={isEditing}>
          {isEditing && (
            <input
              ref={inputRef}
              placeholder={t('mm/dd/yyy')}
              value={inputValue}
              type="text"
              onClick={(e) => {
                e.stopPropagation();
              }}
              onChange={(e) => {
                setInputValue(e.target.value);
                const parsed = tableDateValueUtils.parseCellValue(
                  e.target.value,
                );
                setDate(parsed);
                if (parsed) {
                  setMonth(parsed);
                }
              }}
              onBlur={(e) => {
                if (!containerRef.current?.contains(e.target as Node)) {
                  handleCellChange(
                    date ? tableDateValueUtils.toCellValue(date) : '',
                  );
                }
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  handleCellChange(
                    date ? tableDateValueUtils.toCellValue(date) : '',
                  );
                  e.preventDefault();
                }
                if (e.key === 'Escape') {
                  setIsEditing(false);
                  e.preventDefault();
                }
              }}
              className={cn(
                'flex-1 h-full min-w-0',
                'border-none text-sm px-2',
                'focus:outline-hidden',
                'placeholder:text-gray-11',
                {
                  'border-transparent bg-transparent!': !isEditing,
                },
              )}
              autoComplete="off"
            />
          )}
          {!isEditing && (
            <div className="flex grow h-full min-w-0">
              {getFormattedDate(value)}
            </div>
          )}
        </CellEditorTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={date}
            month={month}
            onMonthChange={setMonth}
            onSelect={handleSelect}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

export { DateEditor };
