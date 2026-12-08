import { t } from 'i18next';
import { Pipette } from 'lucide-react';
import { KeyboardEvent, useId, useRef, useState } from 'react';
import { HexColorPicker } from 'react-colorful';

import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { chatDom } from '@/features/chat/lib/chat-dom';
import { cn } from '@/lib/utils';

import { parseHex } from '../../lib/parse-hex';

import { InputHint } from './input-hint';

export const DEFAULT_COLOR = '#8142E3';

export function ColorQuestionInput({
  value,
  presets,
  labelId,
  onChange,
}: {
  value: string;
  presets?: string[];
  labelId: string;
  onChange: (next: { display: string; value: unknown }) => void;
}) {
  const hintId = useId();
  const swatches = colorSwatches(presets);
  const picked = swatches.find((s) => s.toLowerCase() === value.toLowerCase());
  const customPicked = value !== '' && !picked;
  const [custom, setCustom] = useState(customPicked ? value : undefined);
  const [draft, setDraft] = useState<string>();
  const [open, setOpen] = useState(false);
  const before = useRef(value);
  const shown = customPicked ? value : custom;
  const invalid = draft !== undefined && !parseHex(draft);
  const tabStop = picked ?? swatches[0];

  function send(next: string) {
    onChange({ display: next, value: next });
  }

  function pickCustom(next: string) {
    setCustom(next);
    send(next);
  }

  function type(next: string) {
    setDraft(next);
    const parsed = parseHex(next);
    if (parsed) pickCustom(parsed);
    else send('');
  }

  function changeOpen(next: boolean) {
    setOpen(next);
    if (next) {
      before.current = value;
      if (custom && !customPicked) send(custom);
      return;
    }
    if (invalid) send(before.current);
    setDraft(undefined);
  }

  function handleSwatchKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      e.key
    ];
    if (!delta) return;
    e.preventDefault();
    const index = swatches.indexOf(e.currentTarget.value);
    const next = swatches[(index + delta + swatches.length) % swatches.length];
    send(next);
    e.currentTarget.parentElement
      ?.querySelector<HTMLElement>(`[value="${next}"]`)
      ?.focus();
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-2 @chat-md/chat:shrink-0 @chat-md/chat:flex-nowrap">
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="flex h-8 items-center gap-1.5"
      >
        {swatches.map((swatch) => {
          const selected = swatch === picked;
          return (
            <button
              key={swatch}
              type="button"
              role="radio"
              value={swatch}
              aria-checked={selected}
              aria-label={swatchName(swatch)}
              tabIndex={swatch === tabStop ? 0 : -1}
              onClick={() => send(swatch)}
              onKeyDown={handleSwatchKeyDown}
              className={cn(
                'flex shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-gray-8 focus-visible:ring-offset-1 focus-visible:ring-offset-panel data-quiet:focus-visible:ring-0',
                selected ? 'size-7 border-2' : 'size-[22px]',
              )}
              style={selected ? { borderColor: ringColor(swatch) } : undefined}
            >
              <span
                aria-hidden
                className={cn(
                  'rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]',
                  selected ? 'size-[18px]' : 'size-[22px]',
                )}
                style={{ backgroundColor: swatch }}
              />
            </button>
          );
        })}
      </div>
      <Popover open={open} onOpenChange={changeOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-pressed={customPicked}
            aria-label={shown ? `${t('Custom')} ${shown}` : undefined}
            className={cn(
              'flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-gray-6 pe-3 ps-2.5 text-[13px] leading-4 font-medium text-gray-12 outline-none transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 focus-visible:ring-2 focus-visible:ring-gray-8 focus-visible:ring-offset-1 focus-visible:ring-offset-panel',
              shown && 'ps-[7px] font-mono font-normal uppercase',
              customPicked && 'border-2 pe-[11px] ps-1.5',
            )}
            style={customPicked ? { borderColor: ringColor(value) } : undefined}
          >
            {shown ? (
              <>
                <span
                  aria-hidden
                  className="size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]"
                  style={{ backgroundColor: shown }}
                />
                {shown}
              </>
            ) : (
              <>
                <Pipette aria-hidden className="size-3.5 text-gray-11" />
                {t('Custom')}
              </>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="bottom"
          align="end"
          sideOffset={8}
          collisionPadding={8}
          onEscapeKeyDown={(e) => {
            chatDom.claimEscape(e);
            changeOpen(false);
          }}
          className="flex w-60 flex-col gap-3 p-3"
        >
          <HexColorPicker
            className="h-40! w-full!"
            color={shown || value || DEFAULT_COLOR}
            onChange={(next) => {
              setDraft(undefined);
              pickCustom(next);
            }}
          />
          <div className="flex flex-col gap-1.5">
            <div
              className={cn(
                'flex h-9 items-center gap-2 rounded-lg border px-2.5 focus-within:ring-1 focus-within:ring-gray-8',
                invalid ? 'border-danger-9' : 'border-gray-6',
              )}
            >
              <span
                aria-hidden
                className="size-4 shrink-0 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]"
                style={{ backgroundColor: shown || value }}
              />
              <Input
                value={draft ?? shown ?? value}
                maxLength={7}
                aria-label={t('Hex colour')}
                aria-invalid={invalid}
                aria-describedby={invalid ? hintId : undefined}
                autoComplete="off"
                spellCheck={false}
                onChange={(e) => type(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  changeOpen(false);
                }}
                className="h-5 flex-1 border-0 bg-transparent p-0 font-mono text-[13px] leading-4 text-gray-12 uppercase shadow-none focus-visible:border-0 focus-visible:ring-0 md:text-[13px] dark:bg-transparent"
              />
            </div>
            {invalid && (
              <InputHint id={hintId}>
                {t('Use a hex like {example}', { example: DEFAULT_COLOR })}
              </InputHint>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function colorSwatches(presets?: string[]): string[] {
  const valid = (presets ?? [])
    .map(parseHex)
    .filter((hex): hex is string => hex !== null);
  const unique = [...new Set(valid)].slice(0, MAX_SWATCHES);
  return unique.length > 0 ? unique : BOARD_SWATCHES;
}

const MAX_SWATCHES = 8;
const BOARD_SWATCHES = [
  DEFAULT_COLOR,
  '#16A34A',
  '#F97316',
  '#DC2626',
  '#2563EB',
];

function swatchName(hex: string): string {
  const names: Record<string, string> = {
    [DEFAULT_COLOR]: t('Purple'),
    '#16A34A': t('Green'),
    '#F97316': t('Orange'),
    '#DC2626': t('Red'),
    '#2563EB': t('Blue'),
  };
  return names[hex] ?? hex;
}

/* A ring the colour of a near-white swatch would vanish on the card. */
function ringColor(hex: string): string {
  return isLight(hex) ? 'var(--gray-8)' : hex;
}

function isLight(hex: string): boolean {
  const full = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, (c) => c + c) : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 230;
}
