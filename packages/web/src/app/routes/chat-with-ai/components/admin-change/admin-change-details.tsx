import { AdminChangeRow, AdminChangeSummary } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ArrowRight, TriangleAlert } from 'lucide-react';

import { cn } from '@/lib/utils';

import { adminChangeFormat } from '../../lib/admin-change-format';

import { AdminChangeValueView } from './admin-change-value';

export function AdminChangeDetails({
  summary,
}: {
  summary: AdminChangeSummary;
}) {
  const rows = summary.groups.flatMap((group) => group.rows);
  return (
    <>
      {rows.length > 0 && (
        <div className="min-w-0 rounded-lg border border-gray-4 bg-gray-2">
          {rows.map((row, index) => (
            <RowView key={index} row={row} />
          ))}
        </div>
      )}
      {summary.consequences.length > 0 && (
        <ul className="flex min-w-0 flex-col gap-2 text-sm">
          {summary.consequences.map((line, index) => (
            <li
              key={index}
              className={cn(
                'flex items-start gap-2',
                summary.warning && index === 0
                  ? 'text-gray-12'
                  : 'text-gray-11',
              )}
            >
              {summary.warning &&
                (index === 0 ? (
                  <TriangleAlert
                    aria-label={t('Warning')}
                    className="mt-0.5 size-4 shrink-0 text-danger-11"
                  />
                ) : (
                  <span aria-hidden className="w-4 shrink-0" />
                ))}
              <span className="min-w-0 break-words">
                {adminChangeFormat.text(line)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function RowView({ row }: { row: AdminChangeRow }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-gray-4 px-3 py-2.5 text-sm last:border-b-0 @chat-sm/chat:grid @chat-sm/chat:grid-cols-[10rem_minmax(0,1fr)] @chat-sm/chat:gap-3">
      <div className="min-w-0 break-words text-gray-11">
        {adminChangeFormat.text(row.label)}
      </div>
      <div className="flex min-w-0 items-center gap-1.5 text-gray-12">
        {row.from && (
          <>
            <span className="max-w-[45%] min-w-0 shrink-0 text-gray-11">
              <AdminChangeValueView value={row.from} oneLine />
            </span>
            <ArrowRight
              aria-label={t('to')}
              className="size-3.5 shrink-0 text-gray-10"
            />
          </>
        )}
        <span className="min-w-0 flex-1">
          <AdminChangeValueView value={row.to} />
        </span>
      </div>
    </div>
  );
}
