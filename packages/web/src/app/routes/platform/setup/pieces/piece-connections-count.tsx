import { PieceConnectionCount } from '@activepieces/shared';
import { t } from 'i18next';

import { statusColors } from '@/lib/status-colors';
import { ConnectionHealth } from '@/lib/statuses';

export function PieceConnectionsCount({
  count,
}: {
  count: PieceConnectionCount | undefined;
}) {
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
            {t('{count} needs reconnecting', { count: count.errorCount })}
          </span>
        </>
      )}
    </span>
  );
}
