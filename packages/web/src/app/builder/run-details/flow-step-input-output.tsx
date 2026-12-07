import { isNil, tryParseFriendlyPieceError } from '@activepieces/core-utils';
import {
  StepOutputStatus,
  flowStructureUtil,
  AgentResult,
  FlowActionType,
  FlowTriggerType,
  isFlowRunStateTerminal,
  FlowRun,
  FlowRunStatus,
  ApFlagId,
  LogSliceRef,
  StepOutputType,
  RunInternalError,
  PieceAudienceFilter,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Download, Info, ShieldAlert } from 'lucide-react';
import { useState } from 'react';

import { StepOutputSkeleton } from '@/app/components/step-output-skeleton';
import { SmartOutputViewer } from '@/components/custom/smart-output-viewer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AgentTimeline } from '@/features/agents';
import { piecesHooks } from '@/features/pieces';
import { flagsHooks } from '@/hooks/flags-hooks';
import { formatUtils } from '@/lib/format-utils';

import { useBuilderStateContext } from '../builder-hooks';
import { stepPropertiesSnapshotUtils } from '../data-display/build-step-properties-snapshot';
import { DataDisplayTabs } from '../data-display/data-display-tabs';
import { ErrorExplanationContext } from '../data-display/explanation-prompt';
import { FriendlyErrorView } from '../data-display/friendly-error-view';
import { ClosePanelButton } from '../step-data/close-panel-button';
import { StepDataPanelHeader } from '../step-data/step-data-panel-header';
import { StepDataPanelViewToggle } from '../step-data/step-data-panel-view-toggle';
import { isRunAgent } from '../test-step/agent-test-step';

import { AiRouterRoutes } from './ai-router-routes';
import { BatchBreadcrumb, BatchBrowser } from './batch-browser';
import { BatchLogsPanel, EmptyStatePanel } from './batch-logs-panel';
import { batchUtils } from './batch-utils';
import { runStepHeaderStatus } from './run-step-header-status';
import { SubflowRunCard } from './subflow-run-card';
import { subflowRunUtils } from './subflow-run-utils';
import { truncatedInputUtils } from './truncated-input-utils';
import { useStepOutputInRun } from './use-step-output-in-run';

type RunActiveTab = 'input' | 'output' | 'timeline' | 'batches';

