import { t } from 'i18next';
import { ReactNode } from 'react';

import { adminPageUtils } from '@/features/chat/lib/admin-pages';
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
  if (outcome.kind === 'refused') {
    return <RefusedResult page={outcome.page} />;
  }
  if (outcome.kind === 'blocked') {
    return (
      <ResultRow
        title={t("This change can't be made")}
        meta={adminChangeFormat.text(outcome.reason)}
        trailing={<BlockedStatus />}
      />
    );
  }
  if (outcome.kind === 'unshown') {
    return (
      <ResultRow
        title={t('Nothing changed')}
        meta={t('Ask again soon')}
        trailing={<ChatStatusText status={ChatStatus.FAILED} />}
      />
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

function RefusedResult({ page }: { page: string | null }) {
  const name = page === null ? undefined : adminPageUtils.match(page)?.name;
  return (
    <ResultRow
      title={
        name === undefined
          ? t('Change this in Platform Admin')
          : t('Change this on the {page} page', { page: name })
      }
      page={name === undefined ? undefined : page ?? undefined}
      trailing={<BlockedStatus />}
    />
  );
}

function BlockedStatus() {
  return (
    <ChatStatusText status={ChatStatus.STOPPED}>{t('Blocked')}</ChatStatusText>
  );
}

function ResultRow({
  trailing,
  ...props
}: {
  title: string;
  meta?: string;
  page?: string;
  trailing?: ReactNode;
}) {
  return (
    <CardEnter>
      <StatusCard className="motion-safe:animate-none">
        <AdminChangeHeader
          {...props}
          trailing={trailing && <StatusSlot>{trailing}</StatusSlot>}
        />
      </StatusCard>
    </CardEnter>
  );
}

function StatusSlot({ children }: { children: ReactNode }) {
  return <span className="flex shrink-0">{children}</span>;
}

function ResultStatus({
  kind,
}: {
  kind: Exclude<
    PlatformWriteOutcome['kind'],
    'refused' | 'blocked' | 'unshown'
  >;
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
