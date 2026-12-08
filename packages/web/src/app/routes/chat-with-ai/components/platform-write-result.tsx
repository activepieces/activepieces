import { t } from 'i18next';
import { ReactNode } from 'react';

import { ChatStatus } from '@/lib/statuses';

import { adminChangeFormat } from '../lib/admin-change-format';
import { PlatformWriteOutcome } from '../lib/platform-write-outcome';

import { AdminChangeHeader } from './admin-change/admin-change-card';
import { CardEnter } from './chat-ui/card-enter';
import { ChatStatusText } from './chat-ui/chat-status';
import { StatusCard } from './chat-ui/status-card';

export function PlatformWriteResult({
  outcome,
}: {
  outcome: PlatformWriteOutcome;
}) {
  if (outcome.kind === 'unshown') {
    return (
      <CardEnter>
        <StatusCard className="motion-safe:animate-none">
          <AdminChangeHeader
            title={t('Nothing changed')}
            meta={t('Ask again soon')}
            trailing={
              <StatusSlot>
                <ChatStatusText status={ChatStatus.FAILED} />
              </StatusSlot>
            }
          />
        </StatusCard>
      </CardEnter>
    );
  }
  const { summary } = outcome;
  const title = adminChangeFormat.text(
    outcome.kind === 'done' ? summary.done : summary.headline,
  );
  const message = outcome.kind === 'failed' ? outcome.message : undefined;

  return (
    <CardEnter>
      <StatusCard className="motion-safe:animate-none">
        <AdminChangeHeader
          title={title}
          page={summary.page}
          trailing={
            <StatusSlot>
              <ResultStatus kind={outcome.kind} />
            </StatusSlot>
          }
        />
        {message && (
          <p className="max-h-80 overflow-y-auto rounded-lg border border-gray-4 bg-gray-2 px-3 py-2.5 text-sm break-words whitespace-pre-line text-gray-12">
            {message}
          </p>
        )}
      </StatusCard>
    </CardEnter>
  );
}

function StatusSlot({ children }: { children: ReactNode }) {
  return <span className="flex w-22 shrink-0">{children}</span>;
}

function ResultStatus({
  kind,
}: {
  kind: Exclude<PlatformWriteOutcome['kind'], 'unshown'>;
}) {
  switch (kind) {
    case 'done':
      return <ChatStatusText status={ChatStatus.DONE} />;
    case 'failed':
      return <ChatStatusText status={ChatStatus.FAILED} />;
    case 'stopped':
      return (
        <ChatStatusText status={ChatStatus.STOPPED}>
          {t('Cancelled')}
        </ChatStatusText>
      );
  }
}