export const FlowStepInputOutput = () => {
  const [run, selectedStep] = useBuilderStateContext((state) => [
    state.run,
    state.selectedStep
      ? flowStructureUtil.getStepOrThrow(
          state.selectedStep,
          state.flowVersion.trigger,
        )
      : null,
  ]);
  const isAgent = isRunAgent(selectedStep);
  const isTrigger =
    !isNil(selectedStep) && flowStructureUtil.isTrigger(selectedStep.type);
  const [tabChoice, setTabChoice] = useState<{
    stepName: string;
    tab: RunActiveTab;
  } | null>(null);
  const { stepOutput: selectedStepOutput, batchLogs } = useStepOutputInRun(
    selectedStep?.name,
  );
  const hasBatchSummary =
    selectedStep?.type === FlowActionType.PROCESS_IN_BATCHES &&
    !isNil(batchUtils.parseStepOutput(selectedStepOutput?.output));
  const defaultTab: RunActiveTab = isAgent
    ? 'timeline'
    : hasBatchSummary
    ? 'batches'
    : 'output';
  const requestedTab =
    !isNil(tabChoice) && tabChoice.stepName === selectedStep?.name
      ? tabChoice.tab
      : defaultTab;
  const activeTab: RunActiveTab =
    (requestedTab === 'timeline' && !isAgent) ||
    (requestedTab === 'input' && isTrigger) ||
    (requestedTab === 'batches' && !hasBatchSummary)
      ? 'output'
      : requestedTab;
  const isStepRunning = selectedStepOutput?.status === StepOutputStatus.RUNNING;
  const isSlicedOutput =
    selectedStepOutput?.outputType === StepOutputType.SLICE;
  const slicedOutputRef = isSlicedOutput
    ? (selectedStepOutput?.output as LogSliceRef | undefined)
    : undefined;
  const friendlyError = tryParseFriendlyPieceError(
    selectedStepOutput?.errorMessage,
  );
  const stepPieceName =
    selectedStep?.type === FlowActionType.PIECE ||
    selectedStep?.type === FlowTriggerType.PIECE
      ? selectedStep.settings.pieceName
      : undefined;
  const stepPieceVersion =
    selectedStep?.type === FlowActionType.PIECE ||
    selectedStep?.type === FlowTriggerType.PIECE
      ? selectedStep.settings.pieceVersion
      : undefined;
  const { data: rententionDays } = flagsHooks.useFlag<number>(
    ApFlagId.EXECUTION_DATA_RETENTION_DAYS,
  );
  const { pieceModel } = piecesHooks.usePiece({
    name: stepPieceName ?? '',
    version: stepPieceVersion,
    enabled: !isNil(stepPieceName),
    audience: PieceAudienceFilter.ALL,
  });
  const parsedOutput = isSlicedOutput
    ? undefined
    : selectedStepOutput?.errorMessage ??
      selectedStepOutput?.output ??
      'No output';

  if (!run) {
    return <></>;
  }

  if (batchLogs.kind === 'loading') {
    return <StepOutputSkeleton className="p-4" />;
  }
  if (batchLogs.kind !== 'notInABatch' && batchLogs.kind !== 'steps') {
    return <BatchLogsPanel batchLogs={batchLogs} />;
  }
  const isRunDone = isFlowRunStateTerminal({
    status: run.status,
    ignoreInternalError: true,
  });

  if (
    run.status === FlowRunStatus.INTERNAL_ERROR &&
    !isNil(run.internalError) &&
    isNil(selectedStepOutput)
  ) {
    return <InternalErrorPanel internalError={run.internalError} />;
  }

  if (
    !isRunDone &&
    run.status !== FlowRunStatus.PAUSED &&
    run.status !== FlowRunStatus.INTERNAL_ERROR &&
    isNil(selectedStepOutput)
  ) {
    return <StepOutputSkeleton className="p-4" />;
  }

  const message =
    run.status === FlowRunStatus.INTERNAL_ERROR && isNil(selectedStepOutput)
      ? t(
          'There are no logs captured for this run, because of an internal error, please contact support.',
        )
      : handleRunFailureOrEmptyLog(run, rententionDays);
  if (message) {
    return (
      <div className="flex flex-col justify-center items-center gap-4 w-full pt-8 px-5">
        <Info size={36} className="text-gray-11" />
        <h4 className="px-6 text-sm text-center text-gray-11">{message}</h4>
      </div>
    );
  }

  if (!selectedStepOutput || !selectedStep) {
    return (
      <EmptyStatePanel
        title={t("This step didn't run")}
        description={t(
          'This step was skipped during this run, no input or output was captured.',
        )}
      />
    );
  }
  const status = runStepHeaderStatus.fromStepOutputStatus(
    selectedStepOutput.status,
  );

  const stepKind: 'action' | 'trigger' =
    selectedStep.type === FlowTriggerType.PIECE ? 'trigger' : 'action';
  const stepName =
    selectedStep.type === FlowActionType.PIECE
      ? selectedStep.settings.actionName
      : selectedStep.type === FlowTriggerType.PIECE
      ? selectedStep.settings.triggerName
      : selectedStep.type;
  const stepInput =
    selectedStep.type === FlowActionType.PIECE ||
    selectedStep.type === FlowTriggerType.PIECE
      ? (selectedStep.settings.input as Record<string, unknown> | undefined)
      : undefined;
  const pieceSchema =
    pieceModel?.actions[stepName ?? '']?.outputSchema ??
    pieceModel?.triggers[stepName ?? '']?.outputSchema ??
    null;
  const explanationContext: ErrorExplanationContext = {
    pieceName: stepPieceName,
    pieceVersion: stepPieceVersion,
    pieceDisplayName: pieceModel?.displayName,
    pieceAuthType: stepPropertiesSnapshotUtils.findAuthType(pieceModel),
    stepKind,
    stepName,
    stepDisplayName: selectedStep.displayName,
    stepDescription: stepPropertiesSnapshotUtils.findDescription({
      pieceModel,
      stepKind,
      stepName,
    }),
    stepProperties: stepPropertiesSnapshotUtils.build({
      pieceModel,
      stepKind,
      stepName,
      input: stepInput,
    }),
  };

  return (
    <div className="h-full flex flex-col">
      <StepDataPanelHeader
        status={status}
        lastTestDate={run.created}
        viewMode="run"
      />
      <BatchBreadcrumb stepName={selectedStep.name} />
      <SubflowRunCard
        step={selectedStep}
        output={selectedStepOutput.output}
        errorMessage={selectedStepOutput.errorMessage}
      />
      <ScrollArea className="flex-1 p-3">
        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setTabChoice({
              stepName: selectedStep.name,
              tab: value as RunActiveTab,
            })
          }
          className="w-full"
        >
          <div className="flex items-center justify-between gap-2 shrink-0 mb-2">
            <TabsList>
              {!isTrigger && (
                <TabsTrigger value="input">{t('Input')}</TabsTrigger>
              )}
              {isAgent && (
                <TabsTrigger value="timeline">{t('Timeline')}</TabsTrigger>
              )}
              <TabsTrigger value="output">{t('Output')}</TabsTrigger>
              {hasBatchSummary && (
                <TabsTrigger value="batches">{t('Batches')}</TabsTrigger>
              )}
            </TabsList>
            <div className="flex items-center gap-1 shrink-0">
              <StepDataPanelViewToggle />
              <ClosePanelButton />
            </div>
          </div>

          {!isTrigger && (
            <TabsContent value="input" className="flex flex-col gap-3">
              {truncatedInputUtils.hasTruncatedValues(
                selectedStepOutput.input,
              ) && <TruncatedInputNotice />}
              <SmartOutputViewer
                json={selectedStepOutput.input}
                title={t('Input')}
              />
            </TabsContent>
          )}

          {isAgent && (
            <TabsContent value="timeline">
              <AgentTimeline
                agentResult={selectedStepOutput.output as AgentResult}
              />
            </TabsContent>
          )}
          {hasBatchSummary && (
            <TabsContent value="batches">
              <BatchBrowser stepName={selectedStep.name} />
            </TabsContent>
          )}
          <TabsContent value="output" className="flex flex-col gap-3">
            {selectedStep.type === FlowActionType.AI_ROUTER &&
              !isStepRunning && (
                <AiRouterRoutes
                  output={selectedStepOutput.output}
                  input={selectedStepOutput.input}
                />
              )}
            {isStepRunning ? (
              <StepOutputSkeleton className="p-4" />
            ) : slicedOutputRef ? (
              <SlicedOutputDownload slicedOutputRef={slicedOutputRef} />
            ) : friendlyError ? (
              <FriendlyErrorView
                error={friendlyError}
                explanationContext={explanationContext}
                pieceDisplayName={pieceModel?.displayName}
                summary={
                  subflowRunUtils.isSubflowFailure({
                    step: selectedStep,
                    errorMessage: selectedStepOutput.errorMessage,
                  })
                    ? {
                        headline: t('Subflow failed'),
                        hint: t(
                          'The subflow run did not succeed. Open the subflow run above to see what went wrong.',
                        ),
                      }
                    : undefined
                }
              />
            ) : status !== 'failed' ? (
              <SmartOutputViewer
                json={parsedOutput}
                title={t('Output')}
                pieceSchema={pieceSchema}
              />
            ) : (
              <DataDisplayTabs
                data={parsedOutput}
                title={t('Output')}
                copyableData={parsedOutput}
                downloadFileName={`${selectedStep.name}-output`}
              />
            )}
          </TabsContent>
        </Tabs>
      </ScrollArea>
    </div>
  );
};

