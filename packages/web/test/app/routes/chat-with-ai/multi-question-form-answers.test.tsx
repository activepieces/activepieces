/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document, jest-dom/prefer-to-have-attribute -- this vitest setup has no jest-dom matchers and no auto cleanup */
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import {
  MultiQuestionForm,
  QuestionFormHandle,
} from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(values?.[name] ?? '')),
}));

describe('MultiQuestionForm answers', () => {
  it('moves on when a single-choice option is clicked, with no Next', async () => {
    const { onSubmit } = renderForm([INBOX, WHEN]);

    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Gmail' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Monday' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **When?** Monday',
    );
  });

  it('skips only the current question', async () => {
    const { onSubmit } = renderForm([INBOX, WHEN]);

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Friday' }));

    expect(onSubmit).toHaveBeenCalledWith('- **When?** Friday');
  });

  it('keeps multi-choice open until Send, and counts the picks', () => {
    const { onSubmit } = renderForm([FIELDS]);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Owner' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Value' }));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Send 2' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which fields?** Owner, Value');
  });

  it('does not send the old choice from an empty Something else field after Back', async () => {
    const { onSubmit } = renderForm([INBOX, WHEN]);

    fireEvent.click(screen.getByRole('radio', { name: 'Gmail' }));
    await screen.findByRole('radio', { name: 'Monday' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() =>
      expect(screen.queryByRole('radio', { name: 'Monday' })).toBeNull(),
    );
    fireEvent.click(screen.getByText('Something else…'));
    const field = screen.getByRole('textbox', { name: 'Something else…' });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(
      screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.queryByRole('radio', { name: 'Monday' })).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('ignores a held-down Enter', () => {
    const { onSubmit } = renderForm([INBOX]);

    fireEvent.click(screen.getByText('Something else…'));
    const field = screen.getByRole('textbox', { name: 'Something else…' });
    fireEvent.change(field, { target: { value: 'Fastmail' } });
    fireEvent.keyDown(field, { key: 'Enter', repeat: true });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Fastmail');
  });

  it('answers the open question with text typed in the composer', async () => {
    const form = createRef<QuestionFormHandle>();
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm
        ref={form}
        questions={[INBOX, WHEN, FIELDS]}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Gmail' }));
    await screen.findByRole('radio', { name: 'Monday' });
    act(() => {
      form.current?.answerWith('Every other Tuesday');
    });

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **When?** Every other Tuesday',
    );
  });
});

function renderForm(questions: MultiQuestion[]) {
  const onSubmit = vi.fn();
  render(<MultiQuestionForm questions={questions} onSubmit={onSubmit} />);
  return { onSubmit };
}

const INBOX: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [{ label: 'Gmail' }, { label: 'Outlook' }],
};

const WHEN: MultiQuestion = {
  type: 'choice',
  question: 'When?',
  options: [{ label: 'Monday' }, { label: 'Friday' }],
};

const FIELDS: MultiQuestion = {
  type: 'multi_choice',
  question: 'Which fields?',
  options: [{ label: 'Owner' }, { label: 'Value' }, { label: 'Source' }],
};
