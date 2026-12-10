import {
  BuildPlanEvent,
  BuildPlanStep,
  FlowStatus,
  flowStructureUtil,
  PopulatedFlow,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown, Workflow } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ReactNode, useMemo, useState } from 'react';

import { ImageWithFallback } from '@/components/custom/image-with-fallback';
import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { TextShimmer } from '@/components/ui/text-shimmer';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { chatStoreSelectors } from '@/features/chat/lib/chat-store';
import { useChatStoreContext } from '@/features/chat/lib/chat-store-context';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { extractPieceNamesAndCoreMetadata } from '@/features/pieces/utils/step-utils';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { chatPanelUtils } from '@/features/workspace/lib/chat-panel-open';
import { authenticationSession } from '@/lib/authentication-session';
import { domUtils } from '@/lib/dom-utils';
import { ChatStatus, chatStatusUtils } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import {
  buildCreatedNothing,
  buildFailureReason,
  buildMeta,
} from '../lib/build-meta';
import { buildStartedAt } from '../lib/build-started-at';
import { lockUntilDropped } from '../lib/lock-until-dropped';
import { getLastThinkingSegment, MessageBlock } from '../lib/message-blocks';
import { rowsAreFlows } from '../lib/rows-are-flows';
import { stepFlowId } from '../lib/step-flow-id';
import { turnOnState } from '../lib/turn-on-state';

import { ChatStatusIcon, ChatStatusText } from './chat-ui/chat-status';
import {
  StatusCard,
  StatusCardHeader,
  StatusCardTile,
} from './chat-ui/status-card';
import { Elapsed } from './subagent-primitives';
import { useChatCardFlow } from './use-chat-card-flow';

const MAX_LOGOS = 4;

export function FlowBuildCard({
  buildId,
  onSendPrompt,
  activity,
  results,
  activityBlocks,
  isStreaming = false,
  chatBusy = false,
  chatFailed = false,
}: {
  buildId: string;
  onSendPrompt?: (text: string) => void | Promise<boolean>;
  activity?: ReactNode;
  results?: ReactNode;
  activityBlocks?: MessageBlock[];
  isStreaming?: boolean;
  chatBusy?: boolean;
  chatFailed?: boolean;
}) {
  const build = useChatStoreContext((s) =>
    chatStoreSelectors.buildById({ state: s, buildId }),
  );

  const isLivePhase =
    isStreaming &&
    (!build || build.phase === 'detecting' || build.phase === 'testing');
  const live = isLivePhase ? liveSourceOf(activityBlocks ?? []) : null;
  const line = live ? (
    <BuildLiveLine
      live={live}
      startedAt={buildStartedAt({
        buildId,
        phase: build?.phase ?? 'detecting',
      })}
    />
  ) : build ? null : (
    activity
  );

  if (!build) {
    return line ? <>{line}</> : null;
  }

  return (
    <div className="flex flex-col gap-3">
      <BuildCard
        build={build}
        onSendPrompt={onSendPrompt}
        streaming={isStreaming}
        chatBusy={chatBusy}
        chatFailed={chatFailed}
      />
      {line && <div className="min-w-0">{line}</div>}
      {results}
    </div>
  );
}

function liveSourceOf(blocks: MessageBlock[]): LiveSource | null {
  const thinking = blocks.findLast((block) => block.kind === 'thinking');
  if (!thinking || thinking.kind !== 'thinking') return null;
  const thought = getLastThinkingSegment(thinking.steps).thought;
  const reasoning = thinking.trailingReasoningText.trim();
  if (!thought && !reasoning) return null;
  return { thought: thought ?? t('Thinking...'), reasoning };
}

function BuildLiveLine({
  live,
  startedAt,
}: {
  live: LiveSource;
  startedAt: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <ChatStatusIcon status={ChatStatus.WORKING} />
        <div role="status" className="min-w-0">
          <TextShimmer
            className="text-sm leading-5 font-medium motion-reduce:animate-none"
            duration={2}
          >
            {live.thought}
          </TextShimmer>
        </div>
        <Elapsed
          startedAt={startedAt}
          className="w-auto text-left text-[13px] leading-5 text-gray-9"
        />
      </div>
      {live.reasoning && (
        <p className="line-clamp-3 pl-6 text-sm leading-5.5 break-words text-gray-9">
          {live.reasoning}
        </p>
      )}
    </div>
  );
}

