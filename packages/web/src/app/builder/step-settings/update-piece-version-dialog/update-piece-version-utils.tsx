import { connectionTemplate, isNil, omit } from '@activepieces/core-utils';
import {
  OAuth2Props,
  PieceMetadataModel,
  PiecePropertyMap,
  PropertyType,
} from '@activepieces/pieces-framework';
import {
  AUTHENTICATION_PROPERTY_NAME,
  FlowActionType,
  FlowOperationRequest,
  FlowOperationType,
  flowPieceUtil,
  flowStructureUtil,
  FlowTriggerType,
  FlowVersion,
  PieceAction,
  PieceAudienceFilter,
  PieceTrigger,
  PropertyExecutionType,
  PropertySettings,
} from '@activepieces/shared';
import { t } from 'i18next';
import { AlertTriangle, ArrowUp, Info } from 'lucide-react';
import semver from 'semver';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import {
  formUtils,
  pieceSelectorUtils,
  piecesHooks,
  ValueKind,
} from '@/features/pieces';

function getVersionChangeType({
  currentVersion,
  selectedVersion,
}: {
  currentVersion: string;
  selectedVersion: string;
}): VersionChangeType {
  if (currentVersion === selectedVersion)
    return VersionChangeType.PATCH_UPGRADE;

  const current = semver.parse(currentVersion);
  const selected = semver.parse(selectedVersion);
  if (!current || !selected) return VersionChangeType.MINOR_OR_MAJOR;

  if (current.major !== selected.major || current.minor !== selected.minor) {
    return VersionChangeType.MINOR_OR_MAJOR;
  }
  if (semver.lt(selectedVersion, currentVersion)) {
    return VersionChangeType.PATCH_DOWNGRADE;
  }
  return VersionChangeType.PATCH_UPGRADE;
}

function getLatestMinorOrMajorUpgrade({
  currentVersion,
  versions,
}: {
  currentVersion: string;
  versions: { version: string }[];
}): string | undefined {
  const latest = versions[0]?.version;
  if (!latest) return undefined;
  const changeType = getVersionChangeType({
    currentVersion,
    selectedVersion: latest,
  });
  if (
    changeType === VersionChangeType.MINOR_OR_MAJOR &&
    semver.gt(latest, currentVersion)
  ) {
    return latest;
  }
  return undefined;
}

function getInputAfterVersionChange({
  versionChangeType,
  props,
  currentInput,
  propertySettings,
}: {
  versionChangeType: VersionChangeType;
  props: PiecePropertyMap | OAuth2Props;
  currentInput: Record<string, unknown>;
  propertySettings?: Record<string, PropertySettings>;
}): Record<string, unknown> {
  if (versionChangeType === VersionChangeType.PATCH_UPGRADE) {
    return currentInput;
  }
  return formUtils.getDefaultValueForProperties({
    props: { ...props },
    existingInput: formUtils.removeValuesThatDoNotFit({
      props,
      input: currentInput,
      propertySettings,
    }),
  });
}

function getVersionChangeIssues({
  step,
  currentPiece,
  targetPiece,
}: {
  step: PieceAction | PieceTrigger;
  currentPiece: PieceMetadataModel;
  targetPiece: PieceMetadataModel;
}): VersionChangeIssue[] {
  const input = step.settings.input;
  const currentProps =
    getActionOrTriggerDef({ piece: currentPiece, step })?.props ?? {};
  const targetProps =
    getActionOrTriggerDef({ piece: targetPiece, step })?.props ?? {};
  const connectionIssues: VersionChangeIssue[] =
    connectionTemplate.isTemplate(input[AUTHENTICATION_PROPERTY_NAME]) &&
    !acceptsSameLoginType({
      currentAuth: currentPiece.auth,
      targetAuth: targetPiece.auth,
    })
      ? [
          {
            propertyName: AUTHENTICATION_PROPERTY_NAME,
            displayName: t('Connection'),
            reason: VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
          },
        ]
      : [];
  const fieldIssues = Object.entries(currentProps)
    .filter(
      ([name]) =>
        name !== AUTHENTICATION_PROPERTY_NAME && hasValue(input[name]),
    )
    .flatMap(([name, property]): VersionChangeIssue[] => {
      const targetProperty = targetProps[name];
      if (isNil(targetProperty)) {
        return [
          {
            propertyName: name,
            displayName: property.displayName,
            reason: VersionChangeIssueReason.REMOVED,
          },
        ];
      }
      if (
        property.type === PropertyType.DYNAMIC &&
        targetProperty.type === PropertyType.DYNAMIC
      ) {
        return [
          {
            propertyName: name,
            displayName: targetProperty.displayName,
            reason: VersionChangeIssueReason.INNER_FIELDS_MAY_CHANGE,
          },
        ];
      }
      if (targetProperty.type === property.type) {
        return [];
      }
      const dynamicInputModeToggled =
        step.settings.propertySettings?.[name]?.type ===
        PropertyExecutionType.DYNAMIC;
      const expectedKind = formUtils.getExpectedValueKind({
        property: targetProperty,
        dynamicInputModeToggled,
      });
      const value = input[name];
      if (
        isNil(expectedKind) ||
        formUtils.valueFitsProperty({
          property: targetProperty,
          value,
          dynamicInputModeToggled,
        })
      ) {
        return [
          {
            propertyName: name,
            displayName: targetProperty.displayName,
            reason: VersionChangeIssueReason.TYPE_CHANGED,
          },
        ];
      }
      return [
        {
          propertyName: name,
          displayName: targetProperty.displayName,
          reason: VersionChangeIssueReason.VALUE_CLEARED,
          expectedKind,
          previousValue:
            typeof value === 'string' ? value : JSON.stringify(value),
        },
      ];
    });
  return [...connectionIssues, ...fieldIssues];
}

