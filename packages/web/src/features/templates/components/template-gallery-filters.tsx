import { t } from 'i18next';
import { Flame } from 'lucide-react';

import { SearchInput } from '@/components/custom/search-input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { TemplateGalleryFilter } from '../lib/template-gallery';

export function TemplateGalleryFilters({
  chips,
  filter,
  search,
  onFilterChange,
  onSearchChange,
}: TemplateGalleryFiltersProps) {
  return (
    <div className="flex items-center gap-2">
      <SearchInput
        variant="pill"
        value={search}
        onChange={onSearchChange}
        placeholder={t('Search templates')}
        aria-label={t('Search templates')}
        data-testid="template-gallery-search"
      />
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto p-1 [scrollbar-width:none]">
        {chips.map((chip) => {
          const selected = chipKey(chip) === chipKey(filter);
          return (
            <Button
              key={chipKey(chip)}
              variant="outline"
              size="sm"
              aria-pressed={selected}
              onClick={() => onFilterChange(chip)}
              className={cn(
                'rounded-full',
                selected &&
                  'border-gray-12 bg-gray-12 text-gray-1 enabled:hover:bg-gray-12 enabled:hover:text-gray-1',
              )}
            >
              {chip.kind === 'popular' && (
                <Flame className="fill-warning-9 text-warning-9" />
              )}
              {chipLabel(chip)}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

function chipKey(chip: TemplateGalleryFilter): string {
  return chip.kind === 'category' ? `category:${chip.name}` : chip.kind;
}

function chipLabel(chip: TemplateGalleryFilter): string {
  switch (chip.kind) {
    case 'all':
      return t('All');
    case 'popular':
      return t('Popular');
    case 'category':
      return chip.name;
  }
}

type TemplateGalleryFiltersProps = {
  chips: TemplateGalleryFilter[];
  filter: TemplateGalleryFilter;
  search: string;
  onFilterChange: (filter: TemplateGalleryFilter) => void;
  onSearchChange: (search: string) => void;
};
