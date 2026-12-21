import { isNil, omit } from '@activepieces/core-utils';
import {
  OAuth2Props,
  PieceMetadataModel,
  PiecePropertyMap,
} from '@activepieces/pieces-framework';
import {
  FlowActionType,
  FlowOperationRequest,
  FlowOperationType,
  flowPieceUtil,
  flowStructureUtil,
  FlowTriggerType,
  FlowVersion,
  PieceAction,
  PieceTrigger,
  PropertySettings,
} from '@activepieces/shared';
import { t } from 'i18next';
import { AlertTriangle, ArrowUp, Info } from 'lucide-react';
import semver from 'semver';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { formUtils, pieceSelectorUtils } from '@/features/pieces';

import {
  StepAtVersion,
  VersionChangeIssue,
  VersionChangeIssueReason,
  versionChangeIssues,
} from './version-change-issues';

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
  const existingInput =
    versionChangeType === VersionChangeType.MINOR_OR_MAJOR
      ? formUtils.removeValuesThatDoNotFit({
          props,
          input: currentInput,
          propertySettings,
        })
      : currentInput;
  return formUtils.getDefaultValueForProperties({
    props: { ...props },
    existingInput,
    propertySettings,
  });
}

function getVersionChangeIssues({
  step,
  currentPiece,
  targetPiece,
  currentVersion,
  targetVersion,
}: {
  step: PieceAction | PieceTrigger;
  currentPiece: PieceMetadataModel;
  targetPiece: PieceMetadataModel;
  currentVersion: string;
  targetVersion: string;
}): VersionChangeIssue[] {
  const isMinorOrMajor =
    getVersionChangeType({ currentVersion, selectedVersion: targetVersion }) ===
    VersionChangeType.MINOR_OR_MAJOR;
  if (!isMinorOrMajor || !hasActionOrTrigger({ piece: targetPiece, step })) {
    return [];
  }
  return versionChangeIssues.findIssues({
    step,
    before: getStepAtVersion({ piece: currentPiece, step }),
    after: getStepAtVersion({ piece: targetPiece, step }),
  });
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
          ? getMinorOrMajorNote()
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
      <AlertDescription>{getMinorOrMajorNote()}</AlertDescription>
    </Alert>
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
  targetPiece,
  currentPiece,
  targetVersion,
  currentVersion,
  applyOperation,
  otherSteps = [],
}: {
  step: PieceAction | PieceTrigger;
  targetPiece: PieceMetadataModel;
  currentPiece: PieceMetadataModel | undefined;
  targetVersion: string;
  currentVersion: string;
  applyOperation: (operation: FlowOperationRequest) => void;
  otherSteps?: (PieceAction | PieceTrigger)[];
}): UpdateResult {
  if (!hasActionOrTrigger({ piece: targetPiece, step })) {
    throw new Error(getMissingActionOrTriggerMessage());
  }

  const updatableOtherSteps = otherSteps.filter((other) =>
    hasActionOrTrigger({ piece: targetPiece, step: other }),
  );
  const issues = isNil(currentPiece)
    ? []
    : getVersionChangeIssues({
        step,
        currentPiece,
        targetPiece,
        currentVersion,
        targetVersion,
      });
  const connectionToClear = issues
    .filter(
      (issue) =>
        issue.reason === VersionChangeIssueReason.CONNECTION_NOT_ACCEPTED,
    )
    .map((issue) => issue.propertyName);

  applyStepVersionChange({
    step,
    piece: targetPiece,
    targetVersion,
    currentVersion,
    applyOperation,
    inputsToClear: connectionToClear,
  });
  updatableOtherSteps.forEach((other) =>
    applyStepVersionChange({
      step: other,
      piece: targetPiece,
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

function hasActionOrTrigger({
  piece,
  step,
}: {
  piece: PieceMetadataModel;
  step: PieceAction | PieceTrigger;
}): boolean {
  return !isNil(getActionOrTriggerDef({ piece, step }));
}

function getMissingActionOrTriggerMessage(): string {
  return t(
    'The selected version does not include the current action or trigger. Please choose a different version.',
  );
}

function getMinorOrMajorNote(): string {
  return t(
    'Settings will carry over where they still fit. Retest the step as the output may have changed.',
  );
}

function getStepAtVersion({
  piece,
  step,
}: {
  piece: PieceMetadataModel;
  step: PieceAction | PieceTrigger;
}): StepAtVersion {
  return {
    auth: piece.auth,
    props: getActionOrTriggerDef({ piece, step })?.props ?? {},
  };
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

export const changeVersionUtils = {
  getVersionChangeType,
  getInputAfterVersionChange,
  getVersionChangeIssues,
  hasActionOrTrigger,
  getMissingActionOrTriggerMessage,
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

type LatestVersionAvailableAlertProps = {
  isLatestMinorOrMajor: boolean;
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
