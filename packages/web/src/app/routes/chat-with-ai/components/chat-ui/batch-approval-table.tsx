import { t } from 'i18next';
import { CSSProperties, useCallback, useState } from 'react';

import { cn } from '@/lib/utils';

import { batchScrollEnd } from './batch-scroll-end';
import { fieldText } from './field-text';

export function BatchApprovalTable({
  samples,
  labels,
}: BatchApprovalTableProps) {
  const columns = unionKeys(samples);
  const [metrics, setMetrics] = useState<TableMetrics | null>(null);
  const [openRows, setOpenRows] = useState<Set<number>>(new Set());

  const measureRef = useCallback((node: HTMLDivElement | null) => {
    const table = node?.querySelector('table');
    const frame = node?.parentElement;
    if (!node || !table || !frame) return;
    let animation = 0;
    const syncEdges = () => {
      frame.dataset.end = String(batchScrollEnd(node));
    };
    const scheduleEdges = () => {
      if (animation) return;
      animation = requestAnimationFrame(() => {
        animation = 0;
        syncEdges();
      });
    };
    const measure = () => {
      const next = measureTable({ table, node });
      frame.style.setProperty('--scrollbar', `${next.scrollbar}px`);
      frame.style.setProperty('--head', `${next.head}px`);
      frame.style.setProperty('--scrollbar-y', `${next.scrollbarY}px`);
      setMetrics((prev) =>
        prev &&
        prev.opened === next.opened &&
        prev.scrollable === next.scrollable
          ? prev
          : next,
      );
      syncEdges();
    };
    measure();
    node.addEventListener('scroll', scheduleEdges, { passive: true });
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(table);
    observer?.observe(node);
    return () => {
      node.removeEventListener('scroll', scheduleEdges);
      cancelAnimationFrame(animation);
      observer?.disconnect();
    };
  }, []);

  const maxHeight = Math.min(
    samples.length > OPENED_ROWS && metrics ? metrics.opened : MAX_HEIGHT,
    MAX_HEIGHT,
  );

  return (
    <div className="@container">
      <div data-end="false" className="group/table relative">
        <div
          ref={measureRef}
          role="region"
          aria-label={t('Batch items')}
          tabIndex={metrics?.scrollable ? 0 : undefined}
          className={cn(
            'overflow-auto overscroll-x-contain rounded-lg border border-gray-4 outline-none [scrollbar-color:auto] [scrollbar-width:auto] [&::-webkit-scrollbar]:size-2 [&::-webkit-scrollbar-corner]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-7 [&::-webkit-scrollbar-thumb:hover]:bg-gray-8 [&::-webkit-scrollbar-track]:bg-transparent [@supports(not_selector(::-webkit-scrollbar))]:[scrollbar-color:var(--color-gray-7)_transparent] [@supports(not_selector(::-webkit-scrollbar))]:[scrollbar-width:thin] focus-visible:ring-1 focus-visible:ring-gray-8',
          )}
          style={{ maxHeight }}
        >
          <table
            aria-label={t('Items to approve')}
            style={
              {
                '--others': `${(columns.length - 1) * OTHER_COLUMN_WIDTH}px`,
              } as CSSProperties
            }
            className="w-[calc(160px+var(--others))] min-w-full @min-[480px]:w-[calc(220px+var(--others))] table-fixed border-separate border-spacing-0 text-sm"
          >
            <colgroup>
              {columns.map((column, i) => (
                <col
                  key={column}
                  className={i === 0 ? FIRST_COLUMN_CLASS : undefined}
                  style={i === 0 ? undefined : { width: OTHER_COLUMN_WIDTH }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                {columns.map((column, i) => (
                  <th
                    key={column}
                    scope="col"
                    title={fieldText.label({ key: column, labels })}
                    className={cn(
                      'sticky top-0 truncate bg-gray-2 px-3 py-2.5 text-start text-[13px] leading-5 font-medium text-gray-11',
                      i === 0 ? 'start-0 z-20 border-e border-gray-4' : 'z-10',
                    )}
                  >
                    {fieldText.label({ key: column, labels })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {samples.map((row, rowIndex) => {
                const open = openRows.has(rowIndex);
                const toggle = () =>
                  setOpenRows((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(rowIndex)) next.add(rowIndex);
                    return next;
                  });
                return (
                  <tr
                    key={rowIndex}
                    className="cursor-pointer"
                    onClick={() => {
                      if (!window.getSelection()?.toString()) toggle();
                    }}
                  >
                    {columns.map((column, i) => {
                      const text = fieldText.value(row[column]);
                      const Cell = i === 0 ? 'button' : 'div';
                      return (
                        <td
                          key={column}
                          className={cn(
                            'border-t border-gray-4 px-3 py-2.5 align-top text-gray-12',
                            i === 0 &&
                              'sticky start-0 z-[1] border-e border-gray-4 bg-panel',
                          )}
                        >
                          <Cell
                            {...(i === 0 && {
                              type: 'button' as const,
                              'aria-expanded': open,
                            })}
                            title={open ? undefined : text}
                            className={cn(
                              'block w-full text-start outline-none focus-visible:ring-1 focus-visible:ring-gray-8',
                              open ? 'break-words' : 'truncate',
                            )}
                          >
                            {text}
                          </Cell>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div
          aria-hidden
          className={cn(FADE_CLASS, 'top-px h-[var(--head)] from-gray-2')}
        />
        <div
          aria-hidden
          className={cn(
            FADE_CLASS,
            'top-[calc(var(--head)+1px)] bottom-[calc(var(--scrollbar,0px)+1px)] from-panel',
          )}
        />
      </div>
    </div>
  );
}

function measureTable({
  table,
  node,
}: {
  table: HTMLTableElement;
  node: HTMLDivElement;
}): TableMetrics {
  const head = table.tHead?.offsetHeight ?? 0;
  const rows = Array.from(table.tBodies[0]?.rows ?? []).map(
    (row) => row.offsetHeight,
  );
  const scrollbar = Math.max(
    0,
    node.offsetHeight - node.clientHeight - BORDER_HEIGHT,
  );
  const scrollbarY = Math.max(
    0,
    node.offsetWidth - node.clientWidth - BORDER_HEIGHT,
  );
  const sum = (heights: number[]) =>
    heights.reduce((total, height) => total + height, 0);
  const half = (rows[OPENED_ROWS] ?? 0) / 2;
  const chrome = BORDER_HEIGHT + scrollbar;
  return {
    opened: head + sum(rows.slice(0, OPENED_ROWS)) + half + chrome,
    scrollbar,
    scrollbarY,
    head,
    scrollable:
      node.scrollWidth > node.clientWidth + 1 ||
      node.scrollHeight > node.clientHeight + 1,
  };
}

function unionKeys(samples: Record<string, unknown>[]): string[] {
  const keys: string[] = [];
  for (const sample of samples) {
    for (const key of Object.keys(sample)) {
      if (key !== 'auth' && !keys.includes(key)) keys.push(key);
    }
  }
  return keys;
}

const OPENED_ROWS = 6;
const MAX_HEIGHT = 300;
const BORDER_HEIGHT = 2;
const OTHER_COLUMN_WIDTH = 120;
const FADE_CLASS =
  'pointer-events-none absolute end-[calc(var(--scrollbar-y,0px)+1px)] w-8 bg-linear-to-l rtl:bg-linear-to-r to-transparent opacity-0 transition-opacity duration-(--dur-micro) group-data-[end=true]/table:opacity-100 motion-reduce:transition-none';
const FIRST_COLUMN_CLASS = 'w-[160px] @min-[480px]:w-[220px]';

type BatchApprovalTableProps = {
  samples: Record<string, unknown>[];
  labels?: Record<string, string>;
};

type TableMetrics = {
  opened: number;
  scrollbar: number;
  scrollbarY: number;
  head: number;
  scrollable: boolean;
};
