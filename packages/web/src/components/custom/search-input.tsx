import { t } from 'i18next';
import { Search, X } from 'lucide-react';
import * as React from 'react';

import { Input, inputClass } from '@/components/ui/input';
import { cn } from '@/lib/utils';

import { SelectUtilButton } from './select-util-button';

export type SearchInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'size'
> & {
  onChange: (value: string) => void;
  variant?: 'default' | 'pill';
};

const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ type, placeholder = t('Search'), variant = 'default', ...props }, ref) => {
    const inputRef = React.useRef<HTMLInputElement>(null);

    React.useImperativeHandle(ref, () => inputRef.current!);

    return (
      <div
        className={cn(
          variant === 'pill'
            ? 'flex h-8 w-[180px] shrink-0 items-center gap-2 rounded-full border border-gray-6 bg-gray-3 px-3'
            : cn(
                'grow flex items-center gap-2 w-full bg-gray-1 px-3 box-border',
                inputClass,
              ),
        )}
      >
        <Search
          className={cn(
            'shrink-0',
            variant === 'pill' ? 'size-3.5 text-gray-11' : 'size-4 opacity-50',
          )}
        ></Search>
        <Input
          {...props}
          type={type}
          ref={inputRef}
          className={cn(
            'border-0 focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none p-0 bg-transparent dark:bg-transparent',
            variant === 'pill' &&
              'h-auto rounded-none text-xs leading-4 md:text-xs',
          )}
          placeholder={placeholder}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {variant === 'default' && props.value !== '' && (
          <SelectUtilButton
            tooltipText={t('Clear')}
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              props.onChange('');
              inputRef.current?.focus();
            }}
            Icon={X}
          ></SelectUtilButton>
        )}
      </div>
    );
  },
);
SearchInput.displayName = 'SearchInput';

export { SearchInput };
