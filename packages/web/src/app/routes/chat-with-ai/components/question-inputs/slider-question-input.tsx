import { t } from 'i18next';
import { Minus, Plus } from 'lucide-react';
import { CSSProperties } from 'react';

import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';

export function SliderQuestionInput({
  min,
  max,
  step = 1,
  unit,
  value,
  labelId,
  onChange,
}: {
  min: number;
  max: number;
  step?: number;
  unit?: string;
  value: number;
  labelId: string;
  onChange: (next: number) => void;
}) {
  const steps = Math.round((max - min) / step);
  const decimals = Math.max(decimalsOf(step), decimalsOf(min));
  const digits =
    Math.max(String(Math.trunc(min)).length, String(Math.trunc(max)).length) +
    (decimals > 0 ? decimals + 1 : 0);
  const nudge = (delta: number) => {
    const position = (value - min) / step;
    const index =
      delta > 0
        ? Math.floor(position + 1e-9) + 1
        : Math.ceil(position - 1e-9) - 1;
    onChange(
      Math.min(
        max,
        Math.max(min, Number((min + index * step).toFixed(decimals))),
      ),
    );
  };

  return (
    <div className="flex flex-col gap-3 @chat-md/chat:flex-row @chat-md/chat:items-center @chat-md/chat:gap-6">
      <div className="flex items-end justify-between gap-4">
        <div className="text-[32px] leading-9 font-semibold tracking-[-0.02em] tabular-nums text-gray-12">
          <span
            className="inline-block @chat-md/chat:min-w-(--digits) @chat-md/chat:text-end"
            style={{ '--digits': `${digits}ch` } as CSSProperties}
          >
            {value}
          </span>
          {unit && (
            <span
              className={cn(
                'text-[15px] font-normal tracking-normal text-gray-11',
                unit !== '%' && 'ms-1.5',
              )}
            >
              {unit}
            </span>
          )}
        </div>
        <div className="flex shrink-0 overflow-hidden rounded-lg border border-gray-6">
          {[
            { label: t('Decrease'), Icon: Minus, delta: -1, off: value <= min },
            { label: t('Increase'), Icon: Plus, delta: 1, off: value >= max },
          ].map(({ label, Icon, delta, off }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              tabIndex={-1}
              disabled={off}
              onClick={() => nudge(delta)}
              className="flex h-7 w-8 items-center justify-center text-gray-11 outline-none transition-colors duration-(--dur-micro) ease-[ease] first:border-e first:border-gray-6 hover:bg-gray-3 disabled:text-gray-8 disabled:hover:bg-transparent"
            >
              <Icon aria-hidden className="size-3.5" />
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 pt-1">
        <Slider
          aria-labelledby={labelId}
          aria-valuetext={unit ? `${value} ${unit}` : `${value}`}
          min={min}
          max={max}
          step={step}
          value={[value]}
          onValueChange={(next) => onChange(next[0])}
          className="h-5 [&_[data-slot=slider-range]]:rounded-[3px] [&_[data-slot=slider-thumb]]:size-[18px] [&_[data-slot=slider-thumb]]:border-2 [&_[data-slot=slider-thumb]]:bg-panel [&_[data-slot=slider-track]]:h-1.5 [&_[data-slot=slider-track]]:rounded-[3px] [&_[data-slot=slider-track]]:bg-gray-5"
        />
        {steps <= 10 && (
          <div aria-hidden className="flex justify-between px-[9px]">
            {Array.from({ length: steps + 1 }, (_, i) => (
              <span
                key={i}
                className="h-1 w-px bg-gray-7 first:h-1.5 first:bg-gray-8 last:h-1.5 last:bg-gray-8"
              />
            ))}
          </div>
        )}
        <div className="flex justify-between text-xs tabular-nums text-gray-11">
          <span>{min}</span>
          <span>{max}</span>
        </div>
      </div>
    </div>
  );
}

function decimalsOf(n: number): number {
  return String(n).split('.')[1]?.length ?? 0;
}
