import { BuildPlanEvent } from '@activepieces/shared';
import { t } from 'i18next';

import { rowsAreFlows } from './rows-are-flows';

export function buildMeta({
  build,
  interrupted,
}: {
  build: BuildPlanEvent;
  interrupted: boolean;
}): string {
  const flows = rowsAreFlows({ build });
  const total = build.steps.length;
  if (total === 0) return flows ? t('New flows') : t('New flow');

  if (build.phase === 'done') {
    const failed = build.steps.filter((s) => s.status === 'failed').length;
    return flows
      ? [
          t('{count, plural, =1 {1 new flow} other {# new flows}}', {
            count: build.steps.filter((s) => s.status !== 'pending').length,
          }),
          failed > 0 && t('{count} failed', { count: failed }),
        ]
          .filter(Boolean)
          .join(' · ')
      : t('New flow · {count, plural, =1 {1 step} other {# steps}}', {
          count: total,
        });
  }

  const stopped = build.phase === 'failed' || interrupted;
  if (stopped) {
    const stopIndex = build.steps.findIndex((s) =>
      build.phase === 'failed' ? s.status === 'failed' : s.status !== 'done',
    );
    if (stopIndex === -1) {
      return flows ? t('New flows · stopped') : t('New flow · stopped');
    }
    return flows
      ? t('New flows · stopped at flow {current} of {total}', {
          current: stopIndex + 1,
          total,
        })
      : t('New flow · stopped at step {current} of {total}', {
          current: stopIndex + 1,
          total,
        });
  }

  if (build.phase === 'testing') {
    return flows ? t('New flows · testing') : t('New flow · testing');
  }

  const activeIndex = build.steps.findIndex((s) => s.status !== 'done');
  const current = activeIndex === -1 ? total : activeIndex + 1;
  return flows
    ? t('New flows · flow {current} of {total}', { current, total })
    : t('New flow · step {current} of {total}', { current, total });
}
