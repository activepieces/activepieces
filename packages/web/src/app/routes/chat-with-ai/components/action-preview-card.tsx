import { ActionPreviewEvent } from '@activepieces/shared';
import { t } from 'i18next';
import { useRef } from 'react';

import { PLATFORM_TOOLS } from '@/features/chat/lib/platform-api-pages';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { normalizePieceName } from '../lib/message-parsers';

import { AdminChangeCard } from './admin-change/admin-change-card';
import { BatchApprovalTable } from './chat-ui/batch-approval-table';
import { CardEnter } from './chat-ui/card-enter';
import { CardFooter } from './chat-ui/card-footer';
import { cardMeta } from './chat-ui/card-meta';
import { ChatStatusText } from './chat-ui/chat-status';
import {
  StatusCard,
  StatusCardHeader,
  StatusCardTile,
} from './chat-ui/status-card';
import { KeyValueWell } from './chat-ui/value-well';

export function ActionPreviewCard(props: ActionPreviewCardProps) {
  return (
    <CardEnter animate={!props.running}>
      {props.preview.actionName === PLATFORM_TOOLS.write ? (
        props.preview.adminChange && (
          <AdminChangeCard
            summary={props.preview.adminChange}
            onRun={props.onRun}
            onCancel={props.onCancel}
            running={props.running}
          />
        )
      ) : (
        <ActionPreviewBody {...props} />
      )}
    </CardEnter>
  );
}

function ActionPreviewBody({
  preview,
  onRun,
  onCancel,
  running,
}: ActionPreviewCardProps) {
  const submittedRef = useRef(false);
  const { summary } = piecesHooks.usePieceSummary({
    name: normalizePieceName(preview.pieceName),
  });
  const { pieceModel } = piecesHooks.usePiece({
    name: normalizePieceName(preview.pieceName),
    version: undefined,
    enabled: !!preview.pieceName && !!preview.actionName,
  });
  const labels = propLabels(pieceModel?.actions[preview.actionName]?.props);
  const browserAction = isBrowserAction(preview.actionName);

  const samples = preview.batchSamples ?? [];
  const totalCount = preview.batchCount ?? samples.length;
  const showCount = preview.isBatch && totalCount > samples.length;
  const approve = approveButton(preview);
  const entries = Object.entries(preview.input).filter(
    ([key]) => key !== 'auth',
  );

  const submit = (action: () => void) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    action();
  };

  return (
    <StatusCard
      className={cn(
        'motion-safe:animate-none',
        !running &&
          'chat-question-gradient-border border-transparent shadow-glow-primary',
      )}
    >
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
        trailing={
          running ? <ChatStatusText status={ChatStatus.WORKING} /> : undefined
        }
      />

      {browserAction ? (
        <BrowserActionBody preview={preview} />
      ) : preview.isBatch ? (
        samples.length > 0 && (
          <BatchApprovalTable samples={samples} labels={labels} />
        )
      ) : (
        entries.length > 0 && (
          <KeyValueWell
            entries={entries}
            labels={labels}
            className="max-h-[min(50vh,24rem)]"
          />
        )
      )}

      {showCount && (
        <span className="text-[13px] leading-5 text-gray-11">
          {t('{shown} of {total} items', {
            shown: samples.length,
            total: totalCount,
          })}
        </span>
      )}

      {!running && (
        <CardFooter
          leading={{
            label: browserAction ? t('Decline') : t('Cancel'),
            onClick: () => submit(onCancel),
          }}
          primary={{
            label: browserAction ? t('Approve') : approve.label,
            destructive: !browserAction && approve.destructive,
            onClick: () => submit(onRun),
          }}
        />
      )}
    </StatusCard>
  );
}

function BrowserActionBody({ preview }: { preview: ActionPreviewEvent }) {
  const description =
    typeof preview.input['description'] === 'string'
      ? preview.input['description']
      : '';
  const screenshotUrl = preview.input['screenshotUrl'];
  const showsScreenshot =
    typeof screenshotUrl === 'string' && screenshotUrl.startsWith('https://');
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-gray-12">
        {preview.actionName === BROWSER_REOPEN_ACTION
          ? t('The agent wants to open a new browser.')
          : description}
      </p>
      {showsScreenshot && (
        <img
          src={screenshotUrl}
          alt={t('Browser screenshot')}
          referrerPolicy="no-referrer"
          className="h-auto w-full rounded-xl border"
        />
      )}
    </div>
  );
}

function isBrowserAction(actionName: string): boolean {
  return (
    actionName === BROWSER_APPROVAL_ACTION ||
    actionName === BROWSER_REOPEN_ACTION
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

const MAX_VERB_LENGTH = 24;
const BROWSER_APPROVAL_ACTION = 'browser_request_approval';
const BROWSER_REOPEN_ACTION = 'browser_reopen';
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
  running?: boolean;
};

function propLabels(
  props: Record<string, { displayName?: string }> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(props ?? {}).flatMap(([key, prop]) =>
      prop.displayName ? [[key, prop.displayName]] : [],
    ),
  );
}
