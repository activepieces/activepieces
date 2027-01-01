import { isNil } from '@activepieces/core-utils';
import {
  AI_PIECE_NAME,
  BROWSER_PLATFORM_TOOLS,
  BrowserController,
  BROWSER_REOPEN_ACTION_NAME,
  BrowserSessionState,
  BrowserViewerMode,
  FlowRunBrowserResponse,
  FlowRunStatus,
  flowStructureUtil,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';

import { Button } from '@/components/ui/button';
import { browserApi } from '@/features/browser/api/browser-api';
import { BrowserPanelBody } from '@/features/browser/components/browser-panel-body';
import {
  browserKeys,
  browserMutations,
  browserQueries,
  RunningBrowserSession,
} from '@/features/browser/hooks/browser-hooks';
import { browserUtils } from '@/features/browser/lib/browser-utils';
import { api } from '@/lib/api';

import { useBuilderStateContext } from '../builder-hooks';
import { isRunAgent } from '../test-step/agent-test-step';

export function BuilderBrowserPanel() {
  const hasBrowserStep = useBuilderStateContext((state) =>
    flowStructureUtil
      .getAllSteps(state.flowVersion.trigger)
      .some(
        (step) =>
          isRunAgent(step) &&
          step.settings.pieceName === AI_PIECE_NAME &&
          step.settings.input?.['useBrowser'] === true,
      ),
  );
  const run = useBuilderStateContext((state) => state.run);
  const activeTestRunId = useBuilderStateContext(
    (state) => state.activeTestRunId,
  );
  const stepTestInProgress = useBuilderStateContext((state) =>
    Object.values(state.stepTestListeners).some((listener) => !isNil(listener)),
  );
  const flowRunId = run?.id ?? activeTestRunId;
  const runInProgress = isNil(run)
    ? stepTestInProgress
    : IN_PROGRESS_STATUSES.includes(run.status);
  const { data } = browserQueries.useFlowRunBrowser({
    flowRunId,
    enabled: hasBrowserStep,
    runInProgress,
  });

  if (
    isNil(flowRunId) ||
    isNil(data) ||
    data.status.state !== BrowserSessionState.RUNNING
  ) {
    return null;
  }

  return (
    <aside className="flex h-full w-[40%] min-w-[360px] max-w-[760px] shrink-0 flex-col border-l bg-panel">
      <BuilderBrowserPanelContent
        key={data.conversationId}
        flowRunId={flowRunId}
        browser={data}
        status={data.status}
      />
    </aside>
  );
}

function BuilderBrowserPanelContent({
  flowRunId,
  browser,
  status,
}: {
  flowRunId: string;
  browser: NonNullable<FlowRunBrowserResponse>;
  status: RunningBrowserSession;
}) {
  const queryClient = useQueryClient();
  const { conversationId, gate } = browser;
  const answerGate = useMutation({
    mutationFn: ({ approved }: { approved: boolean }) =>
      browserApi.answerFlowRunGate({
        flowRunId,
        gateId: gate?.gateId ?? '',
        approved,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: browserKeys.flowRun({ flowRunId }),
      }),
  });
  const takeOver = browserMutations.useSwitchController({ conversationId });
  const userRequested = gate?.toolName === BROWSER_PLATFORM_TOOLS.requestUser;
  const userInControl = status.controller === BrowserController.USER;

  return (
    <>
      {gate && (
        <div className="flex flex-col gap-3 border-b px-4 py-3">
          <GateBody gate={gate} />
          <div className="flex items-center gap-2">
            {userRequested ? (
              <>
                <Button
                  size="sm"
                  disabled={userInControl}
                  loading={takeOver.isPending}
                  onClick={() =>
                    takeOver.mutate({ mode: BrowserViewerMode.INTERACTIVE })
                  }
                >
                  {t('Take over')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  loading={answerGate.isPending}
                  onClick={() => answerGate.mutate({ approved: false })}
                >
                  {t('Skip')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  size="sm"
                  loading={answerGate.isPending}
                  onClick={() => answerGate.mutate({ approved: true })}
                >
                  {t('Approve')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  loading={answerGate.isPending}
                  onClick={() => answerGate.mutate({ approved: false })}
                >
                  {t('Decline')}
                </Button>
              </>
            )}
          </div>
          {answerGate.error && (
            <p className="text-sm text-danger-11">
              {browserUtils.errorMessage({
                key: api.serverErrorMessage(answerGate.error),
              })}
            </p>
          )}
        </div>
      )}
      <BrowserPanelBody
        conversationId={conversationId}
        status={status}
        helpRequested={false}
        takeOverAllowed
        onHandBack={
          userRequested
            ? () => answerGate.mutate({ approved: true })
            : undefined
        }
      />
    </>
  );
}

function GateBody({
  gate,
}: {
  gate: NonNullable<NonNullable<FlowRunBrowserResponse>['gate']>;
}) {
  if (gate.toolName === BROWSER_PLATFORM_TOOLS.requestUser) {
    return (
      <p className="text-sm text-gray-12">
        {stringField({ input: gate.toolInput, key: 'reason' })}
      </p>
    );
  }
  const screenshotUrl = stringField({
    input: gate.toolInput,
    key: 'screenshotUrl',
  });
  return (
    <>
      <p className="text-sm text-gray-12">
        {gate.toolName === BROWSER_REOPEN_ACTION_NAME
          ? gate.displayName
          : stringField({ input: gate.toolInput, key: 'description' })}
      </p>
      {screenshotUrl.startsWith('https://') && (
        <img
          src={screenshotUrl}
          alt={t('Browser screenshot')}
          referrerPolicy="no-referrer"
          className="h-auto w-full rounded-xl border"
        />
      )}
    </>
  );
}

function stringField({
  input,
  key,
}: {
  input: Record<string, unknown>;
  key: string;
}): string {
  const value = input[key];
  return typeof value === 'string' ? value : '';
}

const IN_PROGRESS_STATUSES: FlowRunStatus[] = [
  FlowRunStatus.RUNNING,
  FlowRunStatus.PAUSED,
  FlowRunStatus.QUEUED,
];
