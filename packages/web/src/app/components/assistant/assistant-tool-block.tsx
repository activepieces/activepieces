import { tryCatchSync } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Compass, Filter, MousePointerClick, Settings2 } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ChatLine } from '@/app/routes/chat-with-ai/components/chat-ui/chat-line';
import { assistantClientActions } from '@/features/assistant/assistant-client-actions';
import { assistantTasks } from '@/features/assistant/assistant-tasks';
import { assistantTools } from '@/features/assistant/assistant-tools';
import { useChatStoreContext } from '@/features/chat/lib/chat-store-context';
import { AnyToolPart, chatPartUtils } from '@/features/chat/lib/chat-types';

import {
  AssistantChangeCard,
  AssistantPlanCard,
  AssistantProgressCard,
  AssistantReceiptCard,
  AssistantRefusalCard,
  AssistantResultsCard,
  AssistantStoryCard,
  ChangeInput,
  Decision,
  PlanInput,
  ProgressInput,
  ReceiptInput,
  RefusalInput,
  ResultsInput,
  StoryInput,
} from './assistant-cards';
import { AssistantReviewBar } from './assistant-review-bar';

export function AssistantToolBlock({
  part,
  isStreaming,
}: {
  part: AnyToolPart;
  isStreaming: boolean;
}) {
  const toolName = chatPartUtils.getToolPartName(part);
  if (!chatPartUtils.isReady(part)) return null;
  const input = isRecord(part.input) ? part.input : {};
  if (assistantTools.isClientTool(toolName)) {
    return (
      <ClientActionLine
        toolCallId={chatPartUtils.getToolCallId(part)}
        toolName={toolName}
        input={input}
        live={isStreaming}
      />
    );
  }
  const finished = part.state === 'output-available';
  switch (toolName) {
    case assistantTools.CARD_TOOLS.plan:
    case assistantTools.CARD_TOOLS.change:
    case assistantTools.CARD_TOOLS.refusal:
      return (
        <div className="py-2">
          <GateCard
            part={part}
            toolName={toolName}
            input={input}
            live={isStreaming}
          />
        </div>
      );
    case assistantTools.CARD_TOOLS.receipt:
      return (
        <div className="py-2">
          <ReceiptBlock
            toolCallId={chatPartUtils.getToolCallId(part)}
            receipt={readReceipt(input)}
            live={isStreaming}
          />
        </div>
      );
    case assistantTools.CARD_TOOLS.progress:
      return (
        <div className="py-2">
          <ProgressBlock
            toolCallId={chatPartUtils.getToolCallId(part)}
            progress={readProgress(input)}
            finished={finished || !isStreaming}
          />
        </div>
      );
    case assistantTools.CARD_TOOLS.results:
      return (
        <div className="py-2">
          <AssistantResultsCard results={readResults(input)} />
        </div>
      );
    case assistantTools.CARD_TOOLS.story:
      return (
        <div className="py-2">
          <AssistantStoryCard story={readStory(input)} />
        </div>
      );
    default:
      return null;
  }
}

function GateCard({
  part,
  toolName,
  input,
  live,
}: {
  part: AnyToolPart;
  toolName: string;
  input: Record<string, unknown>;
  live: boolean;
}) {
  const approveGate = useChatStoreContext((s) => s.approveGate);
  const rejectGate = useChatStoreContext((s) => s.rejectGate);
  const [clicked, setClicked] = useState<'approved' | 'rejected' | null>(null);
  const toolCallId = chatPartUtils.getToolCallId(part);
  const output =
    part.state === 'output-available' ? outputRecord(part.output) : null;
  const decided =
    readDecision(output) ?? (clicked === 'rejected' ? 'rejected' : null);
  const waiting = part.state === 'input-available' && live && decided === null;
  const decision: Decision = {
    state: decided ?? (clicked === 'approved' ? 'working' : 'pending'),
    interactive: waiting && clicked === null,
    approve: () => {
      setClicked('approved');
      approveGate(toolCallId, { approved: true });
    },
    reject: () => {
      setClicked('rejected');
      rejectGate(toolCallId, { restoreOnFailure: false });
    },
  };
  if (toolName === assistantTools.CARD_TOOLS.plan) {
    return <AssistantPlanCard plan={readPlan(input)} decision={decision} />;
  }
  if (toolName === assistantTools.CARD_TOOLS.refusal) {
    return (
      <AssistantRefusalCard refusal={readRefusal(input)} decision={decision} />
    );
  }
  const change = readChange(input);
  return (
    <>
      <AssistantChangeCard change={change} decision={decision} />
      {decision.interactive &&
        (change.surface === 'canvas' || change.surface === 'table') && (
          <AssistantReviewBar
            label={change.review ?? change.title}
            keepLabel={change.primary ?? t('Keep')}
            onKeep={decision.approve}
            onDiscard={decision.reject}
          />
        )}
    </>
  );
}

function ProgressBlock({
  toolCallId,
  progress,
  finished,
}: {
  toolCallId: string;
  progress: ProgressInput;
  finished: boolean;
}) {
  useEffect(() => {
    if (finished) {
      assistantTasks.end(toolCallId);
      return;
    }
    assistantTasks.update({
      id: toolCallId,
      label: progress.label,
      done: progress.done,
      total: progress.total,
    });
  }, [toolCallId, progress.label, progress.done, progress.total, finished]);
  return <AssistantProgressCard progress={progress} finished={finished} />;
}

