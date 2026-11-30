import { t } from 'i18next';
import { forwardRef, KeyboardEvent, ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const ROW_CLASS =
  'group flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-transparent px-3 py-2.5 text-start text-sm text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0';

const WRAPPER_CLASS =
  'flex min-h-11 items-center gap-3 rounded-lg border border-transparent pe-3 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3';

const INNER_ROW_CLASS =
  'flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch rounded-lg py-2.5 ps-3 text-start text-sm text-gray-12 outline-none focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0';

const SELECTED_CLASS = 'border-accent-5 bg-accent-2 hover:bg-accent-2';

function ChoiceIndicator({ kind, selected, disabled }: ChoiceIndicatorProps) {
  if (disabled) {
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
          strokeWidth="1.5"
          className="fill-gray-3 stroke-gray-7"
        />
      </svg>
    );
  }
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
    leading,
    tabIndex,
    disabled,
    ariaLabel,
    trailing,
    onSelect,
    onKeyDown,
  },
  ref,
) {
  const row = (
    <div
      ref={ref}
      role={kind === 'check' ? 'checkbox' : 'radio'}
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      aria-label={ariaLabel}
      tabIndex={disabled ? undefined : tabIndex}
      onClick={disabled ? undefined : onSelect}
      onKeyDown={onKeyDown}
      onBlur={(e) => delete e.currentTarget.dataset.quiet}
      className={cn(
        trailing ? INNER_ROW_CLASS : cn(ROW_CLASS, selected && SELECTED_CLASS),
        disabled && 'cursor-default hover:bg-transparent',
      )}
    >
      <ChoiceIndicator kind={kind} selected={selected} disabled={disabled} />
      {leading}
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
  if (!trailing) return row;
  return (
    <div
      className={cn(
        WRAPPER_CLASS,
        selected && SELECTED_CLASS,
        disabled && 'hover:bg-transparent',
      )}
    >
      {row}
      <div className="shrink-0">{trailing}</div>
    </div>
  );
});

function ChoiceCustomRow({
  open,
  value,
  tabIndex,
  onOpen,
  onChange,
  onKeyDown,
  onFieldKeyDown,
  itemRef,
}: ChoiceCustomRowProps) {
  if (open) {
    return (
      <div
        className={cn(
          ROW_CLASS,
          SELECTED_CLASS,
          'cursor-text focus-within:ring-1 focus-within:ring-gray-8',
        )}
      >
        <ChoiceIndicator kind="radio" selected />
        <Input
          ref={itemRef}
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
      ref={itemRef}
      role="radio"
      aria-checked={false}
      tabIndex={tabIndex}
      onClick={onOpen}
      onKeyDown={onKeyDown}
      className={cn(ROW_CLASS, 'text-gray-9')}
    >
      <ChoiceDashedCircle />
      <span>{t('Something else…')}</span>
    </div>
  );
}

type ChoiceIndicatorProps = {
  kind: ChoiceKind;
  selected: boolean;
  disabled?: boolean;
};

type ChoiceCustomRowProps = {
  open: boolean;
  value: string;
  tabIndex?: number;
  onOpen: () => void;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  onFieldKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  itemRef: (el: HTMLElement | null) => void;
};

export { ChoiceCustomRow, ChoiceRow };

export type ChoiceKind = 'radio' | 'check';

export type ChoiceRowProps = {
  kind: ChoiceKind;
  selected: boolean;
  label: string;
  description?: string;
  leading?: ReactNode;
  tabIndex?: number;
  disabled?: boolean;
  ariaLabel?: string;
  trailing?: ReactNode;
  onSelect?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
};
