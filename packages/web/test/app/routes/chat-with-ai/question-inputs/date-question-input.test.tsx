/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-enabled-disabled -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MultiQuestionForm } from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? '')),
}));

describe('date question', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 5, 11, 10));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends a shortcut in the same text as main', () => {
    const { onSubmit } = renderForm([DATE]);

    fireEvent.click(screen.getByRole('button', { name: /^Tomorrow/ }));
    screen.getByText('Fri, Jun 12 · tomorrow');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **When should it start?** Jun 12, 2026',
    );
  });

  it('lets a past day be picked by default', () => {
    const { onSubmit } = renderForm([RANGE]);

    fireEvent.click(dayButton('June 1st'));
    fireEvent.click(dayButton('June 9th'));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which week?** Jun 1 – Jun 9, 2026',
    );
  });

  it('blocks past days only when the question asks for a future date', () => {
    renderForm([{ ...DATE, futureOnly: true }]);

    expect(dayButton('June 9th').disabled).toBe(true);
    expect(dayButton('June 11th').disabled).toBe(false);
  });

  it('picks a start and an end day in one calendar', () => {
    const { onSubmit } = renderForm([RANGE]);

    const end = dayButton('June 20th');
    fireEvent.click(dayButton('June 14th'));
    screen.getByText('Sun, Jun 14 · Pick the last day');
    fireEvent.click(end);
    screen.getByText('Jun 14 – 20 · 7 days');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which week?** Jun 14 – Jun 20, 2026',
    );
  });

  it('starts a new range when a day is clicked after a full range, and waits for its end', () => {
    renderForm([RANGE]);

    fireEvent.click(screen.getByRole('button', { name: /^Next week/ }));
    fireEvent.click(dayButton('June 25th'));
    screen.getByText('Thu, Jun 25 · Pick the last day');

    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Send' }).disabled,
    ).toBe(true);
  });

  it('names the year on both ends of a range across New Year', () => {
    vi.setSystemTime(new Date(2026, 11, 23, 10));
    const { onSubmit } = renderForm([RANGE]);

    fireEvent.click(screen.getByRole('button', { name: /^Next week/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.stringMatching(
        /^- \*\*Which week\?\*\* Dec \d+, 2026 – Jan \d+, 2027$/,
      ),
    );
  });

  it('starts the week on the locale first day', () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('de-DE');
    renderForm([DATE]);

    expect(
      screen.getAllByText(/^(Su|Mo)$/).map((cell) => cell.textContent),
    ).toEqual(['Mo', 'Su']);
  });
});

const DATE = {
  type: 'date',
  question: 'When should it start?',
} satisfies MultiQuestion;
const RANGE = {
  type: 'date_range',
  question: 'Which week?',
} satisfies MultiQuestion;

function renderForm(questions: MultiQuestion[]) {
  const onSubmit = vi.fn();
  const view = render(
    <MultiQuestionForm questions={questions} onSubmit={onSubmit} />,
  );
  return { ...view, onSubmit };
}

function dayButton(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', {
    name: new RegExp(`${name}, 2026`),
  });
}
