import { t } from 'i18next';

import { cn } from '@/lib/utils';

export const CategoryFilterCarousel = ({
  categories,
  selectedCategory,
  onCategorySelect,
}: CategoryFilterCarouselProps) => {
  return (
    <div
      role="group"
      aria-label={t('Categories')}
      className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
    >
      {categories.map((category) => {
        const isSelected = selectedCategory === category;
        return (
          <button
            key={category}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onCategorySelect(category)}
            className={cn(
              'flex h-8 shrink-0 items-center rounded-lg px-3 text-sm font-medium whitespace-nowrap text-gray-11 outline-none transition-colors duration-(--dur-micro) ease-(--ease-ap-out) hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9',
              isSelected && 'bg-gray-5 text-gray-12 hover:bg-gray-5',
            )}
          >
            {category === 'All' ? t('All') : category}
          </button>
        );
      })}
    </div>
  );
};

type CategoryFilterCarouselProps = {
  categories: string[];
  selectedCategory: string;
  onCategorySelect: (category: string) => void;
};
