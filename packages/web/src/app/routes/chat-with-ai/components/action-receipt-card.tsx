import { isObject } from '@activepieces/core-utils';
import { ActionReceiptEvent } from '@activepieces/shared';
import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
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
import { KeyValueWell, TextWell } from './chat-ui/value-well';

export function ActionReceiptCard({
  receipt,
  animate = false,
}: {
  receipt: ActionReceiptEvent;
  animate?: boolean;
}) {
  const failed = receipt.status === 'failed';
  const output = useMemo(() => tryParseJson(receipt.output), [receipt.output]);
  const reason = failed ? cardMeta.reason(receipt.errorMessage) : undefined;
  const details = [failed ? reason : output].filter(
    (part) => !isEmptyOutput(part),
  );
  const foldable = details.length > 0;
  const [open, setOpen] = useState(false);
  const { summary } = piecesHooks.usePieceSummary({
    name: normalizePieceName(receipt.pieceName),
  });

  const header = (
    <StatusCardHeader
      tile={<StatusCardTile kind="app" summary={summary} />}
      title={
        failed
          ? cardMeta.failedTitle(
              receipt.actionDisplayName,
              summary?.displayName,
            )
          : receipt.title ?? receipt.actionDisplayName
      }
      inline={foldable}
      meta={
        failed && reason && !open
          ? reason
          : cardMeta.join([
              summary?.displayName,
              !failed && formatTimestamp(receipt.timestamp),
            ])
      }
      trailing={
        <>
          <ChatStatusText
            status={failed ? ChatStatus.FAILED : ChatStatus.DONE}
          />
          {foldable && (
            <ChevronDown
              aria-hidden
              className={cn(
                'size-4 shrink-0 text-gray-9 transition-[rotate] duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:transition-none',
                open && 'rotate-180',
              )}
            />
          )}
        </>
      }
    />
  );

  if (!foldable) {
    return (
      <CardEnter animate={animate}>
        <StatusCard className="motion-safe:animate-none">{header}</StatusCard>
      </CardEnter>
    );
  }

  return (
    <CardEnter animate={animate}>
      <StatusCard className="motion-safe:animate-none">
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="block w-full rounded-lg text-start outline-none focus-visible:ring-1 focus-visible:ring-gray-8"
            >
              {header}
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:data-[state=closed]:animate-none motion-reduce:data-[state=open]:animate-none">
            <div className="pt-3">
              <div className="flex flex-col gap-2">
                {details.map((detail, index) => (
                  <Detail key={index} detail={detail} />
                ))}
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </StatusCard>
    </CardEnter>
  );
}

function Detail({ detail }: { detail: unknown }) {
  if (isFlatObject(detail)) {
    return (
      <KeyValueWell entries={Object.entries(detail)} className="max-h-80" />
    );
  }
  const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
  return <TextWell text={text} className="max-h-80" />;
}

function isFlatObject(value: unknown): value is Record<string, unknown> {
  return (
    isObject(value) &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) =>
      Array.isArray(entry)
        ? entry.every((item) => !isObject(item) && !Array.isArray(item))
        : !isObject(entry),
    )
  );
}

function formatTimestamp(timestamp: string): string {
  const date = new Date(timestamp);
  if (isNaN(date.getTime())) return timestamp;
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function isEmptyOutput(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return isObject(value) && Object.keys(value).length === 0;
}

function tryParseJson(value: unknown): unknown {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}
