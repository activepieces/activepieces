import { isNil } from '@activepieces/core-utils';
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
  PieceAudienceFilter,
  PieceTrigger,
} from '@activepieces/shared';
import { t } from 'i18next';
import { AlertTriangle, ArrowUp, Info } from 'lucide-react';
import semver from 'semver';
import { toast } from 'sonner';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { formUtils, pieceSelectorUtils, piecesApi } from '@/features/pieces';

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
}: {
  versionChangeType: VersionChangeType;
  props: PiecePropertyMap | OAuth2Props;
  currentInput: Record<string, unknown>;
}): Record<string, unknown> {
  if (versionChangeType === VersionChangeType.MINOR_OR_MAJOR) {
    return formUtils.getDefaultValueForProperties({
      props: { ...props },
      existingInput: {},
    });
  }
  if (versionChangeType === VersionChangeType.PATCH_DOWNGRADE) {
    return formUtils.getDefaultValueForProperties({
      props: { ...props },
      existingInput: currentInput,
    });
  }
  return currentInput;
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
          ? t('MajorUpgradeNote')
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
      <AlertDescription>{t('MajorUpgradeNote')}</AlertDescription>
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

async function applyPieceVersionChange({
  step,
  targetVersion,
  currentVersion,
  applyOperation,
  otherSteps = [],
}: {
  step: PieceAction | PieceTrigger;
  targetVersion: string;
  currentVersion: string;
  applyOperation: (operation: FlowOperationRequest) => void;
  otherSteps?: (PieceAction | PieceTrigger)[];
}): Promise<UpdateResult> {
  const piece = await piecesApi.get({
    name: step.settings.pieceName,
    version: targetVersion,
    audience: PieceAudienceFilter.ALL,
  });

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

  applyStepVersionChange({
    step,
    piece,
    targetVersion,
    currentVersion,
    applyOperation,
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
    }),
  );

  return {
    updatedCount: 1 + updatableOtherSteps.length,
    skippedCount: otherSteps.length - updatableOtherSteps.length,
  };
}

function applyStepVersionChange({
  step,
  piece,
  targetVersion,
  currentVersion,
  applyOperation,
}: {
  step: PieceAction | PieceTrigger;
  piece: PieceMetadataModel;
  targetVersion: string;
  currentVersion: string;
  applyOperation: (operation: FlowOperationRequest) => void;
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
    currentInput: step.settings.input,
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

export const changeVersionUtils = {
  getVersionChangeType,
  getInputAfterVersionChange,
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
};

type ShowUpdateResultParams = UpdateResult & {
  savePendingEdits: () => Promise<void>;
};
