import { ActionPreviewEvent } from '@activepieces/shared';
import { t } from 'i18next';
import { useId, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';

import { normalizePieceName } from '../lib/message-parsers';

import { BatchApprovalTable } from './chat-ui/batch-approval-table';
import { CardEnter } from './chat-ui/card-enter';
import { cardMeta } from './chat-ui/card-meta';
import {
  StatusCard,
  StatusCardHeader,
  StatusCardTile,
} from './chat-ui/status-card';
import { KeyValueWell } from './chat-ui/value-well';

export function ActionPreviewCard(props: ActionPreviewCardProps) {
  return (
    <CardEnter>
      <ActionPreviewBody {...props} />
    </CardEnter>
  );
}

function ActionPreviewBody({
  preview,
  onRun,
  onCancel,
}: ActionPreviewCardProps) {
  const [submitted, setSubmitted] = useState(false);
  const submittedRef = useRef(false);
  const [showAll, setShowAll] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const tableId = useId();
  const { summary } = piecesHooks.usePieceSummary({
    name: normalizePieceName(preview.pieceName),
  });

  const samples = preview.batchSamples ?? [];
  const totalCount = preview.batchCount ?? samples.length;
  const canExpand = preview.isBatch && samples.length > COLLAPSED_ROWS;
  const shownCount = showAll
    ? samples.length
    : Math.min(samples.length, COLLAPSED_ROWS);
  const showCount = preview.isBatch && totalCount > shownCount;
  const approveText = approveLabel(preview);
  const entries = Object.entries(preview.input).filter(
    ([key]) => key !== 'auth',
  );

  const submit = (action: () => void) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitted(true);
    action();
  };

  return (
    <StatusCard className="chat-question-gradient-border border-transparent shadow-glow-primary motion-safe:animate-none">
      <StatusCardHeader
        tile={
          preview.pieceName ? (
            <StatusCardTile kind="app" summary={summary} />
          ) : undefined
        }
        title={
          preview.isBatch && preview.batchCount !== undefined
            ? t(
                '{actionDisplayName} · {count, plural, =1 {1 item} other {# items}}',
                {
                  actionDisplayName: preview.actionDisplayName,
                  count: preview.batchCount,
                },
              )
            : preview.actionDisplayName
        }
        meta={cardMeta.join([
          summary?.displayName,
          preview.connectionLabel,
          preview.taskTitle &&
            t('Asked by {taskTitle}', { taskTitle: preview.taskTitle }),
        ])}
      />

      {preview.isBatch
        ? samples.length > 0 && (
            <BatchApprovalTable
              samples={samples}
              open={showAll}
              foldedRows={COLLAPSED_ROWS}
              contentId={tableId}
              scrollRef={scrollRef}
            />
          )
        : entries.length > 0 && (
            <KeyValueWell
              entries={entries}
              className="max-h-[min(50vh,24rem)]"
            />
          )}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-1">
        {showCount || canExpand ? (
          <div className="flex items-center gap-3">
            {showCount && (
              <span className="text-[13px] leading-5 text-gray-11">
                {t('{shown} of {total} items', {
                  shown: shownCount,
                  total: totalCount,
                })}
              </span>
            )}
            {canExpand && (
              <button
                type="button"
                aria-expanded={showAll}
                aria-controls={tableId}
                onClick={() => {
                  if (showAll && scrollRef.current) {
                    scrollRef.current.scrollTop = 0;
                    scrollRef.current.scrollLeft = 0;
                  }
                  setShowAll((open) => !open);
                }}
                className="rounded-sm text-sm font-medium text-accent-11 outline-none focus-visible:ring-1 focus-visible:ring-gray-8"
              >
                {showAll ? t('Show less') : t('Show all')}
              </button>
            )}
          </div>
        ) : (
          <span />
        )}
        <div className="ms-auto flex min-w-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 px-3.5 font-normal"
            disabled={submitted}
            onClick={() => submit(onCancel)}
            type="button"
          >
            {t('Cancel')}
          </Button>
          <Button
            size="sm"
            className="min-w-0 px-3.5 font-medium"
            disabled={submitted}
            onClick={() => submit(onRun)}
            type="button"
          >
            {approveText}
          </Button>
        </div>
      </div>
    </StatusCard>
  );
}

function approveLabel(preview: ActionPreviewEvent): string {
  const title = preview.actionDisplayName;
  const firstWord = title.split(' ')[0]?.toLowerCase() ?? '';
  const isShortVerb =
    Boolean(preview.pieceName) &&
    title.length <= MAX_VERB_LENGTH &&
    !/[_:—]/.test(title) &&
    APPROVE_VERBS.has(firstWord);
  return isShortVerb ? title : t('Run');
}

const COLLAPSED_ROWS = 3;
const MAX_VERB_LENGTH = 24;
const APPROVE_VERBS = new Set([
  'add',
  'edit',
  'insert',
  'mark',
  'merge',
  'set',
  'start',
  'submit',
  'trigger',
  'append',
  'archive',
  'assign',
  'book',
  'cancel',
  'close',
  'comment',
  'copy',
  'create',
  'delete',
  'download',
  'duplicate',
  'invite',
  'label',
  'move',
  'post',
  'publish',
  'remove',
  'rename',
  'reply',
  'schedule',
  'send',
  'share',
  'tag',
  'update',
  'upload',
]);
type ActionPreviewCardProps = {
  preview: ActionPreviewEvent;
  onRun: () => void;
  onCancel: () => void;
};
