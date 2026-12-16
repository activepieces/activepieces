import { isNil } from '@activepieces/core-utils';
import { PieceAction, PieceTrigger } from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import React, { useState } from 'react';

import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';

import { useBuilderStateContext } from '../../builder-hooks';
import { useStepSettingsContext } from '../step-settings-context';

import {
  changeVersionUtils,
  LatestVersionAvailableAlert,
  UpdateOtherStepsCheckbox,
  useVersionChangePreview,
  VersionChangeIssuesList,
} from './update-piece-version-utils';

export const UpgradePieceVersionContent: React.FC<
  UpgradePieceVersionContentProps
> = ({
  step,
  currentVersion,
  latestVersion,
  isLatestMinorOrMajor,
  onClose,
  onOpenAdvanced,
}) => {
  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [updateOtherSteps, setUpdateOtherSteps] = useState(false);

  const { pieceModel } = useStepSettingsContext();
  const [applyOperation, flowVersion, savePendingEdits, setVersionChangeMarks] =
    useBuilderStateContext((state) => [
      state.applyOperation,
      state.flowVersion,
      state.savePendingEdits,
      state.setVersionChangeMarks,
    ]);
  const otherSteps = isLatestMinorOrMajor
    ? []
    : changeVersionUtils.getOtherStepsToUpdate({
        flowVersion,
        step,
        targetVersion: latestVersion,
      });
  const otherStepsToUpdate = updateOtherSteps ? otherSteps : [];
  const { targetPiece, isTargetPieceLoading, issues } = useVersionChangePreview(
    {
      step,
      currentPiece: pieceModel,
      currentVersion,
      targetVersion: latestVersion,
    },
  );

  const { mutate: applyUpgrade, isPending: isUpgradePending } = useMutation({
    mutationFn: async () => {
      if (isNil(targetPiece)) {
        throw new Error(t('Could not load this version. Please try again.'));
      }
      return changeVersionUtils.applyPieceVersionChange({
        step,
        piece: targetPiece,
        currentPiece: pieceModel,
        targetVersion: latestVersion,
        currentVersion,
        applyOperation,
        otherSteps: otherStepsToUpdate,
      });
    },
    onSuccess: (result) => {
      setVersionChangeMarks({
        stepName: step.name,
        issues: result.issues,
      });
      changeVersionUtils.showUpdateResult({ ...result, savePendingEdits });
      onClose();
    },
    onError: (error) => {
      setServerError(error.message);
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <LatestVersionAvailableAlert
        isLatestMinorOrMajor={isLatestMinorOrMajor}
      />

      <VersionChangeIssuesList issues={issues} />

      <UpdateOtherStepsCheckbox
        steps={otherSteps}
        checked={updateOtherSteps}
        onCheckedChange={setUpdateOtherSteps}
      />

      {serverError && (
        <p className="text-sm font-medium text-danger-11">{serverError}</p>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          className="mr-auto"
          onClick={onOpenAdvanced}
        >
          {t('Advanced')}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('Cancel')}
        </Button>
        <Button
          type="button"
          loading={isUpgradePending || isTargetPieceLoading}
          onClick={() => applyUpgrade()}
        >
          {isLatestMinorOrMajor
            ? t('Upgrade to v{version}', { version: latestVersion })
            : otherStepsToUpdate.length > 0
            ? t('Update {count} steps to v{version}', {
                count: otherStepsToUpdate.length + 1,
                version: latestVersion,
              })
            : t('Update to v{version}', { version: latestVersion })}
        </Button>
      </DialogFooter>
    </div>
  );
};

export type UpgradePieceVersionContentProps = {
  step: PieceAction | PieceTrigger;
  currentVersion: string;
  latestVersion: string;
  isLatestMinorOrMajor: boolean;
  onClose: () => void;
  onOpenAdvanced: () => void;
};
