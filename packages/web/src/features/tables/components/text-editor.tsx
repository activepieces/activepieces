import { useEffect, useRef, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

import { useCellContext } from './cell-context';

const TextEditor = () => {
  const { value, handleCellChange, setIsEditing, isEditing } = useCellContext();
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const [inputValue, setInputValue] = useState(value);
  useEffect(() => {
    if (isEditing) {
      textAreaRef.current?.focus();
      setInputValue(value);
    } else {
      setInputValue(value);
    }
  }, [isEditing]);
  return (
    <div className="relative flex h-full w-full min-w-0 items-center">
      <div
        className={cn('min-w-0', {
          'w-full absolute top-0 z-50 border-2 border-accent-9 bg-panel shadow-(--over)':
            isEditing,
        })}
      >
        {isEditing && (
          <Textarea
            ref={textAreaRef}
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
            }}
            onBlur={() => {
              handleCellChange(inputValue);
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              e.stopPropagation();
              if (e.key === 'Enter' && !e.shiftKey) {
                handleCellChange(inputValue);
                e.preventDefault();
              }
              if (e.key === 'Escape') {
                setIsEditing(false);
                e.preventDefault();
              }
            }}
            minRows={4}
            maxRows={6}
            className={cn(
              'flex-1 h-full min-w-0 rounded-none',
              'border-none text-sm px-2 resize-none ',
              'focus:outline-hidden',
              'placeholder:text-gray-11',
            )}
            autoComplete="off"
          />
        )}
        {!isEditing && (
          <TextWithTooltip tooltipMessage={value}>
            <div className="min-w-0 truncate pr-2">
              {value?.replaceAll('\n', ' ')}
            </div>
          </TextWithTooltip>
        )}
      </div>
    </div>
  );
};
TextEditor.displayName = 'TextEditor';
export { TextEditor };
