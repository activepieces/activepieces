import { isObject, parseToJsonIfPossible } from '@activepieces/core-utils';
import {
  ActionPreviewEvent,
  BatchProgressData,
  subagentProgressId,
} from '@activepieces/shared';

import { ToolCallMeta } from '@/features/chat/lib/chat-store';
import {
  AnyToolPart,
  CardSkeletonPhase,
  ChatUIMessage,
  PendingCardKind,
  ThinkingStep,
  chatPartUtils,
} from '@/features/chat/lib/chat-types';
import { PLATFORM_TOOLS } from '@/features/chat/lib/platform-api-pages';

import {
  platformWriteOutcome,
  PlatformWriteOutcome,
} from './platform-write-outcome';

// Group an assistant message's raw parts into render blocks. A segment is the
// stretch between real `text` parts: all reasoning, tool steps, and
// thinking-statuses in it collapse into ONE thinking accordion, emitted once at
// the segment's start. Cards (receipts/images/files) render as siblings AFTER
// it, in execution order. Only a `text` part ends the segment so the next one
// opens a fresh accordion.
export function buildMessageBlocks({
  parts,
  isStreaming,
  toolCallMeta,
  claimedBuildIds,
}: {
  parts: ChatUIMessage['parts'];
  isStreaming: boolean;
  toolCallMeta: Record<string, ToolCallMeta>;
  claimedBuildIds: ReadonlySet<string>;
}): {
  blocks: MessageBlock[];
  hasContent: boolean;
  sources: SourceItem[];
  approvalShowingId: string | undefined;
} {
  const result: MessageBlock[] = [];
  let currentThinking: (MessageBlock & { kind: 'thinking' }) | null = null;
  let hasText = false;
  let pendingDescription: string | null = null;
  const sources: SourceItem[] = [];
  const seenSourceKeys = new Set<string>();
  const startedBuildIds = new Set<string>();
  const refusedPages = new Set<string | null>();
  const approvalShowingId = findShowingApprovalId({ parts, toolCallMeta });

  function addSource(source: SourceItem) {
    const dedupeKey = source.href ?? source.key;
    if (seenSourceKeys.has(dedupeKey)) return;
    seenSourceKeys.add(dedupeKey);
    sources.push(source);
  }

  function ensureThinking() {
    if (!currentThinking) {
      currentThinking = {
        kind: 'thinking',
        steps: [],
        trailingReasoningText: '',
      };
      result.push(currentThinking);
    }
    return currentThinking;
  }

  function flushPendingDescription() {
    if (pendingDescription) {
      const thinking = ensureThinking();
      thinking.steps.push({
        kind: 'thinking-status',
        text: pendingDescription,
      });
      pendingDescription = null;
    }
  }

  function endSegment() {
    flushPendingDescription();
    currentThinking = null;
  }

  function pushToolStep(p: AnyToolPart): string | null {
    const thinking = ensureThinking();
    const description = pendingDescription;
    pendingDescription = null;
    thinking.steps.push({ kind: 'tool', part: p, description });
    thinking.trailingReasoningText = '';
    return description;
  }

  // A card-producing tool (execute action / generate image / run code) both
  // appears as a step inside the accordion AND emits its own card below it —
  // the resolved card once toolCallMeta has it, or a shape-matched skeleton
  // while it runs. Crucially this never closes the accordion: the segment's
  // thinking stays a single block above its cards.
  function emitCardForTool({
    p,
    description,
    batchShown,
  }: {
    p: AnyToolPart;
    description: string | null;
    batchShown: boolean;
  }) {
    const toolName = chatPartUtils.getToolPartName(p);
    const toolCallId = chatPartUtils.getToolCallId(p);
    if (!toolCallId) return;

    if (toolName === PLATFORM_TOOLS.write) {
      const outcome = platformWriteOutcome.of(p);
      if (!outcome && !toolCallMeta[toolCallId]?.approvedPreview) return;
      if (outcome) {
        if (outcome.kind === 'refused') {
          if (refusedPages.has(outcome.page)) return;
          refusedPages.add(outcome.page);
        }
        result.push({ kind: 'platform-write', part: p, outcome });
        return;
      }
    }

    // Read-only executions (lookups / HTTP GETs) are not outcomes: no card, no
    // skeleton. They already show as a step in the thinking accordion above.
    if (chatPartUtils.isReadOnlyExecuteAction(p)) return;

    const hasReceipt = !!toolCallMeta[toolCallId]?.actionReceipt;
    const hasImage =
      toolName === 'ap_generate_image' && !!toolCallMeta[toolCallId]?.image;
    const hasFiles =
      toolName === 'ap_run_code' &&
      (toolCallMeta[toolCallId]?.files?.length ?? 0) > 0;

    if (hasReceipt) {
      result.push({ kind: 'action-receipt', toolCallId });
      return;
    }
    if (hasImage) {
      result.push({ kind: 'image', toolCallId });
      return;
    }
    if (hasFiles) {
      result.push({ kind: 'files', toolCallId });
      return;
    }

    // While a card-producing tool runs server-side, render a shape-matched
    // skeleton in the card's eventual slot so the gap never reads as stuck.
    // Streaming-only: history doesn't seed toolCallMeta, so a skeleton there
    // would mislabel a completed card as failed. Batch executions stream their
    // own live progress, so skip those too.
    const approvedPreview = toolCallMeta[toolCallId]?.approvedPreview;
    const cardKind = approvedPreview
      ? 'action-receipt'
      : chatPartUtils.getPendingCardKind(toolName);
    const finishedWithoutCard = p.state === 'output-available';
    const hadBatch = !!toolCallMeta[toolCallId]?.batchProgress;
    if (
      (isStreaming || hadBatch) &&
      cardKind &&
      !finishedWithoutCard &&
      !batchShown &&
      toolCallId !== approvalShowingId
    ) {
      const state = p.state;
      const phase: CardSkeletonPhase =
        !isStreaming || state === 'output-error' || state === 'output-denied'
          ? 'failed'
          : 'pending';
      result.push({
        kind: 'card-skeleton',
        cardKind,
        toolCallId,
        part: p,
        description,
        phase,
        preview: phase === 'pending' ? approvedPreview : undefined,
      });
    }
  }

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];

    if (p.type === 'step-start') {
      continue;
    }
    if (p.type === 'source-url') {
      addSource({ key: p.sourceId || p.url, href: p.url, title: p.title });
      continue;
    }
    if (p.type === 'source-document') {
      addSource({ key: p.sourceId, title: p.title || p.filename });
      continue;
    }
    if (p.type === 'text' && p.text.length > 0) {
      endSegment();
      hasText = true;
      const previous = result[result.length - 1];
      if (previous?.kind === 'text') {
        previous.text += p.text;
      } else {
        result.push({ kind: 'text', text: p.text });
      }
    } else if (p.type === 'reasoning') {
      flushPendingDescription();
      const thinking = ensureThinking();
      if (p.text.length > 0) {
        const lastStep = thinking.steps[thinking.steps.length - 1];
        if (lastStep?.kind === 'reasoning') {
          lastStep.text += p.text;
        } else {
          thinking.steps.push({ kind: 'reasoning', text: p.text });
        }
        thinking.trailingReasoningText += p.text;
      }
    } else if (chatPartUtils.isAnyToolPart(p)) {
      const toolName = chatPartUtils.getToolPartName(p);
      if (chatPartUtils.isThinkingStatusTool(toolName)) {
        const input = p.input as { status?: string } | undefined;
        const statusText = (input?.status ?? '').trim();
        if (statusText) {
          flushPendingDescription();
          pendingDescription = statusText;
        }
        continue;
      }
      if (toolName === 'ap_set_build_plan') {
        const planBuildId = chatPartUtils.extractBuildIdFromOutput(p);
        if (planBuildId && claimedBuildIds.has(planBuildId)) {
          // The first marker of a build closes the discovery accordion so the
          // build's own thinking starts a fresh block below it — otherwise the
          // two merge into one accordion that can't be split from the card.
          if (!startedBuildIds.has(planBuildId)) {
            endSegment();
            startedBuildIds.add(planBuildId);
          }
          result.push({
            kind: 'build-plan',
            buildId: planBuildId,
            phase: chatPartUtils.extractBuildPhaseFromInput(p),
          });
        }
        continue;
      }
      if (toolName === 'ap_run_task' || toolName === 'ap_deep_research') {
        endSegment();
        const tasks = taskRows({ part: p, toolName });
        const previous = result[result.length - 1];
        if (previous?.kind === 'tasks') {
          previous.tasks.push(...tasks);
        } else {
          result.push({ kind: 'tasks', tasks });
        }
        continue;
      }
      if (toolName === 'browser_request_user') {
        endSegment();
        result.push({
          kind: 'browser-request-user',
          toolCallId: chatPartUtils.getToolCallId(p),
          reason: browserRequestReason(p),
        });
        continue;
      }
      if (toolName === 'ap_remember') {
        const memory = (
          p.input as { memory?: string } | undefined
        )?.memory?.trim();
        if (
          memory &&
          p.state === 'output-available' &&
          !memorySaveDeclined(p.output)
        ) {
          result.push({ kind: 'memory-saved', memory });
        }
        continue;
      }
      if (chatPartUtils.HIDDEN_TOOL_NAMES.has(toolName)) {
        continue;
      }
      if (chatPartUtils.isDisplayTool(toolName)) {
        endSegment();
        result.push({ kind: 'display-tool', part: p });
        continue;
      }
      const description = pushToolStep(p);
      const batchPart =
        toolName === 'ap_execute_action'
          ? pickBatchProgress({ part: p, isStreaming, toolCallMeta })
          : undefined;
      if (batchPart) {
        result.push({
          kind: 'batch-progress',
          data: batchPart,
          stopped:
            !batchPart.done && !isLiveBatch({ state: p.state, isStreaming }),
          toolCallId: chatPartUtils.getToolCallId(p),
          pieceName: chatPartUtils.extractPieceNames(
            isObject(p.input) ? p.input : undefined,
          )[0],
        });
      }
      emitCardForTool({ p, description, batchShown: !!batchPart });
    }
  }

  endSegment();

  if (isStreaming && !hasText) {
    const hasThinkingBlock = result.some((b) => b.kind === 'thinking');
    if (!hasThinkingBlock) {
      result.push({ kind: 'thinking', steps: [], trailingReasoningText: '' });
    }
  }

  const lastThinkingIdx = result.findLastIndex((b) => b.kind === 'thinking');
  const cleaned = result.filter((block, idx) => {
    if (block.kind !== 'thinking') return true;
    if (idx === lastThinkingIdx && isStreaming) return true;
    return block.steps.length > 0;
  });

  return {
    blocks: groupAdjacentCards(
      groupBuildBlocks(dropSupersededRefusals(cleaned), isStreaming),
    ),
    hasContent: hasText,
    sources,
    approvalShowingId,
  };
}

