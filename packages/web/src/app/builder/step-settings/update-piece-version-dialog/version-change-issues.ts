import { connectionTemplate, isEmpty, isNil } from '@activepieces/core-utils';
import {
  PieceMetadataModel,
  PieceProperty,
  PiecePropertyMap,
  PropertyType,
} from '@activepieces/pieces-framework';
import {
  AUTHENTICATION_PROPERTY_NAME,
  PieceAction,
  PieceTrigger,
  PropertyExecutionType,
} from '@activepieces/shared';
import { t } from 'i18next';

import { formUtils, ValueKind } from '@/features/pieces';

const MAX_VALUE_LENGTH = 80;

function findIssues({
  step,
  before,
  after,
}: {
  step: PieceAction | PieceTrigger;
  before: StepAtVersion;
  after: StepAtVersion;
}): VersionChangeIssue[] {
  const input = step.settings.input;
  const connectionIssue = getConnectionIssue({
    connection: input[AUTHENTICATION_PROPERTY_NAME],
    authBefore: before.auth,
    authAfter: after.auth,
  });
  const fieldIssues = Object.entries(before.props)
    .filter(
      ([propertyName]) =>
        propertyName !== AUTHENTICATION_PROPERTY_NAME &&
        !isEmpty(input[propertyName]),
    )
    .map(([propertyName, propertyBefore]) =>
      getFieldIssue({
        propertyName,
        propertyBefore,
        propertyAfter: after.props[propertyName],
        value: input[propertyName],
        dynamicInputModeToggled:
          step.settings.propertySettings?.[propertyName]?.type ===
          PropertyExecutionType.DYNAMIC,
      }),
    );
  return [connectionIssue, ...fieldIssues].filter(
    (issue): issue is VersionChangeIssue => !isNil(issue),
  );
}

function getMessage(issue: VersionChangeIssue): string {
  switch (issue.reason) {
    case VersionChangeIssueReason.REMOVED:
      return t('Not in this version. Its value will be removed.');
    case VersionChangeIssueReason.TYPE_CHANGED:
      return t(
        'Changed type in this version. Check that its value still fits.',
      );
    case VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED:
      return t(
        'This version uses a different login type. Pick a new connection.',
      );
    case VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE:
      return t(
        'Its inner fields come from the piece and may have changed in this version. Values that no longer fit will be cleared.',
      );
    case VersionChangeIssueReason.OPTION_REMOVED:
      return t(
        'Its old option is not in this version and is cleared: {value}',
        { value: issue.previousValue },
      );
    case VersionChangeIssueReason.VALUE_CLEARED:
      return t(
        'This version expects {expected}. Its old value does not fit and is cleared: {value}',
        {
          expected: getValueKindLabel(issue.expectedKind),
          value: issue.previousValue,
        },
      );
  }
}

function groupIssues(issues: VersionChangeIssue[]): VersionChangeIssueGroup[] {
  return Object.values(VersionChangeIssueReason)
    .map((reason) => ({
      reason,
      heading: getGroupHeading(reason),
      issues: issues.filter((issue) => issue.reason === reason),
    }))
    .filter((group) => group.issues.length > 0);
}

function getGroupHeading(reason: VersionChangeIssueReason): string | null {
  switch (reason) {
    case VersionChangeIssueReason.REMOVED:
      return t('Not in this version. Values will be removed.');
    case VersionChangeIssueReason.TYPE_CHANGED:
      return t('Changed type in this version. Check that values still fit.');
    case VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE:
      return t(
        'Inner fields come from the piece and may have changed in this version. Values that no longer fit will be cleared.',
      );
    case VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED:
    case VersionChangeIssueReason.VALUE_CLEARED:
    case VersionChangeIssueReason.OPTION_REMOVED:
      return null;
  }
}

function getConnectionIssue({
  connection,
  authBefore,
  authAfter,
}: {
  connection: unknown;
  authBefore: PieceMetadataModel['auth'];
  authAfter: PieceMetadataModel['auth'];
}): VersionChangeIssue | null {
  const connectionWasPicked = connectionTemplate.isTemplate(connection);
  if (!connectionWasPicked || sharesLoginType({ authBefore, authAfter })) {
    return null;
  }
  return {
    propertyName: AUTHENTICATION_PROPERTY_NAME,
    displayName: t('Connection'),
    reason: VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
  };
}

