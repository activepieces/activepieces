import { format } from 'date-fns';
import { useEffect, useRef } from 'react';
import { HexColorPicker } from 'react-colorful';
import { DateRange } from 'react-day-picker';

import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { chatDom } from '@/features/chat/lib/chat-dom';
import {
  MultiQuestion,
  RichOption,
} from '@/features/chat/lib/chat-store-types';
import { cn } from '@/lib/utils';

import { ChoiceRow } from '../chat-ui/choice-row';

import { ChoiceLead } from './question-icon';

function MultiChoiceInput({
  options,
  value,
  labelId,
  describedBy,
  onChange,
  onSubmit,
}: {
  options: RichOption[];
  value: string[];
  labelId: string;
  describedBy?: string;
  onChange: (next: string[]) => void;
  onSubmit: () => void;
}) {
  const initialFocusDone = useRef(false);

  function registerFirst(el: HTMLDivElement | null) {
    if (el && !initialFocusDone.current) {
      initialFocusDone.current = true;
      if (!chatDom.composerFocused()) {
        el.dataset.quiet = '';
        el.focus({ preventScroll: true });
      }
    }
  }

  function toggle(label: string) {
    onChange(
      value.includes(label)
        ? value.filter((l) => l !== label)
        : [...value, label],
    );
  }
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      className="flex flex-col gap-1"
    >
      {options.map((option, index) => (
        <ChoiceRow
          key={option.label}
          ref={index === 0 ? registerFirst : undefined}
          kind="check"
          selected={value.includes(option.label)}
          label={option.label}
          description={option.description}
          leading={
            option.piece || option.icon ? (
              <ChoiceLead piece={option.piece} icon={option.icon} />
            ) : undefined
          }
          tabIndex={0}
          onSelect={() => toggle(option.label)}
          onKeyDown={(e) => {
            delete e.currentTarget.dataset.quiet;
            if (e.key === ' ') {
              e.preventDefault();
              toggle(option.label);
            } else if (e.key === 'Enter') {
              e.preventDefault();
              onSubmit();
            }
          }}
        />
      ))}
    </div>
  );
}

function SliderInput({
  min,
  max,
  step,
  unit,
  value,
  onChange,
}: {
  min: number;
  max: number;
  step?: number;
  unit?: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="px-1">
      <div className="mb-4 flex items-baseline justify-between">
        <span className="text-2xl font-semibold tabular-nums text-gray-12">
          {value}
          {unit ? (
            <span className="ms-1 text-base text-gray-11">{unit}</span>
          ) : null}
        </span>
        <span className="text-xs tabular-nums text-gray-11">
          {min}
          {' – '}
          {max}
        </span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step ?? 1}
        value={[value]}
        onValueChange={(v) => onChange(v[0])}
      />
    </div>
  );
}

function ColorInput({
  value,
  presets,
  onChange,
}: {
  value: string;
  presets?: string[];
  onChange: (next: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {presets && presets.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {presets.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={hex}
              onClick={() => onChange(hex)}
              className={cn(
                'size-8 rounded-full border border-gray-6/60 transition-transform duration-(--dur-micro) ease-[ease] hover:scale-110',
                value.toLowerCase() === hex.toLowerCase() &&
                  'ring-2 ring-accent-9 ring-offset-2 ring-offset-gray-1',
              )}
              style={{ backgroundColor: hex }}
            />
          ))}
        </div>
      )}
      <div className="flex items-center gap-3">
        <HexColorPicker
          color={value}
          onChange={onChange}
          style={{ width: '100%', height: 140 }}
        />
      </div>
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="size-7 shrink-0 rounded-md border border-gray-6/60"
          style={{ backgroundColor: value }}
        />
        <Input
          value={value}
          maxLength={7}
          onChange={(e) => onChange(e.target.value)}
          size="sm"
          className="w-28 font-mono text-sm uppercase"
        />
      </div>
    </div>
  );
}

