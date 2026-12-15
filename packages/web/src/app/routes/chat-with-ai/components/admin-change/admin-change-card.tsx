import { AdminChangeSummary } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Shield } from 'lucide-react';
import { ReactNode, useRef } from 'react';
import { Link } from 'react-router-dom';

import { ChatStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { adminChangeFormat } from '../../lib/admin-change-format';
import { CardFooter } from '../chat-ui/card-footer';
import { ChatStatusText } from '../chat-ui/chat-status';
import { StatusCard, StatusCardHeader } from '../chat-ui/status-card';

import { AdminChangeDetails } from './admin-change-details';

export function AdminChangeCard({
  summary,
  onRun,
  onCancel,
  running,
}: {
  summary: AdminChangeSummary;
  onRun: () => void;
  onCancel: () => void;
  running?: boolean;
}) {
  const submittedRef = useRef(false);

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
      <AdminChangeHeader
        title={adminChangeFormat.text(summary.headline)}
        meta={t('Platform Admin')}
        page={summary.page}
        trailing={
          running ? <ChatStatusText status={ChatStatus.WORKING} /> : undefined
        }
      />
      <AdminChangeDetails summary={summary} />
      {!running && (
        <CardFooter
          leading={{
            label: t('Cancel'),
            onClick: () => submit(onCancel),
          }}
          primary={{
            label: adminChangeFormat.text(summary.verb),
            destructive: summary.risk === 'destructive',
            onClick: () => submit(onRun),
          }}
        />
      )}
    </StatusCard>
  );
}

export function AdminChangeHeader({
  title,
  meta,
  page,
  trailing,
}: {
  title: string;
  meta?: string;
  page?: string;
  trailing?: ReactNode;
}) {
  return (
    <StatusCardHeader
      tile={
        <span
          aria-hidden
          className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-gray-5"
        >
          <Shield className="size-4.5 text-gray-11" />
        </span>
      }
      title={
        <span className="line-clamp-2 break-words whitespace-normal">
          {title}
        </span>
      }
      titleText={title}
      meta={
        page ? (
          <>
            {meta && `${meta} · `}
            <Link
              to={page}
              className="rounded-sm text-accent-11 outline-none hover:underline focus-visible:ring-1 focus-visible:ring-gray-8"
            >
              {t('Open page')}
            </Link>
          </>
        ) : (
          meta
        )
      }
      trailing={trailing}
    />
  );
}
