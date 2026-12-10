import { t } from 'i18next';
import { Search } from 'lucide-react';
import { useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

type MultiSelectFilterProps = {
  label: string;
  icon: React.ReactNode;
  options: { value: string; label: string; icon?: React.ReactNode }[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  searchable?: boolean;
};

export const MultiSelectFilter = ({
  label,
  icon,
  options,
  selectedValues,
  onChange,
  searchable = false,
}: MultiSelectFilterProps) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const toggleValue = (value: string) => {
    if (selectedValues.includes(value)) {
      onChange(selectedValues.filter((v) => v !== value));
    } else {
      onChange([...selectedValues, value]);
    }
  };

  const selectedLabels = selectedValues
    .map((v) => options.find((o) => o.value === v)?.label)
    .filter(Boolean);

  const filteredOptions =
    searchable && search
      ? options.filter((o) =>
          o.label.toLowerCase().includes(search.toLowerCase()),
        )
      : options;

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) setSearch('');
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 whitespace-nowrap">
          {icon}
          <span>{label}</span>
          {selectedValues.length > 0 && (
            <div className="flex items-center gap-1 ml-1">
              <div className="h-4 w-px bg-gray-6" />
              {selectedValues.length <= 2 ? (
                selectedLabels.map((labelText, idx) => (
                  <Badge
                    key={selectedValues[idx]}
                    variant="outline"
                    className="font-normal bg-gray-3 max-w-[15vw] min-w-0"
                  >
                    <span className="truncate">{labelText}</span>
                  </Badge>
                ))
              ) : (
                <Badge variant="outline" className="font-normal bg-gray-3">
                  {t('{count} selected', { count: selectedValues.length })}
                </Badge>
              )}
            </div>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        {searchable && (
          <div className="px-2 pt-2 pb-1 border-b">
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-11" />
              <Input
                placeholder={t('Search…')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-8 pl-7 text-sm border-none shadow-none focus-visible:ring-0"
              />
            </div>
          </div>
        )}
        <div className="max-h-[300px] overflow-y-auto">
          <div className="p-2 space-y-1">
            {filteredOptions.length === 0 ? (
              <div className="px-2 py-4 text-sm text-center text-gray-11">
                {t('No results')}
              </div>
            ) : (
              filteredOptions.map((option) => (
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
                  <TextWithTooltip tooltipMessage={option.label}>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {option.label}
                    </span>
                  </TextWithTooltip>
                </div>
              ))
            )}
          </div>
        </div>
        {selectedValues.length > 0 && (
          <div className="border-t p-2">
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => onChange([])}
            >
              {t('Clear')}
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