function browserRequestReason(part: AnyToolPart): string {
  const input = isObject(part.input) ? part.input : {};
  return typeof input['reason'] === 'string' ? input['reason'] : '';
}

export function findShowingApprovalId({
  parts,
  toolCallMeta,
}: {
  parts: ChatUIMessage['parts'];
  toolCallMeta: Record<string, ToolCallMeta>;
}): string | undefined {
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    if (
      !chatPartUtils.isAnyToolPart(part) ||
      part.state !== 'input-available'
    ) {
      continue;
    }
    const toolCallId = chatPartUtils.getToolCallId(part);
    if (toolCallMeta[toolCallId]?.actionPreview) return toolCallId;
  }
  return undefined;
}

export function countFailedReceipts({
  cards,
  toolCallMeta,
}: {
  cards: OutcomeCardBlock[];
  toolCallMeta: Record<string, ToolCallMeta>;
}): number {
  return cards.filter(
    (card) =>
      card.kind === 'action-receipt' &&
      toolCallMeta[card.toolCallId]?.actionReceipt?.status === 'failed',
  ).length;
}

export function isLiveThinking({
  blockIndex,
  blockCount,
  isStreaming,
  isOpen,
}: {
  blockIndex: number;
  blockCount: number;
  isStreaming: boolean;
  isOpen: boolean;
}): boolean {
  return isStreaming && !isOpen && blockIndex === blockCount - 1;
}