function BuildCard({
  build,
  onSendPrompt,
  streaming,
  chatBusy,
  chatFailed,
}: {
  build: BuildPlanEvent;
  onSendPrompt?: (text: string) => void | Promise<boolean>;
  streaming: boolean;
  chatBusy: boolean;
  chatFailed: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const [userOpen, setUserOpen] = useState<boolean | null>(null);

  const isDone = build.phase === 'done';
  const isFailed = build.phase === 'failed';
  const interrupted = !streaming && !isDone && !isFailed;
  const flows = rowsAreFlows({ build });
  const createdNothing = buildCreatedNothing({ build });
  const isOpen = userOpen ?? (!isDone || flows || createdNothing);
  const projectId = build.projectId ?? authenticationSession.getProjectId();
  const rowsLinked = build.steps.some((step) => !!stepFlowId({ step }));
  const flowId =
    (!flows && (isDone || isFailed)) || (flows && isDone && !rowsLinked)
      ? build.flowId
      : undefined;
  const flowQuery = useChatCardFlow({ flowId });
  const flowLoading = !!flowId && !flowQuery.data && !flowQuery.isError;
  const canOpenInBuilder = !!flowId && !!projectId && !flowQuery.data?.isGone;
  const actionProps = { onSendPrompt, chatBusy, chatFailed };
  const actions =
    isDone && canOpenInBuilder && flowId && projectId ? (
      <FlowActions
        {...actionProps}
        projectId={projectId}
        flowId={flowId}
        query={flowQuery}
        name={flowQuery.data?.flow?.version.displayName ?? build.flowName}
        canTurnOn={!flows}
        prompt={t('Turn on the "{name}" flow so it runs live', {
          name: flowQuery.data?.flow?.version.displayName ?? build.flowName,
        })}
      />
    ) : null;

  return (
    <motion.div
      initial={
        streaming
          ? {
              opacity: 0,
              y: reducedMotion ? 0 : 4,
              scale: reducedMotion ? 1 : 0.98,
            }
          : false
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <StatusCard className="gap-0 motion-safe:animate-none">
        <Collapsible open={isOpen} onOpenChange={setUserOpen}>
          <StatusCardHeader
            tile={<StatusCardTile kind="bits" icon={Workflow} />}
            title={build.tagline ?? build.flowName ?? t('New flow')}
            meta={buildMeta({ build, interrupted })}
            trailing={
              isDone ? (
                <>
                  {!flows && (
                    <FlowAppLogos
                      flow={flowQuery.data?.flow ?? null}
                      className="hidden @chat-md/chat:flex"
                    />
                  )}
                  {actions && (
                    <div className="hidden items-center gap-2 @chat-md/chat:flex">
                      {actions}
                    </div>
                  )}
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('Steps')}
                      className="relative flex size-6 shrink-0 items-center justify-center rounded-md text-gray-9 outline-none after:absolute after:-inset-1 after:content-[''] transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 hover:text-gray-12 focus-visible:ring-1 focus-visible:ring-gray-8"
                    >
                      <ChevronDown
                        aria-hidden
                        className={cn(
                          'size-4 transition-[rotate] duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
                          isOpen && 'rotate-180',
                        )}
                      />
                    </button>
                  </CollapsibleTrigger>
                </>
              ) : interrupted ? (
                <ChatStatusText status={ChatStatus.STOPPED} />
              ) : (
                <ChatStatusText
                  status={isFailed ? ChatStatus.FAILED : ChatStatus.WORKING}
                />
              )
            }
          />
          {actions && (
            <div className="mt-3 flex items-center justify-end gap-2 @chat-md/chat:hidden">
              <FlowAppLogos
                flow={flowQuery.data?.flow ?? null}
                className="me-auto"
              />
              {actions}
            </div>
          )}
          <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none">
            <ul className="mt-3 flex flex-col">
              {build.steps.map((step) => {
                const rowProps = {
                  step,
                  animateIn: streaming,
                  interrupted,
                  reducedMotion: !!reducedMotion,
                };
                return flows ? (
                  <FlowRow
                    key={step.id}
                    {...rowProps}
                    {...actionProps}
                    projectId={projectId}
                    buildDone={isDone}
                    buildStopped={isFailed || interrupted || createdNothing}
                  />
                ) : (
                  <BuildStepRow key={step.id} {...rowProps} />
                );
              })}
            </ul>
            {createdNothing && (
              <NothingCreatedRow
                reason={buildFailureReason({ build })}
                disabled={!onSendPrompt || chatBusy}
                onRetry={() =>
                  void onSendPrompt?.(
                    flows
                      ? t('Try building these flows again')
                      : t('Try building this flow again'),
                  )
                }
              />
            )}
            {isFailed && canOpenInBuilder && flowId && projectId && (
              <div className="flex justify-end pt-1">
                <OpenFlowButton
                  projectId={projectId}
                  flowId={flowId}
                  name={
                    flowQuery.data?.flow?.version.displayName ?? build.flowName
                  }
                  disabled={flowLoading}
                />
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      </StatusCard>
    </motion.div>
  );
}

function NothingCreatedRow({
  reason,
  disabled,
  onRetry,
}: {
  reason: string | null;
  disabled: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-gray-4 pt-3">
      {reason && (
        <p className="min-w-0 flex-1 basis-40 text-[13px] leading-5 text-gray-11">
          {reason}
        </p>
      )}
      <Button
        size="sm"
        className="ms-auto"
        disabled={disabled}
        onClick={onRetry}
      >
        {t('Try again')}
      </Button>
    </div>
  );
}

function FlowRow({
  step,
  buildDone,
  buildStopped,
  projectId,
  onSendPrompt,
  chatBusy,
  chatFailed,
  ...rowProps
}: Omit<BuildStepRowProps, 'meta' | 'actions'> &
  Omit<
    FlowActionsProps,
    'flowId' | 'projectId' | 'query' | 'name' | 'canTurnOn' | 'prompt'
  > & {
    projectId: string | null;
    buildDone: boolean;
    buildStopped: boolean;
  }) {
  const flowId = stepFlowId({ step });
  const notBuilt = buildStopped && !!step.flowName && !flowId;
  const query = useChatCardFlow({ flowId });
  const flow = query.data?.flow ?? null;
  return (
    <BuildStepRow
      {...rowProps}
      step={notBuilt ? { ...step, status: 'pending' } : step}
      meta={
        notBuilt ? (
          <span className="text-[13px] leading-5 text-gray-11">
            {t('Not built')}
          </span>
        ) : (
          flow && (
            <div className="flex items-center gap-1.5">
              <FlowAppLogos flow={flow} />
              <span className="text-[13px] leading-5 text-gray-11">
                {t('{count, plural, =1 {1 step} other {# steps}}', {
                  count: flowStructureUtil.getAllSteps(flow.version.trigger)
                    .length,
                })}
              </span>
            </div>
          )
        )
      }
      actions={
        flowId &&
        projectId &&
        !query.data?.isGone && (
          <FlowActions
            flowId={flowId}
            projectId={projectId}
            query={query}
            name={flow?.version.displayName ?? step.label}
            canTurnOn={buildDone && step.status === 'done'}
            prompt={t('Turn on the "{name}" flow so it runs live', {
              name: step.label,
            })}
            onSendPrompt={onSendPrompt}
            chatBusy={chatBusy}
            chatFailed={chatFailed}
          />
        )
      }
    />
  );
}

function FlowActions({
  flowId,
  projectId,
  query,
  name,
  canTurnOn,
  prompt,
  onSendPrompt,
  chatBusy,
  chatFailed,
}: FlowActionsProps) {
  const [lockedAt, setLockedAt] = useState<number | null>(null);
  const loading = !query.data && !query.isError;
  const state = turnOnState({
    enabled: query.data?.flow?.status === FlowStatus.ENABLED,
    lockedAt,
    dataUpdatedAt: query.dataUpdatedAt,
    chatFailed: chatFailed || query.isError,
  });
  return (
    <>
      <OpenFlowButton
        projectId={projectId}
        flowId={flowId}
        name={name}
        disabled={loading}
      />
      {canTurnOn && (
        <Button
          size="sm"
          variant={state === 'on' ? 'outline' : 'default'}
          className={cn(
            state === 'on' && 'text-gray-11',
            loading && 'invisible',
          )}
          loading={state === 'locked'}
          disabled={state !== 'ready' || !onSendPrompt || chatBusy}
          onClick={() => {
            if (!onSendPrompt) return;
            lockUntilDropped({
              send: () => onSendPrompt(prompt),
              setLocked: (locked) => setLockedAt(locked ? Date.now() : null),
            }).catch(() => undefined);
          }}
        >
          {state === 'on' ? t('On') : t('Turn on')}
        </Button>
      )}
    </>
  );
}

function FlowAppLogos({
  flow,
  className,
}: {
  flow: PopulatedFlow | null;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const pieceNames = useMemo(
    () =>
      flow
        ? extractPieceNamesAndCoreMetadata(
            flowStructureUtil.getAllSteps(flow.version.trigger),
            true,
          ).pieceNames
        : [],
    [flow],
  );
  const { summaries } = piecesHooks.usePieceSummariesByNames({
    names: pieceNames,
  });

  if (summaries.length === 0) return null;
  const extra = summaries.length - MAX_LOGOS;

  return (
    <motion.div
      className={cn('flex shrink-0 items-center gap-1', className)}
      initial={reducedMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      {summaries.slice(0, MAX_LOGOS).map((piece) => (
        <Tooltip key={piece.name}>
          <TooltipTrigger asChild>
            <span
              data-theme="light"
              className="size-4 shrink-0 rounded-[3px] bg-gray-1"
            >
              <ImageWithFallback
                src={piece.logoUrl}
                alt={piece.displayName}
                bare
              />
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom">{piece.displayName}</TooltipContent>
        </Tooltip>
      ))}
      {extra > 0 && <span className="text-xs text-gray-11">+{extra}</span>}
    </motion.div>
  );
}

function OpenFlowButton({
  projectId,
  flowId,
  name,
  disabled,
}: {
  projectId: string;
  flowId: string;
  name?: string;
  disabled: boolean;
}) {
  const route = `/projects/${projectId}/flows/${flowId}`;
  const label = name ? t('Open flow {name}', { name }) : t('Open flow');
  if (disabled) {
    return (
      <Button size="sm" variant="outline" aria-label={label} disabled>
        {t('Open flow')}
      </Button>
    );
  }
  return (
    <Button asChild size="sm" variant="outline">
      <a
        href={route}
        aria-label={label}
        title={label}
        onClick={(event) => {
          if (!domUtils.isPlainLeftClick(event)) return;
          if (
            chatPanelUtils.openBeside({
              route,
              push: true,
              name: name ?? t('Flow'),
            })
          ) {
            event.preventDefault();
          }
        }}
      >
        {t('Open flow')}
      </a>
    </Button>
  );
}

function stepStatusWord(status: BuildPlanStep['status']): string {
  switch (status) {
    case 'done':
      return chatStatusUtils.statusLabel(ChatStatus.DONE);
    case 'in_progress':
      return chatStatusUtils.statusLabel(ChatStatus.WORKING);
    case 'failed':
      return chatStatusUtils.statusLabel(ChatStatus.FAILED);
    case 'pending':
      return t('Pending');
  }
}

function BuildStepRow({
  step,
  animateIn,
  interrupted,
  reducedMotion,
  meta,
  actions,
}: BuildStepRowProps) {
  const status =
    interrupted && step.status === 'in_progress' ? 'pending' : step.status;
  return (
    <motion.li
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-gray-4 py-2.5"
      initial={animateIn ? { opacity: 0, y: reducedMotion ? 0 : 4 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <BuildStepIcon status={status} />
      <div className="flex min-w-0 flex-1 basis-40 flex-col">
        <span className="sr-only">{stepStatusWord(status)}</span>
        <TextWithTooltip tooltipMessage={step.label}>
          <div
            className={cn(
              'line-clamp-2 break-words text-sm',
              step.status === 'pending' ? 'text-gray-9' : 'text-gray-12',
            )}
          >
            {step.label}
          </div>
        </TextWithTooltip>
        {meta}
        {step.status === 'failed' && step.error && (
          <motion.div
            initial={animateIn && !reducedMotion ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
          >
            <TextWithTooltip tooltipMessage={step.error}>
              <div className="line-clamp-2 break-words text-[13px] leading-5 text-gray-11">
                {step.error}
              </div>
            </TextWithTooltip>
          </motion.div>
        )}
      </div>
      {actions && (
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions}
        </div>
      )}
    </motion.li>
  );
}

function BuildStepIcon({ status }: { status: BuildPlanStep['status'] }) {
  switch (status) {
    case 'done':
      return <ChatStatusIcon status={ChatStatus.DONE} />;
    case 'in_progress':
      return <ChatStatusIcon status={ChatStatus.WORKING} />;
    case 'failed':
      return <ChatStatusIcon status={ChatStatus.FAILED} />;
    case 'pending':
    default:
      return (
        <svg viewBox="0 0 16 16" aria-hidden className="size-4 shrink-0">
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="none"
            strokeWidth="1.5"
            className="stroke-gray-7"
          />
        </svg>
      );
  }
}

type BuildStepRowProps = {
  step: BuildPlanStep;
  animateIn: boolean;
  interrupted: boolean;
  reducedMotion: boolean;
  meta?: ReactNode;
  actions?: ReactNode;
};

type FlowActionsProps = {
  flowId: string;
  projectId: string;
  query: ReturnType<typeof useChatCardFlow>;
  name?: string;
  canTurnOn: boolean;
  prompt: string;
  onSendPrompt?: (text: string) => void | Promise<boolean>;
  chatBusy: boolean;
  chatFailed: boolean;
};

type LiveSource = {
  thought: string;
  reasoning: string;
};
