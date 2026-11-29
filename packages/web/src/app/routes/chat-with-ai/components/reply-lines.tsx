import { t } from 'i18next';

import { Button } from '@/components/ui/button';
import { ChatStatus } from '@/lib/statuses';

import { ChatLine } from './chat-ui/chat-line';
import { ChatStatusIcon } from './chat-ui/chat-status';

export function ReplyStoppedLine() {
  return (
    <ChatLine
      tone="muted"
      icon={<ChatStatusIcon status={ChatStatus.INTERRUPTED} />}
      className="py-2 animate-in fade-in duration-(--dur-base) ease-(--ease-ap-out) motion-reduce:animate-none"
    >
      {t('You stopped this reply.')}
    </ChatLine>
  );
}

export function ReplyFailedLine({
  message,
  onRetry,
}: {
  message: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      {message && (
        <div role="alert" className="min-w-0 flex-1">
          <ChatLine wrap icon={<ChatStatusIcon status={ChatStatus.FAILED} />}>
            {message}
          </ChatLine>
        </div>
      )}
      <Button
        variant="outline"
        size="sm"
        className="h-8 shrink-0 px-2.5 text-sm font-normal"
        onClick={onRetry}
      >
        {t('Retry')}
      </Button>
    </div>
  );
}
