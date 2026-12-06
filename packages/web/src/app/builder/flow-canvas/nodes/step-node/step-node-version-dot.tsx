import { isNil } from '@activepieces/core-utils';
import {
  FlowActionType,
  flowPieceUtil,
  FlowTriggerType,
  Step,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUp } from 'lucide-react';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { changeVersionUtils } from '@/app/builder/step-settings/update-piece-version-dialog/update-piece-version-utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { piecesHooks } from '@/features/pieces';

const StepNodeVersionDot = ({
  step,
  pieceDisplayName,
}: {
  step: Step;
  pieceDisplayName: string;
}) => {
  const [isEditable, selectStepByName, setPieceVersionDialogStepName] =
    useBuilderStateContext((state) => [
      !state.readonly && isNil(state.run),
      state.selectStepByName,
      state.setPieceVersionDialogStepName,
    ]);
  const isPieceStep =
    step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE;
  const latestVersion = piecesHooks.useLatestPieceVersion(
    isPieceStep && isEditable ? step.settings.pieceName : undefined,
  );
  if (!isPieceStep || isNil(latestVersion)) {
    return null;
  }
  const newerVersion = changeVersionUtils.getLatestVersion({
    currentVersion: flowPieceUtil.getExactVersion(step.settings.pieceVersion),
    versions: [{ version: latestVersion }],
  });
  if (isNil(newerVersion)) {
    return null;
  }
  const label = t('{pieceName} v{version} is available', {
    pieceName: pieceDisplayName,
    version: newerVersion,
  });
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-testid="step-node-version-dot"
          className="absolute -right-1.5 -bottom-1.5 flex size-4.5 items-center justify-center rounded-full border-2 border-solid border-gray-1 bg-success-9 text-on-success hover:bg-success-10"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            selectStepByName(step.name);
            setPieceVersionDialogStepName(step.name);
          }}
        >
          <ArrowUp className="size-2.5" strokeWidth={3} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
};

export { StepNodeVersionDot };
