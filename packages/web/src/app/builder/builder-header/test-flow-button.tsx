import { isNil, assertNotNullOrUndefined } from '@activepieces/core-utils';
import {
  FlowTriggerType,
  Permission,
  UpdateRunProgressRequest,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useEffect, useRef } from 'react';

import {
  useBuilderStateContext,
  useBuilderStore,
} from '@/app/builder/builder-hooks';
import { ChatDrawerSource } from '@/app/builder/types';
import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { flowRunUtils } from '@/features/flow-runs';
import { flowHooks } from '@/features/flows';
import { pieceSelectorUtils } from '@/features/pieces';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { isEditableTarget, isMac } from '@/lib/dom-utils';

export const useTestFlowAction = () => {
  const [
    setChatDrawerOpenSource,
    flowVersion,
    readonly,
    hideTestWidget,
    setRun,
    publishedVersionId,
    startTestRunSubscription,
    run,
  ] = useBuilderStateContext((state) => [
    state.setChatDrawerOpenSource,
    state.flowVersion,
    state.readonly,
    state.hideTestWidget,
    state.setRun,
    state.flow.publishedVersionId,
    state.startTestRunSubscription,
    state.run,
  ]);
  const builderStore = useBuilderStore();
  const { checkAccess } = useAuthorization();
  const userHasPermissionToRun = checkAccess(Permission.WRITE_RUN);

  const triggerHasSampleData =
    flowVersion.trigger.type === FlowTriggerType.PIECE &&
    !isNil(flowVersion.trigger.settings.sampleData?.lastTestDate);
  const isChatTrigger = pieceSelectorUtils.isChatTrigger(
    flowVersion.trigger.settings.pieceName,
    flowVersion.trigger.settings.triggerName,
  );
  const isManualTrigger = pieceSelectorUtils.isManualTrigger({
    pieceName: flowVersion.trigger.settings.pieceName,
    triggerName: flowVersion.trigger.settings.triggerName,
  });

  const { mutate: runFlow, isPending: isTestingFlow } =
    flowHooks.useTestFlowOrStartManualTrigger({
      flowVersionId: flowVersion.id,
      isForManualTrigger: isManualTrigger,
      onUpdateRun: (response: UpdateRunProgressRequest) => {
        assertNotNullOrUndefined(response.flowRun, 'flowRun');
        const currentRun = builderStore.getState().run;
        const previousSteps = currentRun?.steps ?? {};
        const startTime = response.flowRun.startTime ?? currentRun?.startTime;
        const steps = isNil(response.step)
          ? previousSteps
          : flowRunUtils.updateRunSteps(
              previousSteps,
              response.step.name,
              response.step.path,
              response.step.output,
            );
        setRun({ ...response.flowRun, startTime, steps }, flowVersion);
      },
    });

  const isPublishedVersion =
    !isNil(publishedVersionId) && publishedVersionId === flowVersion.id;
  const hidden =
    hideTestWidget ||
    readonly ||
    !isNil(run) ||
    (isManualTrigger && (!isPublishedVersion || !userHasPermissionToRun));
  const disabledReason = !flowVersion.valid
    ? t('Complete every step first')
    : !triggerHasSampleData && !isManualTrigger && !isChatTrigger
    ? t('Test the trigger first')
    : null;
  const label = isChatTrigger
    ? t('Open chat')
    : isManualTrigger
    ? t('Run flow')
    : t('Test flow');
  const onClick = () => {
    if (isChatTrigger) {
      setChatDrawerOpenSource(ChatDrawerSource.TEST_FLOW);
      return;
    }
    runFlow(startTestRunSubscription());
  };

  const latest = useRef({ onClick, enabled: false });
  latest.current = {
    onClick,
    enabled: !hidden && isNil(disabledReason) && !isTestingFlow,
  };
  useEffect(() => {
    const keydownHandler = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }
      const modifierPressed = isMac() ? event.metaKey : event.ctrlKey;
      if (!modifierPressed || event.key.toLowerCase() !== 'd') {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (latest.current.enabled) {
        latest.current.onClick();
      }
    };
    window.addEventListener('keydown', keydownHandler, { capture: true });
    return () =>
      window.removeEventListener('keydown', keydownHandler, { capture: true });
  }, []);

  return {
    hidden,
    label,
    disabledReason,
    isTestingFlow,
    onClick,
    shortcut: isMac() ? '⌘D' : 'Ctrl+D',
  };
};

export const TestFlowButton = ({ action }: { action: TestFlowAction }) => {
  const { hidden, label, disabledReason, isTestingFlow, onClick, shortcut } =
    action;
  if (hidden) {
    return null;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          loading={isTestingFlow}
          loadingText={label}
          aria-disabled={!isNil(disabledReason)}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          onClick={() => {
            if (isNil(disabledReason)) {
              onClick();
            }
          }}
        >
          {label}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {disabledReason ?? `${label} (${shortcut})`}
      </TooltipContent>
    </Tooltip>
  );
};

export type TestFlowAction = ReturnType<typeof useTestFlowAction>;
