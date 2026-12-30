import { isNil } from '@activepieces/core-utils';
import {
  PieceAction,
  PieceAudienceFilter,
  PieceTrigger,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';

import { piecesHooks } from '@/features/pieces';

import { useBuilderStateContext } from '../../builder-hooks';
import { useStepSettingsContext } from '../step-settings-context';

import { changeVersionUtils } from './update-piece-version-utils';

export function useVersionChange({
  step,
  currentVersion,
  targetVersion,
  otherSteps,
  onSuccess,
  onError,
}: UseVersionChangeParams) {
  const { pieceModel: currentPiece, pieceModelLoading: isCurrentPieceLoading } =
    useStepSettingsContext();
  const [applyOperation, savePendingEdits, setVersionChangeMarks] =
    useBuilderStateContext((state) => [
      state.applyOperation,
      state.savePendingEdits,
      state.setVersionChangeMarks,
    ]);
  const { pieceModel: targetPiece, isLoading: isTargetPieceLoading } =
    piecesHooks.usePiece({
      name: step.settings.pieceName,
      version: targetVersion,
      audience: PieceAudienceFilter.ALL,
      enabled: targetVersion !== currentVersion,
    });
  const missingActionOrTrigger =
    !isNil(targetPiece) &&
    !changeVersionUtils.hasActionOrTrigger({ piece: targetPiece, step });
  const issues =
    !isNil(targetPiece) && !isNil(currentPiece)
      ? changeVersionUtils.getVersionChangeIssues({
          step,
          currentPiece,
          targetPiece,
          currentVersion,
          targetVersion,
        })
      : [];

  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      if (isNil(targetPiece)) {
        throw new Error(t('Could not load this version. Please try again.'));
      }
      setVersionChangeMarks({ stepName: step.name, issues });
      return changeVersionUtils.applyPieceVersionChange({
        step,
        targetPiece,
        currentPiece,
        targetVersion,
        currentVersion,
        applyOperation,
        otherSteps,
      });
    },
    onSuccess: (result) => {
      changeVersionUtils.showUpdateResult({ ...result, savePendingEdits });
      onSuccess();
    },
    onError: (error) => {
      setVersionChangeMarks(null);
      onError(error.message);
    },
  });

  return {
    issues,
    missingActionOrTrigger,
    applyVersionChange: () => {
      if (!missingActionOrTrigger) {
        mutate();
      }
    },
    isPending: isPending || isTargetPieceLoading || isCurrentPieceLoading,
  };
}

type UseVersionChangeParams = {
  step: PieceAction | PieceTrigger;
  currentVersion: string;
  targetVersion: string;
  otherSteps: (PieceAction | PieceTrigger)[];
  onSuccess: () => void;
  onError: (message: string) => void;
};
