import { t } from 'i18next';
import { SearchIcon } from 'lucide-react';
import { useState } from 'react';
import { useDebouncedCallback } from 'use-debounce';

import { SearchInput } from '@/components/custom/search-input';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

const DEBOUNCE_MS = 500;

type DataTableInputPopoverProps = {
  title?: string;
  filterValue: string;
  handleFilterChange: (filterValue: string) => void;
};

const DataTableInputPopover = ({
  title,
  filterValue,
  handleFilterChange,
}: DataTableInputPopoverProps) => {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 whitespace-nowrap">
          <SearchIcon />
          <span>{title}</span>
          {filterValue.length > 0 && (
            <div className="ml-1 flex items-center gap-1">
              <div className="h-4 w-px bg-gray-6" />
              <Badge
                variant="outline"
                className="max-w-40 min-w-0 bg-gray-3 font-normal"
              >
                <span className="truncate">{filterValue}</span>
              </Badge>
            </div>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[200px] p-0" align="start">
        <SearchPopoverContent
          key={filterValue}
          filterValue={filterValue}
          handleFilterChange={handleFilterChange}
        ></SearchPopoverContent>
      </PopoverContent>
    </Popover>
  );
};

const SearchPopoverContent = ({
  filterValue,
  handleFilterChange,
}: Pick<DataTableInputPopoverProps, 'filterValue' | 'handleFilterChange'>) => {
  const [searchQuery, setSearchQuery] = useState(filterValue);
  const debouncedFilterChange = useDebouncedCallback(
    handleFilterChange,
    DEBOUNCE_MS,
  );

  const onSearchChange = (value: string) => {
    setSearchQuery(value);
    debouncedFilterChange(value);
  };

  return (
    <SearchInput
      key={filterValue}
      placeholder={t('Search')}
      value={searchQuery}
      onChange={onSearchChange}
    />
  );
};
export { DataTableInputPopover };