function getLatestVersion({
  currentVersion,
  versions,
}: {
  currentVersion: string;
  versions: { version: string }[];
}): string | undefined {
  const latest = versions[0]?.version;
  if (
    !latest ||
    !semver.valid(latest) ||
    !semver.valid(currentVersion) ||
    !semver.gt(latest, currentVersion)
  ) {
    return undefined;
  }
  return latest;
}

function getOtherStepsToUpdate({
  flowVersion,
  step,
  targetVersion,
}: {
  flowVersion: FlowVersion;
  step: PieceAction | PieceTrigger;
  targetVersion: string;
}): (PieceAction | PieceTrigger)[] {
  return flowStructureUtil.getAllSteps(flowVersion.trigger).filter(
    (candidate): candidate is PieceAction | PieceTrigger =>
      (candidate.type === FlowActionType.PIECE ||
        candidate.type === FlowTriggerType.PIECE) &&
      candidate.name !== step.name &&
      candidate.settings.pieceName === step.settings.pieceName &&
      isPatchUpgrade({
        currentVersion: flowPieceUtil.getExactVersion(
          candidate.settings.pieceVersion,
        ),
        targetVersion,
      }),
  );
}

function showUpdateResult({
  updatedCount,
  skippedCount,
  savePendingEdits,
}: ShowUpdateResultParams) {
  if (updatedCount < 2 && skippedCount === 0) {
    return;
  }
  savePendingEdits()
    .then(() =>
      toast.success(t('Steps updated: {count}', { count: updatedCount }), {
        description:
          skippedCount > 0
            ? t(
                'Steps skipped: {count}. This version does not include their action or trigger.',
                { count: skippedCount },
              )
            : undefined,
      }),
    )
    .catch(() => undefined);
}

export function LatestVersionAvailableAlert({
  isLatestMinorOrMajor,
}: LatestVersionAvailableAlertProps) {
  return (
    <Alert variant={isLatestMinorOrMajor ? 'warning' : 'default'}>
      {isLatestMinorOrMajor ? (
        <AlertTriangle className="size-4" />
      ) : (
        <ArrowUp className="size-4" />
      )}
      <AlertTitle>
        {isLatestMinorOrMajor
          ? t('Significant update available')
          : t('Newer version available')}
      </AlertTitle>
      <AlertDescription>
        {isLatestMinorOrMajor
          ? t(
              'Settings will carry over where they still fit. Retest the step as the output may have changed.',
            )
          : t(
              'Settings will carry over. Retest the step as the output may have changed.',
            )}
      </AlertDescription>
    </Alert>
  );
}

export function MinorOrMajorSelectionAlert() {
  return (
    <Alert variant="warning">
      <AlertTriangle className="size-4" />
      <AlertDescription>
        {t(
          'Settings will carry over where they still fit. Retest the step as the output may have changed.',
        )}
      </AlertDescription>
    </Alert>
  );
}

export function useVersionChangePreview({
  step,
  currentPiece,
  currentVersion,
  targetVersion,
}: {
  step: PieceAction | PieceTrigger;
  currentPiece: PieceMetadataModel | undefined;
  currentVersion: string;
  targetVersion: string;
}) {
  const { pieceModel: targetPiece, isLoading } = piecesHooks.usePiece({
    name: step.settings.pieceName,
    version: targetVersion,
    audience: PieceAudienceFilter.ALL,
    enabled: targetVersion !== currentVersion,
  });
  const isMinorOrMajor =
    getVersionChangeType({ currentVersion, selectedVersion: targetVersion }) ===
    VersionChangeType.MINOR_OR_MAJOR;
  const issues =
    isMinorOrMajor && !isNil(targetPiece) && !isNil(currentPiece)
      ? getVersionChangeIssues({ step, currentPiece, targetPiece })
      : [];
  return { targetPiece, isTargetPieceLoading: isLoading, issues };
}

