// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DateTimeTextInputs } from '@/components/custom/data-grid/data-grid-date-inputs';

describe('DateTimeTextInputs', () => {
  beforeAll(async () => {
    await i18next.init({ lng: 'en', resources: {} });
  });

  beforeEach(() => {
    i18next.language = 'en';
  });

  it('keeps focus on Time when the date is changed and the user tabs on', () => {
    render(<EditableDateTime initial={new Date(2026, 11, 28, 9, 30)} />);
    const dateInput = screen.getByLabelText('Date');
    const timeInput = screen.getByLabelText('Time');

    fireEvent.change(dateInput, { target: { value: '12/29/2026' } });
    act(() => {
      timeInput.focus();
    });

    expect(readSavedValue()).toBe(new Date(2026, 11, 29, 9, 30).toISOString());
    expect(screen.getByLabelText('Time')).toBe(timeInput);
    expect(getFocusedElement()).toBe(timeInput);
  });

  it('shows and reads the date in the app language', () => {
    i18next.language = 'de';
    render(<EditableDateTime initial={new Date(2026, 11, 28, 21, 30)} />);
    const dateInput = screen.getByLabelText('Date');

    expect(readInputValue(dateInput)).toBe('28.12.2026');

    fireEvent.change(dateInput, { target: { value: '3.1.2027' } });
    fireEvent.blur(dateInput);

    expect(readAriaInvalid(dateInput)).toBeNull();
    expect(readSavedValue()).toBe(new Date(2027, 0, 3, 21, 30).toISOString());
    expect(readInputValue(dateInput)).toBe('3.1.2027');
  });

  it('reads a time typed with the day period of the app language', () => {
    i18next.language = 'es';
    render(<EditableDateTime initial={new Date(2026, 11, 28, 9, 30)} />);
    const timeInput = screen.getByLabelText('Time');

    fireEvent.change(timeInput, { target: { value: '9:45 p. m.' } });
    fireEvent.blur(timeInput);

    expect(readSavedValue()).toBe(new Date(2026, 11, 28, 21, 45).toISOString());
  });

  it('leaves a stored date alone when its text is not changed, even if it cannot be typed', () => {
    const initial = new Date(800, 0, 1, 9, 30);
    render(<EditableDateTime initial={initial} />);
    const dateInput = screen.getByLabelText('Date');

    expect(readInputValue(dateInput)).toBe('1/1/800');

    fireEvent.blur(dateInput);

    expect(readAriaInvalid(dateInput)).toBeNull();
    expect(readSavedValue()).toBe(initial.toISOString());
  });

  it('marks text it cannot read as invalid, and clears the mark when the value changes', () => {
    render(<EditableDateTime initial={new Date(2026, 11, 28, 9, 30)} />);
    const dateInput = screen.getByLabelText('Date');
    const timeInput = screen.getByLabelText('Time');

    fireEvent.change(dateInput, { target: { value: '28/12/2026' } });
    fireEvent.blur(dateInput);

    expect(readAriaInvalid(dateInput)).toBe('true');

    fireEvent.change(timeInput, { target: { value: '10:00' } });
    fireEvent.blur(timeInput);

    expect(readAriaInvalid(dateInput)).toBeNull();
    expect(readInputValue(dateInput)).toBe('12/28/2026');
  });
});

function EditableDateTime({ initial }: { initial: Date }) {
  const [value, setValue] = useState<Date | null>(initial);
  return (
    <>
      <DateTimeTextInputs
        value={value ?? undefined}
        withTime
        onChange={setValue}
        onEnter={() => undefined}
      />
      <output data-testid="saved">{value?.toISOString() ?? ''}</output>
    </>
  );
}

function readInputValue(element: HTMLElement): string {
  if (element instanceof HTMLInputElement) {
    return element.value;
  }
  throw new Error('Expected an input');
}

function readSavedValue(): string | null {
  return screen.getByTestId('saved').textContent;
}

function readAriaInvalid(element: HTMLElement): string | null {
  return element.getAttribute('aria-invalid');
}

function getFocusedElement(): Element | null {
  return document.activeElement;
}
