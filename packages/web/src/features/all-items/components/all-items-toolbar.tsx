import { t } from 'i18next';
import { LayoutGrid, List } from 'lucide-react';

import { SortMenuOption } from '@/components/custom/sort-menu';
import { ViewToggleOption } from '@/components/custom/view-toggle';
import { cn } from '@/lib/utils';

import { AllItemsSort } from '../lib/all-items-entries';

export function SegmentedTabs<Value extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: Value; label: string; count: number }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <div className="flex h-8 items-center gap-[2px] rounded-full border border-gray-6 p-[3px]">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          data-testid={`all-items-tab-${option.value}`}
          onClick={() => onChange(option.value)}
          className={cn(
            'flex h-6 items-center gap-1.5 rounded-full px-2.5 text-sm leading-4 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-gray-8/50',
            option.value === value
              ? 'bg-gray-3 text-gray-12'
              : 'text-gray-11 hover:text-gray-12',
          )}
        >
          {option.label}
          <span className="text-xs text-gray-11">{option.count}</span>
        </button>
      ))}
    </div>
  );
}

function sortOptions(): SortMenuOption<AllItemsSort>[] {
  return [
    { value: 'updated', label: t('Recently updated') },
    { value: 'created', label: t('Recently created') },
    { value: 'name', label: t('Name') },
  ];
}

function viewOptions(): ViewToggleOption<AllItemsView>[] {
  return [
    { value: 'table', label: t('Table view'), icon: List },
    { value: 'cards', label: t('Card view'), icon: LayoutGrid },
  ];
}

export const allItemsToolbar = { sortOptions, viewOptions };

export type AllItemsView = 'table' | 'cards';