export function VersionChangeIssuesList({
  issues,
}: VersionChangeIssuesListProps) {
  if (issues.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-md border p-3 text-sm">
      <span className="font-medium">{t('Check these fields')}</span>
      <ul className="flex flex-col gap-1">
        {issues.map((issue) => (
          <li key={issue.propertyName}>
            <span className="font-medium">{issue.displayName}</span>
            {': '}
            <span className="text-gray-11">
              {getVersionChangeIssueMessage(issue)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PatchUpgradeInfoAlert() {
  return (
    <Alert>
      <Info className="size-4" />
      <AlertDescription>
        {t('Settings will carry over. Retest as the output may have changed.')}
      </AlertDescription>
    </Alert>
  );
}

export function UpdateOtherStepsCheckbox({
  steps,
  checked,
  onCheckedChange,
}: UpdateOtherStepsCheckboxProps) {
  if (steps.length === 0) {
    return null;
  }
  return (
    <label
      htmlFor="update-other-steps"
      className="flex items-start gap-2.5 rounded-md border p-3 text-sm cursor-pointer"
    >
      <Checkbox
        id="update-other-steps"
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(value === true)}
      />
      <span className="flex flex-col gap-0.5 min-w-0">
        <span>
          {t('Also update other steps that use this piece ({count})', {
            count: steps.length,
          })}
        </span>
        <span className="text-xs text-gray-11 truncate">
          {steps.map((other) => other.displayName).join(', ')}
        </span>
      </span>
    </label>
  );
}

export function PatchDowngradeInfoAlert() {
  return (
    <Alert>
      <Info className="size-4" />
      <AlertDescription>
        {t(
          "You're switching to an older patch. Your settings will be kept where possible.",
        )}
      </AlertDescription>
    </Alert>
  );
}

function applyPieceVersionChange({
  step,
  piece,
  currentPiece,
  targetVersion,
  currentVersion,
  applyOperation,
  otherSteps = [],
}: {
  step: PieceAction | PieceTrigger;
  piece: PieceMetadataModel;
  currentPiece: PieceMetadataModel | undefined;
  targetVersion: string;
  currentVersion: string;
  applyOperation: (operation: FlowOperationRequest) => void;
  otherSteps?: (PieceAction | PieceTrigger)[];
}): UpdateResult {
  if (isNil(getActionOrTriggerDef({ piece, step }))) {
    throw new Error(
      t(
        'The selected version does not include the current action or trigger. Please choose a different version.',
      ),
    );
  }

  const updatableOtherSteps = otherSteps.filter(
    (other) => !isNil(getActionOrTriggerDef({ piece, step: other })),
  );
  const issues =
    !isNil(currentPiece) &&
    getVersionChangeType({ currentVersion, selectedVersion: targetVersion }) ===
      VersionChangeType.MINOR_OR_MAJOR
      ? getVersionChangeIssues({ step, currentPiece, targetPiece: piece })
      : [];

  applyStepVersionChange({
    step,
    piece,
    targetVersion,
    currentVersion,
    applyOperation,
    inputsToClear: issues
      .filter(
        (issue) =>
          issue.reason === VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
      )
      .map((issue) => issue.propertyName),
  });
  updatableOtherSteps.forEach((other) =>
    applyStepVersionChange({
      step: other,
      piece,
      targetVersion,
      currentVersion: flowPieceUtil.getExactVersion(
        other.settings.pieceVersion,
      ),
      applyOperation,
      inputsToClear: [],
    }),
  );

  return {
    updatedCount: 1 + updatableOtherSteps.length,
    skippedCount: otherSteps.length - updatableOtherSteps.length,
    issues,
  };
}

function applyStepVersionChange({
  step,
  piece,
  targetVersion,
  currentVersion,
  applyOperation,
  inputsToClear,
}: {
  step: PieceAction | PieceTrigger;
  piece: PieceMetadataModel;
  targetVersion: string;
  currentVersion: string;
  applyOperation: (operation: FlowOperationRequest) => void;
  inputsToClear: string[];
}) {
  const actionOrTriggerDef = getActionOrTriggerDef({ piece, step });
  if (isNil(actionOrTriggerDef)) {
    return;
  }
  const changeType = getVersionChangeType({
    currentVersion,
    selectedVersion: targetVersion,
  });

  const input = getInputAfterVersionChange({
    versionChangeType: changeType,
    props: actionOrTriggerDef.props,
    currentInput: omit(step.settings.input, inputsToClear),
    propertySettings: step.settings.propertySettings,
  });

  const valid = pieceSelectorUtils.isPieceStepInputValid({
    props: actionOrTriggerDef.props,
    auth: piece.auth,
    input,
    requireAuth: actionOrTriggerDef.requireAuth,
  });

  if (step.type === FlowTriggerType.PIECE) {
    applyOperation({
      type: FlowOperationType.UPDATE_TRIGGER,
      request: {
        ...step,
        type: FlowTriggerType.PIECE,
        valid,
        settings: {
          ...step.settings,
          pieceVersion: targetVersion,
          input,
        },
      },
    });
  } else {
    applyOperation({
      type: FlowOperationType.UPDATE_ACTION,
      request: {
        ...step,
        type: FlowActionType.PIECE,
        valid,
        settings: {
          ...step.settings,
          pieceVersion: targetVersion,
          input,
        },
      },
    });
  }

  if (changeType === VersionChangeType.MINOR_OR_MAJOR) {
    applyOperation({
      type: FlowOperationType.UPDATE_SAMPLE_DATA_INFO,
      request: {
        stepName: step.name,
        sampleDataSettings: undefined,
      },
    });
  }
}

function getActionOrTriggerDef({
  piece,
  step,
}: {
  piece: PieceMetadataModel;
  step: PieceAction | PieceTrigger;
}) {
  return step.type === FlowTriggerType.PIECE
    ? piece.triggers[step.settings.triggerName ?? '']
    : piece.actions[step.settings.actionName ?? ''];
}

function isPatchUpgrade({
  currentVersion,
  targetVersion,
}: {
  currentVersion: string;
  targetVersion: string;
}): boolean {
  return (
    !isNil(semver.valid(currentVersion)) &&
    !isNil(semver.valid(targetVersion)) &&
    semver.lt(currentVersion, targetVersion) &&
    getVersionChangeType({ currentVersion, selectedVersion: targetVersion }) ===
      VersionChangeType.PATCH_UPGRADE
  );
}

function getVersionChangeIssueMessage(issue: VersionChangeIssue) {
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

function getValueKindLabel(kind: ValueKind) {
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

function acceptsSameLoginType({
  currentAuth,
  targetAuth,
}: {
  currentAuth: PieceMetadataModel['auth'];
  targetAuth: PieceMetadataModel['auth'];
}): boolean {
  const targetTypes = getLoginTypes(targetAuth);
  return getLoginTypes(currentAuth).some((type) => targetTypes.includes(type));
}

function getLoginTypes(auth: PieceMetadataModel['auth']): PropertyType[] {
  if (isNil(auth)) {
    return [];
  }
  return (Array.isArray(auth) ? auth : [auth]).map((property) => property.type);
}

function hasValue(value: unknown): boolean {
  if (value === null || value === undefined || value === '') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === 'object') {
    return Object.keys(value).length > 0;
  }
  return true;
}

export const changeVersionUtils = {
  getVersionChangeType,
  getInputAfterVersionChange,
  getVersionChangeIssues,
  getVersionChangeIssueMessage,
  getLatestMinorOrMajorUpgrade,
  getLatestVersion,
  getOtherStepsToUpdate,
  applyPieceVersionChange,
  showUpdateResult,
};

export enum VersionChangeType {
  MINOR_OR_MAJOR = 'MINOR_OR_MAJOR',
  PATCH_DOWNGRADE = 'PATCH_DOWNGRADE',
  PATCH_UPGRADE = 'PATCH_UPGRADE',
}

export enum VersionChangeIssueReason {
  REMOVED = 'REMOVED',
  TYPE_CHANGED = 'TYPE_CHANGED',
  VALUE_CLEARED = 'VALUE_CLEARED',
  CONNECTION_NOT_ACCEPTED = 'CONNECTION_NOT_ACCEPTED',
  INNER_FIELDS_MAY_CHANGE = 'INNER_FIELDS_MAY_CHANGE',
}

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
    };

type LatestVersionAvailableAlertProps = {
  isLatestMinorOrMajor: boolean;
};

type VersionChangeIssuesListProps = {
  issues: VersionChangeIssue[];
};

type UpdateOtherStepsCheckboxProps = {
  steps: (PieceAction | PieceTrigger)[];
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

type UpdateResult = {
  updatedCount: number;
  skippedCount: number;
  issues: VersionChangeIssue[];
};

type ShowUpdateResultParams = Pick<
  UpdateResult,
  'updatedCount' | 'skippedCount'
> & {
  savePendingEdits: () => Promise<void>;
};
