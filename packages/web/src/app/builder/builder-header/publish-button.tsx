import { isNil, Permission, tryCatch } from '@activepieces/core-utils';
import {
  FlowTriggerType,
  FlowVersion,
  FlowVersionState,
  PopulatedFlow,
  flowStructureUtil,
} from '@activepieces/shared';
import { useReactFlow } from '@xyflow/react';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { flowHooks } from '@/features/flows';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';

import { useBuilderStateContext, useBuilderStore } from '../builder-hooks';
import { flowCanvasUtils } from '../flow-canvas/utils/flow-canvas-utils';
import {
  FailedRequiredActionsCheck,
  RequiredActionsDialog,
  useRequiredActionsCheck,
} from '../flow-canvas/widgets/required-actions-dialog';

export const useShowPublishButton = () => {
  const [flowVersion, isPublishing, isSaving, run] = useBuilderStateContext(
    (state) => [state.flowVersion, state.isPublishing, state.saving, state.run],
  );
  const { checkAccess } = useAuthorization();
  const canEdit = checkAccess(Permission.WRITE_FLOW);
  return (
    isNil(run) &&
    ((canEdit && flowVersion.state === FlowVersionState.DRAFT) ||
      isPublishing ||
      isSaving)
  );
};

export const PublishButton = () => {
  const [
    isSaving,
    isPublishing,
    setIsPublishing,
    flowVersion,
    flow,
    setFlow,
    setVersion,
    savePendingEdits,
    refreshDraftAfterFailedSave,
    selectStepByName,
    setOpenedPieceSelectorStepNameOrAddButtonId,
  ] = useBuilderStateContext((state) => [
    state.saving,
    state.isPublishing,
    state.setIsPublishing,
    state.flowVersion,
    state.flow,
    state.setFlow,
    state.setVersion,
    state.savePendingEdits,
    state.refreshDraftAfterFailedSave,
    state.selectStepByName,
    state.setOpenedPieceSelectorStepNameOrAddButtonId,
  ]);
  const store = useBuilderStore();
  const { fitView } = useReactFlow();
  const { platform } = platformHooks.useCurrentPlatform();
  const { project } = projectCollectionUtils.useCurrentProject();
  const { checkAccess } = useAuthorization();
  const requiresApproval =
    platform.plan.environmentsEnabled &&
    project.sensitive &&
    !checkAccess(Permission.PUBLISH_SENSITIVE_FLOW_ACCESS);
  const { checkRequiredActions, explainServerRejection } =
    useRequiredActionsCheck();
  const [failedRequiredActionsCheck, setFailedRequiredActionsCheck] =
    useState<FailedRequiredActionsCheck | null>(null);
  const { mutateAsync: publish } = flowHooks.useChangeFlowStatus({
    flowId: flow.id,
    change: 'publish',
    onSuccess: (updatedFlow: PopulatedFlow) => {
      setFlow(updatedFlow);
      setVersion(updatedFlow.version);
    },
    setIsPublishing,
    onRequiredActionsMissing: (params) => {
      explainServerRejection(params)
        .then(setFailedRequiredActionsCheck)
        .catch(() => undefined);
    },
  });

  const handlePublish = async () => {
    setIsPublishing(true);
    const { error: saveError } = await tryCatch(async () => {
      await savePendingEdits();
      await refreshDraftAfterFailedSave();
    });
    if (!isNil(saveError)) {
      setIsPublishing(false);
      return;
    }
    const failedCheck = await checkRequiredActions(
      store.getState().flowVersion,
    );
    if (failedCheck) {
      setIsPublishing(false);
      setFailedRequiredActionsCheck(failedCheck);
      return;
    }
    await publish();
  };

  const invalidSteps = getInvalidSteps(flowVersion);
  const focusFirstInvalidStep = () => {
    const stepToFocus = invalidSteps[0];
    if (isNil(stepToFocus)) {
      return;
    }
    selectStepByName(stepToFocus.name);
    if (stepToFocus.type === FlowTriggerType.EMPTY) {
      setOpenedPieceSelectorStepNameOrAddButtonId(stepToFocus.name);
    }
    fitView(flowCanvasUtils.createFocusStepInGraphParams(stepToFocus.name));
  };
  const label = requiresApproval ? t('Request approval') : t('Publish');
  const isBusy = isSaving || isPublishing;

  return (
    <>
      {!flowVersion.valid && invalidSteps.length > 0 && (
        <Button
          variant="link"
          size="sm"
          className="text-warning-11 @max-xl:px-1"
          onClick={focusFirstInvalidStep}
        >
          <TriangleAlert className="size-4 @xl:hidden" />
          <span className="@max-xl:sr-only">
            {t('incompleteSteps', { invalidSteps: invalidSteps.length })}
          </span>
        </Button>
      )}
      <Button
        size="sm"
        name="Publish"
        loading={isBusy}
        loadingText={label}
        aria-busy={isBusy}
        aria-disabled={!flowVersion.valid}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        onClick={() => {
          if (flowVersion.valid) {
            handlePublish().catch(() => undefined);
          }
        }}
      >
        {label}
      </Button>
      <RequiredActionsDialog
        failedCheck={failedRequiredActionsCheck}
        onClose={() => setFailedRequiredActionsCheck(null)}
      />
    </>
  );
};

function getInvalidSteps(flowVersion: FlowVersion) {
  const skippedStepNames = flowStructureUtil.getSkippedStepNames({
    trigger: flowVersion.trigger,
  });
  return flowStructureUtil
    .getAllSteps(flowVersion.trigger)
    .filter((step) => !step.valid && !skippedStepNames.has(step.name));
}
