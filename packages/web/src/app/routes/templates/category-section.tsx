import { Template } from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import React from 'react';

import { Button } from '@/components/ui/button';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import { ExploreTemplateCard } from '@/features/templates/components/explore-template-card';

type CategorySectionProps = {
  category: string;
  templates: Template[];
  onCategorySelect: (category: string) => void;
  onTemplateSelect: (template: Template) => void;
};

export const CategorySection = React.memo(
  ({
    category,
    templates,
    onCategorySelect,
    onTemplateSelect,
  }: CategorySectionProps) => {
    if (!templates || templates.length === 0) return null;

    return (
      <div className="space-y-4">
        <Carousel
          opts={{
            align: 'start',
            loop: false,
            slidesToScroll: 'auto',
          }}
          className="w-full"
        >
          <div className="mb-3 flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-gray-12">{category}</h2>
            <div className="flex items-center">
              <Button
                variant="ghost"
                onClick={() => onCategorySelect(category)}
                className="flex items-center"
              >
                {t('View all')}
              </Button>
              <div className="flex items-center">
                <CarouselPrevious
                  variant="ghost"
                  className="static translate-y-0 h-8 w-8"
                >
                  <ChevronLeft className="h-4 w-4" />
                </CarouselPrevious>
                <CarouselNext
                  variant="ghost"
                  className="static translate-y-0 h-8 w-8"
                >
                  <ChevronRight className="h-4 w-4" />
                </CarouselNext>
              </div>
            </div>
          </div>

          <CarouselContent className="gap-0 pb-3">
            {templates.map((template) => (
              <CarouselItem
                key={template.id}
                className="pr-4 basis-full sm:basis-1/3 lg:basis-1/4 xl:basis-1/5 min-w-[320px]"
              >
                <ExploreTemplateCard
                  template={template}
                  onTemplateSelect={onTemplateSelect}
                />
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
      </div>
    );
  },
);

CategorySection.displayName = 'CategorySection';
