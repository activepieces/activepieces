import { ChevronsUpDown } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function SortMenu<Value extends string>({
  value,
  onChange,
  options,
  testId,
}: {
  value: Value;
  onChange: (value: Value) => void;
  options: SortMenuOption<Value>[];
  testId?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid={testId}
          className="flex h-8 items-center gap-2 rounded-md border border-gray-6 px-3 text-sm leading-4 transition-colors hover:bg-gray-4"
        >
          {options.find((option) => option.value === value)?.label}
          <ChevronsUpDown size={14} className="text-gray-11" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => {
            const picked = options.find((option) => option.value === next);
            if (picked) onChange(picked.value);
          }}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export type SortMenuOption<Value extends string> = {
  value: Value;
  label: string;
};
