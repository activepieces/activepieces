export const batchScrollEnd = (metrics: ScrollMetrics): boolean =>
  Math.abs(metrics.scrollLeft) + metrics.clientWidth <
  metrics.scrollWidth - EDGE_TOLERANCE;

const EDGE_TOLERANCE = 1;

type ScrollMetrics = {
  scrollLeft: number;
  clientWidth: number;
  scrollWidth: number;
};
