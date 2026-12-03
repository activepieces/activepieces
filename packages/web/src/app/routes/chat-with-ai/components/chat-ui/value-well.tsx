import { t } from 'i18next';
import { useCallback, useId, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { cn } from '@/lib/utils';

import { HtmlPreview } from '../previews/html-preview';

export function KeyValueWell({ entries, className }: KeyValueWellProps) {
  return (
    <div
      className={cn(
        'min-w-0 overflow-y-auto rounded-lg border border-gray-4 bg-gray-2',
        className,
      )}
    >
      {entries.map(([key, value], index) => (
        <ValueRow key={`${key}-${index}`} label={key} value={value} />
      ))}
    </div>
  );
}

export function TextWell({ text, className }: TextWellProps) {
  const [expanded, setExpanded] = useState(false);
  const { overflowing, ref } = useOverflow(!expanded);
  const id = useId();
  return (
    <div
      className={cn(
        'min-w-0 overflow-y-auto rounded-lg border border-gray-4 bg-gray-2 px-3 py-2.5',
        className,
      )}
    >
      <p
        ref={ref}
        id={id}
        className={cn(
          'break-words text-sm leading-5.5 text-gray-12',
          !expanded && 'line-clamp-6',
        )}
      >
        {text}
      </p>
      {(overflowing || expanded) && (
        <ToggleButton
          expanded={expanded}
          controls={id}
          onToggle={() => setExpanded((open) => !open)}
          className="mt-1"
        />
      )}
    </div>
  );
}

function ValueRow({ label, value }: { label: string; value: unknown }) {
  const text = formatValue(value);
  const structured = typeof value === 'object' && value !== null;
  const html = typeof value === 'string' && looksLikeHtml(value);
  const [expanded, setExpanded] = useState(false);
  const { overflowing, ref } = useOverflow(!expanded && !structured);
  const id = useId();

  const showPreview = expanded && html;

  return (
    <div className="border-b border-gray-4 px-3 py-2.5 last:border-b-0">
      <div className="flex gap-3">
        <TextWithTooltip tooltipMessage={label}>
          <div className="w-28 shrink-0 text-sm break-normal text-gray-11">
            {label}
          </div>
        </TextWithTooltip>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          {structured ? (
            <TextWithTooltip tooltipMessage={text}>
              <div className="w-full text-sm text-gray-12">{text}</div>
            </TextWithTooltip>
          ) : (
            !showPreview && (
              <div
                ref={ref}
                id={id}
                className={cn(
                  'w-full break-words whitespace-pre-line text-sm text-gray-12',
                  !expanded && 'line-clamp-2',
                )}
              >
                {expanded ? text : collapseBlankLines(text)}
              </div>
            )
          )}
          {!structured && (overflowing || expanded || html) && (
            <ToggleButton
              preview={html}
              expanded={expanded}
              controls={id}
              onToggle={() => setExpanded((open) => !open)}
            />
          )}
        </div>
      </div>
      {showPreview && (
        <div id={id} className="mt-2.5 w-full">
          <HtmlPreview html={text} />
        </div>
      )}
    </div>
  );
}

function ToggleButton({
  expanded,
  controls,
  onToggle,
  preview,
  className,
}: {
  preview?: boolean;
  expanded: boolean;
  controls: string;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(
        'rounded-sm text-sm font-medium text-accent-11 outline-none focus-visible:ring-1 focus-visible:ring-gray-8',
        className,
      )}
    >
      {preview
        ? expanded
          ? t('Hide preview')
          : t('Show preview')
        : expanded
        ? t('Show less')
        : t('Show more')}
    </button>
  );
}

function useOverflow(active: boolean) {
  const [overflowing, setOverflowing] = useState(false);
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (!node || !active) return;
      const measure = () =>
        setOverflowing(node.scrollHeight > node.clientHeight);
      measure();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return () => observer.disconnect();
    },
    [active],
  );
  return { overflowing, ref };
}

function collapseBlankLines(value: string): string {
  return value.replace(/\n[^\S\n]*(\n[^\S\n]*)+/g, '\n');
}

function looksLikeHtml(value: string): boolean {
  const trimmed = value.trimStart();
  return trimmed.startsWith('<') && /<\/?[a-z!][\s\S]*>/i.test(trimmed);
}

function formatValue(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value) && value.every(isScalar)) {
    return value.map(String).join(', ');
  }
  return JSON.stringify(value);
}

function isScalar(value: unknown): boolean {
  return (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

type KeyValueWellProps = {
  entries: Array<[string, unknown]>;
  className?: string;
};

type TextWellProps = {
  text: string;
  className?: string;
};
