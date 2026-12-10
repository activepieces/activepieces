import { t } from 'i18next';
import { LayoutTemplate, SearchX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';

export const EmptyTemplatesView = ({
  hasFilters,
  onClearFilters,
}: {
  hasFilters: boolean;
  onClearFilters: () => void;
}) => {
  return (
    <Empty className="min-h-[300px]">
      <EmptyHeader className="max-w-xl">
        <EmptyMedia variant="icon">
          {hasFilters ? <SearchX /> : <LayoutTemplate />}
        </EmptyMedia>
        <EmptyTitle>
          {hasFilters ? t('No templates found') : t('No templates yet')}
        </EmptyTitle>
        <EmptyDescription>
          {hasFilters
            ? t('No template matches this search or category.')
            : t("Templates show up here once they're published.")}
        </EmptyDescription>
      </EmptyHeader>
      {hasFilters && (
        <EmptyContent>
          <Button variant="outline" onClick={onClearFilters}>
            {t('Clear filters')}
          </Button>
        </EmptyContent>
      )}
    </Empty>
  );
};
