import { BatchProgressData } from '@activepieces/shared';
import { t } from 'i18next';
import { useMemo, useState } from 'react';

import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { statusColors } from '@/lib/status-colors';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { normalizePieceName } from '../lib/message-parsers';

import { CardEnter } from './chat-ui/card-enter';
import { cardMeta } from './chat-ui/card-meta';
import { ChatStatusText } from './chat-ui/chat-status';
import { rowToggle } from './chat-ui/row-toggle';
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
  const counted = stopped || (progress.done && hasFailures);
  const failedResults = useMemo(
    () =>
      progress.results
        .filter((r) => !r.success)
        .sort((a, b) => a.index - b.index),
    [progress.results],
  );

  return (
    <CardEnter animate={animate}>
      <StatusCard className="motion-safe:animate-none">
        <StatusCardHeader
          tile={<StatusCardTile kind="app" summary={summary} />}
          title={progress.label}
          meta={
            progress.done && !counted
              ? summary?.displayName
              : progressText({ progress })
          }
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
  if (!progress.done) return <ChatStatusText status={ChatStatus.WORKING} />;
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
}: {
  progress: BatchProgressData;
}): string | undefined {
  return cardMeta.join([
    t('{done} of {total} done', {
      done: progress.succeeded,
      total: progress.total,
    }),
    !progress.done &&
      progress.failed > 0 &&
      t('{count} failed', { count: progress.failed }),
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
  const [openRows, setOpenRows] = useState<Set<number>>(new Set());
  return (
    <div className="flex max-h-60 flex-col overflow-y-auto">
      {results.map((r) => {
        const open = openRows.has(r.index);
        const text = cardMeta.reason(r.error) ?? t('Unknown error');
        return (
          <button
            key={r.index}
            type="button"
            aria-expanded={open}
            onClick={() => {
              if (window.getSelection()?.toString()) return;
              setOpenRows((prev) =>
                rowToggle.toggle({ rows: prev, row: r.index }),
              );
            }}
            className={cn(
              'flex gap-3 border-b border-gray-4 py-2.5 text-start outline-none last:border-b-0 focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-gray-8',
              open ? 'items-start' : 'items-center',
            )}
          >
            <span className="w-16 shrink-0 text-sm text-gray-12">
              {t('Item {number}', { number: r.index + 1 })}
            </span>
            <span
              title={open ? undefined : text}
              className={cn(
                'min-w-0 flex-1 text-sm text-gray-11',
                open ? 'break-words whitespace-pre-line' : 'truncate text-end',
              )}
            >
              {text}
            </span>
          </button>
        );
      })}
    </div>
  );
}
