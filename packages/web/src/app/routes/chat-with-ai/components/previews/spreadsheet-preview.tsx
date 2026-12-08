import { t } from 'i18next';
import { Table2 } from 'lucide-react';
import { useMemo } from 'react';

import { CopyButton } from '@/components/custom/clipboard/copy-button';
import { DownloadButton } from '@/components/custom/download-button';
import { cn } from '@/lib/utils';

import { cardMeta } from '../chat-ui/card-meta';

import { ArtifactCard, ArtifactWell } from './artifact-card';
import { previewUtils, TableData } from './preview-utils';

const INLINE_MAX_ROWS = 50;

function SpreadsheetTable({
  table,
  maxRows,
  className,
}: {
  table: TableData;
  maxRows: number;
  className?: string;
}) {
  const numeric = useMemo(() => previewUtils.numericColumns(table), [table]);
  const totalRows = table.rows.length;
  const rows = table.rows.slice(0, maxRows);
  const truncated = totalRows > maxRows;

  return (
    <div className={cn('overflow-auto', className)}>
      <table className="min-w-full text-[13px] leading-5">
        <thead className="sticky top-0 z-20">
          <tr className="border-b border-gray-4">
            {table.headers.map((header, col) => (
              <th
                key={col}
                scope="col"
                className={cn(
                  CELL_CLASS,
                  'bg-gray-3 font-medium! text-gray-11',
                  col === 0 && 'sticky start-0 z-10',
                  numeric[col] ? 'text-end!' : 'text-start!',
                )}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIdx) => (
            <tr key={rowIdx} className="border-b border-gray-4 last:border-b-0">
              {row.map((cell, col) => (
                <td
                  key={col}
                  title={cell.length > 40 ? cell : undefined}
                  className={cn(
                    CELL_CLASS,
                    'text-gray-12',
                    col === 0 && 'sticky start-0 z-10 bg-panel',
                    numeric[col] ? 'text-end! tabular-nums' : 'text-start!',
                  )}
                >
                  {cell === '' ? <span className="text-gray-9">—</span> : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {totalRows === 0 && (
        <p className="px-3 py-2.5 text-[13px] text-gray-11">{t('No rows')}</p>
      )}
      {truncated && (
        <p className="sticky start-0 border-t border-gray-4 px-3 py-2 text-xs text-gray-11">
          {t('Showing {shown} of {total} rows · expand to see all', {
            shown: rows.length,
            total: totalRows,
          })}
        </p>
      )}
    </div>
  );
}

export function SpreadsheetPreview({
  table,
  label,
  kindLabel,
  fileName = 'data',
}: {
  table: TableData;
  label?: string;
  kindLabel?: string;
  fileName?: string;
}) {
  const size = t(
    '{rows, plural, =1 {1 row} other {# rows}} · {cols, plural, =1 {1 column} other {# columns}}',
    {
      rows: table.rows.length,
      cols: table.headers.length,
    },
  );

  return (
    <ArtifactCard
      icon={Table2}
      title={label ?? t('Table')}
      meta={cardMeta.join([label ? kindLabel : undefined, size])}
      actions={
        <>
          <CopyButton
            value={previewUtils.buildTsv(table)}
            variant="ghost"
            size="icon-sm"
          />
          <DownloadButton
            fileName={fileName}
            textToDownload={previewUtils.buildCsv(table)}
            mimeType="text/csv"
            extension="csv"
            variant="ghost"
            size="icon-sm"
          />
        </>
      }
      renderExpanded={() => (
        <ArtifactWell className="max-h-full overflow-auto bg-panel">
          <SpreadsheetTable table={table} maxRows={5000} />
        </ArtifactWell>
      )}
    >
      <ArtifactWell className="bg-panel">
        <SpreadsheetTable
          table={table}
          maxRows={INLINE_MAX_ROWS}
          className="max-h-70"
        />
      </ArtifactWell>
    </ArtifactCard>
  );
}

/* Reply markdown styles every th/td under it ([&_th]:text-left, p-2.5, borders): the card's own grid wins with !. */
const CELL_CLASS =
  'max-w-64 truncate whitespace-nowrap border-0! px-3! py-2! align-top';
