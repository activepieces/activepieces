import { t } from 'i18next';
import { forwardRef, KeyboardEvent } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const ROW_CLASS =
  'group flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 text-start text-sm text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8';

const SELECTED_CLASS = 'border-accent-5 bg-accent-2 hover:bg-accent-2';

function ChoiceIndicator({ kind, selected }: ChoiceIndicatorProps) {
  if (kind === 'check') {
    return (
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 16 16"
        className="shrink-0"
      >
        {selected ? (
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
        )}
      </svg>
    );
  }
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 16 16"
      className="shrink-0"
    >
      <circle
        cx="8"
        cy="8"
        r="7"
        fill="none"
        strokeWidth="1.5"
        className={selected ? 'stroke-accent-9' : 'stroke-gray-8'}
      />
      {selected && <circle cx="8" cy="8" r="3.5" className="fill-accent-9" />}
    </svg>
  );
}

function ChoiceDashedCircle() {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 16 16"
      className="shrink-0"
    >
      <circle
        cx="8"
        cy="8"
        r="7"
        fill="none"
        strokeWidth="1.5"
        strokeDasharray="2.5 2.5"
        className="stroke-gray-8"
      />
    </svg>
  );
}

const ChoiceRow = forwardRef<HTMLDivElement, ChoiceRowProps>(function ChoiceRow(
  {
    kind,
    selected,
    label,
    description,
    tabIndex,
    onSelect,
    onKeyDown,
    onFocus,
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
      onFocus={onFocus}
      className={cn(ROW_CLASS, selected && SELECTED_CLASS)}
    >
      <ChoiceIndicator kind={kind} selected={selected} />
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
});

const ChoiceCustomRow = forwardRef<HTMLDivElement, ChoiceCustomRowProps>(
  function ChoiceCustomRow(
    {
      open,
      value,
      tabIndex,
      onOpen,
      onChange,
      onKeyDown,
      onFieldKeyDown,
      fieldRef,
      onFocus,
    },
    ref,
  ) {
    if (open) {
      return (
        <div
          ref={ref}
          role="radio"
          aria-checked
          tabIndex={-1}
          className={cn(ROW_CLASS, SELECTED_CLASS, 'cursor-text')}
        >
          <ChoiceIndicator kind="radio" selected />
          <Input
            ref={fieldRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onFieldKeyDown}
            placeholder={t('Something else…')}
            aria-label={t('Something else…')}
            className="h-5 flex-1 border-0 bg-transparent p-0 text-sm text-gray-12 shadow-none placeholder:text-gray-9 focus-visible:border-0 focus-visible:ring-0 dark:bg-transparent"
          />
        </div>
      );
    }
    return (
      <div
        ref={ref}
        role="radio"
        aria-checked={false}
        tabIndex={tabIndex}
        onClick={onOpen}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
        className={cn(ROW_CLASS, 'text-gray-9')}
      >
        <ChoiceDashedCircle />
        <span>{t('Something else…')}</span>
      </div>
    );
  },
);

type ChoiceIndicatorProps = {
  kind: ChoiceKind;
  selected: boolean;
};

type ChoiceCustomRowProps = {
  open: boolean;
  value: string;
  tabIndex?: number;
  onOpen: () => void;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  onFieldKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  fieldRef: (el: HTMLInputElement | null) => void;
  onFocus?: () => void;
};

export { ChoiceCustomRow, ChoiceRow };

export type ChoiceKind = 'radio' | 'check';

export type ChoiceRowProps = {
  kind: ChoiceKind;
  selected: boolean;
  label: string;
  description?: string;
  tabIndex?: number;
  onSelect: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  onFocus?: () => void;
};