export function isCardGroupOpenByDefault({
  cards,
  toolCallMeta,
}: {
  cards: OutcomeCardBlock[];
  toolCallMeta: Record<string, ToolCallMeta>;
}): boolean {
  return countFailedReceipts({ cards, toolCallMeta }) > 0;
}

function pickBatchProgress({
  part,
  isStreaming,
  toolCallMeta,
}: {
  part: AnyToolPart;
  isStreaming: boolean;
  toolCallMeta: Record<string, ToolCallMeta>;
}): BatchProgressData | undefined {
  const fromOutput = chatPartUtils.extractBatchProgressFromOutput(part);
  if (fromOutput) return fromOutput;
  const toolCallId = chatPartUtils.getToolCallId(part);
  const fromMeta = toolCallId
    ? toolCallMeta[toolCallId]?.batchProgress
    : undefined;
  if (!fromMeta) return undefined;
  if (isLiveBatch({ state: part.state, isStreaming })) return fromMeta;
  const cutOff =
    !fromMeta.done &&
    part.state !== 'output-denied' &&
    part.state !== 'output-available';
  return cutOff ? fromMeta : undefined;
}

function isLiveBatch({
  state,
  isStreaming,
}: {
  state: AnyToolPart['state'];
  isStreaming: boolean;
}): boolean {
  return (
    isStreaming &&
    state !== 'output-available' &&
    state !== 'output-error' &&
    state !== 'output-denied'
  );
}

