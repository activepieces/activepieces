import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LoadingSpinner } from '@/components/custom/spinner';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { localesMap } from '@/lib/locale-utils';
import { cn } from '@/lib/utils';

export function LanguageSelect() {
  const { i18n } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<string | undefined>(
    i18n.language ?? 'en',
  );

  const { mutate, isPending } = useMutation({
    mutationFn: (value: string) => {
      setSelectedLanguage(value);
      return i18n.changeLanguage(value);
    },
    onSuccess: () => {
      setIsOpen(false);
    },
  });

  const languageLabel =
    Object.entries(localesMap).find(
      ([value]) => value === selectedLanguage,
    )?.[1] ?? t('Select language');

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          role="combobox"
          aria-label={`${t('Language')}, ${languageLabel}`}
          className={cn(
            'w-50 justify-between font-normal',
            !selectedLanguage && 'text-gray-11',
          )}
          disabled={isPending}
        >
          {isPending ? (
            <LoadingSpinner className="size-4" />
          ) : (
            <span className="truncate">{languageLabel}</span>
          )}
          <ChevronsUpDown className="text-gray-11" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="end">
        <Command>
          <CommandInput
            placeholder={t('Search language...')}
            className="h-8 text-sm"
          />
          <CommandList>
            <ScrollArea className="h-[200px]">
              <CommandEmpty className="py-4 text-center text-sm">
                {t('No language found.')}
              </CommandEmpty>
              <CommandGroup>
                {Object.entries(localesMap).map(([value, label]) => (
                  <CommandItem
                    value={value}
                    keywords={[label]}
                    key={value}
                    onSelect={(next) => mutate(next)}
                    className="justify-between text-sm"
                  >
                    {label}
                    <Check
                      className={cn(
                        'size-4',
                        value === selectedLanguage
                          ? 'opacity-100'
                          : 'opacity-0',
                      )}
                    />
                  </CommandItem>
                ))}
              </CommandGroup>
            </ScrollArea>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
