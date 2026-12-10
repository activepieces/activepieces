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
  if (buildCreatedNothing({ build })) {
    return flows ? t('No flows were created') : t('No flow was created');
  }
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
    const built = rows.filter((row) => !!stepFlowId({ step: row }));
    const failed = built.filter((row) => row.status === 'failed').length;
    return (
      cardMeta.join([
        t('{count, plural, =1 {1 new flow} other {# new flows}}', {
          count: Math.max(built.length, 1),
        }),
        failed > 0 && t('{count} failed', { count: failed }),
      ]) ?? ''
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

export function buildCreatedNothing({
  build,
}: {
  build: BuildPlanEvent;
}): boolean {
  if (build.phase !== 'done' || build.flowId) return false;
  return !build.steps.some((step) => !!stepFlowId({ step }));
}

export function buildFailureReason({
  build,
}: {
  build: BuildPlanEvent;
}): string | null {
  return build.steps.find((step) => !!step.error)?.error ?? null;
}
