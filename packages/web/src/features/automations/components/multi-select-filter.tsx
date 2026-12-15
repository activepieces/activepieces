import { t } from 'i18next';
import { Search } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';

type MultiSelectFilterProps = {
  label: string;
  icon: React.ReactNode;
  options: FilterOption[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  searchable?: boolean;
  serverSearch?: {
    onSearchChange: (search: string) => void;
    selectedOptions: FilterOption[];
    pinnedOptions: FilterOption[];
    isResolvingSelected: boolean;
    listOverride: React.ReactNode;
    listFooter: React.ReactNode;
  };
};

export const MultiSelectFilter = ({
  label,
  icon,
  options,
  selectedValues,
  onChange,
  searchable = false,
  serverSearch,
}: MultiSelectFilterProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearchState] = useState('');
  const [selectedAtOpen, setSelectedAtOpen] = useState<FilterOption[]>([]);
  const setSearch = (value: string) => {
    setSearchState(value);
    serverSearch?.onSearchChange(value);
  };

  const toggleValue = (value: string) => {
    if (selectedValues.includes(value)) {
      onChange(selectedValues.filter((v) => v !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const knownOptions = [
    ...options,
    ...(serverSearch?.selectedOptions ?? []),
    ...(serverSearch?.pinnedOptions ?? []),
  ];
  const findOption = (value: string) =>
    knownOptions.find((option) => option.value === value);
  const selectedLabels = selectedValues.flatMap((value) => {
    const label =
      findOption(value)?.label ??
      (serverSearch?.isResolvingSelected ? t('Loading...') : undefined);
    return label ? [{ value, label }] : [];
  });

  const pinned = serverSearch
    ? [
        ...(search
          ? []
          : selectedAtOpen.map((option) => findOption(option.value) ?? option)),
        ...serverSearch.pinnedOptions,
      ].filter(
        (option, index, all) =>
          all.findIndex((other) => other.value === option.value) === index,
      )
    : [];
  const filteredOptions = serverSearch
    ? [
        ...pinned,
        ...(serverSearch.listOverride
          ? []
          : options.filter(
              (option) =>
                !pinned.some(
                  (pinnedOption) => pinnedOption.value === option.value,
                ),
            )),
      ]
    : searchable && search
    ? options.filter((o) =>
        o.label.toLowerCase().includes(search.toLowerCase()),
      )
    : options;

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) {
          setSelectedAtOpen(
            selectedValues.flatMap((value) => {
              const option = findOption(value);
              return option ? [option] : [];
            }),
          );
        }
        if (!v) setSearch('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 whitespace-nowrap border-dashed"
        >
          {icon}
          <span>{label}</span>
          {selectedValues.length > 0 && (
            <div className="flex items-center gap-1 ml-1">
              <div className="h-4 w-px bg-gray-6" />
              {selectedValues.length <= 2 ? (
                selectedLabels.map(({ value, label: labelText }) => (
                  <Badge
                    key={value}
                    variant="outline"
                    className="font-normal bg-gray-3 max-w-[15vw] min-w-0"
                  >
                    <span className="truncate">{labelText}</span>
                  </Badge>
                ))
              ) : (
                <Badge variant="outline" className="font-normal bg-gray-3">
                  {selectedValues.length} selected
                </Badge>
              )}
            </div>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0" align="start">
        {searchable && (
          <div className="px-2 pt-2 pb-1 border-b">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-11" />
              <Input
                placeholder={t('Search...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-7 text-sm border-none shadow-none focus-visible:ring-0"
              />
            </div>
          </div>
        )}
        <ScrollArea className="max-h-[300px]">
          <div className="p-2 space-y-1">
            {filteredOptions.map((option) => (
              <div
                key={option.value}
                className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-gray-4 cursor-pointer"
                onClick={() => toggleValue(option.value)}
              >
                <Checkbox
                  aria-label={option.label}
                  checked={selectedValues.includes(option.value)}
                  onCheckedChange={() => toggleValue(option.value)}
                />
                {option.icon}
                <span className="text-sm flex-1 truncate">{option.label}</span>
              </div>
            ))}
            {serverSearch?.listOverride}
            {!serverSearch?.listOverride && filteredOptions.length === 0 && (
              <div className="px-2 py-4 text-sm text-center text-gray-11">
                {t('No results')}
              </div>
            )}
            {!serverSearch?.listOverride && serverSearch?.listFooter}
          </div>
        </ScrollArea>
        {selectedValues.length > 0 && (
          <div className="border-t p-2">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => onChange([])}
            >
              {t('Clear all')}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};

type FilterOption = { value: string; label: string; icon?: React.ReactNode };
