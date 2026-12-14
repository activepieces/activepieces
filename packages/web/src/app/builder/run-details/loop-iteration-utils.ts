import { StepOutput, StepOutputStatus } from '@activepieces/shared';

import { flowRunUtils } from '@/features/flow-runs';

function countItems(input: unknown): number {
  if (typeof input !== 'object' || input === null || !('items' in input)) {
    return 0;
  }
  return Array.isArray(input.items) ? input.items.length : 0;
}

function getStatuses({
  iterations,
  total,
}: {
  iterations: Record<string, StepOutput>[];
  total: number;
}): IterationStatus[] {
  return Array.from(
    { length: Math.max(total, iterations.length) },
    (_, index) =>
      index < iterations.length
        ? getIterationStatus(iterations[index])
        : NOT_RUN,
  );
}

function getIterationStatus(
  iteration: Record<string, StepOutput>,
): IterationStatus {
  if (flowRunUtils.iterationHasFailure(iteration)) {
    return StepOutputStatus.FAILED;
  }
  return combineStatuses(
    Object.values(iteration).map((stepOutput) => stepOutput.status),
  );
}

function combineStatuses(statuses: IterationStatus[]): IterationStatus {
  const strongest = STATUS_PRIORITY.find((status) => statuses.includes(status));
  if (strongest) {
    return strongest;
  }
  const notRun = statuses.filter((status) => status === NOT_RUN).length;
  if (notRun === 0) {
    return StepOutputStatus.SUCCEEDED;
  }
  return notRun === statuses.length ? NOT_RUN : PARTLY_RUN;
}

function groupIntoDots({
  statuses,
  maxDots,
}: {
  statuses: IterationStatus[];
  maxDots: number;
}): IterationDot[] {
  const groupSize = Math.ceil(statuses.length / maxDots);
  return Array.from(
    { length: Math.ceil(statuses.length / groupSize) },
    (_, dotIndex) => {
      const firstIndex = dotIndex * groupSize;
      const group = statuses.slice(firstIndex, firstIndex + groupSize);
      const failedOffset = group.indexOf(StepOutputStatus.FAILED);
      return {
        firstIndex,
        lastIndex: firstIndex + group.length - 1,
        targetIndex: firstIndex + Math.max(failedOffset, 0),
        status: combineStatuses(group),
      };
    },
  );
}

function cardSpan({
  x,
  width,
  isHorizontal,
}: {
  x: number;
  width: number;
  isHorizontal: boolean;
}): { left: number; right: number } {
  if (isHorizontal) {
    const center = x + width / 2 - CARD.shiftLeft;
    return { left: center - CARD.width / 2, right: center + CARD.width / 2 };
  }
  return { left: x - CARD.gap - CARD.width, right: x - CARD.gap };
}

const NOT_RUN = 'NOT_RUN';
const PARTLY_RUN = 'PARTLY_RUN';
const STATUS_PRIORITY: IterationStatus[] = [
  StepOutputStatus.FAILED,
  StepOutputStatus.RUNNING,
  StepOutputStatus.PAUSED,
  StepOutputStatus.STOPPED,
];

const STEP_LABEL_GAP = 6;
const STEP_LABEL_LINE_HEIGHT = 20;
const CARD = {
  width: 182,
  gap: 6,
  shiftLeft: 10,
  belowLabel: STEP_LABEL_GAP + 2 * STEP_LABEL_LINE_HEIGHT + 10,
};

export const loopIterationUtils = {
  CARD,
  cardSpan,
  combineStatuses,
  countItems,
  getIterationStatus,
  getStatuses,
  groupIntoDots,
  NOT_RUN,
  PARTLY_RUN,
} as const;

export type IterationStatus =
  | StepOutputStatus
  | typeof NOT_RUN
  | typeof PARTLY_RUN;

export type IterationDot = {
  firstIndex: number;
  lastIndex: number;
  targetIndex: number;
  status: IterationStatus;
};