function taskRows({
  part,
  toolName,
}: {
  part: AnyToolPart;
  toolName: string;
}): TaskRow[] {
  const toolCallId = chatPartUtils.getToolCallId(part);
  const parsed = chatPartUtils.parseToolOutput(part);
  const output = parsed.state === 'success' ? parsed.data : undefined;
  if (toolName !== 'ap_deep_research') {
    return [{ toolCallId, part, output }];
  }
  const input = isObject(part.input) ? part.input : {};
  const subjects = Array.isArray(input['subjects'])
    ? input['subjects'].filter(
        (subject): subject is string => typeof subject === 'string',
      )
    : [];
  const outputs =
    isObject(output) && Array.isArray(output['tasks']) ? output['tasks'] : [];
  return subjects.map((subject, index) => ({
    toolCallId: subagentProgressId.forSubject({ toolCallId, index }),
    part,
    output: outputs[index],
    subject,
  }));
}

function dropSupersededRefusals(blocks: MessageBlock[]): MessageBlock[] {
  return blocks.filter((block, index) => {
    if (block.kind !== 'platform-write' || block.outcome.kind !== 'refused') {
      return true;
    }
    const refused = writeCallOf(block.part);
    return !blocks
      .slice(index + 1)
      .some(
        (later) =>
          later.kind === 'platform-write' &&
          later.outcome.kind === 'done' &&
          retriesWrite({ refused, later: writeCallOf(later.part) }),
      );
  });
}

function writeCallOf(part: AnyToolPart): WriteCall {
  const input = isObject(part.input) ? part.input : {};
  const body = input['body'];
  return {
    method: input['method'],
    path: input['path'],
    fields: isObject(body) ? Object.keys(body) : [],
  };
}

function retriesWrite({
  refused,
  later,
}: {
  refused: WriteCall;
  later: WriteCall;
}): boolean {
  return (
    refused.method === later.method &&
    refused.path === later.path &&
    refused.fields.every((field) => later.fields.includes(field))
  );
}

// Several genuine outcomes in a row (e.g. a handful of individual writes) would
// otherwise stack as N full-width cards. Coalesce an adjacent run of 2+ outcome
// cards into one collapsed `card-group` so the timeline stays calm; a lone card
// renders unchanged. Recurses into a build's children, which render through the
// same block pipeline.
function memorySaveDeclined(output: unknown): boolean {
  const parsed = parseToJsonIfPossible(output);
  return isObject(parsed) && parsed['saved'] === false;
}

function groupAdjacentCards(blocks: MessageBlock[]): MessageBlock[] {
  const out: MessageBlock[] = [];
  let run: OutcomeCardBlock[] = [];
  const flushRun = () => {
    if (run.length === 1) {
      out.push(run[0]);
    } else if (run.length > 1) {
      out.push({ kind: 'card-group', cards: run });
    }
    run = [];
  };
  for (const block of blocks) {
    if (
      block.kind === 'action-receipt' ||
      block.kind === 'image' ||
      block.kind === 'files'
    ) {
      run.push(block);
      continue;
    }
    flushRun();
    if (block.kind === 'build-plan' && block.children) {
      out.push({ ...block, children: groupAdjacentCards(block.children) });
    } else {
      out.push(block);
    }
  }
  flushRun();
  return out;
}