export function RichQuestionInput({
  question,
  fieldId,
  labelId,
  describedBy,
  displayValue,
  value,
  onChange,
  onSubmit,
}: {
  question: MultiQuestion;
  fieldId: string;
  labelId: string;
  describedBy?: string;
  displayValue: string;
  value: unknown;
  onChange: (next: { display: string; value: unknown }) => void;
  onSubmit: () => void;
}) {
  useEffect(() => {
    if (value !== undefined) return;
    if (question.type === 'slider') {
      const initial =
        question.defaultValue ?? Math.round((question.min + question.max) / 2);
      onChange({
        display: formatSliderDisplay(initial, question.unit),
        value: initial,
      });
    }
    if (question.type === 'color') {
      const initial = question.presets?.[0] ?? '#8142E3';
      onChange({ display: initial, value: initial });
    }
  }, [question, value, onChange]);

  return renderControl({
    question,
    fieldId,
    labelId,
    describedBy,
    displayValue,
    value,
    onChange,
    onSubmit,
  });
}

function formatSliderDisplay(value: number, unit?: string): string {
  return unit ? `${value} ${unit}` : `${value}`;
}

function renderControl({
  question,
  fieldId,
  labelId,
  describedBy,
  displayValue,
  value,
  onChange,
  onSubmit,
}: {
  question: MultiQuestion;
  fieldId: string;
  labelId: string;
  describedBy?: string;
  displayValue: string;
  value: unknown;
  onChange: (next: { display: string; value: unknown }) => void;
  onSubmit: () => void;
}) {
  switch (question.type) {
    case 'multi_choice': {
      const selected = Array.isArray(value)
        ? value.filter((v): v is string => typeof v === 'string')
        : [];
      return (
        <MultiChoiceInput
          options={question.options}
          value={selected}
          labelId={labelId}
          describedBy={describedBy}
          onSubmit={onSubmit}
          onChange={(next) =>
            onChange({ display: next.join(', '), value: next })
          }
        />
      );
    }
    case 'date': {
      const selected = value instanceof Date ? value : undefined;
      return (
        <div className="flex justify-center">
          <Calendar
            mode="single"
            selected={selected}
            onSelect={(date) =>
              onChange({
                display: date ? format(date, 'MMM d, yyyy') : '',
                value: date,
              })
            }
          />
        </div>
      );
    }
    case 'date_range': {
      const range = isDateRange(value) ? value : undefined;
      return (
        <div className="flex justify-center">
          <Calendar
            mode="range"
            selected={range}
            onSelect={(next) =>
              onChange({
                display: formatRange(next),
                value: next,
              })
            }
          />
        </div>
      );
    }
    case 'time': {
      const current = typeof value === 'string' ? value : '';
      return (
        <Input
          id={fieldId}
          aria-labelledby={labelId}
          type="time"
          value={current}
          onChange={(e) =>
            onChange({ display: e.target.value, value: e.target.value })
          }
          className="w-40"
        />
      );
    }
    case 'slider': {
      const current =
        typeof value === 'number'
          ? value
          : question.defaultValue ??
            Math.round((question.min + question.max) / 2);
      return (
        <SliderInput
          min={question.min}
          max={question.max}
          step={question.step}
          unit={question.unit}
          value={current}
          onChange={(next) =>
            onChange({
              display: formatSliderDisplay(next, question.unit),
              value: next,
            })
          }
        />
      );
    }
    case 'color': {
      const current =
        typeof value === 'string' && value ? value : displayValue || '#8142E3';
      return (
        <ColorInput
          value={current}
          presets={question.presets}
          onChange={(next) => onChange({ display: next, value: next })}
        />
      );
    }
    default:
      return null;
  }
}

function isDateRange(value: unknown): value is DateRange {
  return !!value && typeof value === 'object' && 'from' in value;
}

function formatRange(range: DateRange | undefined): string {
  if (!range?.from) return '';
  if (!range.to) return format(range.from, 'MMM d, yyyy');
  return `${format(range.from, 'MMM d')} – ${format(range.to, 'MMM d, yyyy')}`;
}