const InternalErrorPanel = ({
  internalError,
}: {
  internalError: RunInternalError;
}) => (
  <ScrollArea className="h-full">
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2 flex-wrap">
        <ShieldAlert className="w-4 h-4 text-danger-11 shrink-0" />
        <span className="text-sm font-medium">{t('Internal error')}</span>
        <Badge variant="outline" className="gap-1">
          <ShieldAlert className="w-3 h-3" />
          {t('Platform Admin Only')}
        </Badge>
      </div>
      <div className="flex flex-col gap-1 text-xs text-gray-11">
        <span>
          {t('Source')}: {internalError.source}
        </span>
        {internalError.code && (
          <span>
            {t('Code')}: {internalError.code}
          </span>
        )}
        <span>
          {t('Occurred at')}:{' '}
          {formatUtils.formatDate(new Date(internalError.occurredAt))}
        </span>
      </div>
      <pre className="text-xs bg-gray-3 rounded-md p-3 whitespace-pre-wrap break-words font-mono">
        {internalError.message}
      </pre>
    </div>
  </ScrollArea>
);

const TruncatedInputNotice = () => (
  <div className="flex items-start gap-2 p-3 bg-gray-3 rounded-md text-sm">
    <Info className="w-4 h-4 mt-0.5 text-gray-11 shrink-0" />
    <span>
      {t(
        'Some input values were too large to keep in the run logs and are shown as truncated. The step ran with the full values.',
      )}{' '}
      <a
        href="https://www.activepieces.com/docs/install/troubleshooting/truncated-logs"
        target="_blank"
        rel="noreferrer"
        className="text-accent-11 underline"
      >
        {t('Learn more')}
      </a>
    </span>
  </div>
);

const SlicedOutputDownload = ({
  slicedOutputRef,
}: {
  slicedOutputRef: LogSliceRef;
}) => (
  <div className="flex flex-col gap-3 p-4 bg-gray-3 rounded-md">
    <div className="flex items-start gap-2 text-sm">
      <Info className="w-4 h-4 mt-0.5 text-gray-11 shrink-0" />
      <span>
        {t(
          'Output is too large to display inline ({size}). Download to inspect.',
          { size: formatUtils.formatStorageSize(slicedOutputRef.size) },
        )}
      </span>
    </div>
    <Button asChild variant="outline" size="sm" className="w-fit gap-2">
      <a
        href={slicedOutputRef.url}
        target="_blank"
        rel="noopener noreferrer"
        download
      >
        <Download className="w-4 h-4" />
        {t('Download output')}
      </a>
    </Button>
  </div>
);

function handleRunFailureOrEmptyLog(
  run: FlowRun | null,
  retentionDays: number | null,
) {
  if (
    isNil(run) ||
    !isFlowRunStateTerminal({ status: run.status, ignoreInternalError: true })
  ) {
    return null;
  }

  if (isNil(run.logsFileId)) {
    return t(
      'Logs are kept for {days} days after execution and then deleted.',
      { days: retentionDays },
    );
  }
  return null;
}