// Fold a build's activity into its single card so it streams INSIDE the card,
// while pre-build discovery stays above and the closing reply stays below.
//   - children start at the build marker (NOT block 0), so the discovery /
//     question interaction that preceded the build is never pulled inside.
//   - while the build is still running every block in its region stays inside
//     the card, so inter-phase narration never flickers below then jumps in.
//     Only once the build is terminal (done/failed) or fully settled does the
//     trailing conversational text / display-tool (closing reply, quick replies)
//     fall outside — and since that reply streams AFTER the `done` marker, it is
//     below from its first frame, no jump.
function groupBuildBlocks(
  blocks: MessageBlock[],
  isStreaming: boolean,
): MessageBlock[] {
  const startIdx = blocks.findIndex((b) => b.kind === 'build-plan');
  if (startIdx === -1) return blocks;
  const start = blocks[startIdx];
  if (start.kind !== 'build-plan') return blocks;

  // This build's region is [startIdx, regionEnd); a different build's plan
  // marker ends it so a second build isn't swallowed into the first.
  let regionEnd = blocks.length;
  for (let i = startIdx + 1; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === 'build-plan' && b.buildId !== start.buildId) {
      regionEnd = i;
      break;
    }
  }

  let lastActivityIdx = startIdx;
  let terminal = start.phase === 'done' || start.phase === 'failed';
  for (let i = startIdx; i < regionEnd; i++) {
    const b = blocks[i];
    if (b.kind === 'build-plan' && (b.phase === 'done' || b.phase === 'failed'))
      terminal = true;
    if (b.kind !== 'text' && b.kind !== 'display-tool') lastActivityIdx = i;
  }

  const boundary = terminal || !isStreaming ? lastActivityIdx : regionEnd - 1;

  const before = blocks.slice(0, startIdx);
  const children = blocks
    .slice(startIdx, boundary + 1)
    .filter((b) => b.kind !== 'build-plan');
  const after = blocks.slice(boundary + 1);

  return [
    ...before,
    { kind: 'build-plan', buildId: start.buildId, children },
    ...groupBuildBlocks(after, isStreaming),
  ];
}

// A "segment" is one thought and the tools it triggered. A thought lives in the
// `description` of the FIRST tool of its segment (only a dangling thought — one
// with no tool after it — becomes a standalone `thinking-status` step). The
// collapsed live view shows ONLY the last segment, so derive it by walking the
// steps backwards: collect trailing tools until we reach the tool that carries a
// description (the segment's thought) or a standalone thinking-status step.
export function getLastThinkingSegment(steps: ThinkingStep[]): {
  thought: string | null;
  toolSteps: Array<ThinkingStep & { kind: 'tool' }>;
} {
  const toolSteps: Array<ThinkingStep & { kind: 'tool' }> = [];
  let thought: string | null = null;
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step.kind === 'reasoning') continue;
    if (step.kind === 'thinking-status') {
      thought = step.text;
      break;
    }
    toolSteps.unshift(step);
    if (step.description) {
      thought = step.description;
      break;
    }
  }
  return { thought, toolSteps };
}

export type MessageBlock =
  | {
      kind: 'thinking';
      steps: ThinkingStep[];
      trailingReasoningText: string;
    }
  | { kind: 'text'; text: string }
  | { kind: 'display-tool'; part: AnyToolPart }
  | { kind: 'memory-saved'; memory: string }
  | { kind: 'browser-request-user'; toolCallId: string; reason: string }
  | {
      kind: 'batch-progress';
      data: BatchProgressData;
      stopped?: boolean;
      toolCallId?: string;
      pieceName?: string;
    }
  | {
      kind: 'tasks';
      tasks: TaskRow[];
    }
  | OutcomeCardBlock
  | { kind: 'card-group'; cards: OutcomeCardBlock[] }
  | {
      kind: 'platform-write';
      part: AnyToolPart;
      outcome: PlatformWriteOutcome;
    }
  | {
      kind: 'card-skeleton';
      cardKind: PendingCardKind;
      toolCallId: string;
      part: AnyToolPart;
      description: string | null;
      phase: CardSkeletonPhase;
      preview?: ActionPreviewEvent;
    }
  | {
      kind: 'build-plan';
      buildId: string;
      phase?: string;
      children?: MessageBlock[];
    };

export type OutcomeCardBlock =
  | { kind: 'action-receipt'; toolCallId: string }
  | { kind: 'image'; toolCallId: string }
  | { kind: 'files'; toolCallId: string };

export type TaskRow = {
  toolCallId: string;
  part: AnyToolPart;
  output: unknown;
  subject?: string;
};

export type SourceItem = { key: string; href?: string; title?: string };

type WriteCall = { method: unknown; path: unknown; fields: string[] };
