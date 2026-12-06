import { t } from 'i18next';
import { Brain, ChevronDown, Volume2, VolumeOff } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { memo, useMemo, useState } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { Markdown } from '@/components/prompt-kit/markdown';
import {
  Message,
  MessageAction,
  MessageActions,
} from '@/components/prompt-kit/message';
import { StreamingText } from '@/components/prompt-kit/streaming-text';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { ToolCallMeta } from '@/features/chat/lib/chat-store';
import { useChatStoreContext } from '@/features/chat/lib/chat-store-context';
import {
  AnyToolPart,
  ChatUIMessage,
  chatPartUtils,
} from '@/features/chat/lib/chat-types';
import { useTts } from '@/features/chat/lib/use-tts';
import { MOTION } from '@/features/workspace/lib/chat-layout';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import {
  buildMessageBlocks,
  countFailedReceipts,
  findShowingApprovalId,
  getLastThinkingSegment,
  isLiveThinking,
  isCardGroupOpenByDefault,
  MessageBlock,
  OutcomeCardBlock,
} from '../lib/message-blocks';
import {
  getTextFromParts,
  isConnectionPickerData,
  parseAnswerPairs,
  ProjectPickerData,
} from '../lib/message-parsers';

import { ActionReceiptCard } from './action-receipt-card';
import { ThinkingBlock } from './activity-accordion';
import { BatchProgressCard } from './batch-progress-card';
import { CardSkeleton } from './card-skeletons';
import { ChatLine } from './chat-ui/chat-line';
import { ChatStatusIcon } from './chat-ui/chat-status';
import { LinkRow } from './chat-ui/link-row';
import { ConnectionPickerCard } from './connection-picker-card';
import { ExpiredGateCard, hasExpiredGate } from './expired-gate-card';
import { FeedbackButtons } from './feedback-buttons';
import { FlowBuildCard } from './flow-build-card';
import { GeneratedImageCard } from './generated-image-card';
import { LiveReasoning } from './live-reasoning';
import { McpReconnectCard, McpReconnectData } from './mcp-reconnect-card';
import { MessageSources } from './message-sources';
import { NothingChangedTag } from './nothing-changed-tag';
import { PlatformWriteResult } from './platform-write-result';
import { DocumentPreview } from './previews/document-preview';
import { markdownPreviewComponents } from './previews/markdown-preview-components';
import { previewUtils } from './previews/preview-utils';
import { ProducedFileCard } from './produced-file-card';
import { ProjectPickerCard } from './project-picker-card';
import { ShowcaseCard } from './showcase-card/showcase-card';
import { ShowcaseTileData } from './showcase-card/showcase-tile';
import { SubagentGroup } from './subagent-card';
import { ToolShimmerPills } from './tool-shimmer-pills';

const PROSE_CLASSES = 'max-w-none break-words';

const ACTION_BUTTON_CLASS =
  'flex h-6 w-6 items-center justify-center rounded-md text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 hover:text-gray-12 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gray-8';

const EMPTY_BUILD_IDS: ReadonlySet<string> = new Set();
const RISE_PX = 4;
const SLIDE_PX = 8;
const MIN_SHOWN_TOOL_MS = 1000;

