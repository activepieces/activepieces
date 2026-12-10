import { t } from 'i18next';
import { LayoutTemplate, SearchX } from 'lucide-react';

import { ListMessage } from '@/components/custom/list-message';
import { Button } from '@/components/ui/button';

export const EmptyTemplatesView = ({
  hasFilters,
  onClearFilters,
}: {
  hasFilters: boolean;
  onClearFilters: () => void;
}) => {
  return (
    <ListMessage
      className="px-0"
      testId="templates-empty-state"
      icon={hasFilters ? <SearchX /> : <LayoutTemplate />}
      title={hasFilters ? t('No templates found') : t('No templates yet')}
      description={
        hasFilters
          ? t('No template matches this search or category.')
          : t("Templates show up here once they're published.")
      }
      action={
        hasFilters ? (
          <Button variant="outline" size="sm" onClick={onClearFilters}>
            {t('Clear filters')}
          </Button>
        ) : undefined
      }
    />
  );
};