function getFieldIssue({
  propertyName,
  propertyBefore,
  propertyAfter,
  value,
  dynamicInputModeToggled,
}: {
  propertyName: string;
  propertyBefore: PieceProperty;
  propertyAfter: PieceProperty | undefined;
  value: unknown;
  dynamicInputModeToggled: boolean;
}): VersionChangeIssue | null {
  if (isNil(propertyAfter)) {
    return {
      propertyName,
      displayName: propertyBefore.displayName,
      reason: VersionChangeIssueReason.REMOVED,
    };
  }
  const displayName = propertyAfter.displayName;
  const isDynamicInBothVersions =
    propertyBefore.type === PropertyType.DYNAMIC &&
    propertyAfter.type === PropertyType.DYNAMIC;
  if (isDynamicInBothVersions) {
    return {
      propertyName,
      displayName,
      reason: VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE,
    };
  }
  const valueFits = formUtils.valueFitsProperty({
    property: propertyAfter,
    value,
    dynamicInputModeToggled,
  });
  if (valueFits) {
    return propertyAfter.type === propertyBefore.type
      ? null
      : {
          propertyName,
          displayName,
          reason: VersionChangeIssueReason.TYPE_CHANGED,
        };
  }
  const expectedKind = formUtils.getExpectedValueKind({
    property: propertyAfter,
    dynamicInputModeToggled,
  });
  const previousValue = shortenValue(value);
  const kindFits = formUtils.valueFitsKind({
    property: propertyAfter,
    value,
    expectedKind,
  });
  if (kindFits || isNil(expectedKind)) {
    return {
      propertyName,
      displayName,
      reason: VersionChangeIssueReason.OPTION_REMOVED,
      previousValue,
    };
  }
  return {
    propertyName,
    displayName,
    reason: VersionChangeIssueReason.VALUE_CLEARED,
    expectedKind,
    previousValue,
  };
}

function shortenValue(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > MAX_VALUE_LENGTH
    ? `${text.slice(0, MAX_VALUE_LENGTH)}…`
    : text;
}

function sharesLoginType({
  authBefore,
  authAfter,
}: {
  authBefore: PieceMetadataModel['auth'];
  authAfter: PieceMetadataModel['auth'];
}): boolean {
  const loginTypesAfter = getLoginTypes(authAfter);
  return getLoginTypes(authBefore).some((type) =>
    loginTypesAfter.includes(type),
  );
}

function getLoginTypes(auth: PieceMetadataModel['auth']): PropertyType[] {
  if (isNil(auth)) {
    return [];
  }
  return (Array.isArray(auth) ? auth : [auth]).map((property) => property.type);
}

function getValueKindLabel(kind: ValueKind): string {
  switch (kind) {
    case ValueKind.LIST:
      return t('a list');
    case ValueKind.OBJECT:
      return t('an object');
    case ValueKind.TRUE_OR_FALSE:
      return t('true or false');
    case ValueKind.TEXT:
      return t('text');
  }
}

export const versionChangeIssues = {
  findIssues,
  getMessage,
  groupIssues,
};

export enum VersionChangeIssueReason {
  CONNECTION_NOT_ACCEPTED = 'CONNECTION_NOT_ACCEPTED',
  VALUE_CLEARED = 'VALUE_CLEARED',
  OPTION_REMOVED = 'OPTION_REMOVED',
  REMOVED = 'REMOVED',
  TYPE_CHANGED = 'TYPE_CHANGED',
  INNER_FIELDS_MAY_CHANGE = 'INNER_FIELDS_MAY_CHANGE',
}

export type StepAtVersion = {
  auth: PieceMetadataModel['auth'];
  props: PiecePropertyMap;
};

export type VersionChangeIssue =
  | {
      propertyName: string;
      displayName: string;
      reason:
        | VersionChangeIssueReason.REMOVED
        | VersionChangeIssueReason.TYPE_CHANGED
        | VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED
        | VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE;
    }
  | {
      propertyName: string;
      displayName: string;
      reason: VersionChangeIssueReason.VALUE_CLEARED;
      expectedKind: ValueKind;
      previousValue: string;
    }
  | {
      propertyName: string;
      displayName: string;
      reason: VersionChangeIssueReason.OPTION_REMOVED;
      previousValue: string;
    };

type VersionChangeIssueGroup = {
  reason: VersionChangeIssueReason;
  heading: string | null;
  issues: VersionChangeIssue[];
};
