import { t } from 'i18next';
import { CheckIcon, ListFilterIcon } from 'lucide-react';

import { LogoPlate } from '@/components/custom/logo-plate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

type DataTableSelectPopoverProps = {
  title?: string;
  selectedValues: Set<string>;
  options: readonly {
    label: string;
    value: string;
    icon?: React.ComponentType<{ className?: string }> | string;
  }[];
  facets?: Map<any, number>;
  handleFilterChange: (filterValue: string[]) => void;
  className?: string;
  listClassName?: string;
};

const DataTableSelectPopover = ({
  title,
  selectedValues,
  options,
  handleFilterChange,
  facets,
  className,
  listClassName,
}: DataTableSelectPopoverProps) => {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn('gap-2 whitespace-nowrap', className)}
        >
          <ListFilterIcon />
          <span>{title}</span>
          {selectedValues?.size > 0 && (
            <div className="ml-1 flex items-center gap-1">
              <div className="h-4 w-px bg-gray-6" />
              {selectedValues.size > 2 ? (
                <Badge variant="outline" className="bg-gray-3 font-normal">
                  {t('{count} selected', { count: selectedValues.size })}
                </Badge>
              ) : (
                options
                  .filter((option) => selectedValues.has(option.value))
                  .map((option) => (
                    <Badge
                      variant="outline"
                      key={option.value}
                      className="max-w-[15vw] min-w-0 bg-gray-3 font-normal"
                    >
                      <span className="truncate">{option.label}</span>
                    </Badge>
                  ))
              )}
            </div>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="min-w-[200px] max-w-[250px] break-all p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder={title} />
          <CommandList className={listClassName}>
            <CommandEmpty>{t('No results')}</CommandEmpty>

            <CommandGroup>
              <ScrollArea
                showGradient
                viewPortClassName={cn('max-h-[200px]', listClassName)}
              >
                {options.map((option, index) => {
                  const isSelected = selectedValues.has(option.value);
                  return (
                    <CommandItem
                      key={option.value}
                      onSelect={() => {
                        if (isSelected) {
                          selectedValues.delete(option.value);
                        } else {
                          selectedValues.add(option.value);
                        }
                        const filterValues = Array.from(selectedValues);
                        handleFilterChange(filterValues);
                      }}
                    >
                      <div
                        className={cn(
                          'mr-2 flex h-4 w-4 items-center justify-center rounded-md border border-gray-12',
                          isSelected
                            ? 'bg-gray-12 text-gray-1'
                            : 'opacity-50 [&_svg]:invisible',
                        )}
                      >
                        <CheckIcon className={cn('h-4 w-4')} />
                      </div>
                      {typeof option.icon === 'string' ? (
                        <LogoPlate
                          src={option.icon}
                          alt={option.label}
                          size="xxs"
                          className="mr-2"
                        />
                      ) : (
                        option.icon && (
                          <option.icon className="mr-2 size-4 text-gray-11" />
                        )
                      )}
                      <div>
                        <span>{option.label}</span>
                        <span className="hidden">{index}</span>
                      </div>
                      {facets?.get(option.value) && (
                        <span className="ml-auto flex size-4 items-center justify-center font-mono text-xs">
                          {facets.get(option.value)}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </ScrollArea>
            </CommandGroup>
            {selectedValues.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => handleFilterChange([])}
                    className="justify-center text-center"
                  >
                    {t('Clear filters')}
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};

export { DataTableSelectPopover };
