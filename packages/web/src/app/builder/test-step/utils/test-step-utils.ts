import { isNil } from '@activepieces/core-utils';

import { StepNodeBadgeStatus } from '@/lib/statuses';

const TEST_DUE_STATUSES: StepTestStatus[] = [
  StepNodeBadgeStatus.INVALID,
  StepNodeBadgeStatus.UNTESTED,
  StepNodeBadgeStatus.NEEDS_TEST,
  StepNodeBadgeStatus.FAILED,
];

function formatErrorMessage(errorMessage: string): string {
  const errorMessages = errorMessage.split('Error:');
  if (errorMessages.length < 2) {
    return errorMessage;
  }

  const errorMessagesWithoutWhiteSpaces = errorMessages
    .map((message) => message.trim().replace(/^\n+|\n+$/g, ''))
    .filter((message) => message !== '');

  const indentationStep = '  ';
  return errorMessagesWithoutWhiteSpaces.reduce((acc, current, index) => {
    const indentation = indentationStep.repeat(index);
    const errorLabel =
      errorMessagesWithoutWhiteSpaces.length === 1
        ? 'Error'
        : `Error ${index + 1}`;
    return `${acc}${indentation}${errorLabel}: ${current}\n`;
  }, '');
}

function getStepTestStatus({
  isValid,
  isBeingTested,
  lastTestDate,
  lastUpdatedDate,
  lastTestFailed,
}: GetStepTestStatusParams): StepTestStatus {
  if (!isValid) return StepNodeBadgeStatus.INVALID;
  if (isBeingTested) return StepNodeBadgeStatus.TESTING;
  if (isNil(lastTestDate)) return StepNodeBadgeStatus.UNTESTED;
  if (lastUpdatedDate > lastTestDate) return StepNodeBadgeStatus.NEEDS_TEST;
  if (lastTestFailed) return StepNodeBadgeStatus.FAILED;
  return StepNodeBadgeStatus.TESTED;
}

function isStepTestDue(status: StepTestStatus): boolean {
  return TEST_DUE_STATUSES.includes(status);
}

export const testStepUtils = {
  formatErrorMessage,
  getStepTestStatus,
  isStepTestDue,
};

type GetStepTestStatusParams = {
  isValid: boolean;
  isBeingTested: boolean;
  lastTestDate: string | undefined;
  lastUpdatedDate: string;
  lastTestFailed: boolean;
};

export type StepTestStatus = Exclude<
  StepNodeBadgeStatus,
  StepNodeBadgeStatus.SKIPPED
>;
