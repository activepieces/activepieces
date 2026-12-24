import { PieceConnectionCount } from '@activepieces/shared';
import { t } from 'i18next';

import { Skeleton } from '@/components/ui/skeleton';
import { statusColors } from '@/lib/status-colors';
import { ConnectionHealth } from '@/lib/statuses';

export function PieceConnectionsCount({
  count,
  isLoading,
  isError,
}: {
  count: PieceConnectionCount | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  if (isLoading) {
    return <Skeleton className="h-4 w-24" />;
  }
  if (isError) {
    return (
      <span
        className="text-gray-11"
        title={t("Couldn't load connection counts")}
      >
        —
      </span>
    );
  }
  if (count === undefined || count.total === 0) {
    return <span className="text-gray-11">{t('None yet')}</span>;
  }
  return (
    <span className="truncate">
      {t('{count, plural, one {# connection} other {# connections}}', {
        count: count.total,
      })}
      {count.errorCount > 0 && (
        <>
          <span className="text-gray-11"> · </span>
          <span
            className={
              statusColors.of(ConnectionHealth.NEEDS_RECONNECTING).text
            }
          >
            {t(
              '{count, plural, one {# needs reconnecting} other {# need reconnecting}}',
              { count: count.errorCount },
            )}
          </span>
        </>
      )}
    </span>
  );
}
