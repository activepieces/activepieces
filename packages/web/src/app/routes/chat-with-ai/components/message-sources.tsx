import { t } from 'i18next';
import { FileText } from 'lucide-react';
import { useId, useState } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Source } from '@/components/prompt-kit/source';

import { SourceItem } from '../lib/message-blocks';

export function MessageSources({ sources }: { sources: SourceItem[] }) {
  const labelId = useId();
  const [showAll, setShowAll] = useState(false);
  const visible = sources.filter((source) => source.href || source.title);
  if (visible.length === 0) return null;
  const shown = showAll ? visible : visible.slice(0, MAX_VISIBLE);
  const hiddenCount = visible.length - shown.length;

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className="flex flex-wrap items-center gap-2 pt-2 pb-1"
    >
      <span
        id={labelId}
        className="inline-flex h-7 items-center text-xs font-medium text-gray-11"
      >
        {t('Sources')}
      </span>
      {shown.map((source) =>
        source.href ? (
          <Source
            key={source.key}
            href={source.href}
            title={source.title}
            className={CHIP_CLASS}
          />
        ) : (
          <span key={source.key} className={CHIP_CLASS}>
            <FileText className="size-3.5 shrink-0 text-gray-11" />
            <TextWithTooltip tooltipMessage={source.title ?? ''}>
              <span className="max-w-48 text-gray-12">{source.title}</span>
            </TextWithTooltip>
          </span>
        ),
      )}
      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="h-7 rounded-full border border-gray-6 bg-panel px-2.5 text-xs text-gray-11 outline-none transition-colors hover:bg-gray-3 hover:text-gray-12 focus-visible:ring-2 focus-visible:ring-gray-8"
        >
          {t('+{count} more', { count: hiddenCount })}
        </button>
      )}
    </div>
  );
}

const MAX_VISIBLE = 3;

const CHIP_CLASS =
  'inline-flex h-7 items-center gap-1.5 rounded-full border border-gray-6 bg-panel px-2.5 py-0 text-xs text-gray-12 hover:bg-gray-3';
