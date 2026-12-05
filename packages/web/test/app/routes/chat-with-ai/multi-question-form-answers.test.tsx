/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MultiQuestionForm } from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name])),
}));

describe('MultiQuestionForm answers', () => {
  it('sends one recap line per answered question', async () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, MULTI_QUESTION]}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText('Gmail'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByText('Leads'));
    fireEvent.click(screen.getByText('Wins'));
    fireEvent.click(screen.getByRole('button', { name: 'Send 2' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **Which numbers?** Leads, Wins',
    );
  });

  it('keeps the card when Enter is pressed twice during the step exit', async () => {
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, MULTI_QUESTION]}
        onSubmit={vi.fn()}
      />,
    );
    const gmail = screen.getByRole('radio', { name: 'Gmail' });

    fireEvent.click(gmail);
    fireEvent.keyDown(gmail, { key: 'Enter' });
    fireEvent.keyDown(gmail, { key: 'Enter' });

    expect(await screen.findByText('Which numbers?')).toBeTruthy();
  });

  it('does not skip a middle question when Enter is pressed twice', async () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, FOLDER_QUESTION, MULTI_QUESTION]}
        onSubmit={onSubmit}
      />,
    );
    const gmail = screen.getByRole('radio', { name: 'Gmail' });

    fireEvent.click(gmail);
    fireEvent.keyDown(gmail, { key: 'Enter' });
    fireEvent.keyDown(gmail, { key: 'Enter' });

    expect(await screen.findByText('Which folder?')).toBeTruthy();
    expect(screen.queryByText('Which numbers?')).toBeNull();
    fireEvent.click(screen.getByText('Archive'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByText('Leads'));
    fireEvent.click(screen.getByText('Wins'));
    fireEvent.click(screen.getByRole('button', { name: 'Send 2' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **Which folder?** Archive\n- **Which numbers?** Leads, Wins',
    );
  });

  it('does not skip a middle question when Next is double-clicked', async () => {
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, FOLDER_QUESTION, MULTI_QUESTION]}
        onSubmit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Gmail'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByText('Archive'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('Which inbox?');
    const next = screen.getByRole('button', { name: 'Next' });
    fireEvent.click(next, { detail: 1 });
    fireEvent.click(next, { detail: 2 });
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(screen.getByText('Which folder?')).toBeTruthy();
    expect(screen.queryByText('Which numbers?')).toBeNull();
  });

  it('does not send early when Next is double-clicked after Back', async () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, FOLDER_QUESTION]}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByText('Gmail'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByText('Archive'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('Which inbox?');
    const next = screen.getByRole('button', { name: 'Next' });
    fireEvent.click(next, { detail: 1 });
    fireEvent.click(next, { detail: 2 });
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('keeps the earlier answer when going back', async () => {
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, MULTI_QUESTION]}
        onSubmit={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Outlook'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));

    expect(
      await screen.findByRole('radio', { name: 'Outlook', checked: true }),
    ).toBeTruthy();
  });
});

const CHOICE_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [{ label: 'Gmail' }, { label: 'Outlook' }],
};

const FOLDER_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which folder?',
  options: [{ label: 'Inbox' }, { label: 'Archive' }],
};

const MULTI_QUESTION: MultiQuestion = {
  type: 'multi_choice',
  question: 'Which numbers?',
  options: [{ label: 'Leads' }, { label: 'Wins' }, { label: 'Losses' }],
};