function ReceiptBlock({
  toolCallId,
  receipt,
  live,
}: {
  toolCallId: string;
  receipt: ReceiptInput;
  live: boolean;
}) {
  useEffect(() => {
    const key = `refresh:${toolCallId}`;
    if (!live || ran.has(key)) return;
    ran.add(key);
    assistantClientActions.refresh().catch(() => undefined);
  }, [live, toolCallId]);
  return <AssistantReceiptCard receipt={receipt} />;
}

function ClientActionLine({
  toolCallId,
  toolName,
  input,
  live,
}: {
  toolCallId: string;
  toolName: string;
  input: Record<string, unknown>;
  live: boolean;
}) {
  useEffect(() => {
    if (!live || ran.has(toolCallId)) return;
    ran.add(toolCallId);
    assistantClientActions.run({ toolName, input });
  }, [live, toolCallId, toolName, input]);
  const label = typeof input.label === 'string' ? input.label : '';
  const { CLIENT_TOOLS } = assistantTools;
  const line =
    toolName === CLIENT_TOOLS.setFilter
      ? { icon: Filter, text: t('Filtered {label}', { label }) }
      : toolName === CLIENT_TOOLS.highlight
      ? { icon: MousePointerClick, text: t('Pointed at {label}', { label }) }
      : toolName === CLIENT_TOOLS.openSetting
      ? { icon: Settings2, text: t('Opened {label}', { label }) }
      : { icon: Compass, text: t('Opened {label}', { label }) };
  const Icon = line.icon;
  return (
    <ChatLine tone="muted" icon={<Icon className="size-4 text-gray-9" />}>
      {line.text}
    </ChatLine>
  );
}

function readDecision(
  output: Record<string, unknown> | null,
): 'approved' | 'rejected' | null {
  if (!output) return null;
  if (output.decision === 'approved') return 'approved';
  if (output.decision === 'rejected') return 'rejected';
  return null;
}

function readPlan(input: Record<string, unknown>): PlanInput {
  return {
    title: str(input.title),
    steps: list(input.steps).map((step) => ({
      label: str(step.label),
      text: str(step.text),
      ...optional('logoUrl', step.logoUrl),
    })),
    apps: list(input.apps).map((app) => ({
      name: str(app.name),
      connected: app.connected === true,
      ...optional('logoUrl', app.logoUrl),
    })),
    ...optional('primary', input.primary),
  };
}

function readChange(input: Record<string, unknown>): ChangeInput {
  return {
    title: str(input.title),
    rows: list(input.rows).map((row) => ({
      label: str(row.label),
      after: str(row.after),
      ...optional('before', row.before),
    })),
    ...optional('object', input.object),
    ...optional('access', input.access),
    ...optional('connections', input.connections),
    ...optional('note', input.note),
    ...optional('primary', input.primary),
    ...optional('review', input.review),
    ...(input.destructive === true ? { destructive: true } : {}),
    ...(input.surface === 'canvas' || input.surface === 'table'
      ? { surface: input.surface }
      : {}),
  };
}

function readRefusal(input: Record<string, unknown>): RefusalInput {
  return {
    title: str(input.title),
    reason: str(input.reason),
    primary: str(input.primary),
  };
}

function readReceipt(input: Record<string, unknown>): ReceiptInput {
  const open = isRecord(input.open) ? input.open : null;
  return {
    title: str(input.title),
    ...optional('meta', input.meta),
    ...optional('checkpointId', input.checkpointId),
    ...(Array.isArray(input.lines) ? { lines: input.lines.map(String) } : {}),
    ...(open ? { open: { label: str(open.label), path: str(open.path) } } : {}),
    ...(input.status === 'undone' ? { status: 'undone' } : {}),
  };
}

function readProgress(input: Record<string, unknown>): ProgressInput {
  return {
    label: str(input.label),
    total: num(input.total),
    done: num(input.done),
    ...optional('doneLabel', input.doneLabel),
  };
}

function readResults(input: Record<string, unknown>): ResultsInput {
  return {
    items: list(input.items).map((item) => ({
      title: str(item.title),
      path: str(item.path),
      ...optional('meta', item.meta),
      ...optional('logoUrl', item.logoUrl),
    })),
  };
}

function readStory(input: Record<string, unknown>): StoryInput {
  return {
    steps: list(input.steps).map((step) => ({
      status:
        step.status === 'failed'
          ? 'failed'
          : step.status === 'skipped'
          ? 'skipped'
          : 'ok',
      label: str(step.label),
      ...optional('detail', step.detail),
      ...optional('highlight', step.highlight),
    })),
  };
}

function optional(key: string, value: unknown): Record<string, string> {
  return typeof value === 'string' && value.length > 0
    ? Object.fromEntries([[key, value]])
    : {};
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function outputRecord(value: unknown): Record<string, unknown> | null {
  if (isRecord(value)) return value;
  if (typeof value !== 'string') return null;
  const parsed = tryCatchSync<unknown>(() => JSON.parse(value)).data;
  return isRecord(parsed) ? parsed : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const ran = new Set<string>();
