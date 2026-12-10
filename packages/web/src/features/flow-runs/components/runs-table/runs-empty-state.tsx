import { t } from 'i18next';
import { History, SearchX } from 'lucide-react';
import { Link } from 'react-router-dom';

import { ListMessage } from '@/components/custom/list-message';
import { Button } from '@/components/ui/button';
import { authenticationSession } from '@/lib/authentication-session';

export function RunsEmptyState({
  kind,
  canReadFlow,
  activeFilters,
  onClearFilters,
}: RunsEmptyStateProps) {
  const content = emptyCopy(kind, activeFilters);
  const Icon = kind === 'filtered' ? SearchX : History;
  return (
    <ListMessage
      testId="runs-empty-state"
      icon={<Icon aria-hidden />}
      title={content.title}
      description={content.description}
      action={
        kind === 'filtered' ? (
          <Button variant="outline" size="sm" onClick={onClearFilters}>
            {t('Clear filters')}
          </Button>
        ) : kind === 'first-run' && canReadFlow ? (
          <Button asChild size="sm">
            <Link to={authenticationSession.appendProjectRoutePrefix('/flows')}>
              {t('Go to flows')}
            </Link>
          </Button>
        ) : undefined
      }
    />
  );
}

function emptyCopy(kind: RunsEmptyStateKind, activeFilters: string[]) {
  switch (kind) {
    case 'first-run':
      return {
        title: t('No runs yet'),
        description: t('A run shows up here each time a published flow runs.'),
      };
    case 'period':
      return {
        title: t('No runs in this period'),
        description: t('Pick a longer period to see older runs.'),
      };
    case 'filtered':
      return {
        title: t('No runs match these filters'),
        description:
          activeFilters.length > 0
            ? t(
                'Filtered by {filters}. Change or clear them to see more runs.',
                {
                  filters: activeFilters.join(', '),
                },
              )
            : t('Change or clear the filters to see more runs.'),
      };
  }
}

type RunsEmptyStateKind = 'first-run' | 'period' | 'filtered';

type RunsEmptyStateProps = {
  kind: RunsEmptyStateKind;
  canReadFlow: boolean;
  activeFilters: string[];
  onClearFilters: () => void;
};

export type { RunsEmptyStateKind };
