import { t } from 'i18next';
import { ChevronDown, Shield } from 'lucide-react';
import { useState } from 'react';

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { AnyToolPart } from '@/features/chat/lib/chat-types';
import { ChatStatus, LabelledChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { PlatformWriteCardOutcome } from '../lib/platform-write-outcome';
import { platformWriteRoutes } from '../lib/platform-write-routes';

import { CardEnter } from './chat-ui/card-enter';
import { cardMeta } from './chat-ui/card-meta';
import { ChatStatusText } from './chat-ui/chat-status';
import {
  StatusCard,
  StatusCardHeader,
  StatusCardTile,
} from './chat-ui/status-card';
import { TextWell } from './chat-ui/value-well';

const STATUS: Record<PlatformWriteCardOutcome['kind'], LabelledChatStatus> = {
  done: ChatStatus.DONE,
  failed: ChatStatus.FAILED,
  stopped: ChatStatus.STOPPED,
};

export function PlatformWriteResult({
  part,
  outcome,
  animate = false,
}: {
  part: AnyToolPart;
  outcome: PlatformWriteCardOutcome;
  animate?: boolean;
}) {
  const route = platformWriteRoutes.match(part.input);
  const title = outcome.kind === 'done' ? route.doneTitle : route.resultTitle;
  const message = outcome.kind === 'failed' ? outcome.message : undefined;
  const [open, setOpen] = useState(true);

  const header = (
    <StatusCardHeader
      tile={<StatusCardTile kind="app" fallbackIcon={Shield} />}
      title={title}
      inline={!!message}
      meta={cardMeta.join([
        route.meta,
        outcome.kind === 'stopped' && t('Nothing changed'),
      ])}
      trailing={
        <>
          <ChatStatusText status={STATUS[outcome.kind]} />
          {message && (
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

  return (
    <CardEnter animate={animate}>
      <StatusCard className="motion-safe:animate-none">
        {message ? (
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
                <TextWell text={message} className="max-h-80" />
              </div>
            </CollapsibleContent>
          </Collapsible>
        ) : (
          header
        )}
      </StatusCard>
    </CardEnter>
  );
}
