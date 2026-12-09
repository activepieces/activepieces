/**
 * @vitest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { MultiQuestionForm } from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? '')),
}));

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

describe('time question', () => {
  beforeAll(() => {
    const resolved = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(
      Intl.DateTimeFormat.prototype,
      'resolvedOptions',
    ).mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...resolved.call(this), timeZone: 'America/New_York' };
    });
  });
  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('starts at 9:00 AM and sends it with the time zone the card shows', () => {
    const { onSubmit } = renderForm([TIME]);

    expect(screen.getByRole<HTMLInputElement>('combobox').value).toBe(
      '9:00 AM',
    );
    screen.getByText('Your time zone · New York');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **What time?** 9:00 AM (America/New_York)',
    );
  });

  it('reads a typed time', () => {
    const { onSubmit } = renderForm([TIME]);

    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: '2:30 pm' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **What time?** 2:30 PM (America/New_York)',
    );
  });

  it('picks a time from the half-hour list', () => {
    const { onSubmit } = renderForm([TIME]);

    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: '10:30 AM' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **What time?** 10:30 AM (America/New_York)',
    );
  });

  it('shows a typed time in the list format once the field loses focus', () => {
    renderForm([TIME]);

    const field = screen.getByRole<HTMLInputElement>('combobox');
    fireEvent.change(field, { target: { value: '2:30 pm' } });
    fireEvent.blur(field);

    expect(field.value).toBe('2:30 PM');
  });

  it('says what to type when the time is not a time, once the user leaves the field', () => {
    renderForm([TIME]);

    const field = screen.getByRole('combobox');
    fireEvent.change(field, { target: { value: '9:3' } });
    expect(screen.queryAllByText('Use a time like 9:30 AM')).toHaveLength(0);

    fireEvent.change(field, { target: { value: '25:00' } });
    fireEvent.blur(field);
    expect(screen.queryAllByText('Use a time like 9:30 AM')).toHaveLength(1);
  });
});

describe('colour question', () => {
  it("starts at main's #8142E3", () => {
    const { onSubmit } = renderForm([COLOUR]);

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which colour?** #8142E3');
  });

  it('sends a custom colour typed in the picker, as typed', () => {
    const { onSubmit } = renderForm([COLOUR]);

    pickCustom('0ea5A4');

    const custom = screen.getByRole('button', { name: /#0ea5A4/ });
    expect(attr(custom, 'aria-pressed')).toBe('true');
    for (const shown of [
      custom,
      screen.getByRole('textbox', { name: 'Hex colour' }),
    ]) {
      expect(shown.className).not.toMatch(/\buppercase\b/);
    }
    expect(checkedRadios()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which colour?** #0ea5A4');
  });

  it('clears the custom ring when a swatch is picked after it', () => {
    const { onSubmit } = renderForm([COLOUR]);

    pickCustom('0ea5a4');
    fireEvent.click(screen.getByRole('radio', { name: 'Green' }));

    expect(checkedRadios()).toEqual(['Green']);
    const custom = screen.getByRole('button', { name: /#0ea5a4/ });
    expect(attr(custom, 'aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which colour?** #16A34A');
  });

  it('closes the picker on Esc and puts focus back on Custom', async () => {
    renderForm([COLOUR]);

    pickCustom('0ea5a4');
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Hex colour' }), {
      key: 'Escape',
    });

    expect(
      screen.queryAllByRole('textbox', { name: 'Hex colour' }),
    ).toHaveLength(0);
    const custom = screen.getByRole('button', { name: /#0ea5a4/ });
    await waitFor(() => expect(custom.matches(':focus')).toBe(true));
  });

  it('says what to type when the hex is not a colour', () => {
    renderForm([COLOUR]);

    pickCustom('purple');

    expect(screen.queryAllByText('Use a hex like #8142E3')).toHaveLength(1);
    const send = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Send',
    });
    expect(attr(send, 'disabled')).toBe('');
  });

  it('shows at most 8 of the question colours', () => {
    renderForm([{ ...COLOUR, presets: TEN_COLOURS }]);

    expect(screen.getAllByRole('radio')).toHaveLength(8);
  });
});

describe('slider question', () => {
  it('moves one step with the plus button', () => {
    const { onSubmit } = renderForm([SLIDER]);

    fireEvent.click(screen.getByRole('button', { name: 'Increase' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **How many?** 6 deals');
  });

  it('rounds a decimal step instead of sending float noise', () => {
    const { onSubmit } = renderForm([{ ...RATIO, defaultValue: 0.7 }]);

    fireEvent.click(screen.getByRole('button', { name: 'Increase' }));
    screen.getByText('0.8');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **How sure?** 0.8');
  });

  it('steps an off-step default onto the step grid', () => {
    const { onSubmit } = renderForm([
      { ...SLIDER, min: 0, max: 100, step: 10, defaultValue: 25 },
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Increase' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **How many?** 40 deals');
  });

  it('starts at the minimum when the question has no default', () => {
    const { onSubmit } = renderForm([RATIO]);

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **How sure?** 0');
  });
});

const TIME = { type: 'time', question: 'What time?' } satisfies MultiQuestion;
const COLOUR = {
  type: 'color',
  question: 'Which colour?',
} satisfies MultiQuestion;
const SLIDER = {
  type: 'slider',
  question: 'How many?',
  min: 1,
  max: 20,
  defaultValue: 5,
  unit: 'deals',
} satisfies MultiQuestion;
const RATIO = {
  type: 'slider',
  question: 'How sure?',
  min: 0,
  max: 1,
  step: 0.1,
} satisfies MultiQuestion;
const TEN_COLOURS = Array.from(
  { length: 10 },
  (_, i) => `#${String(i).repeat(6)}`,
);

function attr(element: HTMLElement, name: string) {
  return element.getAttribute(name);
}

function checkedRadios() {
  return screen
    .getAllByRole('radio')
    .filter((radio) => attr(radio, 'aria-checked') === 'true')
    .map((radio) => attr(radio, 'aria-label'));
}

function pickCustom(hex: string) {
  fireEvent.click(screen.getByRole('button', { name: /Custom/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Hex colour' }), {
    target: { value: hex },
  });
}

function renderForm(questions: MultiQuestion[]) {
  const onSubmit = vi.fn();
  render(<MultiQuestionForm questions={questions} onSubmit={onSubmit} />);
  return { onSubmit };
}
