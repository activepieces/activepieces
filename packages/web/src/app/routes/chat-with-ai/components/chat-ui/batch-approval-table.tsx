import { t } from 'i18next';
import { CSSProperties, RefObject, useCallback, useState } from 'react';

import { cn } from '@/lib/utils';

import { batchScrollEnd } from './batch-scroll-end';

export function BatchApprovalTable({
  samples,
  open,
  foldedRows,
  contentId,
  scrollRef,
}: BatchApprovalTableProps) {
  const columns = unionKeys(samples);
  const [metrics, setMetrics] = useState<TableMetrics | null>(null);

  const measureRef = useCallback(
    (node: HTMLDivElement | null) => {
      scrollRef.current = node;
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
        const next = measureTable({ table, node, foldedRows });
        frame.style.setProperty('--scrollbar', `${next.scrollbar}px`);
        frame.style.setProperty('--head', `${next.head}px`);
        frame.style.setProperty('--scrollbar-y', `${next.scrollbarY}px`);
        setMetrics((prev) =>
          prev &&
          prev.folded === next.folded &&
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
        scrollRef.current = null;
      };
    },
    [scrollRef, foldedRows],
  );

  const expandable = samples.length > foldedRows;
  const maxHeight =
    expandable && metrics
      ? open
        ? metrics.opened
        : metrics.folded
      : undefined;

  return (
    <div className="@container">
      <div data-start="false" data-end="false" className="group/table relative">
        <div
          ref={measureRef}
          id={contentId}
          role="region"
          aria-label={t('Batch items')}
          tabIndex={metrics?.scrollable || open ? 0 : undefined}
          className={cn(
            'overflow-x-auto overscroll-x-contain rounded-lg border border-gray-4 transition-[max-height] duration-(--dur-move) ease-(--ease-ap-out) outline-none [scrollbar-color:auto] [scrollbar-width:auto] [&::-webkit-scrollbar]:size-2 [&::-webkit-scrollbar-corner]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-7 [&::-webkit-scrollbar-thumb:hover]:bg-gray-8 [&::-webkit-scrollbar-track]:bg-transparent [@supports(not_selector(::-webkit-scrollbar))]:[scrollbar-color:var(--color-gray-7)_transparent] [@supports(not_selector(::-webkit-scrollbar))]:[scrollbar-width:thin] focus-visible:ring-1 focus-visible:ring-gray-8 motion-reduce:transition-none',
            open ? 'overflow-y-auto' : 'overflow-y-hidden',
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
                    title={column}
                    className={cn(
                      'sticky top-0 truncate bg-gray-2 px-3 py-2.5 text-start text-[13px] leading-5 font-medium text-gray-11',
                      i === 0 ? 'left-0 z-20 border-r border-gray-4' : 'z-10',
                    )}
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {samples.map((row, rowIndex) => (
                <tr
                  key={rowIndex}
                  inert={!open && rowIndex >= foldedRows ? true : undefined}
                >
                  {columns.map((column, i) => {
                    const text = cellText(row[column]);
                    return (
                      <td
                        key={column}
                        className={cn(
                          'border-t border-gray-4 px-3 py-2.5 text-gray-12',
                          i === 0 &&
                            'sticky left-0 z-[1] border-r border-gray-4 bg-panel',
                        )}
                      >
                        <div className="truncate" title={text}>
                          {text}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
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
  foldedRows,
}: {
  table: HTMLTableElement;
  node: HTMLDivElement;
  foldedRows: number;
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
    folded: head + sum(rows.slice(0, foldedRows)) + chrome,
    opened: head + sum(rows.slice(0, OPENED_ROWS)) + half + chrome,
    scrollbar,
    scrollbarY,
    head,
    scrollable: node.scrollWidth > node.clientWidth + 1,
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

function cellText(value: unknown): string {
  if (value == null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

const OPENED_ROWS = 6;
const BORDER_HEIGHT = 2;
const OTHER_COLUMN_WIDTH = 120;
const FADE_CLASS =
  'pointer-events-none absolute right-[calc(var(--scrollbar-y,0px)+1px)] w-8 bg-linear-to-l to-transparent opacity-0 transition-opacity duration-(--dur-micro) group-data-[end=true]/table:opacity-100 motion-reduce:transition-none';
const FIRST_COLUMN_CLASS = 'w-[160px] @min-[480px]:w-[220px]';

type BatchApprovalTableProps = {
  samples: Record<string, unknown>[];
  open: boolean;
  foldedRows: number;
  contentId: string;
  scrollRef: RefObject<HTMLDivElement | null>;
};

type TableMetrics = {
  folded: number;
  opened: number;
  scrollbar: number;
  scrollbarY: number;
  head: number;
  scrollable: boolean;
};
