import { t } from 'i18next';
import {
  ArrowRight,
  ChevronRight,
  CircleSlash,
  Lock,
  Loader2,
  Undo2,
} from 'lucide-react';
import { ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';

import { CardFooter } from '@/app/routes/chat-with-ai/components/chat-ui/card-footer';
import { ChatStatusIcon } from '@/app/routes/chat-with-ai/components/chat-ui/chat-status';
import {
  StatusCard,
  StatusCardHeader,
} from '@/app/routes/chat-with-ai/components/chat-ui/status-card';
import { LogoPlate } from '@/components/custom/logo-plate';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { assistantClientActions } from '@/features/assistant/assistant-client-actions';
import { assistantHighlight } from '@/features/assistant/assistant-highlight';
import { ChatStatus } from '@/lib/statuses';

export function AssistantPlanCard({
  plan,
  decision,
}: {
  plan: PlanInput;
  decision: Decision;
}) {
  const [connected, setConnected] = useState<Record<string, ConnectState>>({});
  const stateOf = (app: PlanApp): ConnectState =>
    connected[app.name] ?? (app.connected ? 'connected' : 'idle');
  const connect = (app: PlanApp) => {
    setConnected((prev) => ({ ...prev, [app.name]: 'connecting' }));
    setTimeout(
      () => setConnected((prev) => ({ ...prev, [app.name]: 'connected' })),
      FAKE_SIGN_IN_MS,
    );
  };
  return (
    <StatusCard>
      <StatusCardHeader
        title={plan.title}
        meta={t('Plan')}
        trailing={<DecisionStatus decision={decision} />}
      />
      <Rows
        rows={plan.steps.map((step) => ({
          label: step.label,
          after: step.text,
          logoUrl: step.logoUrl,
        }))}
      />
      {plan.apps.length > 0 && (
        <ul className="flex flex-col divide-y divide-gray-5 rounded-lg border border-gray-5">
          {plan.apps.map((app) => {
            const state = stateOf(app);
            return (
              <li
                key={app.name}
                className="flex min-w-0 items-center gap-3 px-3 py-2"
              >
                <LogoPlate src={app.logoUrl} alt="" size="xs" />
                <span className="min-w-0 flex-1 truncate text-sm text-gray-12">
                  {app.name}
                </span>
                {state === 'connected' ? (
                  <StatusLabel status={ChatStatus.DONE}>
                    {t('Connected')}
                  </StatusLabel>
                ) : (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={state === 'connecting' || !decision.interactive}
                    onClick={() => connect(app)}
                  >
                    {state === 'connecting' && (
                      <Loader2 className="animate-spin" />
                    )}
                    {t('Connect')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <DecisionFooter
        decision={decision}
        primary={plan.primary ?? t('Build it')}
      />
    </StatusCard>
  );
}

export function AssistantChangeCard({
  change,
  decision,
}: {
  change: ChangeInput;
  decision: Decision;
}) {
  const inBar = change.surface === 'canvas' || change.surface === 'table';
  return (
    <StatusCard>
      <StatusCardHeader
        title={change.title}
        meta={change.object}
        trailing={<DecisionStatus decision={decision} />}
      />
      <Rows
        rows={[
          ...change.rows,
          ...(change.access
            ? [{ label: t('Who gains access'), after: change.access }]
            : []),
          ...(change.connections
            ? [{ label: t('Connections shared'), after: change.connections }]
            : []),
        ]}
      />
      {change.note && <p className="text-sm text-gray-11">{change.note}</p>}
      {inBar && decision.interactive ? (
        <p className="text-sm text-gray-11">
          {t('Keep or discard it in the bar on the page.')}
        </p>
      ) : (
        <DecisionFooter
          decision={decision}
          primary={change.primary ?? t('Apply')}
          destructive={change.destructive}
        />
      )}
    </StatusCard>
  );
}

export function AssistantRefusalCard({
  refusal,
  decision,
}: {
  refusal: RefusalInput;
  decision: Decision;
}) {
  return (
    <StatusCard>
      <StatusCardHeader
        tile={
          <span
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-gray-3 text-gray-11"
          >
            <Lock className="size-4.5" />
          </span>
        }
        title={refusal.title}
        meta={refusal.reason}
      />
      {decision.state === 'approved' ? (
        <StatusLabel status={ChatStatus.DONE}>{t('Request sent')}</StatusLabel>
      ) : (
        <DecisionFooter
          decision={decision}
          primary={refusal.primary}
          cancelLabel={t('Not now')}
        />
      )}
    </StatusCard>
  );
}

export function AssistantReceiptCard({ receipt }: { receipt: ReceiptInput }) {
  const [state, setState] = useState<ReceiptState>(
    receipt.status === 'undone' ? 'undone' : 'done',
  );
  const undo = async () => {
    if (!receipt.checkpointId) return;
    setState('undoing');
    const ok = await assistantClientActions.undo(receipt.checkpointId);
    setState(ok ? 'undone' : 'done');
  };
  return (
    <StatusCard>
      <StatusCardHeader
        tile={
          <ChatStatusIcon
            status={state === 'undone' ? ChatStatus.STOPPED : ChatStatus.DONE}
          />
        }
        title={
          state === 'undone'
            ? t('Undone: {title}', { title: receipt.title })
            : receipt.title
        }
        meta={receipt.meta}
      />
      {receipt.lines && receipt.lines.length > 0 && (
        <ul className="flex flex-col gap-1 text-sm text-gray-11">
          {receipt.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {receipt.open && (
          <Button asChild size="sm" variant="outline">
            <Link to={receipt.open.path}>
              {receipt.open.label}
              <ArrowRight />
            </Link>
          </Button>
        )}
        {receipt.checkpointId && state !== 'undone' && (
          <Button
            size="sm"
            variant="ghost"
            disabled={state === 'undoing'}
            onClick={() => {
              undo().catch(() => setState('done'));
            }}
          >
            {state === 'undoing' ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Undo2 />
            )}
            {t('Undo')}
          </Button>
        )}
      </div>
    </StatusCard>
  );
}

export function AssistantProgressCard({
  progress,
  finished,
}: {
  progress: ProgressInput;
  finished: boolean;
}) {
  const done = finished
    ? progress.total
    : Math.min(progress.done, progress.total);
  return (
    <StatusCard>
      <StatusCardHeader
        title={finished ? progress.doneLabel ?? progress.label : progress.label}
        meta={t('{done} of {total}', { done, total: progress.total })}
        trailing={
          <StatusLabel
            status={finished ? ChatStatus.DONE : ChatStatus.WORKING}
          />
        }
      />
      <Progress value={(done / Math.max(progress.total, 1)) * 100} />
    </StatusCard>
  );
}

export function AssistantResultsCard({ results }: { results: ResultsInput }) {
  return (
    <ul className="flex flex-col gap-2">
      {results.items.map((item) => (
        <li key={item.path}>
          <Link
            to={item.path}
            className="flex min-w-0 items-center gap-3 rounded-xl border border-gray-6 bg-panel px-3 py-2.5 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-2"
          >
            {item.logoUrl && <LogoPlate src={item.logoUrl} alt="" size="xs" />}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-gray-12">
                {item.title}
              </span>
              {item.meta && (
                <span className="truncate text-xs text-gray-11">
                  {item.meta}
                </span>
              )}
            </span>
            <ChevronRight className="size-4 shrink-0 text-gray-9" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AssistantStoryCard({ story }: { story: StoryInput }) {
  return (
    <ol className="flex flex-col gap-0.5">
      {story.steps.map((step, index) => (
        <li key={`${index}-${step.label}`}>
          <button
            type="button"
            className="flex w-full min-w-0 items-start gap-2 rounded-md px-1 py-1 text-left transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3"
            onMouseEnter={() =>
              assistantHighlight.show({ text: step.highlight ?? step.label })
            }
            onMouseLeave={() => assistantHighlight.clear()}
            onFocus={() =>
              assistantHighlight.show({ text: step.highlight ?? step.label })
            }
            onBlur={() => assistantHighlight.clear()}
          >
            <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
              {step.status === 'skipped' ? (
                <CircleSlash className="size-3.5 text-gray-9" />
              ) : (
                <ChatStatusIcon
                  status={
                    step.status === 'failed'
                      ? ChatStatus.FAILED
                      : ChatStatus.DONE
                  }
                />
              )}
            </span>
            <span className="min-w-0 text-sm">
              <span className="font-medium text-gray-12">{step.label}</span>
              {step.detail && (
                <span className="text-gray-11"> · {step.detail}</span>
              )}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Rows({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
      {rows.map((row) => (
        <RowItem key={row.label} row={row} />
      ))}
    </dl>
  );
}

function RowItem({ row }: { row: Row }) {
  return (
    <>
      <dt className="text-gray-11">{row.label}</dt>
      <dd className="flex min-w-0 items-start gap-1.5 text-gray-12">
        {row.logoUrl && (
          <LogoPlate src={row.logoUrl} alt="" size="xxs" className="mt-0.5" />
        )}
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {row.before && (
            <>
              <span className="text-gray-11 line-through">{row.before}</span>
              <ChevronRight
                aria-label={t('changes to')}
                className="size-3.5 text-gray-9"
              />
            </>
          )}
          <span className="min-w-0 break-words">{row.after}</span>
        </span>
      </dd>
    </>
  );
}

function DecisionStatus({ decision }: { decision: Decision }) {
  if (decision.state === 'approved') {
    return <StatusLabel status={ChatStatus.DONE}>{t('Applied')}</StatusLabel>;
  }
  if (decision.state === 'rejected') {
    return (
      <StatusLabel status={ChatStatus.STOPPED}>{t('Cancelled')}</StatusLabel>
    );
  }
  if (decision.state === 'working') {
    return <StatusLabel status={ChatStatus.WORKING} />;
  }
  return null;
}

function DecisionFooter({
  decision,
  primary,
  destructive,
  cancelLabel,
}: {
  decision: Decision;
  primary: string;
  destructive?: boolean;
  cancelLabel?: string;
}): ReactNode {
  if (!decision.interactive) return null;
  return (
    <CardFooter
      leading={{ label: cancelLabel ?? t('Cancel'), onClick: decision.reject }}
      primary={{ label: primary, onClick: decision.approve, destructive }}
    />
  );
}

function StatusLabel({
  status,
  children,
}: {
  status: ChatStatus;
  children?: ReactNode;
}) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-gray-11">
      <ChatStatusIcon status={status} />
      {children}
    </span>
  );
}

const FAKE_SIGN_IN_MS = 900;

type ConnectState = 'idle' | 'connecting' | 'connected';
type ReceiptState = 'done' | 'undoing' | 'undone';

export type Decision = {
  state: 'pending' | 'working' | 'approved' | 'rejected';
  interactive: boolean;
  approve: () => void;
  reject: () => void;
};

export type Row = {
  label: string;
  before?: string;
  after: string;
  logoUrl?: string;
};

export type PlanApp = { name: string; logoUrl?: string; connected: boolean };

export type PlanInput = {
  title: string;
  steps: { label: string; text: string; logoUrl?: string }[];
  apps: PlanApp[];
  primary?: string;
};

export type ChangeInput = {
  title: string;
  object?: string;
  rows: Row[];
  access?: string;
  connections?: string;
  note?: string;
  primary?: string;
  destructive?: boolean;
  surface?: 'canvas' | 'table';
  review?: string;
};

export type RefusalInput = { title: string; reason: string; primary: string };

export type ReceiptInput = {
  title: string;
  meta?: string;
  lines?: string[];
  open?: { label: string; path: string };
  checkpointId?: string;
  status?: 'done' | 'undone';
};

export type ProgressInput = {
  label: string;
  doneLabel?: string;
  total: number;
  done: number;
};

export type ResultsInput = {
  items: { title: string; meta?: string; path: string; logoUrl?: string }[];
};

export type StoryInput = {
  steps: {
    status: 'ok' | 'failed' | 'skipped';
    label: string;
    detail?: string;
    highlight?: string;
  }[];
};
