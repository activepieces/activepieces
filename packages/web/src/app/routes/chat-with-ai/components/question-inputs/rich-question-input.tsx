import { useEffect } from 'react';

import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

import { colorSwatches, ColorQuestionInput } from './color-question-input';
import { DateQuestionInput, dateQuestionMeta } from './date-question-input';
import { SliderQuestionInput } from './slider-question-input';
import {
  DEFAULT_TIME,
  TimeQuestionInput,
  timeZoneMeta,
} from './time-question-input';

export function RichQuestionInput({
  question,
  fieldId,
  labelId,
  value,
  onChange,
}: {
  question: MultiQuestion;
  fieldId: string;
  labelId: string;
  value: unknown;
  onChange: (next: { display: string; value: unknown }) => void;
}) {
  useEffect(() => {
    if (value !== undefined) return;
    if (question.type === 'slider') {
      const initial = sliderStart(question);
      onChange({
        display: formatSliderDisplay(initial, question.unit),
        value: initial,
      });
    }
    if (question.type === 'time') {
      onChange({ display: DEFAULT_TIME, value: DEFAULT_TIME });
    }
    if (question.type === 'color') {
      const initial = colorSwatches(question.presets)[0];
      onChange({ display: initial, value: initial });
    }
  }, [question, value, onChange]);

  switch (question.type) {
    case 'date':
    case 'date_range':
      return (
        <DateQuestionInput
          mode={question.type === 'date' ? 'single' : 'range'}
          futureOnly={question.futureOnly === true}
          value={value}
          labelId={labelId}
          onChange={onChange}
        />
      );
    case 'time':
      return (
        <TimeQuestionInput
          value={typeof value === 'string' ? value : ''}
          fieldId={fieldId}
          labelId={labelId}
          onChange={onChange}
        />
      );
    case 'slider':
      return (
        <SliderQuestionInput
          min={question.min}
          max={question.max}
          step={question.step}
          unit={question.unit}
          value={typeof value === 'number' ? value : sliderStart(question)}
          labelId={labelId}
          onChange={(next) =>
            onChange({
              display: formatSliderDisplay(next, question.unit),
              value: next,
            })
          }
        />
      );
    case 'color':
      return (
        <ColorQuestionInput
          value={typeof value === 'string' ? value : ''}
          presets={question.presets}
          labelId={labelId}
          onChange={onChange}
        />
      );
    default:
      return null;
  }
}

export function inputMeta(question: MultiQuestion, value: unknown) {
  switch (question.type) {
    case 'date':
      return dateQuestionMeta('single', value);
    case 'date_range':
      return dateQuestionMeta('range', value);
    case 'time':
      return timeZoneMeta();
    default:
      return null;
  }
}

function sliderStart(
  question: Extract<MultiQuestion, { type: 'slider' }>,
): number {
  return question.defaultValue ?? Math.round((question.min + question.max) / 2);
}

function formatSliderDisplay(value: number, unit?: string): string {
  return unit ? `${value} ${unit}` : `${value}`;
}