export const AssistantMessage = memo(function AssistantMessage({
  message,
  isStreaming,
  isLastMessage = false,
  onSendPrompt,
  replyCount,
  chatBusy,
  chatFailed,
  claimedBuildIds = EMPTY_BUILD_IDS,
  isResumed = false,
  conversationId,
  messageIndex,
}: {
  message: ChatUIMessage;
  isStreaming: boolean;
  isLastMessage?: boolean;
  onSendPrompt?: (text: string) => void | Promise<boolean>;
  replyCount?: number | undefined;
  chatBusy?: boolean | undefined;
  chatFailed?: boolean | undefined;
  claimedBuildIds?: ReadonlySet<string>;
  isResumed?: boolean;
  conversationId?: string | null;
  messageIndex: number;
}) {
  const approveGate = useChatStoreContext((s) => s.approveGate);
  const toolCallMeta = useChatStoreContext((s) => s.toolCallMeta);
  const reduced = useReducedMotion();

  const { blocks, hasContent, sources } = useMemo(
    () =>
      buildMessageBlocks({
        parts: message.parts,
        isStreaming,
        toolCallMeta,
        claimedBuildIds,
      }),
    [message.parts, isStreaming, toolCallMeta, claimedBuildIds],
  );

  const fullText = useMemo(
    () => (isStreaming ? '' : getTextFromParts(message.parts)),
    [isStreaming, message.parts],
  );

  const { isSpeaking, isSupported: isTtsSupported, speak, stop } = useTts();
  const [isAccordionOpen, setIsAccordionOpen] = useState(false);
  const expired = useMemo(
    () => !isStreaming && hasExpiredGate(message.parts),
    [isStreaming, message.parts],
  );

  const hasRenderedContent = blocks.some((b) => b.kind !== 'thinking');
  const hasThinkingContent = blocks.some((b) => b.kind === 'thinking');

  if (
    !hasContent &&
    !hasRenderedContent &&
    !isStreaming &&
    !hasThinkingContent &&
    !expired
  ) {
    return null;
  }

  const isFromHistory = message.id.startsWith('hist-');
  const feedbackRating = message.feedback?.rating;

  return (
    <motion.div
      className="py-3 group/msg"
      initial={
        isFromHistory || isStreaming
          ? false
          : { opacity: 0, y: reduced ? 0 : RISE_PX }
      }
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: MOTION.base, ease: MOTION.easeOut }}
    >
      <Message>
        <div className="min-w-0 flex-1">
          <MessageBlocks
            blocks={blocks}
            isStreaming={isStreaming}
            message={message}
            toolCallMeta={toolCallMeta}
            approveGate={approveGate}
            onSendPrompt={onSendPrompt}
            replyCount={replyCount}
            chatBusy={chatBusy}
            chatFailed={chatFailed}
            isAccordionOpen={isAccordionOpen}
            setIsAccordionOpen={setIsAccordionOpen}
            isResumed={isResumed}
          />

          {expired && (
            <ExpiredGateCard
              onSendPrompt={isLastMessage ? onSendPrompt : undefined}
            />
          )}

          {!isStreaming && sources.length > 0 && (
            <MessageSources sources={sources} />
          )}

          <MessageActions
            className={cn(
              'gap-1 pt-2 transition-opacity duration-(--dur-micro) ease-[ease]',
              isLastMessage
                ? 'opacity-100'
                : 'opacity-0 group-hover/msg:opacity-100 focus-within:opacity-100',
            )}
          >
            {hasContent && !isStreaming && (
              <>
                <MessageAction tooltip={t('Copy')}>
                  <CopyButton
                    value={fullText}
                    variant="ghost"
                    size="icon-xs"
                    withoutTooltip
                    className="h-6 w-6"
                  />
                </MessageAction>
                {isTtsSupported && (
                  <MessageAction
                    tooltip={isSpeaking ? t('Stop reading') : t('Read aloud')}
                  >
                    <button
                      type="button"
                      onClick={() => (isSpeaking ? stop() : speak(fullText))}
                      className={cn(
                        ACTION_BUTTON_CLASS,
                        isSpeaking && 'text-gray-12',
                      )}
                    >
                      {isSpeaking ? (
                        <VolumeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </MessageAction>
                )}
                {conversationId && (
                  <FeedbackButtons
                    conversationId={conversationId}
                    messageIndex={messageIndex}
                    initialRating={feedbackRating}
                  />
                )}
              </>
            )}
            {!isStreaming && message.thinkingDurationMs !== undefined && (
              <span className="ml-1 text-xs tabular-nums text-gray-11">
                {formatTurnDuration({
                  totalMs: message.thinkingDurationMs,
                  toolMs: message.toolDurationMs,
                })}
              </span>
            )}
          </MessageActions>
        </div>
      </Message>
    </motion.div>
  );
});

function formatTurnDuration({
  totalMs,
  toolMs,
}: {
  totalMs: number;
  toolMs: number | undefined;
}): string {
  const duration = formatDuration(totalMs);
  if (toolMs === undefined || toolMs < MIN_SHOWN_TOOL_MS) {
    return t('Took {duration}', { duration });
  }
  return t('Took {duration} ({tools} in tools)', {
    duration,
    tools: formatDuration(toolMs),
  });
}

