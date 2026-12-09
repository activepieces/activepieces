import i18next, { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';

import { statusColors } from '@/lib/status-colors';
import { DataFetchStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

export function RefreshFailedNote({
  updatedAt,
  className,
}: RefreshFailedNoteProps) {
  const time = new Date(updatedAt).toLocaleTimeString(i18next.language, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <div
      data-testid="refresh-failed-note"
      role="status"
      className={cn('flex items-center gap-2 text-sm text-gray-11', className)}
    >
      <TriangleAlert
        className={cn(
          'size-4 shrink-0',
          statusColors.of(DataFetchStatus.REFRESH_FAILED).text,
        )}
      />
      {t("Couldn't refresh. Showing data from {time}", { time })}
    </div>
  );
}

type RefreshFailedNoteProps = {
  updatedAt: number;
  className?: string;
};
