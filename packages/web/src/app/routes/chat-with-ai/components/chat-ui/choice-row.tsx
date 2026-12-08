import { forwardRef, KeyboardEvent, ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { cn } from '@/lib/utils';

const ROW_CLASS =
  'group flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-transparent px-3 py-2.75 text-start text-sm text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0';

const SELECTED_CLASS = 'border-accent-5 bg-accent-2 hover:bg-accent-2';

export const ChoiceRow = forwardRef<HTMLDivElement, ChoiceRowProps>(
  function ChoiceRow(
    {
      kind,
      selected,
      label,
      description,
      leading,
      tabIndex,
      onSelect,
      onKeyDown,
    },
    ref,
  ) {
    return (
      <div
        ref={ref}
        role={kind === 'check' ? 'checkbox' : 'radio'}
        aria-checked={selected}
        tabIndex={tabIndex}
        onClick={onSelect}
        onKeyDown={onKeyDown}
        className={cn(ROW_CLASS, selected && SELECTED_CLASS)}
      >
        <span className="flex h-5 shrink-0 items-center gap-3">
          <ChoiceIndicator kind={kind} selected={selected} />
          {leading}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <TextWithTooltip tooltipMessage={label}>
            <div className="line-clamp-2">{label}</div>
          </TextWithTooltip>
          {description && (
            <TextWithTooltip tooltipMessage={description}>
              <div className="line-clamp-2 text-[13px] leading-5 text-gray-11">
                {description}
              </div>
            </TextWithTooltip>
          )}
        </div>
      </div>
    );
  },
);

function ChoiceIndicator({ kind, selected }: ChoiceIndicatorProps) {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 16 16"
      className="shrink-0"
    >
      {kind === 'check' ? (
        selected ? (
          <>
            <rect
              x="1"
              y="1"
              width="14"
              height="14"
              rx="4"
              className="fill-accent-9"
            />
            <path
              d="M4.5 8.2l2.3 2.3 4.7-5"
              fill="none"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="stroke-on-accent"
            />
          </>
        ) : (
          <rect
            x="1.75"
            y="1.75"
            width="12.5"
            height="12.5"
            rx="3.5"
            fill="none"
            strokeWidth="1.5"
            className="stroke-gray-8"
          />
        )
      ) : (
        <>
          <circle
            cx="8"
            cy="8"
            r="7"
            fill="none"
            strokeWidth="1.5"
            className={selected ? 'stroke-accent-9' : 'stroke-gray-8'}
          />
          {selected && (
            <circle cx="8" cy="8" r="3.5" className="fill-accent-9" />
          )}
        </>
      )}
    </svg>
  );
}

type ChoiceIndicatorProps = {
  kind: ChoiceKind;
  selected: boolean;
};

export type ChoiceKind = 'radio' | 'check';

type ChoiceRowProps = {
  kind: ChoiceKind;
  selected: boolean;
  label: string;
  description?: string;
  leading?: ReactNode;
  tabIndex?: number;
  onSelect: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
};
