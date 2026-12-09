/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MultiQuestionForm } from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({ t: (key: string) => key }));

describe('MultiQuestionForm Skip', () => {
  it('sends nothing when the only question, a color, is skipped', async () => {
    const { onSubmit, onDismiss } = renderForm([COLOR_QUESTION]);
    await screen.findByRole('radio', { name: '#112233', checked: true });

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('leaves a skipped color question out of the answers', async () => {
    const { onSubmit } = renderForm([CHOICE_QUESTION, COLOR_QUESTION]);

    fireEvent.click(screen.getByText('Gmail'));
    await screen.findByRole('radio', { name: '#112233', checked: true });
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Gmail');
  });

  it('keeps a typed answer when Skip is pressed while sending is blocked', async () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm
        questions={[COLOR_QUESTION]}
        onSubmit={onSubmit}
        blockedReason="Loading…"
      />,
    );
    const color = await screen.findByRole('radio', {
      name: '#112233',
      checked: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { checked: true })).toBe(color);
  });

  it('keeps the card and the answer while sending is blocked', async () => {
    const onSubmit = vi.fn();
    const view = render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION]}
        onSubmit={onSubmit}
        blockedReason="Loading…"
      />,
    );

    fireEvent.click(screen.getByText('Gmail'));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryAllByText('Answers submitted')).toHaveLength(0);

    view.rerender(
      <MultiQuestionForm questions={[CHOICE_QUESTION]} onSubmit={onSubmit} />,
    );
    fireEvent.click(screen.getByText('Gmail'));

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Gmail');
  });

  it('says why skipping is blocked on every step, not only the last', () => {
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, COLOR_QUESTION]}
        onSubmit={vi.fn()}
        onDismiss={vi.fn()}
        blockedReason="Loading…"
      />,
    );

    expect(screen.getByText('Loading…')).toBeTruthy();
  });
});

function renderForm(questions: MultiQuestion[]) {
  const onSubmit = vi.fn();
  const onDismiss = vi.fn();
  render(
    <MultiQuestionForm
      questions={questions}
      onSubmit={onSubmit}
      onDismiss={onDismiss}
    />,
  );
  return { onSubmit, onDismiss };
}

const CHOICE_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [{ label: 'Gmail' }, { label: 'Outlook' }],
};

const COLOR_QUESTION: MultiQuestion = {
  type: 'color',
  question: 'Brand color?',
  presets: ['#112233', '#445566'],
};
