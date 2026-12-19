import { PlatformAnalyticsReport } from '@activepieces/shared';

function sumRunsByFlow(
  runs: PlatformAnalyticsReport['runs'],
): Map<string, number> {
  return runs.reduce((totals, run) => {
    totals.set(run.flowId, (totals.get(run.flowId) ?? 0) + (run.runs ?? 0));
    return totals;
  }, new Map<string, number>());
}

function sumRunsByDay(runs: PlatformAnalyticsReport['runs']): DailyTotal[] {
  return sumByDay({ runs, valueOf: (run) => run.runs ?? 0 });
}

function sumTimeSavedByDay({
  runs,
  flows,
}: {
  runs: PlatformAnalyticsReport['runs'];
  flows: Array<
    Pick<
      PlatformAnalyticsReport['flows'][number],
      'flowId' | 'timeSavedPerRun'
    >
  >;
}): DailyTotal[] {
  const timeSavedPerFlow = flows.reduce((byFlow, flow) => {
    byFlow.set(flow.flowId, flow.timeSavedPerRun ?? 0);
    return byFlow;
  }, new Map<string, number>());
  return sumByDay({
    runs,
    valueOf: (run) => (timeSavedPerFlow.get(run.flowId) ?? 0) * run.runs,
  });
}

function sumByDay({
  runs,
  valueOf,
}: {
  runs: PlatformAnalyticsReport['runs'];
  valueOf: (run: PlatformAnalyticsReport['runs'][number]) => number;
}): DailyTotal[] {
  const totals = runs.reduce((byDay, run) => {
    byDay.set(run.day, (byDay.get(run.day) ?? 0) + valueOf(run));
    return byDay;
  }, new Map<string, number>());
  return Array.from(totals, ([day, total]) => ({ day, total })).sort(
    (a, b) => new Date(a.day).getTime() - new Date(b.day).getTime(),
  );
}

export const impactRunsUtils = {
  sumRunsByFlow,
  sumRunsByDay,
  sumTimeSavedByDay,
};

type DailyTotal = {
  day: string;
  total: number;
};
