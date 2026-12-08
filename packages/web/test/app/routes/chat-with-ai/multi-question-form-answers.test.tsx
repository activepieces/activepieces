/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { act, fireEvent, render, screen } from '@testing-library/react';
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

  it('ignores a held-down Enter', () => {
    const { onSubmit } = renderForm([FIELDS]);

    const owner = screen.getByRole('checkbox', { name: 'Owner' });
    fireEvent.click(owner);
    fireEvent.keyDown(owner, { key: 'Enter', repeat: true });
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(owner, { key: 'Enter' });
    expect(onSubmit).toHaveBeenCalledWith('- **Which fields?** Owner');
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

  it('answers a choice question with typed text', () => {
    const { onSubmit } = renderForm([INBOX]);

    const field = screen.getByRole('textbox', { name: 'Type your answer...' });
    fireEvent.change(field, { target: { value: ' Yahoo ' } });
    fireEvent.keyDown(field, { key: 'Enter' });

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Yahoo');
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
