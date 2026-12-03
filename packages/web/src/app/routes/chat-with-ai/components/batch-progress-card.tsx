import { BatchProgressData } from '@activepieces/shared';
import { t } from 'i18next';
import { useId, useState } from 'react';

import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { statusColors } from '@/lib/status-colors';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { normalizePieceName } from '../lib/message-parsers';

import { CardEnter } from './chat-ui/card-enter';
import { cardMeta } from './chat-ui/card-meta';
import { ChatStatusText } from './chat-ui/chat-status';
import {
  StatusCard,
  StatusCardHeader,
  StatusCardTile,
} from './chat-ui/status-card';

export function BatchProgressCard({
  progress,
  pieceName,
  animate,
  stopped = false,
}: {
  progress: BatchProgressData;
  pieceName?: string;
  animate: boolean;
  stopped?: boolean;
}) {
  const { summary } = piecesHooks.usePieceSummary({
    name: normalizePieceName(pieceName ?? ''),
  });
  const hasFailures = progress.failed > 0;
  const failedResults = progress.results
    .filter((r) => !r.success)
    .sort((a, b) => a.index - b.index);

  return (
    <CardEnter animate={animate}>
      <StatusCard className="motion-safe:animate-none">
        <StatusCardHeader
          tile={<StatusCardTile kind="app" summary={summary} />}
          title={progress.label}
          meta={cardMeta.join([
            summary?.displayName,
            progressText({ progress, stopped }),
          ])}
          trailing={
            <BatchStatus
              progress={progress}
              stopped={stopped}
              appName={summary?.displayName}
            />
          }
        />
        <SplitBar progress={progress} />
        {progress.done && hasFailures && <FailedRows results={failedResults} />}
      </StatusCard>
    </CardEnter>
  );
}

function BatchStatus({
  progress,
  stopped,
  appName,
}: {
  progress: BatchProgressData;
  stopped: boolean;
  appName?: string;
}) {
  return (
    <>
      <span role="status" className="sr-only">
        {announcement({ progress, stopped, appName })}
      </span>
      <span aria-hidden>
        <VisibleStatus progress={progress} stopped={stopped} />
      </span>
    </>
  );
}

function VisibleStatus({
  progress,
  stopped,
}: {
  progress: BatchProgressData;
  stopped: boolean;
}) {
  if (stopped) return <ChatStatusText status={ChatStatus.STOPPED} />;
  if (!progress.done) {
    return (
      <ChatStatusText status={ChatStatus.WORKING}>
        {t('{count} of {total}', {
          count: progress.completed,
          total: progress.total,
        })}
      </ChatStatusText>
    );
  }
  if (progress.failed > 0) {
    return (
      <ChatStatusText status={ChatStatus.FAILED}>
        {t('{count} failed', { count: progress.failed })}
      </ChatStatusText>
    );
  }
  return <ChatStatusText status={ChatStatus.DONE} />;
}

function announcement({
  progress,
  stopped,
  appName,
}: {
  progress: BatchProgressData;
  stopped: boolean;
  appName?: string;
}): string {
  if (stopped) return t('Stopped');
  if (!progress.done) {
    return appName
      ? t('chatBatchRunningOn', {
          count: progress.total,
          app: appName,
        })
      : t('chatBatchRunning', { count: progress.total });
  }
  if (progress.failed > 0) {
    return t('{count} failed', { count: progress.failed });
  }
  return t('Done');
}

function progressText({
  progress,
  stopped,
}: {
  progress: BatchProgressData;
  stopped: boolean;
}): string | undefined {
  if (stopped || (progress.done && progress.failed > 0)) {
    return t('{done} of {total} done', {
      done: progress.succeeded,
      total: progress.total,
    });
  }
  if (progress.done) return undefined;
  return cardMeta.join([
    t('{count} done', { count: progress.succeeded }),
    progress.failed > 0 && t('{count} failed', { count: progress.failed }),
  ]);
}

function SplitBar({ progress }: { progress: BatchProgressData }) {
  const pending = Math.max(
    progress.total - progress.succeeded - progress.failed,
    0,
  );
  return (
    <div
      role="progressbar"
      aria-label={progress.label}
      aria-valuemin={0}
      aria-valuemax={progress.total}
      aria-valuenow={progress.completed}
      className="flex gap-0.5 pt-1"
    >
      <BarSegment
        count={progress.succeeded}
        className={cn('bg-current', statusColors.of(ChatStatus.DONE).solid)}
      />
      <BarSegment
        count={progress.failed}
        className={cn('bg-current', statusColors.of(ChatStatus.FAILED).solid)}
      />
      <BarSegment count={pending} className="bg-gray-4" />
    </div>
  );
}

function BarSegment({
  count,
  className,
}: {
  count: number;
  className: string;
}) {
  if (count <= 0) return null;
  return (
    <div
      className={cn(
        'h-1 min-w-0 rounded-xs transition-[flex-grow] duration-(--dur-move) ease-(--ease-ap-out) motion-reduce:transition-none',
        className,
      )}
      style={{ flexGrow: count, flexBasis: 0 }}
    />
  );
}

function FailedRows({ results }: { results: BatchProgressData['results'] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? results : results.slice(0, VISIBLE_FAILED_ROWS);
  const hidden = results.length > VISIBLE_FAILED_ROWS;
  const listId = useId();

  return (
    <div id={listId} className="flex flex-col">
      {visible.map((r) => (
        <div
          key={r.index}
          className="flex items-start gap-3 border-b border-gray-4 py-2.5 last:border-b-0"
        >
          <span className="w-16 shrink-0 text-sm text-gray-12">
            {t('Item {number}', { number: r.index + 1 })}
          </span>
          <span
            className={cn(
              'min-w-0 flex-1 break-words text-end text-sm',
              statusColors.of(ChatStatus.FAILED).text,
            )}
          >
            {cleanErrorText(r.error ?? t('Unknown error'))}
          </span>
        </div>
      ))}
      {hidden && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((open) => !open)}
          className="self-start pt-2.5 text-sm font-medium text-accent-11 outline-none focus-visible:ring-1 focus-visible:ring-gray-8"
        >
          {expanded
            ? t('Show less')
            : t('Show all {count}', { count: results.length })}
        </button>
      )}
    </div>
  );
}

function cleanErrorText(text: string): string {
  return text.replace(/^[❌⏳✅]\s*/, '');
}

const VISIBLE_FAILED_ROWS = 5;