function formatDuration(ms: number): string {
  const totalSeconds = ms / 1000;
  const rounded = Math.round(totalSeconds);
  if (rounded < 60) {
    return t('{seconds} sec', {
      seconds:
        totalSeconds < 10
          ? (Math.round(totalSeconds * 10) / 10).toString()
          : rounded.toString(),
    });
  }
  return t('{minutes} min {seconds} sec', {
    minutes: Math.floor(rounded / 60),
    seconds: rounded % 60,
  });
}

function MessageBlocks({
  blocks,
  isStreaming,
  message,
  toolCallMeta,
  approveGate,
  onSendPrompt,
  replyCount,
  chatBusy,
  chatFailed,
  isAccordionOpen,
  setIsAccordionOpen,
  isResumed = false,
}: {
  blocks: MessageBlock[];
  isStreaming: boolean;
  message: ChatUIMessage;
  toolCallMeta: Record<string, ToolCallMeta>;
  approveGate: (gateId: string, payload?: Record<string, unknown>) => void;
  onSendPrompt?: (text: string) => void | Promise<boolean>;
  replyCount?: number | undefined;
  chatBusy?: boolean | undefined;
  chatFailed?: boolean | undefined;
  isAccordionOpen: boolean;
  setIsAccordionOpen: (open: boolean) => void;
  isResumed?: boolean;
}) {
  const lastThinkingIdx = blocks.findLastIndex((b) => b.kind === 'thinking');
  const lastTextIdx = blocks.findLastIndex((b) => b.kind === 'text');
  const approvalShowingId = findShowingApprovalId({
    parts: message.parts,
    toolCallMeta,
  });
  const hasActiveDisplayCard = blocks.some(
    (b) => b.kind === 'display-tool' && b.part.state === 'input-available',
  );

  return (
    <>
      {blocks.map((block, i) => {
        const prevBlock = i > 0 ? blocks[i - 1] : null;
        const needsSectionGap =
          block.kind === 'thinking' && prevBlock?.kind === 'text';
        switch (block.kind) {
          case 'thinking': {
            const hasTextAfter = blocks
              .slice(i + 1)
              .some((b) => b.kind === 'text');
            // A skeleton after this block IS the live indicator now — let the
            // thinking accordion settle so we don't show a shimmer pill and a
            // skeleton at once.
            const hasSkeletonAfter = blocks
              .slice(i + 1)
              .some((b) => b.kind === 'card-skeleton');
            // A build card after this block owns the live indicator now — this
            // is the settled discovery accordion above it, not the active one.
            const hasBuildAfter = blocks
              .slice(i + 1)
              .some((b) => b.kind === 'build-plan');
            const isMessageStreaming =
              isStreaming &&
              i === lastThinkingIdx &&
              !hasActiveDisplayCard &&
              !hasTextAfter &&
              !hasSkeletonAfter &&
              !hasBuildAfter;
            const lastStep =
              block.steps.findLast((step) => step.kind !== 'reasoning') ?? null;
            // Collapsed view = ONLY the last segment: the last thought and the
            // tools after it. Earlier segments live in the expanded accordion.
            // The thought lives in the first tool's `description`, so derive the
            // segment from that — not from `thinking-status` steps (which only
            // exist for a dangling thought).
            // The thought MUST come from this round's own block — never borrow
            // a previous round's thought (the segments are isolated by text).
            const lastSegment = getLastThinkingSegment(block.steps);
            const lastSegmentToolSteps = lastSegment.toolSteps.filter(
              (step) => step.part.toolCallId !== approvalShowingId,
            );
            const lastThinkingStatus = lastSegment.thought;
            const segmentKey =
              lastThinkingStatus ??
              lastSegmentToolSteps[0]?.part.toolCallId ??
              'segment';
            const isLive = isLiveThinking({
              blockIndex: i,
              blockCount: blocks.length,
              isStreaming: isMessageStreaming,
              isOpen: isAccordionOpen,
            });
            const showLiveReasoning =
              isLive && block.trailingReasoningText.length > 0;
            const showLiveGroup =
              isLive && Boolean(lastStep) && !showLiveReasoning;
            return (
              <div
                key={`thinking-${i}`}
                className={cn('py-2', needsSectionGap && 'mt-6')}
              >
                <ThinkingBlock
                  thinkingSteps={block.steps}
                  isStreaming={isMessageStreaming}
                  thinkingDurationMs={
                    i === lastThinkingIdx
                      ? message.thinkingDurationMs
                      : undefined
                  }
                  onOpenChange={setIsAccordionOpen}
                />
                <AnimatePresence initial={false}>
                  {showLiveGroup && (
                    <motion.div
                      key={segmentKey}
                      initial={{ opacity: 0 }}
                      animate={{
                        opacity: 1,
                        transition: {
                          duration: MOTION.base,
                          ease: MOTION.easeOut,
                        },
                      }}
                    >
                      <ToolShimmerPills
                        toolSteps={lastSegmentToolSteps}
                        lastThinkingStatus={lastThinkingStatus}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
                <AnimatePresence initial={false}>
                  {showLiveReasoning && (
                    <LiveReasoning
                      key="live-reasoning"
                      text={block.trailingReasoningText}
                    />
                  )}
                </AnimatePresence>
              </div>
            );
          }
          case 'text': {
            const isActiveText = isStreaming && i === lastTextIdx;
            if (previewUtils.isLikelyDocument(block.text)) {
              return (
                <div key={`text-${i}`} className={cn('py-1', PROSE_CLASSES)}>
                  <DocumentPreview
                    markdown={block.text}
                    streaming={isActiveText && !isResumed}
                  />
                </div>
              );
            }
            return (
              <div key={`text-${i}`} className={cn('py-1', PROSE_CLASSES)}>
                {isActiveText && !isResumed ? (
                  <StreamingText
                    text={block.text}
                    components={markdownPreviewComponents}
                  />
                ) : (
                  <Markdown components={markdownPreviewComponents}>
                    {block.text}
                  </Markdown>
                )}
              </div>
            );
          }
          case 'display-tool': {
            const toolCompleted =
              block.part.state === 'output-available' ||
              block.part.state === 'output-error';
            if (toolCompleted) {
              return (
                <div key={block.part.toolCallId} className="py-2">
                  <DisplayToolCard
                    part={block.part}
                    onResolve={approveGate}
                    isInteractive={false}
                    onSendPrompt={onSendPrompt}
                  />
                </div>
              );
            }
            return null;
          }
          case 'tasks':
            return (
              <SubagentGroup
                key={`tasks-${block.tasks[0]?.toolCallId ?? i}`}
                tasks={block.tasks}
                toolCallMeta={toolCallMeta}
                isStreaming={isStreaming}
              />
            );
          case 'batch-progress':
            return (
              <div key={`batch-${block.toolCallId ?? i}`} className="py-2">
                <BatchProgressCard
                  progress={block.data}
                  pieceName={block.pieceName}
                  animate={isStreaming}
                  stopped={block.stopped}
                />
              </div>
            );
          case 'memory-saved':
            return (
              <ChatLine
                key={`memory-${i}`}
                tone="muted"
                icon={<Brain className="size-4 text-gray-9" />}
              >
                {t('Memory updated · {memory}', { memory: block.memory })}
              </ChatLine>
            );
          case 'action-receipt':
          case 'image':
          case 'files':
            return (
              <div
                key={`card-${block.kind}-${block.toolCallId}`}
                className="py-2"
              >
                <OutcomeCard
                  block={block}
                  toolCallMeta={toolCallMeta}
                  animate={isStreaming}
                />
              </div>
            );
          case 'platform-write':
            return (
              <div key={`platform-write-${i}`} className="py-2">
                <PlatformWriteResult
                  part={block.part}
                  outcome={block.outcome}
                  animate={isStreaming}
                />
              </div>
            );
          case 'platform-refused':
            return (
              <div key={`platform-refused-${i}`} className="pt-2">
                <NothingChangedTag />
              </div>
            );
          case 'link-row':
            return (
              <div key={`link-row-${block.route}`} className="py-2">
                <LinkRow route={block.route} />
              </div>
            );
          case 'card-group':
            return (
              <CardGroup
                key={`card-group-${block.cards[0]?.toolCallId ?? i}`}
                cards={block.cards}
                toolCallMeta={toolCallMeta}
                animate={isStreaming}
              />
            );
          case 'card-skeleton':
            return (
              <div key={`skeleton-${block.toolCallId}`} className="py-2">
                <CardSkeleton
                  cardKind={block.cardKind}
                  phase={block.phase}
                  part={block.part}
                  description={block.description}
                />
              </div>
            );
          case 'build-plan': {
            const children = block.children ?? [];
            const resultBlocks = children.filter((b) => b.kind !== 'thinking');
            return (
              <div key={`build-${block.buildId}`} className="py-2">
                <FlowBuildCard
                  buildId={block.buildId}
                  onSendPrompt={onSendPrompt}
                  replyCount={replyCount}
                  chatBusy={chatBusy}
                  chatFailed={chatFailed}
                  isStreaming={isStreaming}
                  activityBlocks={children}
                  results={
                    resultBlocks.length > 0 ? (
                      <MessageBlocks
                        blocks={resultBlocks}
                        isStreaming={isStreaming}
                        message={message}
                        toolCallMeta={toolCallMeta}
                        approveGate={approveGate}
                        onSendPrompt={onSendPrompt}
                        isAccordionOpen={isAccordionOpen}
                        setIsAccordionOpen={setIsAccordionOpen}
                      />
                    ) : null
                  }
                  activity={
                    children.length > 0 ? (
                      <MessageBlocks
                        blocks={children}
                        isStreaming={isStreaming}
                        message={message}
                        toolCallMeta={toolCallMeta}
                        approveGate={approveGate}
                        onSendPrompt={onSendPrompt}
                        isAccordionOpen={isAccordionOpen}
                        setIsAccordionOpen={setIsAccordionOpen}
                      />
                    ) : null
                  }
                />
              </div>
            );
          }
          default:
            return null;
        }
      })}
    </>
  );
}

function OutcomeCard({
  block,
  toolCallMeta,
  inGroup,
  animate,
}: {
  block: OutcomeCardBlock;
  toolCallMeta: Record<string, ToolCallMeta>;
  inGroup?: boolean;
  animate?: boolean;
}) {
  switch (block.kind) {
    case 'action-receipt': {
      const receipt = toolCallMeta[block.toolCallId]?.actionReceipt;
      if (!receipt) return null;
      return (
        <ActionReceiptCard
          receipt={receipt}
          inGroup={inGroup}
          animate={animate}
        />
      );
    }
    case 'image': {
      const image = toolCallMeta[block.toolCallId]?.image;
      if (!image) return null;
      return <GeneratedImageCard image={image} />;
    }
    case 'files': {
      const files = toolCallMeta[block.toolCallId]?.files;
      if (!files || files.length === 0) return null;
      return (
        <div className="flex flex-col gap-2">
          {files.map((file) => (
            <ProducedFileCard key={file.fileId} file={file} />
          ))}
        </div>
      );
    }
    default:
      return null;
  }
}

function CardGroup({
  cards,
  toolCallMeta,
  animate,
}: {
  cards: OutcomeCardBlock[];
  toolCallMeta: Record<string, ToolCallMeta>;
  animate: boolean;
}) {
  const failed = countFailedReceipts({ cards, toolCallMeta });
  const receiptsOnly = cards.every((card) => card.kind === 'action-receipt');
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? isCardGroupOpenByDefault({ cards, toolCallMeta });
  const summary = [
    cards.length - failed > 0 &&
      t('{count} done', { count: cards.length - failed }),
    failed > 0 && t('{count} failed', { count: failed }),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="py-2">
      <Collapsible open={open} onOpenChange={setUserOpen}>
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex w-full items-center rounded-md text-start outline-none focus-visible:ring-1 focus-visible:ring-gray-8',
              receiptsOnly
                ? 'gap-2'
                : 'gap-1.5 text-sm text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12',
            )}
          >
            {receiptsOnly && (
              <ChatStatusIcon
                status={failed > 0 ? ChatStatus.FAILED : ChatStatus.DONE}
              />
            )}
            <span className={cn(receiptsOnly && 'text-sm text-gray-12')}>
              {t('chatOutcomeCount', { count: cards.length })}
            </span>
            {receiptsOnly && (
              <span className="min-w-0 truncate text-[13px] leading-5 text-gray-9">
                {summary}
              </span>
            )}
            <ChevronDown
              aria-hidden
              className={cn(
                'size-3.5 shrink-0 transition-[rotate] duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
                receiptsOnly ? 'text-gray-9' : 'opacity-50',
                open && 'rotate-180',
              )}
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none">
          <div
            className={cn(
              'flex flex-col gap-2',
              receiptsOnly ? 'mt-3' : 'mt-2',
            )}
          >
            {cards.map((card, idx) => (
              <OutcomeCard
                key={`${card.kind}-${card.toolCallId}-${idx}`}
                block={card}
                toolCallMeta={toolCallMeta}
                inGroup
                animate={animate}
              />
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function DisplayToolCard({
  part,
  onResolve,
  isInteractive,
  onSendPrompt,
}: {
  part: AnyToolPart;
  onResolve: (gateId: string, payload?: Record<string, unknown>) => void;
  isInteractive: boolean;
  onSendPrompt?: (text: string) => void;
}) {
  if (!chatPartUtils.isReady(part)) return null;
  const data = part.input as Record<string, unknown>;
  const toolName = chatPartUtils.getToolPartName(part);
  const parsedOutput = chatPartUtils.parseToolOutput(part);
  if (parsedOutput.state === 'error') return null;
  const toolOutput =
    parsedOutput.state === 'success'
      ? (parsedOutput.data as Record<string, unknown>)
      : undefined;
  const toolCallId = chatPartUtils.getToolCallId(part);
  if (toolOutput?.['notShown'] === true) return null;

  switch (toolName) {
    case 'ap_show_connection_required':
    case 'ap_show_connection_picker': {
      if (!isConnectionPickerData(data)) return null;
      if (!isInteractive && toolOutput?.['dismissed'] === true) return null;
      const selectedLabel =
        typeof toolOutput?.['label'] === 'string'
          ? (toolOutput['label'] as string)
          : undefined;
      return (
        <ConnectionPickerCard
          picker={data}
          onResolve={(payload) => onResolve(toolCallId, payload)}
          isInteractive={isInteractive}
          selectedConnectionLabel={selectedLabel}
        />
      );
    }
    case 'ap_show_mcp_reconnect': {
      if (!isInteractive && toolOutput?.['dismissed'] === true) return null;
      return (
        <McpReconnectCard
          reconnect={data as unknown as McpReconnectData}
          onResolve={(payload) => onResolve(toolCallId, payload)}
          isInteractive={isInteractive}
        />
      );
    }
    case 'ap_show_project_picker': {
      const selectedProjectId =
        typeof toolOutput?.['projectId'] === 'string'
          ? (toolOutput['projectId'] as string)
          : undefined;
      return (
        <ProjectPickerCard
          picker={data as unknown as ProjectPickerData}
          isInteractive={isInteractive}
          onResolve={(payload) => onResolve(toolCallId, payload)}
          selectedProjectId={selectedProjectId}
        />
      );
    }
    case 'ap_show_showcase': {
      return (
        <ShowcaseCard
          content={{
            headline:
              typeof data['headline'] === 'string' ? data['headline'] : '',
            ...(typeof data['subhead'] === 'string'
              ? { subhead: data['subhead'] }
              : {}),
            ...(data['layout'] === 'grid' || data['layout'] === 'list'
              ? { layout: data['layout'] }
              : {}),
            tiles: Array.isArray(data['tiles'])
              ? (data['tiles'] as ShowcaseTileData[])
              : [],
          }}
          {...(onSendPrompt ? { onSendPrompt } : {})}
        />
      );
    }
    case 'ap_show_questions': {
      const answersText =
        typeof toolOutput?.['answers'] === 'string'
          ? (toolOutput['answers'] as string)
          : undefined;
      if (!answersText) return null;
      return <AnsweredQuestionsCard answersText={answersText} />;
    }
    default:
      return null;
  }
}

function AnsweredQuestionsCard({ answersText }: { answersText: string }) {
  const pairs = useMemo(() => parseAnswerPairs(answersText), [answersText]);
  const reduced = useReducedMotion();
  if (pairs.length === 0) return null;

  return (
    <motion.div
      className="flex justify-end my-2"
      initial={{ opacity: 0, x: reduced ? 0 : SLIDE_PX }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: MOTION.move, ease: MOTION.easeOut }}
    >
      <div className="max-w-[80%] bg-gray-3 rounded-xl rounded-br-md px-4 py-3 space-y-3">
        {pairs.map((pair, i) => (
          <div key={i} className="space-y-0.5">
            <p className="text-sm font-semibold">
              {t('Q{number}. {question}', {
                number: i + 1,
                question: pair.question,
              })}
            </p>
            <p className="text-sm">
              {t('→ {answer}', { answer: pair.answer })}
            </p>
          </div>
        ))}
      </div>
    </motion.div>
  );
}
