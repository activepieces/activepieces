import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { forwardRef, KeyboardEvent, ReactNode } from 'react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const ROW_CLASS =
  'group flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-transparent px-3 py-2.75 text-start text-sm text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-1 focus-visible:ring-gray-8 data-quiet:focus-visible:ring-0';

const TILE_CLASS =
  '@chat-sm/chat:h-14 @chat-sm/chat:items-center @chat-sm/chat:px-3.5 @chat-sm/chat:py-0';

const SELECTED_CLASS = 'border-accent-5 bg-accent-2 hover:bg-accent-2';

const HIDE_IN_TILE = '@chat-sm/chat:hidden';

export const ChoiceRow = forwardRef<HTMLDivElement, ChoiceRowProps>(
  function ChoiceRow(
    {
      kind,
      selected,
      label,
      description,
      leading,
      trailing,
      disabled,
      singleLine,
      className,
      tile = false,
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
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? undefined : tabIndex}
        onClick={disabled ? undefined : onSelect}
        onKeyDown={onKeyDown}
        className={cn(
          ROW_CLASS,
          tile && TILE_CLASS,
          selected ? SELECTED_CLASS : tile && '@chat-sm/chat:border-gray-6',
          disabled && 'cursor-default hover:bg-transparent',
          className,
        )}
      >
        <Lead tile={tile}>
          <ChoiceIndicator
            kind={kind}
            selected={selected}
            disabled={disabled}
            className={cn(tile && HIDE_IN_TILE)}
          />
          {leading}
        </Lead>
        <ChoiceText
          label={label}
          description={description}
          singleLine={singleLine}
        />
        {trailing}
      </div>
    );
  },
);

export function ChoiceText({
  label,
  description,
  singleLine,
}: ChoiceTextProps) {
  const fit = singleLine ? 'truncate' : 'line-clamp-2';
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <TextWithTooltip tooltipMessage={label}>
        <div className={fit}>{label}</div>
      </TextWithTooltip>
      {description && (
        <TextWithTooltip tooltipMessage={description}>
          <div className={cn(fit, 'text-[13px] leading-5 text-gray-11')}>
            {description}
          </div>
        </TextWithTooltip>
      )}
    </div>
  );
}

export function ChoiceCustomRow({
  open,
  value,
  tabIndex,
  leadingSlot,
  tile = false,
  onOpen,
  onChange,
  onKeyDown,
  onFieldKeyDown,
  itemRef,
}: ChoiceCustomRowProps) {
  const slot = leadingSlot && (
    <span aria-hidden className={cn('size-4 shrink-0', tile && HIDE_IN_TILE)} />
  );
  if (open) {
    return (
      <div
        className={cn(
          ROW_CLASS,
          tile && TILE_CLASS,
          SELECTED_CLASS,
          'cursor-text focus-within:border-accent-7',
        )}
      >
        <Lead tile={tile}>
          <ChoiceIndicator
            kind="radio"
            selected
            className={cn(tile && HIDE_IN_TILE)}
          />
          {tile && <PlusMark className="hidden @chat-sm/chat:flex" />}
          {slot}
        </Lead>
        <Input
          ref={itemRef}
          autoFocus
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
      className={cn(
        ROW_CLASS,
        tile &&
          cn(
            TILE_CLASS,
            '@chat-sm/chat:border-dashed @chat-sm/chat:border-gray-7',
          ),
      )}
    >
      <Lead tile={tile}>
        <PlusMark />
        {slot}
      </Lead>
      <span>{t('Something else…')}</span>
    </div>
  );
}

function Lead({ tile, children }: { tile: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'flex h-5 shrink-0 items-center gap-3',
        tile && '@chat-sm/chat:h-auto',
      )}
    >
      {children}
    </span>
  );
}

function PlusMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('flex size-4 shrink-0 @chat-sm/chat:size-5.5', className)}
    >
      <Plus className="m-auto size-4 text-gray-11" />
    </span>
  );
}

function ChoiceIndicator({
  kind,
  selected,
  disabled,
  className,
}: ChoiceIndicatorProps) {
  return (
    <svg
      aria-hidden
      width="16"
      height="16"
      viewBox="0 0 16 16"
      className={cn('shrink-0', className)}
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
            strokeWidth="1.5"
            className={
              disabled
                ? 'fill-gray-3 stroke-gray-7'
                : selected
                ? 'fill-none stroke-accent-9'
                : 'fill-none stroke-gray-8'
            }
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
  disabled?: boolean;
  className?: string;
};

type ChoiceCustomRowProps = {
  open: boolean;
  value: string;
  tabIndex?: number;
  leadingSlot: boolean;
  tile?: boolean;
  onOpen: () => void;
  onChange: (value: string) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  onFieldKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  itemRef: (el: HTMLElement | null) => void;
};

export type ChoiceKind = 'radio' | 'check';

type ChoiceTextProps = {
  label: string;
  description?: string;
  singleLine?: boolean;
};

type ChoiceRowProps = ChoiceTextProps & {
  kind: ChoiceKind;
  selected: boolean;
  leading?: ReactNode;
  trailing?: ReactNode;
  disabled?: boolean;
  className?: string;
  tile?: boolean;
  tabIndex?: number;
  onSelect: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
};
