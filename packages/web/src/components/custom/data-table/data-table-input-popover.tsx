import { t } from 'i18next';
import { SearchIcon, X } from 'lucide-react';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

import { Input } from '@/components/ui/input';

const DEBOUNCE_MS = 500;

const DataTableInputPopover = ({
  title,
  filterValue,
  handleFilterChange,
}: DataTableInputPopoverProps) => {
  const [searchQuery, setSearchQuery] = useState(filterValue);
  const [syncedValue, setSyncedValue] = useState(filterValue);
  const debouncedFilterChange = useDebouncedCallback(
    handleFilterChange,
    DEBOUNCE_MS,
  );

  if (filterValue !== syncedValue) {
    setSyncedValue(filterValue);
    if (filterValue !== searchQuery) {
      setSearchQuery(filterValue);
    }
  }

  const label = title
    ? t('Search by {field}', { field: title.toLowerCase() })
    : t('Search');

  const onSearchChange = (value: string) => {
    setSearchQuery(value);
    debouncedFilterChange(value);
  };

  const clear = () => {
    debouncedFilterChange.cancel();
    setSearchQuery('');
    handleFilterChange('');
  };

  return (
    <div className="relative min-w-0 flex-1 md:w-56 md:flex-none">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-gray-11" />
      <Input
        type="search"
        aria-label={label}
        placeholder={t('Search')}
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        className="h-8 pr-8 pl-8 [&::-webkit-search-cancel-button]:hidden"
      />
      {searchQuery && (
        <button
          type="button"
          aria-label={t('Clear search')}
          onClick={clear}
          className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-gray-11 hover:bg-gray-4 hover:text-gray-12"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
};

type DataTableInputPopoverProps = {
  title?: string;
  filterValue: string;
  handleFilterChange: (filterValue: string) => void;
};

export { DataTableInputPopover };
