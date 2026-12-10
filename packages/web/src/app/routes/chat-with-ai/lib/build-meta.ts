import { BuildPlanEvent } from '@activepieces/shared';
import { t } from 'i18next';

import { cardMeta } from '../components/chat-ui/card-meta';

import { rowsAreFlows } from './rows-are-flows';
import { stepFlowId } from './step-flow-id';

export function buildMeta({
  build,
  interrupted,
}: {
  build: BuildPlanEvent;
  interrupted: boolean;
}): string {
  const flows = rowsAreFlows({ build });
  const flowRows = build.steps.filter((s) => !!s.flowId || !!s.flowName);
  const rows = flows && flowRows.length > 0 ? flowRows : build.steps;
  const total = rows.length;
  if (total === 0) return flows ? t('New flows') : t('New flow');

  if (build.phase === 'done') {
    if (!flows) {
      return (
        cardMeta.join([
          build.flowName,
          t('{count, plural, =1 {1 step} other {# steps}}', { count: total }),
        ]) ?? ''
      );
    }
    const built = rows.filter(
      (row) =>
        !!stepFlowId({ step: row }) || (!row.flowName && row.status === 'done'),
    );
    const failed = built.filter((row) => row.status === 'failed').length;
    return (
      cardMeta.join([
        built.length > 0 &&
          t('{count, plural, =1 {1 new flow} other {# new flows}}', {
            count: built.length,
          }),
        failed > 0 && t('{count} failed', { count: failed }),
      ]) ?? t('Done')
    );
  }

  const stopped = build.phase === 'failed' || interrupted;
  if (stopped) {
    const stopIndex = rows.findIndex((s) =>
      build.phase === 'failed' ? s.status === 'failed' : s.status !== 'done',
    );
    if (stopIndex === -1) {
      return flows ? t('New flows · stopped') : t('New flow · stopped');
    }
    return flows
      ? t('Stopped at flow {current} of {total}', {
          current: stopIndex + 1,
          total,
        })
      : t('Stopped at step {current} of {total}', {
          current: stopIndex + 1,
          total,
        });
  }

  if (build.phase === 'testing') {
    return flows ? t('New flows · testing') : t('New flow · testing');
  }

  const activeIndex = rows.findIndex((s) => s.status !== 'done');
  const current = activeIndex === -1 ? total : activeIndex + 1;
  return flows
    ? t('New flows · flow {current} of {total}', { current, total })
    : t('New flow · step {current} of {total}', { current, total });
}
