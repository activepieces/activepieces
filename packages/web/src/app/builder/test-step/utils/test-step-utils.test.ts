import { describe, expect, it } from 'vitest';

import { StepNodeBadgeStatus as S } from '@/lib/statuses';

import { testStepUtils } from './test-step-utils';

const base = {
  isValid: true,
  isBeingTested: false,
  lastTestDate: '2026-03-01T10:00:00Z',
  lastUpdatedDate: '2026-03-01T09:00:00Z',
  lastTestFailed: false,
};
const edited = '2026-03-01T11:00:00Z';

describe('testStepUtils.getStepTestStatus', () => {
  it.each([
    [{ isValid: false }, S.INVALID, true],
    [{ lastTestDate: undefined }, S.UNTESTED, true],
    [{ lastUpdatedDate: edited }, S.NEEDS_TEST, true],
    [{ lastTestFailed: true }, S.FAILED, true],
    [{ lastTestFailed: true, lastUpdatedDate: edited }, S.NEEDS_TEST, true],
    [{ isBeingTested: true, lastTestFailed: true }, S.TESTING, false],
    [{}, S.TESTED, false],
  ])('%o -> %s', (overrides, status, isDue) => {
    const result = testStepUtils.getStepTestStatus({ ...base, ...overrides });
    expect(result).toBe(status);
    expect(testStepUtils.isStepTestDue(result)).toBe(isDue);
  });
});
