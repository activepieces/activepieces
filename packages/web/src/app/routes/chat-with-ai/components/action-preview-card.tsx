import { ActionPreviewEvent } from '@activepieces/shared';
import { t } from 'i18next';
import { Shield } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { useAppLinks } from '@/components/prompt-kit/app-link';
import { useEmbedding } from '@/components/providers/embed-provider';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';

import { normalizePieceName } from '../lib/message-parsers';
import { platformWriteRoutes } from '../lib/platform-write-routes';
import { platformWriteRows } from '../lib/platform-write-rows';

import { BatchApprovalTable } from './chat-ui/batch-approval-table';
import { CardEnter } from './chat-ui/card-enter';
import { CardFooter } from './chat-ui/card-footer';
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
  const [submitted, setSubmitted] = useState<'run' | 'cancel' | null>(null);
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
  const adminWrite =
    preview.actionName === 'ap_platform_write'
      ? platformWriteRoutes.match(preview.input)
      : null;
  const approve = adminWrite ?? approveButton(preview);
  const handlers = useAppLinks();
  const { embedState } = useEmbedding();
  const unavailable = adminWrite !== null && !adminWrite.matched;
  const pageRoute = unavailable ? adminWrite.page : null;
  const pageName =
    pageRoute === null ? undefined : adminPageUtils.match(pageRoute)?.name;
  const openPage =
    pageRoute !== null && handlers !== null && !embedState.isEmbedded
      ? () => handlers.open({ route: pageRoute, name: pageName ?? pageRoute })
      : null;
  const entries = adminWrite
    ? platformWriteRows.of(preview.input)
    : Object.entries(preview.input).filter(([key]) => key !== 'auth');

  const submit = (kind: 'run' | 'cancel', action: () => void) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitted(kind);
    action();
  };
  const cancel = {
    label: t('Cancel'),
    onClick: () => submit('cancel', onCancel),
  };
  const primary = !unavailable
    ? {
        label: approve.label,
        destructive: approve.destructive,
        loading: submitted === 'run',
        onClick: () => submit('run', onRun),
      }
    : openPage
    ? {
        label: t('Open page'),
        onClick: () => {
          if (openPage()) submit('cancel', onCancel);
        },
      }
    : cancel;

  return (
    <StatusCard className="chat-question-gradient-border border-transparent shadow-glow-primary motion-safe:animate-none">
      <StatusCardHeader
        tile={
          adminWrite ? (
            <StatusCardTile kind="app" fallbackIcon={Shield} />
          ) : preview.pieceName ? (
            <StatusCardTile kind="app" summary={summary} />
          ) : undefined
        }
        title={
          adminWrite
            ? adminWrite.title
            : preview.isBatch && preview.batchCount !== undefined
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
          unavailable
            ? [t('Not available from chat'), pageName]
                .filter(Boolean)
                .join(' · ')
            : adminWrite
            ? adminWrite.meta
            : summary?.displayName,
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

      {(showCount || canExpand) && (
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
      )}

      <CardFooter
        leading={unavailable && !openPage ? undefined : cancel}
        primary={primary}
        busy={submitted !== null}
      />
    </StatusCard>
  );
}

function approveButton(preview: ActionPreviewEvent): {
  label: string;
  destructive: boolean;
} {
  const title = preview.actionDisplayName;
  const firstWord = title.split(/[\s_:—-]+/)[0] ?? '';
  const verbKey = firstWord.toLowerCase();
  const knownVerb =
    Boolean(preview.pieceName) &&
    !/[_:—]/.test(title) &&
    APPROVE_VERBS.has(verbKey);
  const verb = knownVerb
    ? `${firstWord.charAt(0).toUpperCase()}${firstWord.slice(1)}`
    : t('Run');
  const count = preview.isBatch
    ? preview.batchCount ?? preview.batchSamples?.length ?? 0
    : 0;
  const fits = knownVerb && title.length <= MAX_VERB_LENGTH;
  return {
    label:
      count > 1
        ? t('{verb} {count}', { verb, count })
        : fits
        ? title
        : t('Run'),
    destructive: DESTRUCTIVE_VERBS.has(verbKey),
  };
}

const COLLAPSED_ROWS = 3;
const MAX_VERB_LENGTH = 24;
const DESTRUCTIVE_VERBS = new Set(['remove', 'delete', 'revoke']);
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
  'revoke',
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
