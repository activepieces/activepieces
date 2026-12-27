import { t } from 'i18next';
import { ChevronDown, Clock } from 'lucide-react';
import { KeyboardEvent, useCallback, useId, useRef, useState } from 'react';

import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { InputHint } from './input-hint';

export function TimeQuestionInput({
  value,
  fieldId,
  labelId,
  onChange,
}: {
  value: string;
  fieldId: string;
  labelId: string;
  onChange: (next: { display: string; value: unknown }) => void;
}) {
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [draft, setDraft] = useState<string>();
  const [checked, setChecked] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollTo = useCallback((el: HTMLElement | null) => {
    const list = el?.parentElement;
    if (!el || !list) return;
    requestAnimationFrame(() => {
      list.scrollTop = el.offsetTop - (list.clientHeight - el.clientHeight) / 2;
    });
  }, []);
  const text = draft ?? (value ? formatTime(value) : '');
  const invalid =
    checked &&
    draft !== undefined &&
    draft.trim() !== '' &&
    !formatUtils.parseTime(draft);
  const listId = `${fieldId}-times`;
  const selectedIndex = TIME_SLOTS.indexOf(value);

  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) setActive(null);
  }

  function choose(slot: string) {
    setDraft(undefined);
    changeOpen(false);
    onChange({ display: timeAnswer(slot), value: slot });
    inputRef.current?.focus();
  }

  function type(next: string) {
    setDraft(next);
    setChecked(false);
    setActive(null);
    const parsed = formatUtils.parseTime(next) ?? '';
    onChange({ display: timeAnswer(parsed), value: parsed });
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const from = active ?? selectedIndex;
      setOpen(true);
      setActive(
        from < 0 ? 0 : (from + delta + TIME_SLOTS.length) % TIME_SLOTS.length,
      );
    } else if (e.key === 'Enter' && open && active !== null) {
      e.preventDefault();
      choose(TIME_SLOTS[active]);
    } else if (e.key === 'Enter') {
      setChecked(true);
    } else if (e.key === 'Escape' && open) {
      chatDom.claimEscape(e.nativeEvent);
      changeOpen(false);
    }
  }

  return (
    <div className="flex w-full flex-col gap-1.5 @chat-md/chat:w-60 @chat-md/chat:shrink-0">
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverAnchor asChild>
          <div
            ref={anchorRef}
            onClick={() => {
              changeOpen(true);
              inputRef.current?.focus();
            }}
            className={cn(
              'flex h-[52px] w-full cursor-text items-center gap-2.5 rounded-[10px] border px-3.5 transition-colors duration-(--dur-micro) ease-[ease] focus-within:ring-1 focus-within:ring-gray-8 has-[[data-quiet]]:ring-0 @chat-md/chat:h-10 @chat-md/chat:gap-2 @chat-md/chat:px-3',
              value ? 'border-accent-5 bg-accent-2' : 'border-gray-6',
              invalid && 'border-danger-9',
            )}
          >
            <Clock
              aria-hidden
              className="size-[18px] shrink-0 text-accent-11 @chat-md/chat:size-4"
            />
            <Input
              ref={inputRef}
              id={fieldId}
              role="combobox"
              aria-labelledby={labelId}
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              aria-activedescendant={
                open && active !== null ? `${listId}-${active}` : undefined
              }
              aria-invalid={invalid}
              aria-describedby={invalid ? hintId : undefined}
              autoComplete="off"
              value={text}
              placeholder={formatTime(DEFAULT_TIME)}
              onChange={(e) => type(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={() => {
                if (draft !== undefined && formatUtils.parseTime(draft))
                  setDraft(undefined);
                else setChecked(true);
              }}
              className="h-7 flex-1 border-0 bg-transparent p-0 text-[22px] leading-7 font-semibold tracking-[-0.01em] text-gray-12 shadow-none placeholder:text-gray-9 focus-visible:border-0 focus-visible:ring-0 md:text-[22px] dark:bg-transparent @chat-md/chat:text-base!"
            />
            <ChevronDown aria-hidden className="size-4 shrink-0 text-gray-10" />
          </div>
        </PopoverAnchor>
        <PopoverContent
          id={listId}
          role="listbox"
          aria-labelledby={labelId}
          side="bottom"
          align="start"
          sideOffset={8}
          collisionPadding={8}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => chatDom.claimEscape(e)}
          onInteractOutside={(e) => {
            if (
              e.target instanceof Node &&
              anchorRef.current?.contains(e.target)
            )
              e.preventDefault();
          }}
          className="max-h-[min(15rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) overflow-y-auto rounded-lg p-1"
        >
          {TIME_SLOTS.map((slot, index) => {
            const selected = slot === value;
            const isActive = index === active;
            return (
              <div
                key={slot}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={selected}
                ref={
                  isActive || (selected && active === null)
                    ? scrollTo
                    : undefined
                }
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(slot)}
                className={cn(
                  'flex h-9 cursor-pointer items-center rounded-md px-2.5 text-sm text-gray-12 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3',
                  selected &&
                    'bg-accent-2 font-medium text-accent-11 hover:bg-accent-2',
                  isActive && 'ring-1 ring-gray-8',
                )}
              >
                {formatTime(slot)}
              </div>
            );
          })}
        </PopoverContent>
      </Popover>
      {invalid && (
        <InputHint id={hintId}>
          {t('Use a time like {example}', { example: formatTime('09:30') })}
        </InputHint>
      )}
    </div>
  );
}

export function timeZoneMeta(): string {
  const zone = timeZone();
  const city = zone.split('/').pop()?.replace(/_/g, ' ') ?? zone;
  return t('Your time zone · {city}', { city });
}

export function timeAnswer(value: string): string {
  return value ? `${formatTime(value)} (${timeZone()})` : '';
}

const TIME_SLOTS = Array.from({ length: 48 }, (_, i) => {
  const hours = String(Math.floor(i / 2)).padStart(2, '0');
  return `${hours}:${i % 2 === 0 ? '00' : '30'}`;
});

function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function formatTime(value: string): string {
  const [hours, minutes] = value.split(':').map(Number);
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(2000, 0, 1, hours, minutes));
}

export const DEFAULT_TIME = '09:00';
