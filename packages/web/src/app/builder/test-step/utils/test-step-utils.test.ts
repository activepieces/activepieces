import { describe, expect, it } from 'vitest';

import { StepNodeBadgeStatus } from '@/lib/statuses';

import { testStepUtils } from './test-step-utils';

const TESTED_AT = '2026-03-01T10:00:00.000Z';
const BEFORE_TEST = '2026-03-01T09:00:00.000Z';
const AFTER_TEST = '2026-03-01T11:00:00.000Z';

const base = {
  isValid: true,
  isBeingTested: false,
  lastTestDate: TESTED_AT,
  lastUpdatedDate: BEFORE_TEST,
  lastTestFailed: false,
};

describe('testStepUtils.getStepTestStatus', () => {
  it.each([
    ['invalid step', { isValid: false }, StepNodeBadgeStatus.INVALID, true],
    [
      'never tested',
      { lastTestDate: undefined },
      StepNodeBadgeStatus.UNTESTED,
      true,
    ],
    [
      'edited after the test',
      { lastUpdatedDate: AFTER_TEST },
      StepNodeBadgeStatus.NEEDS_TEST,
      true,
    ],
    [
      'last test failed',
      { lastTestFailed: true },
      StepNodeBadgeStatus.FAILED,
      true,
    ],
    [
      'edited after a failed test',
      { lastTestFailed: true, lastUpdatedDate: AFTER_TEST },
      StepNodeBadgeStatus.NEEDS_TEST,
      true,
    ],
    [
      'test running',
      { isBeingTested: true, lastTestFailed: true },
      StepNodeBadgeStatus.TESTING,
      false,
    ],
    ['passed and unchanged', {}, StepNodeBadgeStatus.TESTED, false],
  ])('%s', (_name, overrides, status, isDue) => {
    const result = testStepUtils.getStepTestStatus({ ...base, ...overrides });
    expect(result).toBe(status);
    expect(testStepUtils.isStepTestDue(result)).toBe(isDue);
  });
});
